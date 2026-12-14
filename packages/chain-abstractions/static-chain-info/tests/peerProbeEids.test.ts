import { describe, expect, it } from 'vitest';

import { NonRetryableError } from '@layerzerolabs/common-error-utils';
import { Environment } from '@layerzerolabs/layerzero-definitions';

import { getPeerProbeEidsInChunks } from '../src';

describe('getPeerProbeEidsInChunks', () => {
    it('throws NonRetryableError for non-positive or non-integer batchSize', () => {
        expect(() => getPeerProbeEidsInChunks(Environment.MAINNET, 0)).toThrow(NonRetryableError);
        expect(() => getPeerProbeEidsInChunks(Environment.MAINNET, -5)).toThrow(NonRetryableError);
        expect(() => getPeerProbeEidsInChunks(Environment.MAINNET, 1.5)).toThrow(NonRetryableError);
        expect(() => getPeerProbeEidsInChunks(Environment.MAINNET, Number.NaN)).toThrow(
            NonRetryableError,
        );
    });

    it('throws NonRetryableError when no EIDs exist for the environment', () => {
        expect(() => getPeerProbeEidsInChunks('unknown' as Environment, 50)).toThrow(
            NonRetryableError,
        );
    });
});
