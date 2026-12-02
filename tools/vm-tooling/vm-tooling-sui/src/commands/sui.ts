import { mkdir, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { suiDefaultVolumes } from '../config';
import { context } from '../context';
import { startSuiJsonRpcShim } from './utility/sui-json-rpc-shim';
import { type PrepareDumpBuild, SuiWrapper } from './utility/sui-like';

const CLIENT_CONFIG_DIR = '.lz-sui-client';
const JSON_RPC_DUMP_BUILD_VERSION_PREFIX = '1.54.';

const prepareDumpBuild: PrepareDumpBuild = async ({ cwd, local }, version) => {
    if (!version?.startsWith(JSON_RPC_DUMP_BUILD_VERSION_PREFIX)) return undefined;
    const shim = await startSuiJsonRpcShim({
        rpcApiVersion: version,
        host: local ? '127.0.0.1' : '0.0.0.0',
    });
    const relativeConfigDir = path.posix.join(CLIENT_CONFIG_DIR, String(shim.port));
    const configDir = path.join(cwd, relativeConfigDir);
    const host = local ? '127.0.0.1' : 'host.docker.internal';
    const teardown = async (): Promise<void> => {
        await Promise.allSettled([shim.close(), rm(configDir, { recursive: true, force: true })]);
        await rmdir(path.join(cwd, CLIENT_CONFIG_DIR)).catch(() => {});
    };
    try {
        await mkdir(configDir, { recursive: true });
        await writeFile(path.join(configDir, 'sui.keystore'), '[]\n');
        await writeFile(
            path.join(configDir, 'client.yaml'),
            [
                'keystore:',
                `  File: ${relativeConfigDir}/sui.keystore`,
                'envs:',
                '  - alias: mainnet',
                `    rpc: "http://${host}:${shim.port}"`,
                '    ws: ~',
                '    basic_auth: ~',
                'active_env: mainnet',
                'active_address: ~',
                '',
            ].join('\n'),
        );
    } catch (error) {
        await teardown();
        throw error;
    }
    return {
        moveArgs: ['--client.config', `${relativeConfigDir}/client.yaml`],
        cleanup: teardown,
    };
};

export const suiWrapper = new SuiWrapper(context, 'sui', '', suiDefaultVolumes, prepareDumpBuild);
