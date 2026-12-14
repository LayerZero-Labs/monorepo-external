import { describe, expect, it } from 'vitest';

import { ChainName, EndpointVersion, Environment } from '@layerzerolabs/layerzero-definitions';

import { getChainNamesForEndpoint, getEndpointId, getVId } from '../src';

describe('getVId', () => {
    it.each([Environment.MAINNET, Environment.TESTNET])(
        'is the V2 endpoint id % 30000 for every V2 chain on %s, one chain per vid',
        (environment) => {
            const chainNames = getChainNamesForEndpoint(environment, EndpointVersion.V2);
            const vids = chainNames.map((chainName) => getVId(chainName, environment));

            expect(vids).toEqual(
                chainNames.map((chainName) =>
                    String(
                        Number(getEndpointId(chainName, environment, EndpointVersion.V2)) % 30000,
                    ),
                ),
            );
            expect(new Set(vids).size).toBe(vids.length);
        },
    );

    it('keys V2-only chains and chains whose V1 id differs by their V2 endpoint id', () => {
        expect(getVId(ChainName.SUI, Environment.MAINNET)).toBe('378');
        expect(getVId(ChainName.IOTAL1, Environment.MAINNET)).toBe('423');
        expect(getVId(ChainName.DOMA, Environment.TESTNET)).toBe('10425');
    });

    it('keeps the V1 endpoint id for a chain with no V2 endpoint id', () => {
        expect(getVId(ChainName.SWIMMER, Environment.TESTNET)).toBe(
            getEndpointId(ChainName.SWIMMER, Environment.TESTNET, EndpointVersion.V1).toString(),
        );
    });
});
