import { Connection, type ConnectionConfig } from '@solana/web3.js';

export type SolanaProvider = {
    connection: Connection;
};

export interface CreateSolanaProviderOptions {
    url: string;
    headers?: Record<string, string>;
    connectionOptions?: Omit<ConnectionConfig, 'httpHeaders'>;
}

export const createSolanaProvider = ({
    url,
    headers,
    connectionOptions,
}: CreateSolanaProviderOptions): SolanaProvider => ({
    connection: new Connection(url, {
        commitment: 'confirmed',
        ...connectionOptions,
        httpHeaders: headers,
    }),
});
