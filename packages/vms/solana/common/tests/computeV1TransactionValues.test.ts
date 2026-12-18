import { type Connection, Keypair } from '@solana/web3.js';
import { describe, expect, it, vi } from 'vitest';

import { computeV1TransactionValues } from '../src/utils';

const buildProvider = (fees: number[]) => {
    const getRecentPrioritizationFees = vi.fn(async () =>
        fees.map((prioritizationFee, slot) => ({ slot, prioritizationFee })),
    );
    return {
        getRecentPrioritizationFees,
        provider: {
            connection: {
                getRecentPrioritizationFees,
                getLatestBlockhashAndContext: async () => ({
                    context: { slot: 1 },
                    value: { blockhash: 'blockhash', lastValidBlockHeight: 100 },
                }),
            } as unknown as Connection,
        },
    };
};

describe('computeV1TransactionValues', () => {
    it('prices a compute unit at the 60th percentile of the recent fees on the writable accounts, plus 20%', async () => {
        const writable = [Keypair.generate().publicKey, Keypair.generate().publicKey];
        const { provider, getRecentPrioritizationFees } = buildProvider([
            50_000, 10_000, 40_000, 20_000, 30_000, 90_000, 80_000, 70_000, 60_000, 100_000,
        ]);

        const values = await computeV1TransactionValues(provider, writable);

        expect(values.priorityFee).toBe(72_000);
        expect(getRecentPrioritizationFees).toHaveBeenCalledWith({
            lockedWritableAccounts: writable,
        });
    });

    it('prices a compute unit at no less than 1,000 micro-lamports', async () => {
        const writable = [Keypair.generate().publicKey];

        await expect(
            computeV1TransactionValues(buildProvider([0, 0, 10]).provider, writable),
        ).resolves.toMatchObject({ priorityFee: 1_000 });
        await expect(
            computeV1TransactionValues(buildProvider([]).provider, writable),
        ).resolves.toMatchObject({ priorityFee: 1_000 });
    });
});
