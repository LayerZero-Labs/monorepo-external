import { Address } from '@ton/core';
import * as bs58 from 'bs58';
import { describe, expect, it } from 'vitest';

import type { NormalizedHexString } from '@layerzerolabs/common-chain-model';
import { NORMALIZED_HEX_ZERO, normalizeHex } from '@layerzerolabs/common-chain-model';
import {
    bytesToHexPrefixed,
    hexToBytes,
    hexZeroPad,
    tileHex,
} from '@layerzerolabs/common-encoding-utils';
import {
    ChainName,
    type InitiaString,
    type StellarString,
    type TonString,
} from '@layerzerolabs/layerzero-definitions';

import {
    addressParser,
    sentinelNativeFromLabel,
    sentinelNormalizedFromLabel,
} from '../src/addressParser';

let rngState = 0x2545f491;
const random = (): number => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 2 ** 32;
};

const randomBytes = (length: number): Uint8Array => {
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
        bytes[i] = Math.floor(random() * 256);
    }
    return bytes;
};

const randomHex = (byteLength: number): NormalizedHexString => {
    return normalizeHex(bytesToHexPrefixed(randomBytes(byteLength)));
};

const runPropertyTest = <T>(fn: () => T, iterations = 100): void => {
    for (let i = 0; i < iterations; i++) {
        fn();
    }
};

describe('addressParser - hex/EVM chains', () => {
    const evmChains = [ChainName.ETHEREUM, ChainName.AVALANCHE, ChainName.BSC, ChainName.POLYGON];

    evmChains.forEach((chain) => {
        describe(chain, () => {
            const chainAddressParser = addressParser(chain);

            it('maintains roundtrip invariant: hex -> native -> hex', () => {
                runPropertyTest(() => {
                    const input = randomHex(20);
                    const native = chainAddressParser.normalizedToNative(input);
                    const back = chainAddressParser.nativeToNormalized(native);
                    expect(back).toBe(input);
                });
            });

            it('maintains byte representation consistency', () => {
                runPropertyTest(() => {
                    const input = randomHex(20);
                    const nativeStr = chainAddressParser.normalizedToNativeString(input);
                    const bytesFromHex = hexToBytes(nativeStr);
                    const nativeBytes = chainAddressParser.nativeToBytes(nativeStr);

                    expect(nativeBytes).toEqual(bytesFromHex);
                });
            });

            it('correctly pads addresses', () => {
                runPropertyTest(() => {
                    const byteLength = Math.floor(random() * 20) + 1;
                    const input = randomHex(byteLength);
                    const native = chainAddressParser.normalizedToNative(input);
                    expect(native.nativeAddress.length).toBe(42);
                    expect(native.chainName).toBe(chain);
                });
            });
        });
    });

    it('formats EVM normalized addresses with EIP-55 checksum', () => {
        const evmAddressParser = addressParser(ChainName.ETHEREUM);
        const usdc = normalizeHex('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48');
        expect(evmAddressParser.normalizedToNativeString(usdc)).toBe(
            '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        );
        expect(evmAddressParser.normalizedToNative(usdc)).toEqual({
            nativeAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            chainName: ChainName.ETHEREUM,
        });
    });

    it('handles edge cases', () => {
        const evmAddressParser = addressParser(ChainName.ETHEREUM);

        const empty = normalizeHex('0x');
        expect(evmAddressParser.normalizedToNative(empty).nativeAddress.length).toBe(42);

        const max = sentinelNormalizedFromLabel(ChainName.ETHEREUM, 'ff');
        expect(evmAddressParser.nativeToNormalized(evmAddressParser.normalizedToNative(max))).toBe(
            max,
        );

        const single = normalizeHex('0x01');
        expect(evmAddressParser.normalizedToNative(single).nativeAddress).toBe(
            hexZeroPad('0x01', 20),
        );
    });
});

describe('addressParser - base58 chains (Solana)', () => {
    const solanaAddressParser = addressParser(ChainName.SOLANA);
    const SOLANA_ZERO_ADDRESS = '11111111111111111111111111111111';

    it('maintains roundtrip invariant: hex -> base58 -> hex', () => {
        runPropertyTest(() => {
            const byteLength = Math.floor(random() * 32) + 1;
            const input = randomHex(byteLength);
            const native = solanaAddressParser.normalizedToNative(input);
            const back = solanaAddressParser.nativeToNormalized(native);
            expect(back).toBe(input);
        });
    });

    it('maintains base58 encoding consistency', () => {
        runPropertyTest(() => {
            const bytes = randomBytes(32);
            const nativeStr = solanaAddressParser.normalizedToNativeString(
                normalizeHex(bytesToHexPrefixed(bytes)),
            );
            const expectedBase58 = bs58.encode(bytes);
            expect(nativeStr).toBe(expectedBase58);

            const nativeBytes = solanaAddressParser.nativeToBytes(nativeStr);
            expect(nativeBytes).toEqual(bs58.decode(expectedBase58));
        });
    });

    it('converts normalized zero to the default public key', () => {
        const native = solanaAddressParser.normalizedToNative(NORMALIZED_HEX_ZERO);

        expect(native.nativeAddress).toBe(SOLANA_ZERO_ADDRESS);
        expect(solanaAddressParser.normalizedToNativeString(NORMALIZED_HEX_ZERO)).toBe(
            SOLANA_ZERO_ADDRESS,
        );
        expect(solanaAddressParser.nativeToBytes(native)).toHaveLength(32);
        expect(solanaAddressParser.nativeToNormalized(native)).toBe(NORMALIZED_HEX_ZERO);
    });

    it('round-trips variable-width normalized values', () => {
        runPropertyTest(() => {
            const byteLength = Math.floor(random() * 32) + 1;
            const input = randomHex(byteLength);
            const native = solanaAddressParser.normalizedToNativeString(input);
            expect(solanaAddressParser.nativeToNormalized(native)).toBe(input);
        });
    });

    it('handles edge cases', () => {
        const single = normalizeHex('0x01');
        const singleNative = solanaAddressParser.normalizedToNative(single);
        expect(solanaAddressParser.nativeToNormalized(singleNative)).toBe(single);

        const empty = normalizeHex('0x');
        expect(() => solanaAddressParser.normalizedToNative(empty)).not.toThrow();

        const full32 = randomHex(32);
        const native32 = solanaAddressParser.normalizedToNative(full32);
        expect(solanaAddressParser.nativeToNormalized(native32)).toBe(full32);
    });
});

describe('addressParser - chain validation', () => {
    it('validates chain names for NativeAddress objects', () => {
        const evmAddressParser = addressParser(ChainName.ETHEREUM);
        const solanaAddressParser = addressParser(ChainName.SOLANA);

        const evmAddress = evmAddressParser.normalizedToNative(randomHex(20));
        const solanaAddress = solanaAddressParser.normalizedToNative(randomHex(32));

        expect(() => solanaAddressParser.nativeToNormalized(evmAddress as any)).toThrow(
            /Cannot convert/,
        );
        expect(() => evmAddressParser.nativeToNormalized(solanaAddress as any)).toThrow(
            /Cannot convert/,
        );
    });

    it('accepts string addresses without validation', () => {
        const evmAddressParser = addressParser(ChainName.ETHEREUM);
        const randomAddress = sentinelNativeFromLabel(ChainName.ETHEREUM, 'ab');

        const result = evmAddressParser.nativeToNormalized(randomAddress as any);
        expect(result).toBe(normalizeHex(randomAddress as any));

        const bytes = evmAddressParser.nativeToBytes(randomAddress as any);
        expect(bytes).toEqual(hexToBytes(randomAddress));
    });
});

describe('addressParser - TON', () => {
    const tonAddressParser = addressParser(ChainName.TON);

    it('maintains roundtrip invariant: hex -> ton address -> hex', () => {
        runPropertyTest(() => {
            const byteLength = Math.floor(random() * 32) + 1;
            const input = randomHex(byteLength);
            const native = tonAddressParser.normalizedToNative(input);
            const back = tonAddressParser.nativeToNormalized(native);

            expect(input).toBe(back);
        });
    });

    it('handles edge cases', () => {
        const zero = normalizeHex('0x0');
        const zeroNative = tonAddressParser.normalizedToNative(zero);
        expect(() => tonAddressParser.nativeToNormalized(zeroNative)).not.toThrow();

        const large = normalizeHex(tileHex('ff', 64));
        const largeNative = tonAddressParser.normalizedToNative(large);
        const largeBack = tonAddressParser.nativeToNormalized(largeNative);
        expect(BigInt(largeBack as any)).toBe(BigInt(large as any));

        const single = normalizeHex('0x01');
        const singleNative = tonAddressParser.normalizedToNative(single);
        const singleBack = tonAddressParser.nativeToNormalized(singleNative);
        expect(BigInt(singleBack as any)).toBe(1n);
    });

    it('validates native addresses', () => {
        const validAddress = tonAddressParser.normalizedToNative(randomHex(32));
        expect(tonAddressParser.validateNative(validAddress.nativeAddress)).toBe(true);

        expect(tonAddressParser.validateNative('invalid-ton-address')).toBe(false);
    });

    describe('strict native format', () => {
        const hash = 'ab'.repeat(32);
        const normalized = normalizeHex(`0x${hash}`);
        const address = Address.parse(`0:${hash}`);
        const raw = `0:${hash}`;
        const bounceable = address.toString();
        const nonBounceable = address.toString({ bounceable: false });
        const testnet = address.toString({ testOnly: true });

        it.each([
            ['bounceable friendly', bounceable],
            ['non-bounceable friendly', nonBounceable],
            ['testnet friendly', testnet],
            ['raw', raw],
            ['raw upper-case', raw.toUpperCase()],
        ])('accepts the %s form and normalizes it to the account hash', (_label, native) => {
            expect(tonAddressParser.validateNative(native)).toBe(true);
            expect(tonAddressParser.parseNative(native)).toBe(normalized);
            expect(tonAddressParser.nativeToNormalized(native as TonString)).toBe(normalized);
        });

        it.each([
            ['0x hex', `0x${hash}`],
            ['bare hex', hash],
            ['base58', bs58.encode(hexToBytes(`0x${hash}`))],
            ['a bad checksum', `${bounceable.slice(0, -1)}${bounceable.endsWith('A') ? 'B' : 'A'}`],
            ['an empty string', ''],
            ['undefined', undefined],
        ])('rejects %s', (_label, native) => {
            expect(tonAddressParser.validateNative(native)).toBe(false);
            expect(() => tonAddressParser.parseNative(native)).toThrow();
        });

        it('returns the bounceable friendly form from normalizedToNative', () => {
            expect(tonAddressParser.normalizedToNativeString(normalized)).toBe(bounceable);
        });

        it('normalizes a TON Address without going through a native string', () => {
            expect(tonAddressParser.tonToNormalized(address)).toBe(normalized);
        });
    });
});

describe('addressParser - Initia', () => {
    const initiaAddressParser = addressParser(ChainName.INITIA);

    it('pads native bytes to 32 bytes when the address has a leading zero nibble', () => {
        const leadingZeroNibble = `0x0${'b'.repeat(63)}` as InitiaString;

        const bytes = initiaAddressParser.nativeToBytes(leadingZeroNibble)!;

        expect(bytes.length).toBe(32);
        expect(bytesToHexPrefixed(bytes)).toBe(leadingZeroNibble);
    });

    it('keeps native bytes at 32 bytes when the address has no leading zeros', () => {
        const noLeadingZeros = `0x${'b'.repeat(64)}` as InitiaString;

        const bytes = initiaAddressParser.nativeToBytes(noLeadingZeros)!;

        expect(bytes.length).toBe(32);
        expect(bytesToHexPrefixed(bytes)).toBe(noLeadingZeros);
    });
});

describe('addressParser - Stellar', () => {
    const stellarAddressParser = addressParser(ChainName.STELLAR);

    const validTestAddresses = {
        account: 'GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ' as StellarString,

        contract: 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA' as StellarString,

        muxed: 'MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAACJUQ' as StellarString,

        liquidityPool: 'LA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUPJN' as StellarString,

        claimableBalance:
            'BAAD6DBUX6J22DMZOHIEZTEQ64CVCHEDRKWZONFEUL5Q26QD7R76RGR4TU' as StellarString,

        signedPayload:
            'PA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAQACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB6IBZGM' as StellarString,
    };

    describe('roundtrip conversions', () => {
        it('maintains roundtrip invariant for account addresses (G...)', () => {
            const stellarAddress = validTestAddresses.account;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const native = stellarAddressParser.normalizedToNative(normalized)!;

            expect(native.nativeAddress).toBe(stellarAddress);
            expect(native.chainName).toBe(ChainName.STELLAR);
        });

        it('maintains roundtrip invariant for contract addresses (C...)', () => {
            const stellarAddress = validTestAddresses.contract;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const native = stellarAddressParser.normalizedToNative(normalized)!;

            expect(native.nativeAddress).toBe(stellarAddress);
        });

        it('maintains roundtrip invariant for muxed addresses (M...)', () => {
            const stellarAddress = validTestAddresses.muxed;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const native = stellarAddressParser.normalizedToNative(normalized)!;

            expect(native.nativeAddress).toBe(stellarAddress);
        });

        it('maintains roundtrip invariant for liquidity pool addresses (L...)', () => {
            const stellarAddress = validTestAddresses.liquidityPool;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const native = stellarAddressParser.normalizedToNative(normalized)!;

            expect(native.nativeAddress).toBe(stellarAddress);
        });

        it('maintains roundtrip invariant for claimable balance addresses (B...)', () => {
            const stellarAddress = validTestAddresses.claimableBalance;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const native = stellarAddressParser.normalizedToNative(normalized)!;

            expect(native.nativeAddress).toBe(stellarAddress);
        });

        it('maintains roundtrip invariant for signed payload (P...)', () => {
            const stellarAddress = validTestAddresses.signedPayload;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const native = stellarAddressParser.normalizedToNative(normalized)!;

            expect(native.nativeAddress).toBe(stellarAddress);
        });
    });

    describe('validation', () => {
        it('validates all valid Stellar address types', () => {
            expect(stellarAddressParser.validateNative(validTestAddresses.account)).toBe(true);
            expect(stellarAddressParser.validateNative(validTestAddresses.contract)).toBe(true);
            expect(stellarAddressParser.validateNative(validTestAddresses.muxed)).toBe(true);
            expect(stellarAddressParser.validateNative(validTestAddresses.liquidityPool)).toBe(
                true,
            );
            expect(stellarAddressParser.validateNative(validTestAddresses.claimableBalance)).toBe(
                true,
            );
            expect(stellarAddressParser.validateNative(validTestAddresses.signedPayload)).toBe(
                true,
            );
        });

        it('rejects invalid Stellar addresses', () => {
            const invalidAddresses = [
                'GAAAAAAAACGC6',
                'GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZA',
                'G47QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVP2I',
                'invalid-stellar-address',
                '',
                '0x1234567890abcdef',
            ];

            invalidAddresses.forEach((addr) => {
                expect(stellarAddressParser.validateNative(addr)).toBe(false);
            });
        });

        it('rejects undefined addresses', () => {
            expect(stellarAddressParser.validateNative(undefined)).toBe(false);
        });
    });

    describe('ASCII encoding/decoding', () => {
        it('converts Stellar address to UTF-8 bytes correctly', () => {
            const stellarAddress = validTestAddresses.account;
            const bytes = stellarAddressParser.nativeToBytes(stellarAddress)!;

            const decoder = new TextDecoder();
            const decoded = decoder.decode(bytes);
            expect(decoded).toBe(stellarAddress);
        });

        it('preserves address length in byte representation', () => {
            const accountBytes = stellarAddressParser.nativeToBytes(validTestAddresses.account)!;
            expect(accountBytes.length).toBe(56);

            const muxedBytes = stellarAddressParser.nativeToBytes(validTestAddresses.muxed)!;
            expect(muxedBytes.length).toBe(69);

            const payloadBytes = stellarAddressParser.nativeToBytes(
                validTestAddresses.signedPayload,
            )!;
            expect(payloadBytes.length).toBeGreaterThan(69);
        });

        it('normalizedToNativeString returns the address string', () => {
            const stellarAddress = validTestAddresses.account;
            const normalized = stellarAddressParser.nativeToNormalized(stellarAddress);
            const nativeString = stellarAddressParser.normalizedToNativeString(normalized);

            expect(nativeString).toBe(stellarAddress);
        });

        it('normalizedToNativeString throws for non-StrKey hex', () => {
            expect(() =>
                stellarAddressParser.normalizedToNativeString(normalizeHex(tileHex('ab', 64))),
            ).toThrow(/Cannot convert/);
            expect(() =>
                stellarAddressParser.normalizedToNative(normalizeHex('0xdeadbeef')),
            ).toThrow(/Cannot convert/);
        });
    });

    describe('parseNative', () => {
        it('throws on invalid addresses', () => {
            expect(() => stellarAddressParser.parseNative('invalid-stellar-address')).toThrow(
                /Cannot convert/,
            );
        });

        it('does not treat a peer bytes32 payload as a native address', () => {
            expect(() => stellarAddressParser.parseNative(tileHex('00', 64))).toThrow(
                /Cannot convert/,
            );
        });

        it('parseNativeToUnpaddedHex returns hex string', () => {
            const stellarAddress = validTestAddresses.account;
            const hex = stellarAddressParser.parseNativeToUnpaddedHex(stellarAddress);

            expect(hex).toMatch(/^0x[0-9a-f]+$/);
            expect(hex).toBe(stellarAddressParser.parseNative(stellarAddress));
        });
    });

    describe('address type preservation', () => {
        it('preserves address type information through conversion', () => {
            const addresses = [
                { addr: validTestAddresses.account, prefix: 'G' },
                { addr: validTestAddresses.contract, prefix: 'C' },
                { addr: validTestAddresses.muxed, prefix: 'M' },
                { addr: validTestAddresses.liquidityPool, prefix: 'L' },
                { addr: validTestAddresses.claimableBalance, prefix: 'B' },
                { addr: validTestAddresses.signedPayload, prefix: 'P' },
            ];

            addresses.forEach(({ addr, prefix }) => {
                const normalized = stellarAddressParser.nativeToNormalized(addr);
                const recovered = stellarAddressParser.normalizedToNative(normalized)!;

                expect(recovered.nativeAddress.startsWith(prefix)).toBe(true);
                expect(recovered.nativeAddress).toBe(addr);
            });
        });
    });

    describe('edge cases', () => {
        it('handles ChainNativeAddress objects', () => {
            const nativeObj = {
                chainName: ChainName.STELLAR as const,
                nativeAddress: validTestAddresses.account,
            };

            const normalized = stellarAddressParser.nativeToNormalized(nativeObj);
            expect(normalized).toMatch(/^0x[0-9a-f]+$/);
        });

        it('returns undefined for undefined inputs', () => {
            expect(stellarAddressParser.normalizedToNative(undefined)).toBeUndefined();
            expect(stellarAddressParser.normalizedToNativeString(undefined)).toBeUndefined();
            expect(stellarAddressParser.nativeToNormalized(undefined)).toBeUndefined();
            expect(stellarAddressParser.nativeToBytes(undefined)).toBeUndefined();
        });
    });
});

describe('addressParser - sentinelFromLabel', () => {
    const SENTINEL_LABEL = 'c0';
    const SENTINEL_LABEL_WIDE = 'c1da';

    it('tiles a 1-byte label across a 20-byte EVM address', () => {
        expect(sentinelNativeFromLabel(ChainName.ETHEREUM, SENTINEL_LABEL)).toBe(
            '0xC0C0c0c0C0C0c0c0c0C0c0C0C0C0C0C0C0C0c0c0',
        );
    });

    it('tiles a multi-byte label, truncating to the address width', () => {
        expect(sentinelNativeFromLabel(ChainName.ETHEREUM, SENTINEL_LABEL_WIDE)).toBe(
            '0xC1dAC1daC1dAc1dAc1dac1Dac1Dac1Dac1dAC1Da',
        );
    });

    it('uses a 32-byte hex for non-EVM/Solana chains (Aptos)', () => {
        expect(sentinelNativeFromLabel(ChainName.APTOS, SENTINEL_LABEL)).toBe(
            tileHex(SENTINEL_LABEL, 64),
        );
    });

    it('produces a base58 Solana address that round-trips to the tiled 32 bytes', () => {
        const native = sentinelNativeFromLabel(ChainName.SOLANA, SENTINEL_LABEL);
        expect([...bs58.decode(native)]).toEqual([...hexToBytes(tileHex(SENTINEL_LABEL, 64))]);
    });

    it.each([
        ChainName.ETHEREUM,
        ChainName.TRON,
        ChainName.TRONDEV,
        ChainName.APTOS,
        ChainName.SOLANA,
        ChainName.STARKNET,
        ChainName.TON,
        ChainName.INITIA,
        ChainName.STELLAR,
        ChainName.CANTON,
    ] as const)('round-trips sentinel addresses for %s', (chainName) => {
        const parser = addressParser(chainName);
        const native = sentinelNativeFromLabel(chainName, SENTINEL_LABEL);
        const normalized = sentinelNormalizedFromLabel(chainName, SENTINEL_LABEL);

        expect(parser.validateNative(native)).toBe(true);
        expect(parser.parseNative(native)).toBe(normalized);
        expect(parser.normalizedToNativeString(normalized)).toBe(native);
    });

    it('builds a Canton party sentinel with the trailing 01 discriminator', () => {
        const normalized = sentinelNormalizedFromLabel(ChainName.CANTON, SENTINEL_LABEL);

        expect(String(normalized).endsWith('01')).toBe(true);
        expect(sentinelNativeFromLabel(ChainName.CANTON, SENTINEL_LABEL)).toMatch(
            /^<<CANTON_PARTY::c0::1220(?:c0){32}>>$/,
        );
    });

    it('builds a Stellar contract sentinel from tiled 32-byte payload', () => {
        const native = sentinelNativeFromLabel(ChainName.STELLAR, SENTINEL_LABEL);

        expect(native.startsWith('C')).toBe(true);
    });

    const LEADING_ZERO_LABEL_ERROR = /leading zero nibble/;

    it.each([ChainName.ETHEREUM, ChainName.CANTON, ChainName.STARKNET] as const)(
        'rejects sentinel labels starting with a leading zero nibble on %s',
        (chainName) => {
            for (const label of ['00', '0a'] as const) {
                expect(() => sentinelNormalizedFromLabel(chainName, label)).toThrow(
                    LEADING_ZERO_LABEL_ERROR,
                );
                expect(() => sentinelNativeFromLabel(chainName, label)).toThrow(
                    LEADING_ZERO_LABEL_ERROR,
                );
            }
        },
    );
});

describe('addressParser - Tron chains', () => {
    const TRON_BASE58 = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const TRON_HEX = '0xa614f803b6fd780986a42c78ec9c7f77e6ded13c';
    const TRON_HEX_41 = '41a614f803b6fd780986a42c78ec9c7f77e6ded13c';
    const TRON_ZERO_BASE58 = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
    const TRON_ZERO_HEX = '0x0000000000000000000000000000000000000000';

    describe.each([ChainName.TRON, ChainName.TRONDEV] as const)('%s', (chainName) => {
        const parser = addressParser(chainName);

        it.each([
            ['0x hex', TRON_HEX as `0x${string}`],
            ['mixed-case 0x hex', '0xA614F803b6fd780986a42c78ec9c7f77e6ded13C' as `0x${string}`],
            [
                'zero-padded 32-byte 0x hex',
                `0x000000000000000000000000${TRON_HEX.slice(2)}` as `0x${string}`,
            ],
        ])('validates and parses %s as native hex', (_, input) => {
            expect(parser.validateNative(input)).toBe(true);
            expect(parser.parseNative(input)).toBe(normalizeHex(TRON_HEX));
            expect(parser.nativeToNormalized(input)).toBe(normalizeHex(TRON_HEX));
            expect(parser.nativeToBytes(input)).toEqual(hexToBytes(TRON_HEX));
        });

        it.each([
            ['base58check', TRON_BASE58],
            ['41-prefixed hex', TRON_HEX_41],
        ])('parses %s while validateNative remains HexString-only', (_, input) => {
            expect(parser.validateNative(input)).toBe(false);
            expect(parser.parseNative(input)).toBe(normalizeHex(TRON_HEX));
            expect(parser.nativeToNormalized(input as `0x${string}`)).toBe(normalizeHex(TRON_HEX));
            expect(parser.nativeToBytes(input as `0x${string}`)).toEqual(hexToBytes(TRON_HEX));
        });

        it('formats normalized addresses as 20-byte 0x hex for native and Base58Check for display', () => {
            const normalized = normalizeHex(TRON_HEX);
            expect(parser.normalizedToNativeString(normalized)).toBe(TRON_HEX);
            expect(parser.normalizedToNative(normalized)).toEqual({
                nativeAddress: TRON_HEX,
                chainName,
            });
            expect(parser.normalizedToDisplayString(normalized)).toBe(TRON_BASE58);
            expect(parser.parseNative(parser.normalizedToDisplayString(normalized))).toBe(
                normalized,
            );
        });

        it('formats the zero address as 20-byte 0x hex for native and T9y... for display', () => {
            expect(parser.normalizedToNativeString(NORMALIZED_HEX_ZERO)).toBe(TRON_ZERO_HEX);
            expect(parser.normalizedToDisplayString(NORMALIZED_HEX_ZERO)).toBe(TRON_ZERO_BASE58);
            expect(parser.parseNative(TRON_ZERO_BASE58)).toBe(NORMALIZED_HEX_ZERO);
            expect(parser.parseNative('0x0')).toBe(NORMALIZED_HEX_ZERO);
            expect(parser.nativeToBytes(TRON_ZERO_BASE58 as `0x${string}`)).toEqual(
                new Uint8Array(20),
            );
            expect(parser.nativeToBytes('0x1')).toEqual(hexToBytes(hexZeroPad('0x1', 20)));
        });

        it.each([
            ['bad checksum', `${TRON_BASE58.slice(0, -1)}u`],
            ['wrong version byte (0x42)', 'TpSyGx2w2bR9GdrDrYtrYwbvSPhwSmg7ER'],
            ['invalid base58 character', `${TRON_BASE58.slice(0, 3)}0${TRON_BASE58.slice(4)}`],
            ['too short base58', TRON_BASE58.slice(0, -1)],
            ['Solana base58 address', '76y77prsiCMvXMjuoZ5VRrhG5qYBrUMYTE5WgHqgjEn6'],
            ['41-prefixed hex too short', `41${'ab'.repeat(19)}`],
            ['41-prefixed hex too long', `41${'ab'.repeat(21)}`],
            ['over-20-byte hex', `0x${'ab'.repeat(32)}`],
            ['bare hex without 0x or 41 prefix', TRON_HEX.slice(2)],
            ['empty 0x prefix', '0x'],
            ['empty string', ''],
            ['undefined', undefined],
        ])('rejects invalid input: %s', (_, invalid) => {
            expect(parser.validateNative(invalid)).toBe(false);
            expect(() => parser.parseNative(invalid)).toThrow(/Cannot convert/);
        });

        it('returns undefined for undefined optional inputs', () => {
            expect(parser.normalizedToNative(undefined)).toBeUndefined();
            expect(parser.normalizedToNativeString(undefined)).toBeUndefined();
            expect(parser.normalizedToDisplayString(undefined)).toBeUndefined();
            expect(parser.nativeToNormalized(undefined)).toBeUndefined();
            expect(parser.nativeToBytes(undefined)).toBeUndefined();
        });
    });
});

describe('addressParser - normalizedToDisplayString on non-Tron chains', () => {
    it.each([ChainName.ETHEREUM, ChainName.SEPOLIA, ChainName.HEDERA, ChainName.IOTA] as const)(
        'returns EIP-55 checksummed 20-byte hex for %s',
        (chainName) => {
            const parser = addressParser(chainName);
            const usdc = normalizeHex('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48');
            expect(parser.normalizedToDisplayString(usdc)).toBe(
                '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            );
            expect(parser.normalizedToDisplayString(NORMALIZED_HEX_ZERO)).toBe(
                '0x0000000000000000000000000000000000000000',
            );
            expect(parser.normalizedToDisplayString(undefined)).toBeUndefined();
        },
    );

    it.each([ChainName.APTOS, ChainName.MOVEMENT, ChainName.SUI, ChainName.IOTAL1] as const)(
        'returns lowercase 32-byte padded hex for %s',
        (chainName) => {
            const parser = addressParser(chainName);
            const normalized = sentinelNormalizedFromLabel(chainName, 'ab');
            expect(parser.normalizedToDisplayString(normalized)).toBe(
                parser.normalizedToNativeString(normalized),
            );
            expect(parser.normalizedToDisplayString(normalized)).toMatch(/^0x[0-9a-f]{64}$/);
            expect(parser.normalizedToDisplayString(undefined)).toBeUndefined();
        },
    );

    it('returns EQ… by default/mainnet and kQ… for testnet on TON', () => {
        const parser = addressParser(ChainName.TON);
        const mainnetFriendly = 'EQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74p4q2';
        const testnetFriendly = 'kQDtFpEwcFAEcRe5mLVh2N6C0x-_hJEM7W61_JLnSF74pzE8';
        const normalized = parser.parseNative(mainnetFriendly);

        expect(parser.normalizedToDisplayString(normalized)).toBe(mainnetFriendly);
        expect(
            parser.normalizedToDisplayString(normalized, { networkEnvironment: 'mainnet' }),
        ).toBe(mainnetFriendly);
        expect(
            parser.normalizedToDisplayString(normalized, { networkEnvironment: 'testnet' }),
        ).toBe(testnetFriendly);
        expect(parser.parseNative(testnetFriendly)).toBe(normalized);
        expect(parser.normalizedToDisplayString(undefined)).toBeUndefined();
    });

    it('returns 32-byte zero-padded hex for Starknet', () => {
        const parser = addressParser(ChainName.STARKNET);
        const normalized = normalizeHex('0x1a2b');
        const display = parser.normalizedToDisplayString(normalized);
        expect(display).toBe(hexZeroPad('0x1a2b', 32));
        expect(parser.parseNative(display)).toBe(normalized);
        expect(parser.normalizedToDisplayString(undefined)).toBeUndefined();
    });

    it.each([ChainName.SOLANA, ChainName.INITIA, ChainName.STELLAR, ChainName.CANTON] as const)(
        'matches normalizedToNativeString for %s',
        (chainName) => {
            const parser = addressParser(chainName);
            const normalized = sentinelNormalizedFromLabel(chainName, 'c0');
            expect(parser.normalizedToDisplayString(normalized)).toBe(
                parser.normalizedToNativeString(normalized),
            );
            expect(parser.normalizedToDisplayString(undefined)).toBeUndefined();
        },
    );
});
