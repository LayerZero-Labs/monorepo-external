import { describe, expect, it } from 'vitest';

import { getBundleIdForGatedTransaction, getIdForGatedTransaction } from '../src/gatedTx';
import type { BaseGatedTransaction } from '../src/schemata';

const baseTx = (
    uniqueIdKeys: Record<string, string | number | boolean>,
    bundleName?: string,
): BaseGatedTransaction =>
    ({
        name: 'TransferOwnership-Ownable',
        bundleName,
        chainName: 'ethereum',
        uniqueIdKeys,
        dependencies: [],
        check: {
            functionPointer: {
                activityFactory: 'test',
                methodName: 'check',
                args: [],
            },
            expectedResult: { operator: '=', comparisonValue: true },
        },
    }) as unknown as BaseGatedTransaction;

describe('getIdForGatedTransaction', () => {
    it('normalizes 20-byte EVM hex uniqueIdKeys to lowercase so EIP-55 checksums produce identical IDs', () => {
        const lowercase = baseTx({
            contractAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            newOwner: '0x00ababababababababababababababababababab',
        });
        const checksummed = baseTx({
            contractAddress: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
            newOwner: '0x00ABAbABabaBabaBabAbABAbABABaBAbABababAb',
        });

        expect(getIdForGatedTransaction(checksummed)).toBe(getIdForGatedTransaction(lowercase));
        expect(getIdForGatedTransaction(checksummed)).toBe(
            'TransferOwnership-Ownable-ethereum-contractAddress:0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-newOwner:0x00ababababababababababababababababababab',
        );
    });

    it('preserves case for non-EVM uniqueIdKeys such as Base58 and StrKey addresses', () => {
        const tx = baseTx({
            solana: 'Att9gJFk1NqXQZEL8LpMyfngoYgrBB7xqkKLJvuPFQXw',
            stellar: 'CBCZ5CETG3XR5MZVDC7QBDOTIH6P7MOLUH2SSC52J3NVBYIV45D4QKR6',
            label: 'MixedCaseLabel',
        });

        expect(getIdForGatedTransaction(tx)).toBe(
            'TransferOwnership-Ownable-ethereum-solana:Att9gJFk1NqXQZEL8LpMyfngoYgrBB7xqkKLJvuPFQXw-stellar:CBCZ5CETG3XR5MZVDC7QBDOTIH6P7MOLUH2SSC52J3NVBYIV45D4QKR6-label:MixedCaseLabel',
        );
    });
});

describe('getBundleIdForGatedTransaction', () => {
    it('normalizes 20-byte EVM hex uniqueIdKeys to lowercase', () => {
        const lowercase = baseTx(
            { contractAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
            'OwnershipBundle',
        );
        const checksummed = baseTx(
            { contractAddress: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa' },
            'OwnershipBundle',
        );

        expect(getBundleIdForGatedTransaction(checksummed)).toBe(
            getBundleIdForGatedTransaction(lowercase),
        );
    });
});
