import { addressParser } from '@layerzerolabs/chain-utils';
import { NORMALIZED_HEX_ZERO } from '@layerzerolabs/common-chain-model';
import { type CatalogRoleTransfer, ownershipTransferInputSchema } from '@layerzerolabs/dw-model';
import { withGasLimit } from '@layerzerolabs/evm-gas-limits';
import {
    type FunctionPointer,
    partiallyApplyFunctionPointer,
} from '@layerzerolabs/function-pointer';
import { constructGatedTransaction, type GatedTransaction } from '@layerzerolabs/gated-transaction';
import type { ChainType, InferChainNamesForChainType } from '@layerzerolabs/layerzero-definitions';
import type { NormalizedHexString } from '@layerzerolabs/typescript-utils';

import { parseInput } from '../input';
import type { IViemClientWrapper } from '../provider';
import { buildEvmTransaction } from '../transaction';
import { enhancedContractGetter } from '../viemUtils';

const ownableAbi = [
    {
        inputs: [],
        name: 'owner',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [],
        name: 'pendingOwner',
        outputs: [{ internalType: 'address', name: '', type: 'address' }],
        stateMutability: 'view',
        type: 'function',
    },
    {
        inputs: [{ internalType: 'address', name: 'newOwner', type: 'address' }],
        name: 'transferOwnership',
        outputs: [],
        stateMutability: 'nonpayable',
        type: 'function',
    },
    {
        inputs: [],
        name: 'acceptOwnership',
        outputs: [],
        stateMutability: 'nonpayable',
        type: 'function',
    },
] as const;

const getOwnableContract = enhancedContractGetter(ownableAbi);

export type OwnableTransfer = Extract<CatalogRoleTransfer, 'oneStep' | 'twoStep'>;

type EvmChainName = InferChainNamesForChainType<ChainType.EVM>;

type ContractSpec = { address: NormalizedHexString };

type OwnershipTransactionInput<Spec extends ContractSpec> = {
    chainName: EvmChainName;
    providerAdapter: IViemClientWrapper;
    contractName: string;
    kind: OwnableTransfer;
    spec: Spec;
    ownedContractAddress?: NormalizedHexString;
    args: { newOwner: NormalizedHexString };
    gas: bigint;
};

export const readOwner = async ({
    providerAdapter,
    address,
    chainName,
}: {
    providerAdapter: IViemClientWrapper;
    address: NormalizedHexString;
    chainName: EvmChainName;
}): Promise<NormalizedHexString> =>
    addressParser(chainName).parseNative(
        await getOwnableContract(chainName, address, providerAdapter.viem).read.owner(),
    );

export const readPendingOwner = async ({
    providerAdapter,
    address,
    chainName,
}: {
    providerAdapter: IViemClientWrapper;
    address: NormalizedHexString;
    chainName: EvmChainName;
}): Promise<NormalizedHexString> =>
    addressParser(chainName).parseNative(
        await getOwnableContract(chainName, address, providerAdapter.viem).read.pendingOwner(),
    );

/**
 * Whether `accountAddress` is the `owner()` of an OpenZeppelin Ownable contract. Used as the
 * sender-permission predicate of owner-gated wiring transactions.
 */
export const isOwner = async ({
    providerAdapter,
    address,
    accountAddress,
    chainName,
}: {
    providerAdapter: IViemClientWrapper;
    address: NormalizedHexString;
    accountAddress: NormalizedHexString;
    chainName: EvmChainName;
}): Promise<boolean> =>
    (await readOwner({ providerAdapter, address, chainName })) === accountAddress;

type OwnerReadsByKind<Read extends (...args: never[]) => Promise<NormalizedHexString>> =
    | { kind: 'oneStep'; getOwner: Read; getPendingOwner?: Read }
    | { kind: 'twoStep'; getOwner: Read; getPendingOwner: Read };

export const isOwnershipTransferStartedOrComplete = async ({
    newOwner,
    ...reads
}: { newOwner: NormalizedHexString } & OwnerReadsByKind<
    () => Promise<NormalizedHexString>
>): Promise<boolean> => {
    if (reads.kind === 'oneStep') {
        return (await reads.getOwner()) === newOwner;
    }
    const [owner, pendingOwner] = await Promise.all([reads.getOwner(), reads.getPendingOwner()]);
    return (
        pendingOwner === newOwner || (owner === newOwner && pendingOwner === NORMALIZED_HEX_ZERO)
    );
};

const ownershipUniqueIdKeys = (
    chainName: EvmChainName,
    spec: ContractSpec,
    newOwner: NormalizedHexString,
) => {
    const localAddressParser = addressParser(chainName);
    return {
        contractAddress: localAddressParser.normalizedToNativeString(spec.address),
        newOwner: localAddressParser.normalizedToNativeString(newOwner),
    };
};

export const createTransferOwnershipTransactions = async <Spec extends ContractSpec>({
    chainName,
    providerAdapter,
    contractName,
    kind,
    spec,
    ownedContractAddress = spec.address,
    args,
    gas,
    isOwnerFunctionPointer,
    isOwnershipTransferStartedOrCompleteFunctionPointer,
}: OwnershipTransactionInput<Spec> & {
    isOwnerFunctionPointer: FunctionPointer<
        (spec: Spec, caller: NormalizedHexString) => Promise<boolean>
    >;
    isOwnershipTransferStartedOrCompleteFunctionPointer: FunctionPointer<
        (spec: Spec, args: { newOwner: NormalizedHexString }) => Promise<boolean>
    >;
}): Promise<GatedTransaction[]> => {
    const { newOwner } = parseInput(ownershipTransferInputSchema, args, 'ownership transfer input');
    const uniqueIdKeys = ownershipUniqueIdKeys(chainName, spec, newOwner);
    const populatedTransaction = await getOwnableContract(
        chainName,
        ownedContractAddress,
        providerAdapter.viem,
    ).oPopulateTransaction.transferOwnership({ newOwner: uniqueIdKeys.newOwner });

    return [
        constructGatedTransaction({
            name: `TransferOwnership-${contractName}`,
            description:
                kind === 'twoStep'
                    ? `Begin the ${contractName} ownership transfer to ${uniqueIdKeys.newOwner}`
                    : `Transfer the ${contractName} ownership to ${uniqueIdKeys.newOwner}`,
            chainName,
            uniqueIdKeys,
            transaction: await buildEvmTransaction(chainName, {
                populatedTransaction: withGasLimit(chainName, gas, populatedTransaction),
            }),
            check: {
                functionPointer: partiallyApplyFunctionPointer(
                    isOwnershipTransferStartedOrCompleteFunctionPointer,
                )(spec, { newOwner }),
                expectedResult: { operator: '=', comparisonValue: true },
            },
            hasPermission: {
                type: 'function',
                functionPointer: partiallyApplyFunctionPointer(isOwnerFunctionPointer)(spec),
            },
        }),
    ];
};

export const createAcceptOwnershipTransactions = async <Spec extends ContractSpec>({
    chainName,
    providerAdapter,
    contractName,
    kind,
    spec,
    ownedContractAddress = spec.address,
    args,
    gas,
    getOwnerFunctionPointer,
}: OwnershipTransactionInput<Spec> & {
    getOwnerFunctionPointer: FunctionPointer<(spec: Spec) => Promise<NormalizedHexString>>;
}): Promise<GatedTransaction[]> => {
    const { newOwner } = parseInput(ownershipTransferInputSchema, args, 'ownership accept input');
    if (kind === 'oneStep') {
        return [];
    }
    const uniqueIdKeys = ownershipUniqueIdKeys(chainName, spec, newOwner);
    const populatedTransaction = await getOwnableContract(
        chainName,
        ownedContractAddress,
        providerAdapter.viem,
    ).oPopulateTransaction.acceptOwnership();

    return [
        constructGatedTransaction({
            name: `AcceptOwnership-${contractName}`,
            description: `Accept the ${contractName} ownership transfer as ${uniqueIdKeys.newOwner}`,
            chainName,
            uniqueIdKeys,
            transaction: await buildEvmTransaction(chainName, {
                populatedTransaction: withGasLimit(chainName, gas, populatedTransaction),
            }),
            check: {
                functionPointer: partiallyApplyFunctionPointer(getOwnerFunctionPointer)(spec),
                expectedResult: { operator: '=', comparisonValue: newOwner },
            },
            hasPermission: { type: 'equals', address: newOwner },
        }),
    ];
};

type OwnershipActivitiesInput = {
    chainName: EvmChainName;
    providerAdapter: IViemClientWrapper;
    contractName: string;
    gas: bigint;
    getOwnerFunctionPointer: FunctionPointer<(spec: ContractSpec) => Promise<NormalizedHexString>>;
    isOwnerFunctionPointer: FunctionPointer<
        (spec: ContractSpec, caller: NormalizedHexString) => Promise<boolean>
    >;
    isOwnershipTransferStartedOrCompleteFunctionPointer: FunctionPointer<
        (spec: ContractSpec, args: { newOwner: NormalizedHexString }) => Promise<boolean>
    >;
};

type OwnerRead = (spec: ContractSpec) => Promise<NormalizedHexString>;

export const generateOwnershipActivities = ({
    chainName,
    providerAdapter,
    contractName,
    gas,
    getOwnerFunctionPointer,
    isOwnerFunctionPointer,
    isOwnershipTransferStartedOrCompleteFunctionPointer,
    ...reads
}: OwnershipActivitiesInput & OwnerReadsByKind<OwnerRead>) => {
    const { kind, getOwner } = reads;
    const readsAt = (address: NormalizedHexString) =>
        reads.kind === 'oneStep'
            ? { kind: reads.kind, getOwner: () => getOwner({ address }) }
            : {
                  kind: reads.kind,
                  getOwner: () => getOwner({ address }),
                  getPendingOwner: () => reads.getPendingOwner({ address }),
              };
    return {
        isOwner: async ({ address }: ContractSpec, caller: NormalizedHexString) =>
            (await getOwner({ address })) === caller,

        isOwnershipTransferStartedOrComplete: async (
            { address }: ContractSpec,
            { newOwner }: { newOwner: NormalizedHexString },
        ) => isOwnershipTransferStartedOrComplete({ newOwner, ...readsAt(address) }),

        createSetOwnerTransactions: async (
            { address }: ContractSpec,
            args: { newOwner: NormalizedHexString },
        ) =>
            createTransferOwnershipTransactions({
                chainName,
                providerAdapter,
                contractName,
                kind,
                spec: { address },
                args,
                gas,
                isOwnerFunctionPointer,
                isOwnershipTransferStartedOrCompleteFunctionPointer,
            }),

        createAcceptOwnerTransactions: async (
            { address }: ContractSpec,
            args: { newOwner: NormalizedHexString },
        ) =>
            createAcceptOwnershipTransactions({
                chainName,
                providerAdapter,
                contractName,
                kind,
                spec: { address },
                args,
                gas,
                getOwnerFunctionPointer,
            }),
    };
};

export const generateOwnable2StepActivities = ({
    self,
    ...input
}: OwnershipActivitiesInput & {
    self: { getOwner: OwnerRead; getPendingOwner: OwnerRead };
}) => ({
    getOwner: async ({ address }: ContractSpec) =>
        readOwner({ providerAdapter: input.providerAdapter, address, chainName: input.chainName }),

    getPendingOwner: async ({ address }: ContractSpec) =>
        readPendingOwner({
            providerAdapter: input.providerAdapter,
            address,
            chainName: input.chainName,
        }),

    ...generateOwnershipActivities({
        ...input,
        kind: 'twoStep',
        getOwner: (spec) => self.getOwner(spec),
        getPendingOwner: (spec) => self.getPendingOwner(spec),
    }),
});
