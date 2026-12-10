import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { copyTronContractArtifacts } from '../src/copyTronContractArtifacts';
import {
    createBuildInfo,
    packageName,
    readCopiedBuildInfo,
    resolvePathIn,
    writeArtifact,
    writeBuildInfo,
} from './helpers';

const flattenedSource = 'contract Counter {}\n';

let directory: string;

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'artifacts-copier-'));
});

afterEach(() => rm(directory, { recursive: true, force: true }));

const writeFlattenedSource = async (packageDirectory: string) => {
    const path = join(
        packageDirectory,
        'artifacts-flattened-contracts',
        'contracts',
        'Counter.flattened.sol',
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, flattenedSource);
};

describe('Tron artifact copy', () => {
    it('copies the build info that the debug file names', async () => {
        const packageDirectory = join(directory, 'contracts');
        const sdkDirectory = join(directory, 'sdk');
        const buildInfo = createBuildInfo({
            solcLongVersion: '0.8.24+commit.7d902c66.Emscripten.clang',
            runs: 400,
        });
        await writeBuildInfo({
            packageDirectory,
            artifactsDirName: 'artifacts-tron',
            id: '0000',
            buildInfo: createBuildInfo({
                solcLongVersion: '0.8.23+commit.8ed33446.Emscripten.clang',
                runs: 750,
            }),
        });
        await writeBuildInfo({
            packageDirectory,
            artifactsDirName: 'artifacts-tron',
            id: 'ffff',
            buildInfo,
        });
        await writeArtifact({
            packageDirectory,
            artifactsDirName: 'artifacts-tron',
            buildInfoId: 'ffff',
        });
        await writeFlattenedSource(packageDirectory);

        await copyTronContractArtifacts(
            resolvePathIn(packageDirectory),
            sdkDirectory,
            packageName,
            'Counter',
        );

        expect(JSON.parse(await readCopiedBuildInfo(sdkDirectory, 'artifacts-tron'))).toEqual({
            contractSourcePath: 'contracts/Counter.sol',
            solcLongVersion: '0.8.24+commit.7d902c66.Emscripten.clang',
            input: buildInfo.input,
        });
    });

    it('encodes the flattened source in the SDK directory', async () => {
        const packageDirectory = join(directory, 'contracts');
        const sdkDirectory = join(directory, 'sdk');
        await writeArtifact({
            packageDirectory,
            artifactsDirName: 'artifacts-tron',
            buildInfoId: 'ffff',
        });
        await writeFlattenedSource(packageDirectory);

        await copyTronContractArtifacts(
            resolvePathIn(packageDirectory),
            sdkDirectory,
            packageName,
            'Counter',
        );

        expect(
            JSON.parse(
                await readFile(
                    join(
                        sdkDirectory,
                        'artifacts-tron',
                        'layerzerolabs-counter-evm-contracts',
                        'Counter',
                        'Counter.flattened.sol.json',
                    ),
                    'utf-8',
                ),
            ),
        ).toEqual({ flattenedSolSourceBase64: Buffer.from(flattenedSource).toString('base64') });
    });
});
