// Builds and tests a Sui contracts workspace: a single npm package whose sources
// are many co-located Move packages that reference each other via relative paths
// (mirrors the upstream layerzero-v2 Sui layout and the Solana single-package model).

import { glob } from 'node:fs/promises';
import path from 'node:path';

import { suiBuild } from './suiBuild';
import { suiTestPackage } from './suiTest';

const EXCLUDED_DIRS = ['build', 'dependencies', 'node_modules'];

export const findMovePackages = async (root: string): Promise<string[]> => {
    const packages: string[] = [];
    for await (const moveToml of glob(path.join(root, '**', 'Move.toml'))) {
        const relative = path.relative(root, moveToml);
        if (relative.split(path.sep).some((segment) => EXCLUDED_DIRS.includes(segment))) {
            continue;
        }
        packages.push(path.dirname(moveToml));
    }
    return packages.sort();
};

export const suiBuildWorkspace = async (
    root: string,
    { dumpBytecode = true, suiVersion }: { dumpBytecode?: boolean; suiVersion?: string } = {},
): Promise<void> => {
    const packages = await findMovePackages(root);
    console.log(`Building ${packages.length} Move packages in ${root}`);
    for (const packageDir of packages) {
        await suiBuild(packageDir, dumpBytecode, suiVersion);
    }
};

export const suiTestWorkspace = async (root: string): Promise<void> => {
    const packages = await findMovePackages(root);
    console.log(`Testing ${packages.length} Move packages in ${root}`);
    for (const packageDir of packages) {
        await suiTestPackage(packageDir);
    }
};

export const suiWorkspaceCommand = async (
    root: string,
    options?: { suiVersion?: string },
): Promise<void> => {
    switch (process.argv[2]) {
        case 'build': {
            const dumpBytecode = !process.argv.slice(3).includes('--no-dump-bytecode');
            await suiBuildWorkspace(root, { dumpBytecode, suiVersion: options?.suiVersion });
            break;
        }
        case 'test':
            await suiTestWorkspace(root);
            break;
        default:
            throw new Error(`Unknown workspace command: ${process.argv[2]}`);
    }
};
