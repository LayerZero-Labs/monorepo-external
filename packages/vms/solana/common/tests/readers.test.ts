import {
    ExtensionType,
    MINT_SIZE,
    MintLayout,
    MULTISIG_SIZE,
    MultisigLayout,
    TOKEN_2022_PROGRAM_ID as SPL_TOKEN_2022_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import { PublicKey } from '@solana/web3.js';
import { describe, expect, it, vi } from 'vitest';

import { DvnProgram, EndpointPDADeriver, EndpointProgram } from '@layerzerolabs/lz-solana-sdk-v2';

import {
    decodeMetaplexSymbol,
    decodeSolanaDvnConfigAccount,
    decodeToken2022Symbol,
    hasSolanaMintAuthority,
    isSingleOftProgram,
    readSolanaOappEndpointEid,
} from '../src/readers';

const makeAccountInfo = (owner: PublicKey, data: Buffer) => ({
    data,
    executable: false,
    lamports: 1,
    owner,
    rentEpoch: 0,
});

describe('Solana common readers', () => {
    it('identifies single-OFT programs using object parameters', () => {
        const programId = new PublicKey(Buffer.alloc(32, 7));
        const [store] = PublicKey.findProgramAddressSync([Buffer.from('OFT', 'utf8')], programId);
        expect(isSingleOftProgram({ programId, oftConfig: store })).toBe(true);
        expect(
            isSingleOftProgram({ programId, oftConfig: new PublicKey(Buffer.alloc(32, 9)) }),
        ).toBe(false);
    });

    it('decodes Solana DvnConfig accounts via SDK beet deserializer and rejects bad discriminators or truncated buffers', () => {
        const pubkey64 = Array.from(Buffer.alloc(64, 0xaa));
        const [buf] = DvnProgram.DvnConfig.fromArgs({
            vid: 1,
            bump: 255,
            multisig: { signers: [pubkey64], quorum: 2 },
            acl: { allowList: [], denyList: [] },
            paused: false,
            msglibs: [],
            admins: [],
            priceFeed: PublicKey.default,
            dstConfigs: [],
            defaultMultiplierBps: 10000,
        }).serialize();

        const decoded = decodeSolanaDvnConfigAccount(buf);
        expect(decoded?.quorum).toBe(2);
        expect(decoded?.signerPubkeys).toHaveLength(1);
        expect(Buffer.from(decoded!.signerPubkeys[0]!).equals(Buffer.from(pubkey64))).toBe(true);

        expect(decodeSolanaDvnConfigAccount(Buffer.alloc(10))).toBeNull();
        const badDisc = Buffer.from(buf);
        badDisc[0] = 0;
        expect(decodeSolanaDvnConfigAccount(badDisc)).toBeNull();
    });

    it('decodes Metaplex and Token-2022 TokenMetadata symbols', () => {
        const name = Buffer.from('USD Coin\0');
        const sym = Buffer.from('USDC\0');
        const meta = Buffer.alloc(65 + 4 + name.length + 4 + sym.length);
        meta.writeUInt32LE(name.length, 65);
        name.copy(meta, 69);
        meta.writeUInt32LE(sym.length, 69 + name.length);
        sym.copy(meta, 73 + name.length);
        expect(decodeMetaplexSymbol(meta)).toBe('USDC');

        const extPayload = Buffer.alloc(64 + 4 + name.length + 4 + sym.length);
        extPayload.writeUInt32LE(name.length, 64);
        name.copy(extPayload, 68);
        extPayload.writeUInt32LE(sym.length, 68 + name.length);
        sym.copy(extPayload, 72 + name.length);
        const t22 = Buffer.alloc(166 + 4 + extPayload.length);
        t22[165] = 1;
        t22.writeUInt16LE(ExtensionType.TokenMetadata, 166);
        t22.writeUInt16LE(extPayload.length, 168);
        extPayload.copy(t22, 170);
        expect(decodeToken2022Symbol(t22)).toBe('USDC');
    });

    it('reads oappEndpointEid via EndpointPDADeriver and SDK account deserializers', async () => {
        const oapp = new PublicKey(Buffer.alloc(32, 3));
        const endpointProgramId = new PublicKey(EndpointProgram.PROGRAM_ID);
        const deriver = new EndpointPDADeriver(endpointProgramId);
        const [registryPda] = deriver.oappRegistry(oapp);
        const [settingsPda] = deriver.setting();

        const regBuf = Buffer.alloc(41);
        Buffer.from(EndpointProgram.accounts.oAppRegistryDiscriminator).copy(regBuf, 0);
        const setBuf = Buffer.alloc(46);
        Buffer.from(EndpointProgram.accounts.endpointSettingsDiscriminator).copy(setBuf, 0);
        setBuf.writeUInt32LE(30168, 8);

        const connection = {
            getAccountInfo: vi.fn().mockImplementation(async (pk: PublicKey) => {
                if (pk.equals(registryPda)) return makeAccountInfo(endpointProgramId, regBuf);
                if (pk.equals(settingsPda)) return makeAccountInfo(endpointProgramId, setBuf);
                return null;
            }),
        };

        await expect(
            readSolanaOappEndpointEid({
                provider: { connection } as never,
                oappAddress: oapp.toBase58(),
            }),
        ).resolves.toBe(30168);
    });

    it('checks SPL mint authority directly and via SPL multisig signers', async () => {
        const mint = new PublicKey(Buffer.alloc(32, 11));
        const oftStore = new PublicKey(Buffer.alloc(32, 12));
        const oftProgramId = new PublicKey(Buffer.alloc(32, 13));
        const multisig = new PublicKey(Buffer.alloc(32, 14));

        const mintBuf = Buffer.alloc(MINT_SIZE);
        MintLayout.encode(
            {
                mintAuthorityOption: 1,
                mintAuthority: multisig,
                supply: 0n,
                decimals: 6,
                isInitialized: true,
                freezeAuthorityOption: 0,
                freezeAuthority: PublicKey.default,
            },
            mintBuf,
        );
        const multisigBuf = Buffer.alloc(MULTISIG_SIZE);
        MultisigLayout.encode(
            {
                m: 1,
                n: 1,
                isInitialized: true,
                signer1: oftStore,
                signer2: PublicKey.default,
                signer3: PublicKey.default,
                signer4: PublicKey.default,
                signer5: PublicKey.default,
                signer6: PublicKey.default,
                signer7: PublicKey.default,
                signer8: PublicKey.default,
                signer9: PublicKey.default,
                signer10: PublicKey.default,
                signer11: PublicKey.default,
            },
            multisigBuf,
        );

        const sameProgramConnection = {
            getAccountInfo: vi.fn().mockImplementation(async (pk: PublicKey) => {
                if (pk.equals(mint)) return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, mintBuf);
                if (pk.equals(multisig)) {
                    return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, multisigBuf);
                }
                return null;
            }),
        };

        await expect(
            hasSolanaMintAuthority({
                provider: { connection: sameProgramConnection } as never,
                mintAddress: mint.toBase58(),
                oftStore: oftStore.toBase58(),
                oftProgramId: oftProgramId.toBase58(),
            }),
        ).resolves.toBe(true);

        const crossProgramConnection = {
            getAccountInfo: vi.fn().mockImplementation(async (pk: PublicKey) => {
                if (pk.equals(mint)) return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, mintBuf);
                if (pk.equals(multisig)) return makeAccountInfo(TOKEN_PROGRAM_ID, multisigBuf);
                return null;
            }),
        };
        await expect(
            hasSolanaMintAuthority({
                provider: { connection: crossProgramConnection } as never,
                mintAddress: mint.toBase58(),
                oftStore: oftStore.toBase58(),
                oftProgramId: oftProgramId.toBase58(),
            }),
        ).resolves.toBe(false);

        const multiThresholdBuf = Buffer.alloc(MULTISIG_SIZE);
        MultisigLayout.encode(
            {
                m: 2,
                n: 2,
                isInitialized: true,
                signer1: oftStore,
                signer2: oftProgramId,
                signer3: PublicKey.default,
                signer4: PublicKey.default,
                signer5: PublicKey.default,
                signer6: PublicKey.default,
                signer7: PublicKey.default,
                signer8: PublicKey.default,
                signer9: PublicKey.default,
                signer10: PublicKey.default,
                signer11: PublicKey.default,
            },
            multiThresholdBuf,
        );
        const multiThresholdConnection = {
            getAccountInfo: vi.fn().mockImplementation(async (pk: PublicKey) => {
                if (pk.equals(mint)) return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, mintBuf);
                if (pk.equals(multisig)) {
                    return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, multiThresholdBuf);
                }
                return null;
            }),
        };
        await expect(
            hasSolanaMintAuthority({
                provider: { connection: multiThresholdConnection } as never,
                mintAddress: mint.toBase58(),
                oftStore: oftStore.toBase58(),
                oftProgramId: oftProgramId.toBase58(),
            }),
        ).resolves.toBe(false);

        const uninitBuf = Buffer.alloc(MULTISIG_SIZE);
        MultisigLayout.encode(
            {
                m: 1,
                n: 1,
                isInitialized: false,
                signer1: oftStore,
                signer2: PublicKey.default,
                signer3: PublicKey.default,
                signer4: PublicKey.default,
                signer5: PublicKey.default,
                signer6: PublicKey.default,
                signer7: PublicKey.default,
                signer8: PublicKey.default,
                signer9: PublicKey.default,
                signer10: PublicKey.default,
                signer11: PublicKey.default,
            },
            uninitBuf,
        );
        const uninitConnection = {
            getAccountInfo: vi.fn().mockImplementation(async (pk: PublicKey) => {
                if (pk.equals(mint)) return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, mintBuf);
                if (pk.equals(multisig)) {
                    return makeAccountInfo(SPL_TOKEN_2022_PROGRAM_ID, uninitBuf);
                }
                return null;
            }),
        };
        await expect(
            hasSolanaMintAuthority({
                provider: { connection: uninitConnection } as never,
                mintAddress: mint.toBase58(),
                oftStore: oftStore.toBase58(),
                oftProgramId: oftProgramId.toBase58(),
            }),
        ).resolves.toBe(false);
    });
});
