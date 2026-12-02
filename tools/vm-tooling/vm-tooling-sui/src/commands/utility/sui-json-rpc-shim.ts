import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export const SUI_MAINNET_GRAPHQL_URL = 'https://graphql.mainnet.sui.io/graphql';

const MAINNET_CHAIN_IDENTIFIER = '35834a8a';
const GRAPHQL_TIMEOUT_MS = 12_000;
const GRAPHQL_ATTEMPTS = 4;
const GRAPHQL_RETRY_BASE_MS = 500;
const MAX_MODULES_PER_PAGE = 50;

type JsonRpcRequest = { id?: unknown; method?: string; params?: unknown[] };

type GraphqlClient = <T>(query: string, variables?: Record<string, unknown>) => Promise<T>;

const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;

const postWithRetry = async ({ url, body }: { url: string; body: string }): Promise<Response> => {
    for (let attempt = 1; ; attempt++) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body,
                signal: AbortSignal.timeout(GRAPHQL_TIMEOUT_MS),
            });
            if (!isRetryableStatus(response.status) || attempt === GRAPHQL_ATTEMPTS) {
                return response;
            }
        } catch (error) {
            if (attempt === GRAPHQL_ATTEMPTS) throw error;
        }
        await new Promise((resolve) =>
            setTimeout(resolve, GRAPHQL_RETRY_BASE_MS * 2 ** (attempt - 1)),
        );
    }
};

const createGraphqlClient =
    (url: string): GraphqlClient =>
    async <T>(query: string, variables: Record<string, unknown> = {}): Promise<T> => {
        const response = await postWithRetry({ url, body: JSON.stringify({ query, variables }) });
        if (!response.ok) {
            throw new Error(`Sui GraphQL request failed with HTTP ${response.status}`);
        }
        const body = (await response.json()) as { data?: T; errors?: unknown[] };
        if (body.errors?.length || !body.data) {
            throw new Error(`Sui GraphQL request failed: ${JSON.stringify(body.errors)}`);
        }
        return body.data;
    };

const toProtocolConfigValue = (value: string): Record<string, string> =>
    value === 'true' || value === 'false' ? { bool: value } : { u64: value };

const getProtocolConfig = async (graphql: GraphqlClient): Promise<unknown> => {
    const { protocolConfigs } = await graphql<{
        protocolConfigs: {
            protocolVersion: number;
            featureFlags: { key: string; value: boolean }[];
            configs: { key: string; value: string | null }[];
        };
    }>('{ protocolConfigs { protocolVersion featureFlags { key value } configs { key value } } }');
    const version = String(protocolConfigs.protocolVersion);
    return {
        minSupportedProtocolVersion: version,
        maxSupportedProtocolVersion: version,
        protocolVersion: version,
        featureFlags: Object.fromEntries(
            protocolConfigs.featureFlags.map(({ key, value }) => [key, value]),
        ),
        attributes: Object.fromEntries(
            protocolConfigs.configs.map(({ key, value }) => [
                key,
                value === null ? null : toProtocolConfigValue(value),
            ]),
        ),
    };
};

const PACKAGE_QUERY = `query($address: SuiAddress!, $after: String) {
    object(address: $address) {
        address
        version
        digest
        storageRebate
        previousTransaction { digest }
        asMovePackage {
            linkage { originalId upgradedId version }
            typeOrigins { module struct definingId }
            modules(first: ${MAX_MODULES_PER_PAGE}, after: $after) {
                pageInfo { hasNextPage endCursor }
                nodes { name bytes }
            }
        }
    }
}`;

type MovePackage = NonNullable<NonNullable<PackageQueryResult['object']>['asMovePackage']>;

type PackageQueryResult = {
    object: {
        address: string;
        version: number;
        digest: string;
        storageRebate: string | null;
        previousTransaction: { digest: string } | null;
        asMovePackage: {
            linkage: { originalId: string; upgradedId: string; version: number }[];
            typeOrigins: { module: string; struct: string; definingId: string }[];
            modules: {
                pageInfo: { hasNextPage: boolean; endCursor: string | null };
                nodes: { name: string; bytes: string }[];
            };
        } | null;
    } | null;
};

const getPackageObject = async (graphql: GraphqlClient, address: string): Promise<unknown> => {
    const moduleMap: Record<string, string> = {};
    let after: string | null = null;
    for (;;) {
        const result: PackageQueryResult = await graphql<PackageQueryResult>(PACKAGE_QUERY, {
            address,
            after,
        });
        const object: PackageQueryResult['object'] = result.object;
        if (!object) {
            return { error: { code: 'notExists', object_id: address } };
        }
        const movePackage: MovePackage | null = object.asMovePackage;
        if (!movePackage) {
            throw new Error(`Sui JSON-RPC shim only serves packages, ${address} is not one`);
        }
        for (const { name, bytes } of movePackage.modules.nodes) {
            moduleMap[name] = bytes;
        }
        if (!movePackage.modules.pageInfo.hasNextPage) {
            return {
                data: {
                    objectId: object.address,
                    version: String(object.version),
                    digest: object.digest,
                    type: 'package',
                    owner: 'Immutable',
                    previousTransaction: object.previousTransaction?.digest,
                    storageRebate: object.storageRebate ?? '0',
                    bcs: {
                        dataType: 'package',
                        id: object.address,
                        version: object.version,
                        moduleMap,
                        typeOriginTable: movePackage.typeOrigins.map((origin) => ({
                            module_name: origin.module,
                            datatype_name: origin.struct,
                            package: origin.definingId,
                        })),
                        linkageTable: Object.fromEntries(
                            movePackage.linkage.map((link) => [
                                link.originalId,
                                {
                                    upgraded_id: link.upgradedId,
                                    upgraded_version: link.version,
                                },
                            ]),
                        ),
                    },
                },
            };
        }
        after = movePackage.modules.pageInfo.endCursor;
    }
};

const rpcDiscover = (rpcApiVersion: string) => ({
    openrpc: '1.2.6',
    info: { title: 'Sui JSON-RPC', version: rpcApiVersion, license: { name: 'Apache-2.0' } },
    methods: [],
    components: { schemas: {} },
});

interface RequestContext {
    graphql: GraphqlClient;
    rpcApiVersion: string;
    request: JsonRpcRequest;
}

const handle = async ({
    graphql,
    rpcApiVersion,
    request: { method, params = [] },
}: RequestContext) => {
    switch (method) {
        case 'rpc.discover':
            return rpcDiscover(rpcApiVersion);
        case 'sui_getChainIdentifier':
            return MAINNET_CHAIN_IDENTIFIER;
        case 'sui_getProtocolConfig':
            return getProtocolConfig(graphql);
        case 'sui_multiGetObjects':
            return Promise.all(
                (params[0] as string[]).map((address) => getPackageObject(graphql, address)),
            );
        default:
            throw new Error(`Method not supported by the Sui JSON-RPC shim: ${method}`);
    }
};

const respond = async ({ graphql, rpcApiVersion, request }: RequestContext) => {
    try {
        return {
            jsonrpc: '2.0',
            id: request.id ?? null,
            result: await handle({ graphql, rpcApiVersion, request }),
        };
    } catch (error) {
        return {
            jsonrpc: '2.0',
            id: request.id ?? null,
            error: {
                code: -32000,
                message: error instanceof Error ? error.message : String(error),
            },
        };
    }
};

const readBody = async (request: IncomingMessage): Promise<string> => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf-8');
};

export interface SuiJsonRpcShim {
    readonly port: number;
    close(): Promise<void>;
}

export interface SuiJsonRpcShimOptions {
    readonly rpcApiVersion: string;
    readonly graphqlUrl?: string;
    readonly host?: string;
}

export const startSuiJsonRpcShim = async ({
    graphqlUrl = SUI_MAINNET_GRAPHQL_URL,
    host = '127.0.0.1',
    rpcApiVersion,
}: SuiJsonRpcShimOptions): Promise<SuiJsonRpcShim> => {
    const graphql = createGraphqlClient(graphqlUrl);
    const server: Server = createServer((request: IncomingMessage, response: ServerResponse) => {
        void (async () => {
            const body = JSON.parse(await readBody(request)) as JsonRpcRequest | JsonRpcRequest[];
            const result = Array.isArray(body)
                ? await Promise.all(
                      body.map((entry) => respond({ graphql, rpcApiVersion, request: entry })),
                  )
                : await respond({ graphql, rpcApiVersion, request: body });
            response.writeHead(200, { 'content-type': 'application/json' });
            response.end(JSON.stringify(result));
        })().catch((error: unknown) => {
            response.writeHead(400, { 'content-type': 'application/json' });
            response.end(
                JSON.stringify({
                    jsonrpc: '2.0',
                    id: null,
                    error: { code: -32700, message: String(error) },
                }),
            );
        });
    });
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, host, () => {
            server.off('error', reject);
            resolve();
        });
    });
    return {
        port: (server.address() as AddressInfo).port,
        close: () =>
            new Promise<void>((resolve, reject) =>
                server.close((error) => (error ? reject(error) : resolve())),
            ),
    };
};
