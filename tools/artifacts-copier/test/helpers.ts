import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

export const packageName = '@layerzerolabs/counter-evm-contracts';

export const resolvePathIn = (packageDirectory: string) => (relativePathWithinPackage: string) =>
    join(packageDirectory, relative(packageName, relativePathWithinPackage));

export const writeJsonFile = async (path: string, value: unknown) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(value));
};

export const createBuildInfo = ({
    sourceName = 'contracts/Counter.sol',
    solcLongVersion,
    runs,
    contract = { abi: [], metadata: '{}' },
}: {
    sourceName?: string;
    solcLongVersion: string;
    runs: number;
    contract?: unknown;
}) => ({
    _format: 'hh-sol-build-info-1',
    solcLongVersion,
    input: {
        language: 'Solidity',
        sources: { [sourceName]: { content: 'contract Counter {}' } },
        settings: { optimizer: { enabled: true, runs } },
    },
    output: { contracts: { [sourceName]: { Counter: contract } } },
});

export const writeBuildInfo = ({
    packageDirectory,
    artifactsDirName = 'artifacts',
    id,
    buildInfo,
}: {
    packageDirectory: string;
    artifactsDirName?: string;
    id: string;
    buildInfo: unknown;
}) =>
    writeJsonFile(join(packageDirectory, artifactsDirName, 'build-info', `${id}.json`), buildInfo);

export const writeArtifact = async ({
    packageDirectory,
    artifactsDirName = 'artifacts',
    sourceName = 'contracts/Counter.sol',
    buildInfoId,
}: {
    packageDirectory: string;
    artifactsDirName?: string;
    sourceName?: string;
    buildInfoId: string;
}) => {
    const contractDirectory = join(packageDirectory, artifactsDirName, sourceName);

    await writeJsonFile(join(contractDirectory, 'Counter.json'), {
        _format: 'hh-sol-artifact-1',
        contractName: 'Counter',
        sourceName,
        abi: [],
        bytecode: '0x',
        deployedBytecode: '0x',
        linkReferences: {},
        deployedLinkReferences: {},
    });
    await writeJsonFile(join(contractDirectory, 'Counter.dbg.json'), {
        _format: 'hh-sol-dbg-1',
        buildInfo: relative(
            contractDirectory,
            join(packageDirectory, artifactsDirName, 'build-info', `${buildInfoId}.json`),
        ),
    });
};

export const readCopiedBuildInfo = (sdkDirectory: string, artifactsDirName = 'artifacts') =>
    readFile(
        join(
            sdkDirectory,
            artifactsDirName,
            'layerzerolabs-counter-evm-contracts',
            'Counter',
            'buildInfo.json',
        ),
        'utf-8',
    );
