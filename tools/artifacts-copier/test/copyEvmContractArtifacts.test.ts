import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
    copyEvmContractArtifacts,
    copyZkSyncContractArtifacts,
} from '../src/copyEvmContractArtifacts';
import {
    createBuildInfo,
    packageName,
    readCopiedBuildInfo,
    resolvePathIn,
    writeArtifact,
    writeBuildInfo,
} from './helpers';

let directory: string;

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'artifacts-copier-'));
});

afterEach(() => rm(directory, { recursive: true, force: true }));

describe('build info copy', () => {
    it('copies the build info that the debug file names', async () => {
        const packageDirectory = join(directory, 'contracts');
        const sdkDirectory = join(directory, 'sdk');
        const buildInfo = createBuildInfo({ solcLongVersion: '0.8.26+commit.8a97fa7a', runs: 400 });
        await writeBuildInfo({
            packageDirectory,
            id: '0000',
            buildInfo: createBuildInfo({ solcLongVersion: '0.8.22+commit.4fc1097e', runs: 750 }),
        });
        await writeBuildInfo({ packageDirectory, id: 'ffff', buildInfo });
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });

        await copyEvmContractArtifacts(
            resolvePathIn(packageDirectory),
            sdkDirectory,
            packageName,
            'Counter',
        );

        expect(JSON.parse(await readCopiedBuildInfo(sdkDirectory))).toEqual({
            contractSourcePath: 'contracts/Counter.sol',
            solcLongVersion: '0.8.26+commit.8a97fa7a',
            input: buildInfo.input,
        });
    });

    it('copies the source of a contract outside the contracts directory rather than of its import shim', async () => {
        const packageDirectory = join(directory, 'contracts');
        const sdkDirectory = join(directory, 'sdk');
        const sourceName = 'hardhat-deploy/solc_0.8/proxy/Counter.sol';
        const shimSourceName = 'contracts/Counter.sol';
        const buildInfo = createBuildInfo({
            sourceName,
            solcLongVersion: '0.8.26+commit.8a97fa7a',
            runs: 400,
        });
        const shimmedBuildInfo = {
            ...buildInfo,
            input: {
                ...buildInfo.input,
                sources: {
                    [shimSourceName]: { content: `import { Counter } from "${sourceName}";` },
                    ...buildInfo.input.sources,
                },
            },
            output: { contracts: { [shimSourceName]: {}, ...buildInfo.output.contracts } },
        };
        await writeBuildInfo({ packageDirectory, id: 'ffff', buildInfo: shimmedBuildInfo });
        await writeArtifact({ packageDirectory, sourceName, buildInfoId: 'ffff' });

        await copyEvmContractArtifacts(
            resolvePathIn(packageDirectory),
            sdkDirectory,
            packageName,
            'Counter',
            'hardhat-deploy/solc_0.8/proxy',
        );

        expect(JSON.parse(await readCopiedBuildInfo(sdkDirectory))).toEqual({
            contractSourcePath: sourceName,
            solcLongVersion: '0.8.26+commit.8a97fa7a',
            input: shimmedBuildInfo.input,
        });
    });

    it('copies zkSync compiler versions from the build info that the debug file names', async () => {
        const packageDirectory = join(directory, 'contracts');
        const sdkDirectory = join(directory, 'sdk');
        const buildInfo = createBuildInfo({
            solcLongVersion: 'zkVM-0.8.26-1.0.2',
            runs: 400,
            contract: {
                abi: [],
                metadata: { solc_version: '0.8.26', zk_version: '1.5.15' },
                evm: { bytecode: { object: '0000' } },
            },
        });
        await writeBuildInfo({
            packageDirectory,
            artifactsDirName: 'artifacts-zk',
            id: '0000',
            buildInfo: createBuildInfo({
                solcLongVersion: 'zkVM-0.8.24-1.0.1',
                runs: 400,
                contract: {
                    abi: [],
                    metadata: { solc_version: '0.8.24', zk_version: '1.5.7' },
                    evm: { bytecode: { object: '0000' } },
                },
            }),
        });
        await writeBuildInfo({
            packageDirectory,
            artifactsDirName: 'artifacts-zk',
            id: 'ffff',
            buildInfo,
        });
        await writeArtifact({
            packageDirectory,
            artifactsDirName: 'artifacts-zk',
            buildInfoId: 'ffff',
        });

        await copyZkSyncContractArtifacts(
            resolvePathIn(packageDirectory),
            sdkDirectory,
            packageName,
            'Counter',
        );

        expect(JSON.parse(await readCopiedBuildInfo(sdkDirectory, 'artifacts-zk'))).toEqual({
            contractSourcePath: 'contracts/Counter.sol',
            solcLongVersion: 'zkVM-0.8.26-1.0.2',
            input: buildInfo.input,
            solcVersion: '0.8.26',
            zksolcVersion: '1.5.15',
        });
    });

    it.each([
        ['1.3', { bytecode: null }],
        ['1.5', {}],
    ])(
        'copies the build info of an abstract zkSync contract from zksolc %s without compiler versions',
        async (_zkSolcVersion, evm) => {
            const packageDirectory = join(directory, 'contracts');
            const sdkDirectory = join(directory, 'sdk');
            const buildInfo = createBuildInfo({
                solcLongVersion: 'zkVM-0.8.26-1.0.2',
                runs: 400,
                contract: { abi: [], metadata: '{}', evm },
            });
            await writeBuildInfo({
                packageDirectory,
                artifactsDirName: 'artifacts-zk',
                id: 'ffff',
                buildInfo,
            });
            await writeArtifact({
                packageDirectory,
                artifactsDirName: 'artifacts-zk',
                buildInfoId: 'ffff',
            });

            await copyZkSyncContractArtifacts(
                resolvePathIn(packageDirectory),
                sdkDirectory,
                packageName,
                'Counter',
            );

            expect(JSON.parse(await readCopiedBuildInfo(sdkDirectory, 'artifacts-zk'))).toEqual({
                contractSourcePath: 'contracts/Counter.sol',
                solcLongVersion: 'zkVM-0.8.26-1.0.2',
                input: buildInfo.input,
            });
        },
    );

    it('copies the same build info from packages at different paths', async () => {
        const copy = async (packageDirectory: string, sdkDirectory: string) => {
            await writeBuildInfo({
                packageDirectory,
                id: 'ffff',
                buildInfo: createBuildInfo({
                    solcLongVersion: '0.8.26+commit.8a97fa7a',
                    runs: 400,
                }),
            });
            await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });
            await copyEvmContractArtifacts(
                resolvePathIn(packageDirectory),
                sdkDirectory,
                packageName,
                'Counter',
            );

            return readCopiedBuildInfo(sdkDirectory);
        };

        const buildInfo = await copy(
            join(directory, 'a', 'contracts'),
            join(directory, 'a', 'sdk'),
        );

        expect(
            await copy(join(directory, 'b', 'c', 'contracts'), join(directory, 'b', 'c', 'sdk')),
        ).toBe(buildInfo);
        expect(buildInfo).not.toContain(directory);
    });

    it('skips the build info of a package without build info', async () => {
        const packageDirectory = join(directory, 'contracts');
        const sdkDirectory = join(directory, 'sdk');
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });

        await copyEvmContractArtifacts(
            resolvePathIn(packageDirectory),
            sdkDirectory,
            packageName,
            'Counter',
        );

        expect(
            await readdir(
                join(sdkDirectory, 'artifacts', 'layerzerolabs-counter-evm-contracts', 'Counter'),
            ),
        ).toEqual(['abiBytecode.json']);
    });

    it('fails without a debug file', async () => {
        const packageDirectory = join(directory, 'contracts');
        const debugFilePath = join(
            packageDirectory,
            'artifacts',
            'contracts',
            'Counter.sol',
            'Counter.dbg.json',
        );
        await writeBuildInfo({
            packageDirectory,
            id: 'ffff',
            buildInfo: createBuildInfo({ solcLongVersion: '0.8.26+commit.8a97fa7a', runs: 400 }),
        });
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });
        await rm(debugFilePath);

        await expect(
            copyEvmContractArtifacts(
                resolvePathIn(packageDirectory),
                join(directory, 'sdk'),
                packageName,
                'Counter',
            ),
        ).rejects.toThrow(`Failed to read ${debugFilePath}`);
    });

    it('fails when the debug file names a missing build info', async () => {
        const packageDirectory = join(directory, 'contracts');
        await writeBuildInfo({
            packageDirectory,
            id: '0000',
            buildInfo: createBuildInfo({ solcLongVersion: '0.8.26+commit.8a97fa7a', runs: 400 }),
        });
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });

        await expect(
            copyEvmContractArtifacts(
                resolvePathIn(packageDirectory),
                join(directory, 'sdk'),
                packageName,
                'Counter',
            ),
        ).rejects.toThrow(
            `Failed to read the build info ${join(packageDirectory, 'artifacts', 'build-info', 'ffff.json')} of Counter (contracts/Counter.sol) that ${join(packageDirectory, 'artifacts', 'contracts', 'Counter.sol', 'Counter.dbg.json')} names`,
        );
    });

    it('fails when the build info lacks the compiler input', async () => {
        const packageDirectory = join(directory, 'contracts');
        await writeBuildInfo({
            packageDirectory,
            id: 'ffff',
            buildInfo: {
                ...createBuildInfo({ solcLongVersion: '0.8.26+commit.8a97fa7a', runs: 400 }),
                input: undefined,
            },
        });
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });

        await expect(
            copyEvmContractArtifacts(
                resolvePathIn(packageDirectory),
                join(directory, 'sdk'),
                packageName,
                'Counter',
            ),
        ).rejects.toThrow(
            `Failed to read the build info ${join(packageDirectory, 'artifacts', 'build-info', 'ffff.json')} of Counter (contracts/Counter.sol)`,
        );
    });

    it('fails when the build info lacks the contract', async () => {
        const packageDirectory = join(directory, 'contracts');
        await writeBuildInfo({
            packageDirectory,
            id: 'ffff',
            buildInfo: {
                ...createBuildInfo({ solcLongVersion: '0.8.26+commit.8a97fa7a', runs: 400 }),
                output: { contracts: {} },
            },
        });
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });

        await expect(
            copyEvmContractArtifacts(
                resolvePathIn(packageDirectory),
                join(directory, 'sdk'),
                packageName,
                'Counter',
            ),
        ).rejects.toThrow('No Counter of contracts/Counter.sol in the build info');
    });

    it('fails when the solc metadata is not a string', async () => {
        const packageDirectory = join(directory, 'contracts');
        await writeBuildInfo({
            packageDirectory,
            id: 'ffff',
            buildInfo: createBuildInfo({
                solcLongVersion: '0.8.26+commit.8a97fa7a',
                runs: 400,
                contract: { abi: [], metadata: { solc_version: '0.8.26', zk_version: '1.5.15' } },
            }),
        });
        await writeArtifact({ packageDirectory, buildInfoId: 'ffff' });

        await expect(
            copyEvmContractArtifacts(
                resolvePathIn(packageDirectory),
                join(directory, 'sdk'),
                packageName,
                'Counter',
            ),
        ).rejects.toThrow(
            'Invalid compiler output of Counter (contracts/Counter.sol) in the build info',
        );
    });

    it.each([
        [
            'the zkSync metadata lacks a compiler version',
            {
                abi: [],
                metadata: { solc_version: '0.8.26' },
                evm: { bytecode: { object: '0000' } },
            },
        ],
        [
            'a zkSync contract with bytecode has solc metadata',
            { abi: [], metadata: '{}', evm: { bytecode: { object: '0000' } } },
        ],
    ])('fails when %s', async (_description, contract) => {
        const packageDirectory = join(directory, 'contracts');
        await writeBuildInfo({
            packageDirectory,
            artifactsDirName: 'artifacts-zk',
            id: 'ffff',
            buildInfo: createBuildInfo({
                solcLongVersion: 'zkVM-0.8.26-1.0.2',
                runs: 400,
                contract,
            }),
        });
        await writeArtifact({
            packageDirectory,
            artifactsDirName: 'artifacts-zk',
            buildInfoId: 'ffff',
        });

        await expect(
            copyZkSyncContractArtifacts(
                resolvePathIn(packageDirectory),
                join(directory, 'sdk'),
                packageName,
                'Counter',
            ),
        ).rejects.toThrow(
            'Invalid compiler output of Counter (contracts/Counter.sol) in the build info',
        );
    });
});
