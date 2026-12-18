import { describe, expect, expectTypeOf, it } from 'vitest';

import {
    type HexString,
    NORMALIZED_HEX_ZERO,
    normalizedHexSchema,
    type NormalizedHexString,
    normalizeHex,
} from '@layerzerolabs/common-chain-model';
import { hexToBytes, hexZeroPad } from '@layerzerolabs/common-encoding-utils';
import { ChainName } from '@layerzerolabs/layerzero-definitions';

import {
    addressParser,
    decodeNormalizedMoveCoinType,
    encodeMoveCoinType,
    isMoveCoinType,
    isNormalizedMoveCoinType,
    type MoveCoinType,
    parseMoveCoinType,
    sentinelNativeFromLabel,
    sentinelNormalizedFromLabel,
} from '../src/addressParser';

const MOVE_CHAINS = [ChainName.APTOS, ChainName.MOVEMENT, ChainName.SUI, ChainName.IOTAL1] as const;

describe('addressParser - Move chains (Aptos, Movement, Sui, IOTA Move)', () => {
    describe.each(MOVE_CHAINS)('%s', (chain) => {
        const parser = addressParser(chain);

        it('round-trips standard 32-byte hex addresses identically to hexAddressParser', () => {
            const raw = '0x04ffac784af8c817231b2df781126cee5e46d4ea5b172e3942620f3209a74401';
            const normalized = parser.parseNative(raw);
            expect(normalized).toBe(normalizeHex(raw));
            expect(isNormalizedMoveCoinType(normalized)).toBe(false);
            expect(parser.normalizedToNativeString(normalized)).toBe(raw);
            expect(parser.normalizedToNative(normalized)).toEqual({
                chainName: chain,
                nativeAddress: raw,
            });
            expect(parser.nativeToNormalized(raw)).toBe(normalized);
            expect(parser.nativeToBytes(raw)).toEqual(hexToBytes(raw));
            expect(parser.normalizedToNativeString(NORMALIZED_HEX_ZERO)).toBe(
                hexZeroPad('0x0', 32),
            );
        });

        it('preserves sentinel round-tripping', () => {
            const norm = sentinelNormalizedFromLabel(chain, 'ab');
            const native = sentinelNativeFromLabel(chain, 'ab');
            expect(isNormalizedMoveCoinType(norm)).toBe(false);
            expect(parser.parseNative(native)).toBe(norm);
        });

        it('round-trips Move coin types with canonical package formatting and exact identifier casing', () => {
            const cases: Array<{ input: string; expectedNative: string }> = [
                {
                    input: '0x0::zero::Coin',
                    expectedNative: '0x0::zero::Coin',
                },
                {
                    input: '0x0000000000000000000000000000000000000000000000000000000000000000::zero::Coin',
                    expectedNative: '0x0::zero::Coin',
                },
                {
                    input: '0x1::aptos_coin::AptosCoin',
                    expectedNative: '0x1::aptos_coin::AptosCoin',
                },
                {
                    input: '0x0000000000000000000000000000000000000000000000000000000000000001::aptos_coin::AptosCoin',
                    expectedNative: '0x1::aptos_coin::AptosCoin',
                },
                {
                    input: '0x2::sui::SUI',
                    expectedNative: '0x2::sui::SUI',
                },
                {
                    input: '0xf::special::Coin',
                    expectedNative: '0xf::special::Coin',
                },
                {
                    input: '0x000000000000000000000000000000000000000000000000000000000000000f::special::Coin',
                    expectedNative: '0xf::special::Coin',
                },
                {
                    input: '0x10::padded::Coin',
                    expectedNative:
                        '0x0000000000000000000000000000000000000000000000000000000000000010::padded::Coin',
                },
                {
                    input: '0xabcd::mid::Coin',
                    expectedNative:
                        '0x000000000000000000000000000000000000000000000000000000000000abcd::mid::Coin',
                },
                {
                    input: '0x0041f9f9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
                    expectedNative:
                        '0x0041f9f9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
                },
                {
                    input: '0x41F9F9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
                    expectedNative:
                        '0x0041f9f9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
                },
                {
                    input: '0x1ec64aa5356180866521292ebefb778a16e2852380ff6425784ebc62fc98463f::cyb::CYB',
                    expectedNative:
                        '0x1ec64aa5356180866521292ebefb778a16e2852380ff6425784ebc62fc98463f::cyb::CYB',
                },
            ];

            for (const { input, expectedNative } of cases) {
                expect(parser.validateNative(input), input).toBe(true);
                const normalized = parser.parseNative(input);
                expect(normalizedHexSchema.safeParse(normalized).success).toBe(true);
                expect(isNormalizedMoveCoinType(normalized)).toBe(true);
                expect(parser.normalizedToNativeString(normalized)).toBe(expectedNative);
                expect(parser.normalizedToNative(normalized)).toEqual({
                    chainName: chain,
                    nativeAddress: expectedNative,
                });
                expect(parser.nativeToNormalized(expectedNative as `0x${string}`)).toBe(normalized);
                expect(parser.parseNativeToUnpaddedHex(input)).toBe(normalized);
            }
        });

        it('produces identical normalized hex for short, padded, and mixed-case package prefixes', () => {
            const shortApt = parser.parseNative('0x1::aptos_coin::AptosCoin');
            const paddedApt = parser.parseNative(
                '0x0000000000000000000000000000000000000000000000000000000000000001::aptos_coin::AptosCoin',
            );
            expect(paddedApt).toBe(shortApt);

            const shortWbtc = parser.parseNative(
                '0x41F9F9344CAC094454CD574E333C4FDB132D7BCC9379BCD4AAB485B2A63942::wbtc::WBTC',
            );
            const paddedWbtc = parser.parseNative(
                '0x0041f9f9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
            );
            expect(shortWbtc).toBe(paddedWbtc);
        });

        it('keeps distinct coin types under the same publisher package disjoint and preserves struct casing', () => {
            const pkg = '0xf22bede237a07e121b56d91a491eb7bcdfd1f5907926a9e58338f964a01b17fa';
            const rawPkgNorm = parser.parseNative(pkg);
            const usdc = parser.parseNative(`${pkg}::asset::usdc`);
            const usdt = parser.parseNative(`${pkg}::asset::usdt`);
            const usdcUpper = parser.parseNative(`${pkg}::asset::USDC`);

            expect(new Set([rawPkgNorm, usdc, usdt, usdcUpper]).size).toBe(4);
            expect(parser.normalizedToNativeString(usdc)).toBe(`${pkg}::asset::usdc`);
            expect(parser.normalizedToNativeString(usdcUpper)).toBe(`${pkg}::asset::USDC`);
        });

        it('refuses to convert Move coin types into raw address bytes', () => {
            const coinType = '0x1::aptos_coin::AptosCoin' as const;

            expect(() => parser.nativeToBytes(coinType)).toThrow(/not 32-byte addresses/i);
        });

        it('rejects invalid coin types, >32-byte raw hex, and malformed normalized coin types', () => {
            const encoded = encodeMoveCoinType('0x1::aptos_coin::AptosCoin');
            const invalidNativeInputs = [
                '0x1::aptos_coin',
                '0x1::aptos_coin::AptosCoin::Extra',
                '0x1::123bad::Coin',
                '0x1::asset::btc.b',
                '0x1::aptos_coin::AptosCoin<0x2::sui::SUI>',
                '1::aptos_coin::AptosCoin',
                `0x${'a'.repeat(65)}::asset::COIN`,
                `0x${'a'.repeat(65)}`,
                String(encoded),
            ];

            for (const bad of invalidNativeInputs) {
                expect(parser.validateNative(bad), bad).toBe(false);
                expect(() => parser.parseNative(bad), bad).toThrow();
            }

            const badNormalized = [
                `0x2${'0'.repeat(64)}3a3a613a3a62`,
                `0x1${'0'.repeat(64)}3a3a`,
                `0x1${'0'.repeat(64)}3a3a313a3a62`,
                `0x1${'0'.repeat(64)}3a3a613a3a622e63`,
                `0x1${'0'.repeat(64)}ff3a3a613a3a62`,
            ];

            for (const bad of badNormalized) {
                expect(isNormalizedMoveCoinType(bad), bad).toBe(false);
                expect(decodeNormalizedMoveCoinType(bad), bad).toBeUndefined();
                expect(
                    () => parser.normalizedToNativeString(bad as unknown as NormalizedHexString),
                    bad,
                ).toThrow(/not a valid encoded Move coin type/i);
            }
        });
    });

    it('rejects Move coin types on non-Move chains', () => {
        expect(addressParser(ChainName.ETHEREUM).validateNative('0x1::aptos_coin::AptosCoin')).toBe(
            false,
        );
        expect(addressParser(ChainName.INITIA).validateNative('0x1::aptos_coin::AptosCoin')).toBe(
            false,
        );
        expect(addressParser(ChainName.SOLANA).validateNative('0x1::aptos_coin::AptosCoin')).toBe(
            false,
        );
    });

    it('exposes Move coin type parsing helpers', () => {
        const candidate: string = '0x1::aptos_coin::AptosCoin';
        expect(isMoveCoinType(candidate)).toBe(true);
        if (isMoveCoinType(candidate)) {
            expectTypeOf(candidate).toEqualTypeOf<MoveCoinType>();
            expectTypeOf(candidate).not.toEqualTypeOf<HexString>();
        }
        expect(isMoveCoinType('0x1')).toBe(false);
        const decoded = decodeNormalizedMoveCoinType(encodeMoveCoinType(candidate));
        expectTypeOf(decoded).toEqualTypeOf<MoveCoinType | undefined>();
        expect(decoded).toBe('0x1::aptos_coin::AptosCoin');
        expect(parseMoveCoinType('0x0001::aptos_coin::AptosCoin')).toEqual({
            canonical: '0x1::aptos_coin::AptosCoin',
            packageAddress: '0x1',
            moduleName: 'aptos_coin',
            structName: 'AptosCoin',
        });
        expect(parseMoveCoinType('0xabcd::mid::Coin')).toEqual({
            canonical:
                '0x000000000000000000000000000000000000000000000000000000000000abcd::mid::Coin',
            packageAddress: '0x000000000000000000000000000000000000000000000000000000000000abcd',
            moduleName: 'mid',
            structName: 'Coin',
        });
        expect(
            parseMoveCoinType(
                '0x41F9F9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
            ),
        ).toEqual({
            canonical:
                '0x0041f9f9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942::wbtc::WBTC',
            packageAddress: '0x0041f9f9344cac094454cd574e333c4fdb132d7bcc9379bcd4aab485b2a63942',
            moduleName: 'wbtc',
            structName: 'WBTC',
        });
        expect(parseMoveCoinType('0x8b10::asset::btc.b')).toBeUndefined();
    });
});
