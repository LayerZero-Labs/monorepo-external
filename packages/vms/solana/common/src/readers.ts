import {
    ExtensionType,
    getExtensionData,
    MULTISIG_SIZE,
    TOKEN_2022_PROGRAM_ID as SPL_TOKEN_2022_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    unpackMint,
    unpackMultisig,
} from '@solana/spl-token';
import { PublicKey } from '@solana/web3.js';

import {
    DVNDeriver,
    DvnProgram,
    EndpointPDADeriver,
    EndpointProgram,
} from '@layerzerolabs/lz-solana-sdk-v2';

import type { SolanaProvider } from './provider';
import { parsePublicKey } from './utils';

export const SPL_TOKEN_PROGRAM_ID = TOKEN_PROGRAM_ID.toBase58();
export const TOKEN_2022_PROGRAM_ID = SPL_TOKEN_2022_PROGRAM_ID.toBase58();
export const SOLANA_TOKEN_PROGRAMS: ReadonlySet<string> = new Set([
    SPL_TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
]);

const METAPLEX_PROGRAM_ID = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');

const TOKEN_2022_ACCOUNT_TYPE_OFFSET = 165;
const TOKEN_2022_ACCOUNT_TYPE_MINT = 1;
const TOKEN_2022_TLV_START_OFFSET = 166;
const SINGLE_OFT_PEER_CHUNK_CONCURRENCY = 4;

const SINGLE_OFT_STORE_SEED = Buffer.from('OFT', 'utf8');
export const SINGLE_OFT_PROGRAM_VERSION = 5;
const PEER_SEED = Buffer.from('Peer', 'utf8');
const PEER_ADDRESS_OFFSET = 8;
const PEER_ADDRESS_LENGTH = 32;

const eidSeedBE = (eid: number): Buffer => {
    const buf = Buffer.alloc(4);
    buf.writeUInt32BE(eid, 0);
    return buf;
};

export const isSingleOftProgram = ({
    programId,
    oftConfig,
}: {
    programId: PublicKey;
    oftConfig: PublicKey;
}): boolean => {
    const [store] = PublicKey.findProgramAddressSync([SINGLE_OFT_STORE_SEED], programId);
    return store.equals(oftConfig);
};

export const deriveSingleOftPeerPda = (programId: PublicKey, eid: number): PublicKey => {
    const [pda] = PublicKey.findProgramAddressSync([PEER_SEED, eidSeedBE(eid)], programId);
    return pda;
};

export const getSingleOftPeerAccountsByEid = async ({
    provider,
    programId,
    eidChunks,
}: {
    provider: SolanaProvider;
    programId: PublicKey;
    eidChunks: readonly { from: number; to: number }[];
}): Promise<Array<{ eid: number; peerAddress: Uint8Array }>> => {
    const chunkResults: Array<{
        eids: number[];
        infos: Awaited<ReturnType<SolanaProvider['connection']['getMultipleAccountsInfo']>>;
    }> = [];
    for (let i = 0; i < eidChunks.length; i += SINGLE_OFT_PEER_CHUNK_CONCURRENCY) {
        const batch = eidChunks.slice(i, i + SINGLE_OFT_PEER_CHUNK_CONCURRENCY);
        const batchResults = await Promise.all(
            batch.map(async ({ from, to }) => {
                const eids = Array.from({ length: to - from + 1 }, (_, j) => from + j);
                const pdas = eids.map((eid) => deriveSingleOftPeerPda(programId, eid));
                const infos = await provider.connection.getMultipleAccountsInfo(pdas);
                return { eids, infos };
            }),
        );
        chunkResults.push(...batchResults);
    }
    const out: Array<{ eid: number; peerAddress: Uint8Array }> = [];
    for (const { eids, infos } of chunkResults) {
        infos.forEach((peerInfo, i) => {
            if (!peerInfo || peerInfo.data.length < PEER_ADDRESS_OFFSET + PEER_ADDRESS_LENGTH) {
                return;
            }
            const peerAddress = peerInfo.data.subarray(
                PEER_ADDRESS_OFFSET,
                PEER_ADDRESS_OFFSET + PEER_ADDRESS_LENGTH,
            );
            out.push({ eid: eids[i]!, peerAddress });
        });
    }
    return out;
};

export interface DecodedSolanaDvnConfig {
    signerPubkeys: Uint8Array[];
    quorum: number;
}

export const decodeSolanaDvnConfigAccount = (data: Uint8Array): DecodedSolanaDvnConfig | null => {
    const buf = Buffer.from(data);
    const expectedDisc = Buffer.from(DvnProgram.dvnConfigDiscriminator);
    if (
        buf.length < expectedDisc.length ||
        !buf.subarray(0, expectedDisc.length).equals(expectedDisc)
    ) {
        return null;
    }
    try {
        const [config] = DvnProgram.DvnConfig.deserialize(buf);
        return {
            signerPubkeys: config.multisig.signers.map((signer) => Uint8Array.from(signer)),
            quorum: config.multisig.quorum,
        };
    } catch {
        return null;
    }
};

export const readSolanaDvnAccount = async ({
    provider,
    address,
}: {
    provider: SolanaProvider;
    address: string;
}): Promise<{ exists: boolean; decoded: DecodedSolanaDvnConfig | null }> => {
    const pubkey = parsePublicKey(address);
    const info = await provider.connection.getAccountInfo(pubkey);
    if (!info) return { exists: false, decoded: null };
    const direct = decodeSolanaDvnConfigAccount(info.data);
    if (direct) return { exists: true, decoded: direct };
    const [configPda] = new DVNDeriver(pubkey).config();
    const configInfo = await provider.connection.getAccountInfo(configPda);
    if (!configInfo) return { exists: true, decoded: null };
    return { exists: true, decoded: decodeSolanaDvnConfigAccount(configInfo.data) };
};

export const decodeMetaplexSymbol = (data: Uint8Array): string | null => {
    const buf = Buffer.from(data);
    let offset = 65;
    if (offset + 4 > buf.length) return null;
    const nameLen = buf.readUInt32LE(offset);
    offset += 4 + nameLen;
    if (offset + 4 > buf.length) return null;
    const symbolLen = buf.readUInt32LE(offset);
    offset += 4;
    if (offset + symbolLen > buf.length) return null;
    const symbol = buf
        .subarray(offset, offset + symbolLen)
        .toString('utf8')
        .replace(/\0/g, '')
        .trim();
    return symbol.length > 0 ? symbol : null;
};

export const decodeToken2022Symbol = (data: Uint8Array): string | null => {
    const buf = Buffer.from(data);
    if (
        buf.length <= TOKEN_2022_TLV_START_OFFSET ||
        buf[TOKEN_2022_ACCOUNT_TYPE_OFFSET] !== TOKEN_2022_ACCOUNT_TYPE_MINT
    ) {
        return null;
    }
    const payload = getExtensionData(
        ExtensionType.TokenMetadata,
        buf.subarray(TOKEN_2022_TLV_START_OFFSET),
    );
    if (!payload) return null;
    let pos = 64;
    if (pos + 4 > payload.length) return null;
    const nameLen = payload.readUInt32LE(pos);
    pos += 4 + nameLen;
    if (pos + 4 > payload.length) return null;
    const symbolLen = payload.readUInt32LE(pos);
    pos += 4;
    if (pos + symbolLen > payload.length) return null;
    const symbol = payload
        .subarray(pos, pos + symbolLen)
        .toString('utf8')
        .replace(/\0/g, '')
        .trim();
    return symbol.length > 0 ? symbol : null;
};

export const readSolanaTokenDecimals = async ({
    provider,
    mintAddress,
}: {
    provider: SolanaProvider;
    mintAddress: string;
}): Promise<number> => {
    const supply = await provider.connection.getTokenSupply(parsePublicKey(mintAddress));
    return supply.value.decimals;
};

export const readSolanaTokenSymbol = async ({
    provider,
    mintAddress,
}: {
    provider: SolanaProvider;
    mintAddress: string;
}): Promise<string> => {
    const mint = parsePublicKey(mintAddress);
    const [metadataPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('metadata'), METAPLEX_PROGRAM_ID.toBuffer(), mint.toBuffer()],
        METAPLEX_PROGRAM_ID,
    );
    const info = await provider.connection.getAccountInfo(metadataPda);
    const metaplexSymbol = info ? decodeMetaplexSymbol(info.data) : null;
    if (metaplexSymbol) return metaplexSymbol;

    const mintInfo = await provider.connection.getAccountInfo(mint);
    if (mintInfo && mintInfo.owner.toBase58() === TOKEN_2022_PROGRAM_ID) {
        const token2022Symbol = decodeToken2022Symbol(mintInfo.data);
        if (token2022Symbol) return token2022Symbol;
    }
    throw new Error(`Metaplex or Token-2022 token metadata not found for mint ${mint.toBase58()}`);
};

export const readSolanaOappEndpointEid = async ({
    provider,
    oappAddress,
}: {
    provider: SolanaProvider;
    oappAddress: string;
}): Promise<number> => {
    const oappPubkey = parsePublicKey(oappAddress);
    const endpointDeriver = new EndpointPDADeriver(new PublicKey(EndpointProgram.PROGRAM_ID));
    const [oappRegistryPda] = endpointDeriver.oappRegistry(oappPubkey);
    const [endpointSettingsPda] = endpointDeriver.setting();
    const [registryInfo, settingsInfo] = await Promise.all([
        provider.connection.getAccountInfo(oappRegistryPda),
        provider.connection.getAccountInfo(endpointSettingsPda),
    ]);
    if (!registryInfo) {
        throw new Error(
            `Solana OApp ${oappPubkey.toBase58()} is not registered with LayerZero Endpoint`,
        );
    }
    try {
        EndpointProgram.accounts.OAppRegistry.fromAccountInfo(registryInfo);
    } catch {
        throw new Error(
            `Solana OApp ${oappPubkey.toBase58()} is not registered with LayerZero Endpoint`,
        );
    }
    if (!settingsInfo) {
        throw new Error('Solana LayerZero EndpointSettings account not found or invalid');
    }
    try {
        const [settings] = EndpointProgram.accounts.EndpointSettings.fromAccountInfo(settingsInfo);
        return settings.eid;
    } catch {
        throw new Error('Solana LayerZero EndpointSettings account not found or invalid');
    }
};

export const hasSolanaMintAuthority = async ({
    provider,
    mintAddress,
    oftStore,
    oftProgramId,
}: {
    provider: SolanaProvider;
    mintAddress: string;
    oftStore: string;
    oftProgramId: string;
}): Promise<boolean> => {
    const mintPubkey = parsePublicKey(mintAddress);
    const mintInfo = await provider.connection.getAccountInfo(mintPubkey);
    if (!mintInfo || !SOLANA_TOKEN_PROGRAMS.has(mintInfo.owner.toBase58())) {
        return false;
    }
    let mintAuthorityPubkey: PublicKey | null;
    try {
        const mint = unpackMint(mintPubkey, mintInfo, mintInfo.owner);
        mintAuthorityPubkey = mint.mintAuthority;
    } catch {
        return false;
    }
    if (!mintAuthorityPubkey) return false;
    const mintAuthority = mintAuthorityPubkey.toBase58();
    if (mintAuthority === oftStore || mintAuthority === oftProgramId) return true;

    const authorityInfo = await provider.connection.getAccountInfo(mintAuthorityPubkey);
    if (!authorityInfo) return false;
    const authorityOwner = authorityInfo.owner.toBase58();
    if (authorityOwner === oftProgramId) return true;
    if (authorityInfo.owner.equals(mintInfo.owner) && authorityInfo.data.length === MULTISIG_SIZE) {
        try {
            const multisig = unpackMultisig(
                mintAuthorityPubkey,
                authorityInfo,
                authorityInfo.owner,
            );
            if (!multisig.isInitialized || multisig.m !== 1) return false;
            const signers = [
                multisig.signer1,
                multisig.signer2,
                multisig.signer3,
                multisig.signer4,
                multisig.signer5,
                multisig.signer6,
                multisig.signer7,
                multisig.signer8,
                multisig.signer9,
                multisig.signer10,
                multisig.signer11,
            ].slice(0, multisig.n);
            return signers.some((s) => {
                const key = s.toBase58();
                return key === oftStore || key === oftProgramId;
            });
        } catch {
            return false;
        }
    }
    return false;
};
