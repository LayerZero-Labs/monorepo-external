import { describe, expect, it } from 'vitest';

import { bytesToHexPrefixed } from '@layerzerolabs/common-encoding-utils';

import { Options, OptionsDecodeError } from '../src/options';

const evmAddress = '0x1a44076050125825900e736c501f859c50fE728c';
const evmBytes32 = '0x0000000000000000000000001a44076050125825900e736c501f859c50fe728c';
const stellarBytes32 = `0x${'cd'.repeat(32)}`;

const decodeAll = (options: Options) => ({
    lzReceive: options.decodeExecutorLzReceiveOption(),
    nativeDrop: options.decodeExecutorNativeDropOption(),
    compose: options.decodeExecutorComposeOption(),
    ordered: options.decodeExecutorOrderedExecutionOption(),
    lzRead: options.decodeExecutorLzReadOption(),
});

const everyOption =
    '0x0003010011010000000000000000000000000000006401002101000000000000000000000000000000320000000000000000000000000000000701003102000000000000000000000000000000030000000000000000000000001a44076050125825900e736c501f859c50fe728c01003102000000000000000000000000000000040000000000000000000000001a44076050125825900e736c501f859c50fe728c0100310200000000000000000000000000000009cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd0100130300020000000000000000000000000000012c010023030000000000000000000000000000000001900000000000000000000000000000000b01002303000200000000000000000000000000000001000000000000000000000000000000010100010401001505000000000000000000000000000003e800000040010025050000000000000000000000000000000100000002000000000000000000000000000000030200020301';

describe('Options builder', () => {
    it('encodes an lzReceive gas limit without native drop', () => {
        expect(Options.newOptions().addExecutorLzReceiveOption(500000, 0).toHex()).toBe(
            '0x0003010011010000000000000000000000000007a120',
        );
    });

    it('encodes lzReceive with value and native drops to bytes32 and EVM receivers', () => {
        const options = Options.newOptions()
            .addExecutorLzReceiveOption(200000n, '1000')
            .addExecutorNativeDropOption(1n, stellarBytes32)
            .addExecutorNativeDropOption(5, evmAddress);
        const expected =
            '0x00030100210100000000000000000000000000030d40000000000000000000000000000003e80100310200000000000000000000000000000001cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd01003102000000000000000000000000000000050000000000000000000000001a44076050125825900e736c501f859c50fe728c';
        expect(options.toHex()).toBe(expected);
        expect(bytesToHexPrefixed(options.toBytes())).toBe(expected);
    });

    it('encodes an empty options set as the type 3 prefix', () => {
        expect(Options.newOptions().toHex()).toBe('0x0003');
    });

    it('encodes compose, ordered and lzRead options', () => {
        const options = Options.newOptions()
            .addExecutorComposeOption(2, 300)
            .addExecutorComposeOption(0, 400, 11)
            .addExecutorOrderedExecutionOption()
            .addExecutorLzReadOption(1000, 64)
            .addExecutorLzReadOption(1, 2, 3);
        expect(options.toHex()).toBe(
            '0x00030100130300020000000000000000000000000000012c010023030000000000000000000000000000000001900000000000000000000000000000000b0100010401001505000000000000000000000000000003e80000004001002505000000000000000000000000000000010000000200000000000000000000000000000003',
        );
    });

    it('rejects a gas limit above uint128', () => {
        expect(() => Options.newOptions().addExecutorLzReceiveOption(1n << 128n)).toThrow();
    });
});

describe('Options.fromOptions', () => {
    it('sums repeated options and merges native drops by receiver and composes by index', () => {
        const options = Options.fromOptions(everyOption);
        expect(decodeAll(options)).toEqual({
            lzReceive: { gas: 150n, value: 7n },
            nativeDrop: [
                { amount: 7n, receiver: evmBytes32 },
                { amount: 9n, receiver: stellarBytes32 },
            ],
            compose: [
                { index: 0, gas: 400n, value: 11n },
                { index: 2, gas: 301n, value: 1n },
            ],
            ordered: true,
            lzRead: { gas: 1001n, dataSize: 66n, value: 3n },
        });
        expect(options.toHex()).toBe(everyOption);
    });

    it('decodes legacy type 1 options', () => {
        const options = Options.fromOptions(
            '0x0001000000000000000000000000000000000000000000000000000000000001e240',
        );
        expect(decodeAll(options)).toEqual({
            lzReceive: { gas: 123456n, value: 0n },
            nativeDrop: [],
            compose: [],
            ordered: false,
            lzRead: undefined,
        });
        expect(options.toHex()).toBe('0x0003010011010000000000000000000000000001e240');
    });

    it('decodes legacy type 2 options', () => {
        const options = Options.fromOptions(
            '0x0002000000000000000000000000000000000000000000000000000000000000030900000000000000000000000000000000000000000000000000000000000003781a44076050125825900e736c501f859c50fe728c',
        );
        expect(decodeAll(options)).toEqual({
            lzReceive: { gas: 777n, value: 0n },
            nativeDrop: [{ amount: 888n, receiver: evmBytes32 }],
            compose: [],
            ordered: false,
            lzRead: undefined,
        });
        expect(options.toHex()).toBe(
            '0x0003010011010000000000000000000000000000030901003102000000000000000000000000000003780000000000000000000000001a44076050125825900e736c501f859c50fe728c',
        );
    });

    it('decodes nothing from verifier-only and empty options', () => {
        const empty = {
            lzReceive: undefined,
            nativeDrop: [],
            compose: [],
            ordered: false,
            lzRead: undefined,
        };
        expect(decodeAll(Options.fromOptions('0x0003'))).toEqual(empty);
        const verifierOnly = Options.fromOptions('0x000302000201010200020301');
        expect(decodeAll(verifierOnly)).toEqual(empty);
        expect(verifierOnly.toHex()).toBe('0x000302000201010200020301');
    });

    it('rejects truncated options', () => {
        expect(() => Options.fromOptions('0x')).toThrow();
        expect(() => Options.fromOptions('0x0001')).toThrow();
        expect(() => Options.fromOptions('0x0003010000')).toThrow();
        expect(() => Options.fromOptions('0x0003010001').decodeExecutorLzReceiveOption()).toThrow();
        expect(() =>
            Options.fromOptions('0x000301000102').decodeExecutorNativeDropOption(),
        ).toThrow();
    });

    it('reads a compose value only from 34-byte params', () => {
        const gasOnly = `0x000301001503${'00'.repeat(17)}64ffff`;
        expect(Options.fromOptions(gasOnly).decodeExecutorComposeOption()).toEqual([
            { index: 0, gas: 100n, value: 0n },
        ]);
    });
});

const zeros = (bytes: number) => '00'.repeat(bytes);
const lzReceiveOption = `01001101${zeros(13)}030d40`;
const legacyType1 = '0x0001000000000000000000000000000000000000000000000000000000000001e240';
const legacyType2 =
    '0x0002000000000000000000000000000000000000000000000000000000000000030900000000000000000000000000000000000000000000000000000000000003781a44076050125825900e736c501f859c50fe728c';

const strictError = (input: string): unknown => {
    try {
        Options.fromOptionsStrict(input);
    } catch (error) {
        return error;
    }
    throw new Error(`${input} was accepted`);
};

type Rejection = {
    input: string;
    message: string;
    fromOptions: { hex: string } | { error: string };
};

const rejections: Record<string, Rejection[]> = {
    'input that is not whole hex bytes': [
        {
            input: 'zz',
            message: 'options are not whole hex bytes',
            fromOptions: { error: 'invalid hex string (length 2)' },
        },
        {
            input: '0x003',
            message: 'options are not whole hex bytes',
            fromOptions: { error: 'hex string has an odd length (3)' },
        },
        {
            input: '0x0x0003',
            message: 'options are not whole hex bytes',
            fromOptions: { error: 'invalid hex string (length 8)' },
        },
    ],
    'options shorter than the format bytes': [
        {
            input: '',
            message: 'options too short',
            fromOptions: { error: 'no bytes to decode at offset 0' },
        },
        {
            input: '0x',
            message: 'options too short',
            fromOptions: { error: 'no bytes to decode at offset 0' },
        },
        { input: '0x00', message: 'options too short', fromOptions: { hex: '0x0003' } },
    ],
    'an unknown options format': [
        { input: '0x0000', message: 'unknown options type 0', fromOptions: { hex: '0x0003' } },
        { input: '0x0004', message: 'unknown options type 4', fromOptions: { hex: '0x0003' } },
    ],
    'legacy options shorter than their words': [
        {
            input: `0x0001${zeros(31)}`,
            message: 'options truncated',
            fromOptions: { hex: `0x000301001101${zeros(16)}` },
        },
        {
            input: `0x0002${zeros(63)}`,
            message: 'options truncated',
            fromOptions: { hex: `0x000301001101${zeros(16)}01003102${zeros(48)}` },
        },
    ],
    'legacy options of a length the ULN refuses': [
        {
            input: `0x0001${zeros(32)}01`,
            message: 'legacy type 1 options are 34 bytes, got 35',
            fromOptions: { hex: `0x000301001101${zeros(16)}` },
        },
        {
            input: `0x0002${zeros(64)}`,
            message: 'legacy type 2 options are 67 to 98 bytes, got 66',
            fromOptions: { hex: `0x000301001101${zeros(16)}01003102${zeros(48)}` },
        },
        {
            input: `0x0002${zeros(64)}${'ab'.repeat(33)}`,
            message: 'legacy type 2 options are 67 to 98 bytes, got 99',
            fromOptions: { error: 'Invalid address' },
        },
    ],
    'a worker option header cut short': [
        {
            input: '0x000301',
            message: 'options truncated',
            fromOptions: { error: 'no bytes to decode at offset 3' },
        },
        {
            input: '0x00030100',
            message: 'options truncated',
            fromOptions: { error: 'no bytes to decode at offset 0' },
        },
    ],
    'an option running past the end of the options': [
        {
            input: '0x0003010005010000',
            message: 'option overruns options',
            fromOptions: { hex: '0x0003010003010000' },
        },
    ],
    'an executor option with no type': [
        {
            input: '0x0003010000',
            message: 'executor option has no type',
            fromOptions: { error: 'no bytes to decode at offset 0' },
        },
    ],
    'an executor option whose data is not a size its type allows': [
        {
            input: `0x000301000901${zeros(7)}01`,
            message: 'option type 1 has 8 data bytes',
            fromOptions: { hex: `0x000301000901${zeros(7)}01` },
        },
        {
            input: `0x000301001201${zeros(16)}01`,
            message: 'option type 1 has 17 data bytes',
            fromOptions: { hex: `0x000301001201${zeros(16)}01` },
        },
        {
            input: `0x000301002102${zeros(32)}`,
            message: 'option type 2 has 32 data bytes',
            fromOptions: { hex: `0x000301002102${zeros(32)}` },
        },
        {
            input: `0x000301001103${zeros(16)}`,
            message: 'option type 3 has 16 data bytes',
            fromOptions: { hex: `0x000301001103${zeros(16)}` },
        },
        {
            input: `0x000301001503${zeros(17)}64ffff`,
            message: 'option type 3 has 20 data bytes',
            fromOptions: { hex: `0x000301001503${zeros(17)}64ffff` },
        },
        {
            input: '0x000301000205ff',
            message: 'option type 5 has 1 data bytes',
            fromOptions: { hex: '0x000301000205ff' },
        },
        {
            input: `0x000301001605${zeros(21)}`,
            message: 'option type 5 has 21 data bytes',
            fromOptions: { hex: `0x000301001605${zeros(21)}` },
        },
        {
            input: '0x000301000101',
            message: 'option type 1 has 0 data bytes',
            fromOptions: { hex: '0x000301000101' },
        },
        {
            input: `0x000301002201${zeros(33)}`,
            message: 'option type 1 has 33 data bytes',
            fromOptions: { hex: `0x000301002201${zeros(33)}` },
        },
        {
            input: `0x000301003202${zeros(49)}`,
            message: 'option type 2 has 49 data bytes',
            fromOptions: { hex: `0x000301003202${zeros(49)}` },
        },
        {
            input: `0x000301002403${zeros(35)}`,
            message: 'option type 3 has 35 data bytes',
            fromOptions: { hex: `0x000301002403${zeros(35)}` },
        },
        {
            input: `0x000301001405${zeros(19)}`,
            message: 'option type 5 has 19 data bytes',
            fromOptions: { hex: `0x000301001405${zeros(19)}` },
        },
        {
            input: `0x000301001001${zeros(15)}`,
            message: 'option type 1 has 15 data bytes',
            fromOptions: { hex: `0x000301001001${zeros(15)}` },
        },
        {
            input: `0x000301002001${zeros(31)}`,
            message: 'option type 1 has 31 data bytes',
            fromOptions: { hex: `0x000301002001${zeros(31)}` },
        },
        {
            input: `0x000301003002${zeros(47)}`,
            message: 'option type 2 has 47 data bytes',
            fromOptions: { hex: `0x000301003002${zeros(47)}` },
        },
        {
            input: `0x000301004102${zeros(64)}`,
            message: 'option type 2 has 64 data bytes',
            fromOptions: { hex: `0x000301004102${zeros(64)}` },
        },
        {
            input: `0x000301001203${zeros(17)}`,
            message: 'option type 3 has 17 data bytes',
            fromOptions: { hex: `0x000301001203${zeros(17)}` },
        },
        {
            input: `0x000301001403${zeros(19)}`,
            message: 'option type 3 has 19 data bytes',
            fromOptions: { hex: `0x000301001403${zeros(19)}` },
        },
        {
            input: `0x000301002203${zeros(33)}`,
            message: 'option type 3 has 33 data bytes',
            fromOptions: { hex: `0x000301002203${zeros(33)}` },
        },
        {
            input: `0x000301002503${zeros(36)}`,
            message: 'option type 3 has 36 data bytes',
            fromOptions: { hex: `0x000301002503${zeros(36)}` },
        },
        {
            input: `0x000301002405${zeros(35)}`,
            message: 'option type 5 has 35 data bytes',
            fromOptions: { hex: `0x000301002405${zeros(35)}` },
        },
        {
            input: `0x000301002605${zeros(37)}`,
            message: 'option type 5 has 37 data bytes',
            fromOptions: { hex: `0x000301002605${zeros(37)}` },
        },
    ],
    'an executor option type the executor does not support': [
        {
            input: '0x000301000106',
            message: 'unsupported executor option type 6',
            fromOptions: { hex: '0x000301000106' },
        },
        {
            input: '0x000301000100',
            message: 'unsupported executor option type 0',
            fromOptions: { hex: '0x000301000100' },
        },
    ],
    'a worker id other than the executor or a DVN': [
        { input: '0x000300000100', message: 'invalid worker id 0', fromOptions: { hex: '0x0003' } },
        { input: '0x0003000000', message: 'invalid worker id 0', fromOptions: { hex: '0x0003' } },
        { input: '0x000303000100', message: 'invalid worker id 3', fromOptions: { hex: '0x0003' } },
        {
            input: `0x0003ff000100${lzReceiveOption}`,
            message: 'invalid worker id 255',
            fromOptions: { hex: `0x0003${lzReceiveOption}` },
        },
    ],
    'a DVN option shorter than its index and type': [
        {
            input: '0x0003020000',
            message: 'dvn option has 0 bytes',
            fromOptions: { error: 'no bytes to decode at offset 0' },
        },
        {
            input: '0x000302000101',
            message: 'dvn option has 1 bytes',
            fromOptions: { error: 'no bytes to decode at offset 1' },
        },
        {
            input: `0x0003020000${lzReceiveOption}`,
            message: 'dvn option has 0 bytes',
            fromOptions: { error: 'no bytes to decode at offset 0' },
        },
    ],
    'what the codec itself cannot decode, as an OptionsDecodeError': [
        {
            input: `0x0001${'ff'.repeat(32)}`,
            message: `${(1n << 256n) - 1n} is greater than MAX_UINT_128`,
            fromOptions: { error: `${(1n << 256n) - 1n} is greater than MAX_UINT_128` },
        },
    ],
};

describe('Options.fromOptionsStrict', () => {
    it('decodes valid options exactly as fromOptions does', () => {
        for (const input of [
            everyOption,
            legacyType1,
            legacyType2,
            '0x0003',
            '0x000302000201010200020301',
        ]) {
            const strict = Options.fromOptionsStrict(input);
            const loose = Options.fromOptions(input);
            expect(decodeAll(strict), input).toEqual(decodeAll(loose));
            expect(strict.toHex(), input).toBe(loose.toHex());
        }
    });

    it('accepts legacy options of every length the ULN accepts', () => {
        for (const input of [
            `0x0001${zeros(31)}01`,
            `0x0002${zeros(31)}01${zeros(31)}02ab`,
            `0x0002${zeros(31)}01${zeros(31)}02${'ab'.repeat(32)}`,
        ]) {
            const strict = Options.fromOptionsStrict(input);
            const loose = Options.fromOptions(input);
            expect(decodeAll(strict), input).toEqual(decodeAll(loose));
            expect(strict.toHex(), input).toBe(loose.toHex());
        }
    });

    it('accepts upper case and unprefixed hex as the same bytes', () => {
        const lower = '0x0003010011010000000000000000000000000007a120';
        for (const input of [lower.toUpperCase(), lower.slice(2), lower.slice(2).toUpperCase()]) {
            expect(Options.fromOptionsStrict(input).toHex(), input).toBe(lower);
        }
    });

    it('accepts every data size the executor accepts for lzReceive, native drop, compose and lzRead', () => {
        const options = Options.newOptions()
            .addExecutorLzReceiveOption(1)
            .addExecutorLzReceiveOption(1, 2)
            .addExecutorNativeDropOption(3, evmAddress)
            .addExecutorComposeOption(0, 4)
            .addExecutorComposeOption(1, 5, 6)
            .addExecutorLzReadOption(7, 8)
            .addExecutorLzReadOption(9, 10, 11)
            .toHex();
        expect(Options.fromOptionsStrict(options).toHex()).toBe(options);
    });

    it('leaves ordered option data and DVN option contents unchecked, as fromOptions does', () => {
        for (const input of ['0x00030100020401', '0x000302000201010200020301']) {
            expect(Options.fromOptionsStrict(input).toHex(), input).toBe(
                Options.fromOptions(input).toHex(),
            );
        }
    });

    for (const [rule, cases] of Object.entries(rejections)) {
        it(`rejects ${rule}`, () => {
            for (const { input, message } of cases) {
                const error = strictError(input);
                expect(error, input).toBeInstanceOf(OptionsDecodeError);
                expect((error as Error).message, input).toBe(message);
            }
        });
    }

    it('leaves fromOptions as it was for every input the strict decoder rejects', () => {
        for (const { input, fromOptions } of Object.values(rejections).flat()) {
            if ('hex' in fromOptions) {
                expect(Options.fromOptions(input).toHex(), input).toBe(fromOptions.hex);
                continue;
            }
            let thrown: unknown;
            try {
                Options.fromOptions(input);
            } catch (error) {
                thrown = error;
            }
            expect(thrown, input).toBeInstanceOf(Error);
            expect(thrown, input).not.toBeInstanceOf(OptionsDecodeError);
            expect((thrown as Error).message, input).toBe(fromOptions.error);
        }
    });
});
