import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startSuiJsonRpcShim, type SuiJsonRpcShim } from './sui-json-rpc-shim';

const PACKAGE_ID = '0x28de9e8e087a6347001907fb698fdf8ab0467b342229b74b19264067aebc4ae9';
const MISSING_ID = '0x0000000000000000000000000000000000000000000000000000000000000bad';

const packagePage = (after: string | null) => ({
    object: {
        address: PACKAGE_ID,
        version: 3,
        digest: 'AioGVvR8BgFxtG7DDVt4PSY3oSTLxykkubPVvorHCYvG',
        storageRebate: '1000',
        previousTransaction: { digest: 'tx-digest' },
        asMovePackage: {
            linkage: [{ originalId: '0xa1', upgradedId: '0xb2', version: 25 }],
            typeOrigins: [{ module: 'call', struct: 'Call', definingId: PACKAGE_ID }],
            modules:
                after === null
                    ? {
                          pageInfo: { hasNextPage: true, endCursor: 'page-2' },
                          nodes: [{ name: 'call', bytes: 'AAE=' }],
                      }
                    : {
                          pageInfo: { hasNextPage: false, endCursor: null },
                          nodes: [{ name: 'call_cap', bytes: 'AgM=' }],
                      },
        },
    },
});

const graphqlResponse = (query: string, variables: Record<string, unknown>): unknown => {
    if (query.includes('protocolConfigs')) {
        return {
            protocolConfigs: {
                protocolVersion: 92,
                featureFlags: [{ key: 'enable_enums', value: true }],
                configs: [
                    { key: 'max_modules_in_publish', value: '64' },
                    { key: 'use_object_per_epoch_marker_table_v2', value: 'true' },
                    { key: 'unset_config', value: null },
                ],
            },
        };
    }
    if (variables.address === MISSING_ID) {
        return { object: null };
    }
    return packagePage((variables.after as string | null) ?? null);
};

const rpc = async (shim: SuiJsonRpcShim, body: unknown): Promise<unknown> => {
    const response = await fetch(`http://127.0.0.1:${shim.port}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
    return response.json();
};

describe('startSuiJsonRpcShim', () => {
    let graphql: Server;
    let shim: SuiJsonRpcShim;

    beforeAll(async () => {
        graphql = createServer((request, response) => {
            let body = '';
            request.on('data', (chunk) => (body += chunk));
            request.on('end', () => {
                const { query, variables } = JSON.parse(body);
                response.writeHead(200, { 'content-type': 'application/json' });
                response.end(JSON.stringify({ data: graphqlResponse(query, variables) }));
            });
        });
        await new Promise<void>((resolve) => graphql.listen(0, '127.0.0.1', resolve));
        shim = await startSuiJsonRpcShim({
            graphqlUrl: `http://127.0.0.1:${(graphql.address() as AddressInfo).port}`,
            host: '127.0.0.1',
            rpcApiVersion: '1.54.1',
        });
    });

    afterAll(async () => {
        await shim.close();
        await new Promise((resolve) => graphql.close(resolve));
    });

    it('answers the version handshake', async () => {
        expect(await rpc(shim, { jsonrpc: '2.0', id: 0, method: 'rpc.discover' })).toMatchObject({
            id: 0,
            result: { info: { version: '1.54.1' } },
        });
    });

    it('returns the mainnet chain identifier', async () => {
        expect(
            await rpc(shim, { jsonrpc: '2.0', id: 1, method: 'sui_getChainIdentifier' }),
        ).toEqual({ jsonrpc: '2.0', id: 1, result: '35834a8a' });
    });

    it('maps protocol config attributes to typed values', async () => {
        expect(
            await rpc(shim, {
                jsonrpc: '2.0',
                id: 2,
                method: 'sui_getProtocolConfig',
                params: [null],
            }),
        ).toEqual({
            jsonrpc: '2.0',
            id: 2,
            result: {
                minSupportedProtocolVersion: '92',
                maxSupportedProtocolVersion: '92',
                protocolVersion: '92',
                featureFlags: { enable_enums: true },
                attributes: {
                    max_modules_in_publish: { u64: '64' },
                    use_object_per_epoch_marker_table_v2: { bool: 'true' },
                    unset_config: null,
                },
            },
        });
    });

    it('serves packages as raw BCS across module pages, and missing objects as notExists', async () => {
        expect(
            await rpc(shim, {
                jsonrpc: '2.0',
                id: 3,
                method: 'sui_multiGetObjects',
                params: [[PACKAGE_ID, MISSING_ID], { showBcs: true }],
            }),
        ).toEqual({
            jsonrpc: '2.0',
            id: 3,
            result: [
                {
                    data: {
                        objectId: PACKAGE_ID,
                        version: '3',
                        digest: 'AioGVvR8BgFxtG7DDVt4PSY3oSTLxykkubPVvorHCYvG',
                        type: 'package',
                        owner: 'Immutable',
                        previousTransaction: 'tx-digest',
                        storageRebate: '1000',
                        bcs: {
                            dataType: 'package',
                            id: PACKAGE_ID,
                            version: 3,
                            moduleMap: { call: 'AAE=', call_cap: 'AgM=' },
                            typeOriginTable: [
                                { module_name: 'call', datatype_name: 'Call', package: PACKAGE_ID },
                            ],
                            linkageTable: { '0xa1': { upgraded_id: '0xb2', upgraded_version: 25 } },
                        },
                    },
                },
                { error: { code: 'notExists', object_id: MISSING_ID } },
            ],
        });
    });

    it('answers batches and reports unsupported methods as errors', async () => {
        expect(
            await rpc(shim, [
                { jsonrpc: '2.0', id: 4, method: 'sui_getChainIdentifier' },
                { jsonrpc: '2.0', id: 5, method: 'sui_executeTransactionBlock' },
            ]),
        ).toEqual([
            { jsonrpc: '2.0', id: 4, result: '35834a8a' },
            {
                jsonrpc: '2.0',
                id: 5,
                error: {
                    code: -32000,
                    message:
                        'Method not supported by the Sui JSON-RPC shim: sui_executeTransactionBlock',
                },
            },
        ]);
    });
});

describe('startSuiJsonRpcShim retries', () => {
    it('retries GraphQL 5xx responses', async () => {
        let calls = 0;
        const graphql = createServer((request, response) => {
            request.resume();
            request.on('end', () => {
                calls += 1;
                if (calls === 1) {
                    response.writeHead(503);
                    response.end();
                    return;
                }
                response.writeHead(200, { 'content-type': 'application/json' });
                response.end(
                    JSON.stringify({
                        data: {
                            protocolConfigs: { protocolVersion: 92, featureFlags: [], configs: [] },
                        },
                    }),
                );
            });
        });
        await new Promise<void>((resolve) => graphql.listen(0, '127.0.0.1', resolve));
        const shim = await startSuiJsonRpcShim({
            graphqlUrl: `http://127.0.0.1:${(graphql.address() as AddressInfo).port}`,
            host: '127.0.0.1',
            rpcApiVersion: '1.54.1',
        });
        try {
            expect(
                await rpc(shim, {
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'sui_getProtocolConfig',
                    params: [null],
                }),
            ).toMatchObject({ id: 1, result: { protocolVersion: '92' } });
            expect(calls).toBe(2);
        } finally {
            await shim.close();
            await new Promise((resolve) => graphql.close(resolve));
        }
    });
});

describe('startSuiJsonRpcShim listen errors', () => {
    it('rejects when the host cannot be bound', async () => {
        await expect(
            startSuiJsonRpcShim({ host: '203.0.113.1', rpcApiVersion: '1.54.1' }),
        ).rejects.toThrow();
    });
});
