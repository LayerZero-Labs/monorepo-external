import type { HexString, NormalizedHexString } from '@layerzerolabs/common-chain-model';
import { normalizeHex } from '@layerzerolabs/common-chain-model';
import { hexToUtf8, isHexString, trim0x, utf8ToHex } from '@layerzerolabs/common-encoding-utils';
import type { ChainsByEncoding } from '@layerzerolabs/layerzero-definitions';
import type { Branded } from '@layerzerolabs/typescript-utils';

import { hexAddressParser } from './hex';
import type { AddressParser } from './types';
import { assertNative, getAddress } from './utils';

const MOVE_ADDRESS_BYTE_LENGTH = 32;
const MOVE_ADDRESS_HEX_LENGTH = MOVE_ADDRESS_BYTE_LENGTH * 2;
const MOVE_COIN_TYPE_TAG_NIBBLE = '1';

const MOVE_COIN_TYPE_RE =
    /^0x([0-9a-fA-F]{1,64})::([A-Za-z_][A-Za-z0-9_]*)::([A-Za-z_][A-Za-z0-9_]*)$/;
const MOVE_COIN_TYPE_SUFFIX_RE = /^::([A-Za-z_][A-Za-z0-9_]*)::([A-Za-z_][A-Za-z0-9_]*)$/;
const NORMALIZED_MOVE_COIN_TYPE_BODY_RE = /^1([0-9a-f]{64})((?:[0-9a-f]{2}){6,})$/;

export type MoveCoinType = Branded<string, 'MoveCoinType'>;

export interface ParsedMoveCoinType {
    canonical: MoveCoinType;
    packageAddress: HexString;
    moduleName: string;
    structName: string;
}

interface MoveCoinTypeParts extends ParsedMoveCoinType {
    paddedPkgHex: string;
}

const formatMovePackageAddress = (paddedPkgHex: string): HexString => {
    const stripped = paddedPkgHex.replace(/^0+/, '') || '0';
    return (stripped.length === 1 ? `0x${stripped}` : `0x${paddedPkgHex}`) as HexString;
};

const parseMoveCoinTypeParts = (value: string): MoveCoinTypeParts | undefined => {
    const match = MOVE_COIN_TYPE_RE.exec(value);
    if (!match) return undefined;
    const [, rawPkgHex, moduleName, structName] = match;
    const paddedPkgHex = rawPkgHex!.toLowerCase().padStart(MOVE_ADDRESS_HEX_LENGTH, '0');
    const packageAddress = formatMovePackageAddress(paddedPkgHex);
    return {
        paddedPkgHex,
        canonical: `${packageAddress}::${moduleName!}::${structName!}` as MoveCoinType,
        packageAddress,
        moduleName: moduleName!,
        structName: structName!,
    };
};

const encodeMoveCoinTypeParts = (parts: MoveCoinTypeParts): NormalizedHexString => {
    const suffixHex = utf8ToHex(`::${parts.moduleName}::${parts.structName}`);
    return normalizeHex(
        `0x${MOVE_COIN_TYPE_TAG_NIBBLE}${parts.paddedPkgHex}${suffixHex}` as HexString,
    );
};

export const parseMoveCoinType = (value: string): ParsedMoveCoinType | undefined => {
    const parts = parseMoveCoinTypeParts(value);
    if (!parts) return undefined;
    return {
        canonical: parts.canonical,
        packageAddress: parts.packageAddress,
        moduleName: parts.moduleName,
        structName: parts.structName,
    };
};

export const isMoveCoinType = (value: string | undefined): value is MoveCoinType =>
    value !== undefined && MOVE_COIN_TYPE_RE.test(value);

export const encodeMoveCoinType = (coinType: string): NormalizedHexString => {
    const parts = parseMoveCoinTypeParts(coinType);
    if (!parts) {
        throw new Error(`Invalid Move coin type: "${coinType}"`);
    }
    return encodeMoveCoinTypeParts(parts);
};

export const decodeNormalizedMoveCoinType = (
    address: NormalizedHexString | string,
): MoveCoinType | undefined => {
    const raw = String(address);
    if (!raw.startsWith('0x')) return undefined;
    const body = trim0x(raw);
    const match = NORMALIZED_MOVE_COIN_TYPE_BODY_RE.exec(body);
    if (!match) return undefined;
    const [, paddedPkgHex, suffixHex] = match;
    const suffix = hexToUtf8(suffixHex!);
    if (!MOVE_COIN_TYPE_SUFFIX_RE.test(suffix) || utf8ToHex(suffix) !== suffixHex) {
        return undefined;
    }
    return `${formatMovePackageAddress(paddedPkgHex!)}${suffix}` as MoveCoinType;
};

export const isNormalizedMoveCoinType = (address: NormalizedHexString | string): boolean =>
    decodeNormalizedMoveCoinType(address) !== undefined;

const isMoveHexAddress = (value: string): boolean =>
    isHexString(value) && trim0x(value).length <= MOVE_ADDRESS_HEX_LENGTH;

export const moveAddressParser = (
    chainName: ChainsByEncoding[HexString],
): AddressParser<ChainsByEncoding[HexString]> => {
    const hex = hexAddressParser(chainName);

    const decodeOrPad = (address: NormalizedHexString): HexString => {
        const body = trim0x(String(address));
        if (body.length <= MOVE_ADDRESS_HEX_LENGTH) {
            return hex.normalizedToNativeString(address);
        }
        const coinType = decodeNormalizedMoveCoinType(address);
        if (coinType === undefined) {
            throw new Error(
                `Invalid normalized Move address for ${chainName}: exceeds 32 bytes and is not a valid encoded Move coin type`,
            );
        }
        return coinType as unknown as HexString;
    };

    const normalizeNative = (raw: string): NormalizedHexString => {
        if (isMoveHexAddress(raw)) {
            return normalizeHex(raw as HexString);
        }
        const coinTypeParts = parseMoveCoinTypeParts(raw);
        if (coinTypeParts) {
            return encodeMoveCoinTypeParts(coinTypeParts);
        }
        assertNative(raw, chainName);
        return normalizeHex(raw);
    };

    return {
        ...hex,
        validateNative: (nativeAddress): nativeAddress is HexString => {
            if (nativeAddress === undefined) return false;
            return isMoveHexAddress(nativeAddress) || isMoveCoinType(nativeAddress);
        },
        normalizedToNative: (address) => {
            if (address === undefined) return undefined as any;
            return {
                nativeAddress: decodeOrPad(address),
                chainName,
            };
        },
        normalizedToNativeString: (address) => {
            if (address === undefined) return undefined as any;
            return decodeOrPad(address);
        },
        nativeToNormalized: (nativeAddress) => {
            if (nativeAddress === undefined) return undefined as any;
            return normalizeNative(getAddress(nativeAddress));
        },
        nativeToBytes: (nativeAddress) => {
            if (nativeAddress === undefined) return undefined as any;
            const addr = getAddress(nativeAddress);
            if (isMoveCoinType(addr)) {
                throw new Error(
                    `Cannot convert Move coin type "${addr}" to raw address bytes; coin types are not 32-byte addresses`,
                );
            }
            return hex.nativeToBytes(nativeAddress);
        },
        parseNative: (nativeAddress) => {
            if (nativeAddress === undefined) {
                assertNative(nativeAddress, chainName);
            }
            return normalizeNative(nativeAddress);
        },
        parseNativeToUnpaddedHex: (nativeAddress) => {
            if (nativeAddress === undefined) {
                assertNative(nativeAddress, chainName);
            }
            return normalizeNative(nativeAddress) as unknown as HexString;
        },
    };
};
