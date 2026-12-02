/****
 * Usage:
 *    iotaBuild(pathToContractFolder) - to compile a specific contract
 *
 * Note: This script uses lz-tool with Docker for consistent IOTA builds across environments.
 * The shared volume cache ensures that multiple Docker containers can reuse downloaded packages.
 */

import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import toml from 'toml';

interface IotaBuildOutput {
    modules: string[];
    dependencies: string[];
    digest: number[];
}

const BUILD_ARTIFACT_FILE_NAME = 'build.json';

export const parseModule = async (moveFile: string): Promise<string> => {
    const rawData = await fs.readFile(moveFile, 'utf-8');
    const moveContent = toml.parse(rawData);
    const moduleName = moveContent.package.name;
    if (!moduleName) {
        throw new Error(`Could not find module name in ${moveFile}`);
    }
    return moduleName;
};

async function compile(
    moduleWorkDir: string,
    dumpBytecode: boolean,
    iotaVersion?: string,
): Promise<void> {
    console.log(`Building ${moduleWorkDir}`);
    let base64artifact: IotaBuildOutput | undefined;

    try {
        const { stdout, stderr } = await promisify(execFile)(
            'lz-tool',
            [
                ...(iotaVersion ? ['--iota-version', iotaVersion] : []),
                'extra',
                'iota',
                'build',
                ...(dumpBytecode ? ['--dump-bytecode-as-base64'] : []),
            ],
            { encoding: 'utf-8', cwd: moduleWorkDir, maxBuffer: 10000000 },
        );

        console.log(stdout);
        console.error(stderr);

        base64artifact = parseBuildArtifacts(stdout, stderr);
    } catch (error: unknown) {
        console.error(`Failed to build ${moduleWorkDir}`, error);
        process.exit(1);
    }

    if (!base64artifact) {
        console.warn(`No base64artifact found in IOTA build stdout for ${moduleWorkDir}`);
        return;
    }

    const buildArtifactsPath = path.join(
        moduleWorkDir,
        'build',
        await parseModule(path.join(moduleWorkDir, 'Move.toml')),
        BUILD_ARTIFACT_FILE_NAME,
    );
    console.log(`Writing build artifact to ${buildArtifactsPath}`);
    await fs.mkdir(path.dirname(buildArtifactsPath), { recursive: true });
    await fs.writeFile(buildArtifactsPath, JSON.stringify(base64artifact, null, 2), 'utf-8');
}

export function parseBuildArtifacts(stdout: string, stderr: string): IotaBuildOutput | undefined {
    // IOTA build output is a JSON that is written to stdout and/or stderr.
    // Match only JSON objects containing a "modules": [ ... ] key to avoid unrelated JSON
    const candidates =
        stdout.match(/\{(?=[^{}]*"modules"\s*:\s*\[)[\s\S]*?\}/g) ||
        stderr?.match(/\{(?=[^{}]*"modules"\s*:\s*\[)[\s\S]*?\}/g) ||
        [];
    const lastJson = candidates.at(-1);
    return lastJson ? (JSON.parse(lastJson) as IotaBuildOutput) : undefined;
}

const tidyBuildDirectory = async (workDir: string): Promise<void> => {
    for await (const directory of fs.glob(path.join(workDir, '**/debug_info'))) {
        await fs.rm(directory, { recursive: true, force: true });
    }
};

export async function iotaBuild(
    workDir: string,
    dumpBytecode: boolean = true,
    iotaVersion?: string,
): Promise<void> {
    console.time('build');

    await compile(workDir, dumpBytecode, iotaVersion);
    await tidyBuildDirectory(workDir);

    console.timeEnd('build');
}
