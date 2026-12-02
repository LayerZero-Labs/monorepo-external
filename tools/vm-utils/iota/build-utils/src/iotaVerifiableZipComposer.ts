import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import toml from 'toml';

import {
    zipDirectoryToBase64,
    type ZipEntryInfo,
    ZipEntryType,
} from '@layerzerolabs/deterministic-zip';

import { pathExists } from './utils/files';

// 'tests' is intentionally absent: Move test code is not part of published bytecode.
const entriesToKeep = ['sources', 'Move.toml', 'Move.lock', 'dependencies'];

// Move manifest basenames, lowercased for case-insensitive matching.
const MOVE_MANIFEST_FILES = ['move.toml', 'move.lock'];

// Default-deny allow-list: only Move sources (*.move) and manifests reach the
// zip, keeping sensitive files (.env, keys) out. Directories always pass so the
// walker can recurse. Matching is case-insensitive; relPath is POSIX, so parse
// with path.posix.
const moveSourcePredicate = ({ relPath, type }: ZipEntryInfo): boolean => {
    if (type === ZipEntryType.Directory) return true;
    const { base, ext } = path.posix.parse(relPath);
    return ext.toLowerCase() === '.move' || MOVE_MANIFEST_FILES.includes(base.toLowerCase());
};

const rmRf = async (path: string) => {
    await fs.rm(path, { recursive: true, force: true });
};

/**
 * The function remove env information from the Move.lock file
 * If the env info contains the published address and the address does not match the actual published address
 * the explorer verification api produces bytecode with the old address and fails verification
 */
const cleanUpLockFile = async (folder: string) => {
    const lockFile = path.join(folder, 'Move.lock');
    if (!(await pathExists(lockFile))) {
        return;
    }
    const lockFileContent = await fs.readFile(lockFile, 'utf-8');
    const parsedLockFile = toml.parse(lockFileContent);
    const lockFileLines = lockFileContent.split('\n');

    const excludedLines: string[][] = [];
    Object.entries((parsedLockFile.env || {}) as Record<string, Record<string, string>>).forEach(
        ([env, envValues]) => {
            excludedLines.push(['env', env]);
            excludedLines.push(...Object.entries(envValues));
        },
    );
    const updatedLockFileLines = lockFileLines.filter((line) => {
        const isExcluded = excludedLines.some((excludedLine) =>
            excludedLine.every((excludedLinePart) => line.includes(excludedLinePart)),
        );
        return !isExcluded;
    });
    await fs.writeFile(lockFile, updatedLockFileLines.join('\n'), 'utf-8');
};

export const prepareSourceZipFile = async (
    sourceFolder: string,
    outputFileJson: string,
): Promise<void> => {
    const tmpFilePath = path.join(tmpdir(), randomUUID());
    const tmpFilePathSrc = path.join(tmpFilePath, 'src');
    try {
        await fs.mkdir(tmpFilePathSrc, { recursive: true });
        //Copy the source code folder to the temporary directory

        await Promise.all(
            entriesToKeep.map(async (entry) => {
                if (await pathExists(path.join(sourceFolder, entry))) {
                    await fs.cp(path.join(sourceFolder, entry), path.join(tmpFilePathSrc, entry), {
                        recursive: true,
                    });
                }
            }),
        );

        await cleanUpLockFile(tmpFilePathSrc);

        const sourceCodeZipBase64 = await zipDirectoryToBase64(tmpFilePathSrc, {
            pathInclusionPredicate: moveSourcePredicate,
        });
        await fs.mkdir(path.dirname(outputFileJson), { recursive: true });
        await fs.writeFile(
            outputFileJson,
            JSON.stringify({
                sourceCodeZipBase64,
            }),
        );
    } finally {
        // Remove the source code, but keep the zip file
        await rmRf(tmpFilePath);
    }
};
