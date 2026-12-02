import { execFile } from 'node:child_process';
import { glob } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { iotaBuild } from '@layerzerolabs/build-utils-iota';

const IOTA_VERSION = '1.9.2';
const EXCLUDED_DIRS = ['build', 'dependencies', 'node_modules'];

const findMovePackages = async (root: string): Promise<string[]> => {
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

const main = async (): Promise<void> => {
    const command = process.argv[2];
    const packages = await findMovePackages(__dirname);
    console.log(`${command} ${packages.length} Move packages in ${__dirname}`);
    for (const packageDir of packages) {
        switch (command) {
            case 'build':
                await iotaBuild(packageDir, true, IOTA_VERSION);
                break;
            case 'test': {
                console.log(`Testing ${packageDir}`);
                const { stdout, stderr } = await promisify(execFile)(
                    'lz-tool',
                    ['--iota-version', IOTA_VERSION, 'extra', 'iota', 'test'],
                    { cwd: packageDir, encoding: 'utf-8', maxBuffer: 100_000_000 },
                );
                console.log(stdout);
                console.error(stderr);
                break;
            }
            default:
                throw new Error(`Unknown command: ${command}`);
        }
    }
};

void main();
