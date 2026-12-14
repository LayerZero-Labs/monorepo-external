import { keccak_256 } from '@noble/hashes/sha3';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

import type { HexString } from '@layerzerolabs/common-chain-model';
import { normalizeHex } from '@layerzerolabs/common-chain-model';
import { hexToBytes, hexZeroPad, isHexString } from '@layerzerolabs/common-encoding-utils';
import type { ChainsByEncoding } from '@layerzerolabs/layerzero-definitions';
import { ChainType, getChainTypeForChainName } from '@layerzerolabs/layerzero-definitions';
import { StaticChainConfigs } from '@layerzerolabs/static-chain-info';

import { addressParser } from './index';
import type { AddressParser } from './types';
import { AddressEncoding } from './types';
import { assertNative, getAddress } from './utils';

const eip55Checksum = (hexAddress: HexString): HexString => {
    const lower = hexAddress.slice(2).toLowerCase();
    const hash = bytesToHex(keccak_256(utf8ToBytes(lower)));
    let out = '0x';
    for (let i = 0; i < lower.length; i++) {
        out += parseInt(hash[i]!, 16) >= 8 ? lower[i]!.toUpperCase() : lower[i]!;
    }
    return out as HexString;
};

export const hexAddressParser = (
    chainName: ChainsByEncoding[HexString],
): AddressParser<ChainsByEncoding[HexString]> => {
    return {
        validateNative: (nativeAddress): nativeAddress is HexString => {
            if (nativeAddress === undefined) return false;
            return isHexString(nativeAddress);
        },
        normalizedToNative: (address) => {
            if (address === undefined) return undefined as any;
            // we fetch here instead of storing by chain because some chains may not have this defined,
            // so we should only throw on those chains if they try to use these methods that need the native byte length
            const nativeByteLength = StaticChainConfigs.getAddressSizeInBytes(chainName);
            return {
                // we could have EIP-55 here, but omitted for now
                nativeAddress: hexZeroPad(address as unknown as HexString, nativeByteLength),
                chainName,
            };
        },
        normalizedToNativeString: (address) => {
            if (address === undefined) return undefined as any;
            const nativeByteLength = StaticChainConfigs.getAddressSizeInBytes(chainName);
            return hexZeroPad(address as unknown as HexString, nativeByteLength);
        },
        normalizedToDisplayString: (address) => {
            if (address === undefined) return undefined as any;
            const native = addressParser(chainName).normalizedToNativeString(address);
            return getChainTypeForChainName(chainName) === ChainType.EVM
                ? eip55Checksum(native)
                : native;
        },
        nativeToNormalized: (nativeAddress) => {
            if (nativeAddress === undefined) return undefined as any;
            const address = getAddress(nativeAddress);
            assertNative(address, chainName);
            return normalizeHex(address);
        },
        nativeToBytes: (nativeAddress) => {
            if (nativeAddress === undefined) return undefined as any;
            const address = getAddress(nativeAddress);
            assertNative(address, chainName);
            return hexToBytes(address);
        },
        parseNative: (nativeAddress) => {
            assertNative(nativeAddress, chainName);
            return addressParser(chainName).nativeToNormalized(nativeAddress);
        },
        parseNativeToUnpaddedHex: (nativeAddress) => {
            return addressParser(chainName).parseNative(nativeAddress) as unknown as HexString;
        },
        encoding: AddressEncoding.HEX,
    };
};
