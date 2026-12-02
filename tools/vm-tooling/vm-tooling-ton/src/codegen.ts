import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

export type ConstantValue = { name: string; value: bigint };
export type EventValue = { name: string; stringValue: string; intValue: bigint };
export type ClassField = { fieldName: string; fieldType: string; value: string };
export type TonClass = { key: string; name: string; fields: ClassField[] };

const ERROR_CODE_MASK = 0x7ffn;

const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return c >>> 0;
});

const group = (match: RegExpMatchArray, index: number): string => {
    const value = match[index];
    if (value === undefined) throw new Error(`no group ${index} in '${match[0]}'`);
    return value;
};

const crc32 = (text: string): bigint => {
    let crc = 0xffffffff;
    for (const byte of Buffer.from(text, 'utf8')) {
        crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
    }
    return BigInt((crc ^ 0xffffffff) >>> 0);
};

const asciiToBigInt = (text: string): bigint =>
    [...Buffer.from(text, 'utf8')].reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n);

const toTsName = (funcName: string) => funcName.replaceAll('::', '_');

export const listFuncFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .flatMap((entry) => {
            const path = join(dir, entry.name);
            if (entry.isDirectory()) return listFuncFiles(path);
            return ['.fc', '.func'].includes(extname(entry.name)) ? [path] : [];
        });

const constLines = (source: string) =>
    source
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('const '));

const OPCODE_NAME = /^(?:[\w]+::)*(?:OP|op)::\w+$/;
const ERROR_NAME = /^(?:[\w]+::)*(?:ERROR|error|ErrorCode)::\w+$/;
const PREFIXED_ERROR_NAME = /^(?:(?:[\w]+::)+(?:ERROR|error|ErrorCode)::\w+|error::\w+)$/;
const WORD = /^\w+$/;

const isEventName = (name: string): boolean => {
    const parts = name.split('::');
    const at = parts.findIndex((part) => part === 'EVENT' || part === 'event');
    return (
        at >= 0 &&
        parts.slice(0, at).every((part) => WORD.test(part)) &&
        parts.slice(at + 1).join('::') !== ''
    );
};

const CONST_DECLARATION =
    /^const\s+(?:int\s+)?([\w:]+)\s*=\s*(?:"([^"]*)"([cu])|(0x[\da-fA-F]+|\d+))(?:\s*&\s*(ERRORCODE_MASK|0x[\da-fA-F]+|\d+))?\s*;/;
const ASM_OPCODE = /^int\s+(op::\w+)\(\)\s+asm\s+"((?:0x)?[\da-fA-F]+)\s+[A-Z]+"\s*;$/;

const parseConst = (line: string) => {
    const match = line.match(CONST_DECLARATION);
    if (!match) return undefined;
    const [, , text, suffix, literal, mask] = match;
    return { name: group(match, 1), text, suffix, literal, mask };
};

export const extractOpcodes = (sources: string[]): ConstantValue[] => {
    const result = new Map<string, bigint>();
    for (const source of sources) {
        for (const line of source.split('\n').map((l) => l.trim())) {
            const asm = line.match(ASM_OPCODE);
            if (asm) {
                result.set(toTsName(group(asm, 1)), BigInt(group(asm, 2)));
                continue;
            }
            if (!line.startsWith('const ')) continue;
            const parsed = parseConst(line);
            if (!parsed || !OPCODE_NAME.test(parsed.name) || parsed.mask) continue;
            if (parsed.text !== undefined && parsed.suffix === 'c') {
                result.set(toTsName(parsed.name), crc32(parsed.text));
            } else if (parsed.literal?.startsWith('0x')) {
                result.set(toTsName(parsed.name), BigInt(parsed.literal));
            }
        }
    }
    return [...result].map(([name, value]) => ({ name, value }));
};

export const extractErrors = (sources: string[]): ConstantValue[] => {
    const result = new Map<string, bigint>();
    for (const source of sources) {
        for (const line of constLines(source)) {
            const parsed = parseConst(line);
            if (!parsed || !ERROR_NAME.test(parsed.name)) continue;
            const mask =
                parsed.mask === undefined || parsed.mask === 'ERRORCODE_MASK'
                    ? ERROR_CODE_MASK
                    : BigInt(parsed.mask);
            if (parsed.text !== undefined && parsed.suffix === 'c') {
                if (parsed.mask === undefined) continue;
                result.set(toTsName(parsed.name), crc32(parsed.text) & mask);
            } else if (parsed.literal !== undefined && PREFIXED_ERROR_NAME.test(parsed.name)) {
                result.set(toTsName(parsed.name), BigInt(parsed.literal) & mask);
            }
        }
    }
    return [...result].map(([name, value]) => ({ name, value }));
};

export const extractEvents = (sources: string[]): EventValue[] => {
    const result = new Map<string, EventValue>();
    for (const source of sources) {
        for (const line of constLines(source)) {
            const parsed = parseConst(line);
            if (!parsed || parsed.text === undefined || !isEventName(parsed.name)) continue;
            const name = toTsName(parsed.name);
            result.set(name, {
                name,
                stringValue: parsed.text,
                intValue: asciiToBigInt(parsed.text),
            });
        }
    }
    return [...result.values()];
};

const CONSTRUCTOR = /^cell\s+([\w:]+?)::(New\w*)\s*\(([^)]*)\)[^{;]*method_id\s*\{/gm;
const DECLARED_FIELD = /\[\s*cl::t::(\w+)\s*,\s*((?:[^,\]()]|\((?:[^()]|\([^()]*\))*\))*)\]/g;

const constructorBody = (source: string, start: number) => {
    let depth = 0;
    for (let i = start; i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    return source.slice(start);
};

export const extractClasses = (sources: string[]): TonClass[] => {
    const result = new Map<string, TonClass>();
    for (const source of sources) {
        for (const match of source.matchAll(CONSTRUCTOR)) {
            const [whole] = match;
            const prefix = group(match, 1);
            const constructorName = group(match, 2);
            const key = constructorName === 'New' ? prefix : `${prefix}::${constructorName}`;
            const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const nameMatch = source.match(
                new RegExp(`const\\s+int\\s+(?:\\w+::)*${escaped}::NAME\\s*=\\s*"([^"]*)"u;`),
            );
            const fieldNames: string[] = [];
            for (const field of source.matchAll(
                new RegExp(`^const\\s+int\\s+${escaped}::(\\w+)\\s*=\\s*(\\d+);`, 'gm'),
            )) {
                if (Number(group(field, 2)) === fieldNames.length) fieldNames.push(group(field, 1));
            }
            const body = constructorBody(source, match.index + whole.length - 1);
            const fields = [...body.matchAll(DECLARED_FIELD)].map((field, index) => ({
                fieldName: `${key}::${fieldNames[index] ?? ''}`,
                fieldType: `cl::t::${group(field, 1)}`,
                value: group(field, 2).trim(),
            }));
            result.set(key, { key, name: nameMatch?.[1] ?? key, fields });
        }
    }
    return [...result.values()];
};

const NULL_VALUES = ['cl::nullObject()', 'empty_cell()'];

export const resolveObjRefTypes = (
    classes: TonClass[],
    overrides: Record<string, string>,
): TonClass[] => {
    const keys = new Set(classes.filter((c) => c.fields.length > 0).map((c) => c.key));
    const resolveValue = (value: string): string => {
        if (NULL_VALUES.includes(value)) return 'cl::t::cellRef';
        const call = value.match(/^([\w:]+?)::(New\w*)\s*\(/);
        if (!call) return 'cl::t::objRef';
        const prefix = group(call, 1);
        const constructorName = group(call, 2);
        const full = constructorName === 'New' ? prefix : `${prefix}::${constructorName}`;
        if (keys.has(full)) return full;
        return keys.has(prefix) ? prefix : 'cl::t::objRef';
    };
    return classes.map((c) => ({
        ...c,
        fields: c.fields.map((field) => ({
            ...field,
            fieldType:
                overrides[field.fieldName] ??
                (field.fieldType === 'cl::t::objRef' ? resolveValue(field.value) : field.fieldType),
        })),
    }));
};

const quoteKey = (key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`);

export const renderConstants = (variable: string, values: ConstantValue[]) =>
    `export const ${variable} = {\n${values
        .map(({ name, value }) => `    ${quoteKey(name)}: ${value}n,\n`)
        .join('')}} as const;\n`;

export const renderEvents = (values: EventValue[]) =>
    `export const EVENTS = {\n${values
        .map(
            ({ name, stringValue, intValue }) =>
                `    ${quoteKey(name)}: { stringValue: '${stringValue}', intValue: ${intValue}n },\n`,
        )
        .join('')}} as const;\n`;

export const renderClasses = (variable: string, classes: TonClass[]) =>
    `export const ${variable} = {\n${classes
        .map(
            (c) =>
                `    ${quoteKey(c.key)}: {\n        name: '${c.name}',\n${c.fields
                    .map(
                        (f, i) =>
                            `        ${i}: { fieldName: '${f.fieldName}', fieldType: '${f.fieldType}' },\n`,
                    )
                    .join('')}    },\n`,
        )
        .join('')}} as const;\n`;

export const readFuncSources = (dir: string): string[] =>
    listFuncFiles(dir).map((file) => readFileSync(file, 'utf8'));
