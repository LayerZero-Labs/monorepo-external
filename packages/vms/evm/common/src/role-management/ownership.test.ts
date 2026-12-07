import { createPublicClient, custom, decodeFunctionData, getAddress, isHex, parseAbi } from 'viem';
import { mainnet } from 'viem/chains';
import { describe, expect, it } from 'vitest';

import { addressParser } from '@layerzerolabs/chain-utils';
import { NORMALIZED_HEX_ZERO, type NormalizedHexString } from '@layerzerolabs/common-chain-model';
import { NonRetryableError } from '@layerzerolabs/common-error-utils';
import { createFunctionPointer } from '@layerzerolabs/function-pointer';
import { type GatedTransaction, getIdForGatedTransaction } from '@layerzerolabs/gated-transaction';
import { ChainName } from '@layerzerolabs/layerzero-definitions';

import { evmTransactionSchema } from '../transaction';
import {
    createAcceptOwnershipTransactions,
    createTransferOwnershipTransactions,
    isOwnershipTransferStartedOrComplete,
    type OwnableTransfer,
} from './ownership';

const chainName = ChainName.ETHEREUM;
const parser = addressParser(chainName);
const parse = (byte: string) => parser.parseNative(`0x${byte.repeat(20)}`);

const contract = parse('aa');
const formerOwner = parse('01');
const newOwner = parse('02');
const other = parse('03');

const ownableAbi = parseAbi([
    'function transferOwnership(address newOwner)',
    'function acceptOwnership()',
]);

const providerAdapter = {
    viem: createPublicClient({
        chain: mainnet,
        transport: custom({
            request: async ({ method }) => {
                throw new Error(`Unexpected RPC request ${method}`);
            },
        }),
    }),
};

const pointer = (methodName: string) =>
    createFunctionPointer({ factoryName: 'ownable', dimKey: 'evm', methodName });

const ownershipArgs = (kind: OwnableTransfer, owner: NormalizedHexString) => ({
    getOwnerFunctionPointer: pointer('getOwner'),
    isOwnerFunctionPointer: pointer('isOwner'),
    isOwnershipTransferStartedOrCompleteFunctionPointer: pointer(
        'isOwnershipTransferStartedOrComplete',
    ),
    chainName,
    providerAdapter,
    contractName: 'Ownable',
    kind,
    spec: { address: contract },
    args: { newOwner: owner },
    gas: 200_000n,
});

const call = (gtx: GatedTransaction) => {
    if (!('transaction' in gtx)) {
        throw new Error('Expected a gated transaction with a built transaction');
    }
    const { to, data } = evmTransactionSchema.parse(gtx.transaction).populatedTransaction;
    if (!isHex(data)) {
        throw new Error('The transaction has no data');
    }
    const { functionName, args } = decodeFunctionData({ abi: ownableAbi, data });
    return { to, functionName, args: args?.map((arg) => parser.parseNative(String(arg))) };
};

describe('EVM ownership transactions', () => {
    const nativeOwner = `0x00${'ab'.repeat(19)}`;
    const checksummedOwner = parser.parseNative(getAddress(nativeOwner));
    const idSuffix = `${chainName}-contractAddress:0x${'aa'.repeat(20)}-newOwner:${nativeOwner}`;
    const transferCall = {
        to: contract,
        functionName: 'transferOwnership',
        args: [checksummedOwner],
    };

    it.each([
        {
            kind: 'oneStep' as const,
            calls: [transferCall],
            ids: [`TransferOwnership-Ownable-${idSuffix}`],
        },
        {
            kind: 'twoStep' as const,
            calls: [
                transferCall,
                { to: contract, functionName: 'acceptOwnership', args: undefined },
            ],
            ids: [`TransferOwnership-Ownable-${idSuffix}`, `AcceptOwnership-Ownable-${idSuffix}`],
        },
    ])(
        'builds the $kind ownership calls to the contract, with ids keyed by the lower-case native contract and new owner',
        async ({ kind, calls, ids }) => {
            const built = [
                ...(await createTransferOwnershipTransactions(
                    ownershipArgs(kind, checksummedOwner),
                )),
                ...(await createAcceptOwnershipTransactions(ownershipArgs(kind, checksummedOwner))),
            ];

            expect(built.map(call)).toEqual(calls);
            expect(built.map(getIdForGatedTransaction)).toEqual(ids);
        },
    );

    it('lets the contract owner send the transfer and only the new owner send the accept, checking the transfer by the transfer check and the accept by the owner read', async () => {
        const [transfer] = await createTransferOwnershipTransactions(
            ownershipArgs('twoStep', newOwner),
        );
        const [accept] = await createAcceptOwnershipTransactions(
            ownershipArgs('twoStep', newOwner),
        );

        expect(transfer).toMatchObject({
            hasPermission: {
                type: 'function',
                functionPointer: { methodName: 'isOwner', args: [{ address: contract }] },
            },
            check: {
                functionPointer: {
                    methodName: 'isOwnershipTransferStartedOrComplete',
                    args: [{ address: contract }, { newOwner }],
                },
                expectedResult: { operator: '=', comparisonValue: true },
            },
        });
        expect(accept).toMatchObject({
            hasPermission: { type: 'equals', address: newOwner },
            check: {
                functionPointer: { methodName: 'getOwner', args: [{ address: contract }] },
                expectedResult: { operator: '=', comparisonValue: newOwner },
            },
        });
    });

    it('rejects a zero new owner non-retryably, naming newOwner', async () => {
        const error = await createTransferOwnershipTransactions(
            ownershipArgs('twoStep', NORMALIZED_HEX_ZERO),
        ).then(
            () => undefined,
            (rejection: unknown) => rejection,
        );

        expect(error).toBeInstanceOf(NonRetryableError);
        expect(String(error)).toMatch(/newOwner/);
    });
});

describe('EVM ownership transfer check', () => {
    it.each([
        {
            kind: 'twoStep',
            state: 'former owner, new owner pending',
            owner: formerOwner,
            pendingOwner: newOwner,
            expected: true,
        },
        {
            kind: 'twoStep',
            state: 'new owner, nothing pending',
            owner: newOwner,
            pendingOwner: NORMALIZED_HEX_ZERO,
            expected: true,
        },
        {
            kind: 'twoStep',
            state: 'former owner, another pending',
            owner: formerOwner,
            pendingOwner: other,
            expected: false,
        },
        {
            kind: 'twoStep',
            state: 'new owner, another pending',
            owner: newOwner,
            pendingOwner: other,
            expected: false,
        },
        {
            kind: 'twoStep',
            state: 'former owner, nothing pending',
            owner: formerOwner,
            pendingOwner: NORMALIZED_HEX_ZERO,
            expected: false,
        },
        {
            kind: 'oneStep',
            state: 'new owner',
            owner: newOwner,
            pendingOwner: undefined,
            expected: true,
        },
        {
            kind: 'oneStep',
            state: 'former owner',
            owner: formerOwner,
            pendingOwner: undefined,
            expected: false,
        },
    ] as const)(
        'the $kind transfer check with $state is $expected',
        async ({ kind, owner, pendingOwner, expected }) => {
            await expect(
                isOwnershipTransferStartedOrComplete({
                    kind,
                    newOwner,
                    getOwner: async () => owner,
                    getPendingOwner: async () => {
                        if (pendingOwner === undefined) {
                            throw new Error('A one-step contract has no pending owner');
                        }
                        return pendingOwner;
                    },
                }),
            ).resolves.toBe(expected);
        },
    );
});
