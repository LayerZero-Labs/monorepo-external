import { sha256 } from '@noble/hashes/sha2';

import type { HexString, NormalizedHexString } from '@layerzerolabs/common-chain-model';
import { hexSchema, normalizeHex } from '@layerzerolabs/common-chain-model';
import {
    base58ToBytes,
    bytesToBase58,
    bytesToHexPrefixed,
    hexToBytes,
    hexZeroPad,
} from '@layerzerolabs/common-encoding-utils';
import type { ChainName } from '@layerzerolabs/layerzero-definitions';

import { AddressEncoding, type AddressParser } from './types';
import { getAddress } from './utils';

const TRON_ADDRESS_BYTE_LENGTH = 20;
const TRON_VERSION_BYTE = 0x41;
const TRON_PAYLOAD_BYTE_LENGTH = 1 + TRON_ADDRESS_BYTE_LENGTH;
const TRON_CHECKSUM_BYTE_LENGTH = 4;
const TRON_DECODED_BYTE_LENGTH = TRON_PAYLOAD_BYTE_LENGTH + TRON_CHECKSUM_BYTE_LENGTH;
const TRON_BASE58_REGEX = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const TRON_HEX_41_REGEX = /^41[0-9a-fA-F]{40}$/;

type TronChainName = ChainName.TRON | ChainName.TRONDEV;

const tronChecksum = (payload: Uint8Array): Uint8Array =>
    sha256(sha256(payload)).subarray(0, TRON_CHECKSUM_BYTE_LENGTH);

const decodeTronBase58ToNormalized = (value: string): NormalizedHexString | undefined => {
    if (!TRON_BASE58_REGEX.test(value)) {
        return undefined;
    }
    let bytes: Uint8Array;
    try {
        bytes = base58ToBytes(value);
    } catch {
        return undefined;
    }
    if (bytes.length !== TRON_DECODED_BYTE_LENGTH || bytes[0] !== TRON_VERSION_BYTE) {
        return undefined;
    }
    const payload = bytes.subarray(0, TRON_PAYLOAD_BYTE_LENGTH);
    const expectedChecksum = tronChecksum(payload);
    for (let i = 0; i < TRON_CHECKSUM_BYTE_LENGTH; i++) {
        if (bytes[TRON_PAYLOAD_BYTE_LENGTH + i] !== expectedChecksum[i]) {
            return undefined;
        }
    }
    return normalizeHex(bytesToHexPrefixed(bytes.subarray(1, TRON_PAYLOAD_BYTE_LENGTH)));
};

const decodeTron0xHexToNormalized = (value: string): NormalizedHexString | undefined => {
    if (value.length <= 2) {
        return undefined;
    }
    const parsed = hexSchema.safeParse(value);
    if (!parsed.success) {
        return undefined;
    }
    const normalized = normalizeHex(parsed.data);
    return String(normalized).length <= 2 + TRON_ADDRESS_BYTE_LENGTH * 2 ? normalized : undefined;
};

const decodeTronHexToNormalized = (value: string): NormalizedHexString | undefined => {
    if (TRON_HEX_41_REGEX.test(value)) {
        const parsed = hexSchema.safeParse(`0x${value.slice(2)}`);
        return parsed.success ? normalizeHex(parsed.data) : undefined;
    }
    return decodeTron0xHexToNormalized(value);
};

const decodeTronAddressToNormalized = (value: string): NormalizedHexString | undefined =>
    decodeTronBase58ToNormalized(value) ?? decodeTronHexToNormalized(value);

const encodeNormalizedToTronBase58 = (address: NormalizedHexString): string => {
    const addressBytes = hexToBytes(
        hexZeroPad(address as unknown as HexString, TRON_ADDRESS_BYTE_LENGTH),
    );
    const payload = new Uint8Array(TRON_PAYLOAD_BYTE_LENGTH);
    payload[0] = TRON_VERSION_BYTE;
    payload.set(addressBytes, 1);

    const checksum = tronChecksum(payload);
    const full = new Uint8Array(TRON_DECODED_BYTE_LENGTH);
    full.set(payload, 0);
    full.set(checksum, TRON_PAYLOAD_BYTE_LENGTH);
    return bytesToBase58(full);
};

export const tronAddressParser = (chainName: TronChainName): AddressParser<TronChainName> => {
    const toNormalized = (address: string | undefined): NormalizedHexString => {
        const normalized =
            address === undefined ? undefined : decodeTronAddressToNormalized(address);
        if (normalized === undefined) {
            throw new Error(
                `Cannot convert: "${address}" - The native address does not match the expected format for the chain: ${chainName}`,
            );
        }
        return normalized;
    };

    return {
        validateNative: (nativeAddress): nativeAddress is HexString => {
            if (nativeAddress === undefined) return false;
            return decodeTron0xHexToNormalized(nativeAddress) !== undefined;
        },
        normalizedToNative: (address) => {
            if (address === undefined) return undefined as any;
            return {
                nativeAddress: hexZeroPad(
                    address as unknown as HexString,
                    TRON_ADDRESS_BYTE_LENGTH,
                ),
                chainName,
            };
        },
        normalizedToNativeString: (address) => {
            if (address === undefined) return undefined as any;
            return hexZeroPad(address as unknown as HexString, TRON_ADDRESS_BYTE_LENGTH);
        },
        normalizedToDisplayString: (address) => {
            if (address === undefined) return undefined as any;
            return encodeNormalizedToTronBase58(address);
        },
        nativeToNormalized: (nativeAddress) => {
            if (nativeAddress === undefined) return undefined as any;
            return toNormalized(getAddress(nativeAddress));
        },
        nativeToBytes: (nativeAddress) => {
            if (nativeAddress === undefined) return undefined as any;
            const normalized = toNormalized(getAddress(nativeAddress));
            return hexToBytes(
                hexZeroPad(normalized as unknown as HexString, TRON_ADDRESS_BYTE_LENGTH),
            );
        },
        parseNative: (nativeAddress) => toNormalized(nativeAddress),
        parseNativeToUnpaddedHex: (nativeAddress) =>
            toNormalized(nativeAddress) as unknown as HexString,
        encoding: AddressEncoding.HEX,
    };
};
