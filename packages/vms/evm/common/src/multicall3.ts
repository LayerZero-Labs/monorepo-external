import { parseAbi } from 'viem';

import { ChainName, Environment } from '@layerzerolabs/layerzero-definitions';
import type { HexString } from '@layerzerolabs/typescript-utils';

export const getMulticall3Address = (
    chainName: ChainName,
    environment: Environment,
): HexString | undefined => {
    switch (chainName) {
        case ChainName.TRON:
            switch (environment) {
                case Environment.MAINNET:
                    return '0x32a4F47A74a6810BD0bF861CABAb99656a75DE9E';
                default:
                    return undefined;
            }
        default:
            return '0xcA11bde05977b3631167028862bE2a173976CA11';
    }
};

export const MULTICALL3_AGGREGATE_ABI = parseAbi([
    'struct Call { address target; bytes callData; }',
    'struct Result { bool success; bytes returnData; }',
    'function aggregate(Call[] calls) view returns (uint256 blockNumber, bytes[] returnData)',
    'function tryAggregate(bool requireSuccess, Call[] calls) view returns (Result[] returnData)',
]);

export const MULTICALL3_AGGREGATE3_ABI = parseAbi([
    'struct Call3 { address target; bool allowFailure; bytes callData; }',
    'struct Result { bool success; bytes returnData; }',
    'function aggregate3(Call3[] calls) view returns (Result[] returnData)',
]);
