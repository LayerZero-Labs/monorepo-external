import * as fs from 'node:fs';
import { dirname, join, resolve } from 'path';
import { z } from 'zod';

import type { HardhatArtifactsDirName } from './types';

export const pkgToFolderName = (fullPkgName: string): string => {
    return fullPkgName.replace(/^@/, '').replace(/\//g, '-');
};

export const ensureDirExists = async (dir: string) => {
    await fs.promises.mkdir(dir, { recursive: true });
};

export const ensureFileExists = async (filePath: string) => {
    if (await fileExists(filePath)) {
        return;
    }
    await ensureDirExists(dirname(filePath));
    await fs.promises.writeFile(filePath, '', 'utf-8');
};

const resolvePkgRoot = (
    resolvePath: (relativePathWithinPackage: string) => string,
    pkg: string,
): string => {
    // Use package.json as a stable anchor to the package root
    const pkgJsonPath = resolvePath(`${pkg}/package.json`);
    return dirname(pkgJsonPath);
};

export const copyHardhatCompilationArtifact = async ({
    resolvePath,
    rootPath,
    fromPkg,
    relativeArtifactPath,
    destRelativePath,
}: {
    resolvePath: (relativePathWithinPackage: string) => string;
    rootPath: string;
    fromPkg: string;
    relativeArtifactPath: string;
    destRelativePath: string;
}) => {
    const srcRoot = resolvePkgRoot(resolvePath, fromPkg);
    const src = join(srcRoot, relativeArtifactPath);
    const dest = join(rootPath, destRelativePath);
    await ensureDirExists(dirname(dest));
    await fs.promises.copyFile(src, dest);
    console.log(`Copied hardhat compilation artifact -> ${src} -> ${dest}`);
};

export const dirExists = async (path: string): Promise<boolean> => {
    try {
        const s = await fs.promises.stat(path);
        return s.isDirectory();
    } catch {
        return false;
    }
};

export const fileExists = async (filePath: string): Promise<boolean> => {
    try {
        await fs.promises.access(filePath);
        return true;
    } catch {
        return false;
    }
};

export const makeReExportFile = async (
    folderName: string,
    names: string[],
    fileName: string = 'index.ts',
) => {
    const mapped = names
        .map(function (name) {
            return `export * from './${name}'`;
        })
        .sort();

    mapped.push('');

    await fs.promises.writeFile(resolve(folderName, fileName), mapped.join('\n'), 'utf-8');
};

const hardhatArtifactSchema = z.object({ sourceName: z.string() });

const hardhatDebugFileSchema = z.object({ buildInfo: z.string() });

const hardhatBuildInfoSchema = z.object({
    solcLongVersion: z.string(),
    input: z.record(z.string(), z.unknown()),
    output: z.object({
        contracts: z.record(z.string(), z.record(z.string(), z.unknown())),
    }),
});

const solcContractSchema = z.object({ metadata: z.string() }).transform(() => ({}));

const zkSolcContractSchema = z.union([
    z
        .object({ metadata: z.object({ solc_version: z.string(), zk_version: z.string() }) })
        .transform(({ metadata }) => ({
            solcVersion: metadata.solc_version,
            zksolcVersion: metadata.zk_version,
        })),
    z
        .object({ metadata: z.string(), evm: z.object({ bytecode: z.null().optional() }) })
        .transform(() => ({})),
]);

const hardhatContractSchemas = {
    artifacts: solcContractSchema,
    'artifacts-tron': solcContractSchema,
    'artifacts-zk': zkSolcContractSchema,
} satisfies Record<HardhatArtifactsDirName, z.ZodType>;

const readJsonFile = async <T>(
    path: string,
    schema: z.ZodType<T>,
    description: string = path,
): Promise<T> => {
    try {
        return schema.parse(JSON.parse(await fs.promises.readFile(path, 'utf-8')));
    } catch (error) {
        throw new Error(`Failed to read ${description}`, { cause: error });
    }
};

const loadHardhatBuildInfo = async ({
    resolvePath,
    pkgName,
    contractName,
    relativeArtifactDir,
    artifactsDirName,
}: {
    resolvePath: (relativePathWithinPackage: string) => string;
    pkgName: string;
    contractName: string;
    relativeArtifactDir: string;
    artifactsDirName: HardhatArtifactsDirName;
}) => {
    const pkgRoot = resolvePkgRoot(resolvePath, pkgName);
    if (!(await dirExists(join(pkgRoot, artifactsDirName, 'build-info')))) return undefined;

    const artifactDir = join(pkgRoot, relativeArtifactDir);
    const { sourceName } = await readJsonFile(
        join(artifactDir, `${contractName}.json`),
        hardhatArtifactSchema,
    );
    const debugFilePath = join(artifactDir, `${contractName}.dbg.json`);
    const buildInfoPath = resolve(
        artifactDir,
        (await readJsonFile(debugFilePath, hardhatDebugFileSchema)).buildInfo,
    );
    const { solcLongVersion, input, output } = await readJsonFile(
        buildInfoPath,
        hardhatBuildInfoSchema,
        `the build info ${buildInfoPath} of ${contractName} (${sourceName}) that ${debugFilePath} names`,
    );
    const contract = output.contracts[sourceName]?.[contractName];
    if (!contract) {
        throw new Error(`No ${contractName} of ${sourceName} in the build info ${buildInfoPath}`);
    }
    const compilerVersions = hardhatContractSchemas[artifactsDirName].safeParse(contract);
    if (!compilerVersions.success) {
        throw new Error(
            `Invalid compiler output of ${contractName} (${sourceName}) in the build info ${buildInfoPath}`,
            { cause: compilerVersions.error },
        );
    }
    console.log(`Found build info for ${contractName} in ${buildInfoPath}`);

    return {
        contractSourcePath: sourceName,
        solcLongVersion,
        input,
        ...compilerVersions.data,
    };
};

export const copyBuildInfo = async ({
    resolvePath,
    rootPath,
    artifactsDirName,
    pkgName,
    contractName,
    relativeArtifactDir,
}: {
    resolvePath: (relativePathWithinPackage: string) => string;
    rootPath: string;
    artifactsDirName: HardhatArtifactsDirName;
    pkgName: string;
    contractName: string;
    relativeArtifactDir: string;
}) => {
    const buildInfo = await loadHardhatBuildInfo({
        resolvePath,
        pkgName,
        contractName,
        relativeArtifactDir,
        artifactsDirName,
    });
    if (!buildInfo) return;

    const pkgFolderName = pkgToFolderName(pkgName);
    const dest = join(rootPath, artifactsDirName, pkgFolderName, contractName, 'buildInfo.json');
    await ensureDirExists(dirname(dest));

    await fs.promises.writeFile(dest, JSON.stringify(buildInfo, null, 2));
    console.log(`Saved build info -> ${dest}`);
};
