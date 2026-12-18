import { describe, expect, test, vi } from 'vitest';

import { runWithRetryPolicy } from '../src/retry';

describe('runWithRetryPolicy', () => {
    test('startToCloseTimeout', async () => {
        const longRunningFn = () => new Promise(() => {}); // Never resolves

        await expect(
            runWithRetryPolicy(longRunningFn, {
                startToCloseTimeout: '50ms',
                maximumAttempts: 1,
            }),
        ).rejects.toThrow('Execution timed out after 50ms');
    });

    test('maximumAttempts', async () => {
        const failingFn = vi.fn().mockRejectedValue(new Error('simulated failure'));

        await expect(
            runWithRetryPolicy(failingFn, {
                maximumAttempts: 3,
                initialInterval: '1ms',
            }),
        ).rejects.toThrow('simulated failure');

        expect(failingFn).toHaveBeenCalledTimes(3);
    });

    test('nonRetryableErrorTypes', async () => {
        class CustomError extends Error {
            constructor(message: string) {
                super(message);
                this.name = 'CustomError';
            }
        }

        const retryableError = new Error('A retryable error');
        const nonRetryableError = new CustomError('A non-retryable error');

        const failingFn = vi
            .fn()
            .mockRejectedValueOnce(retryableError)
            .mockRejectedValueOnce(nonRetryableError);

        await expect(
            runWithRetryPolicy(failingFn, {
                maximumAttempts: 5,
                initialInterval: '1ms',
                nonRetryableErrorTypes: ['CustomError'],
            }),
        ).rejects.toThrow(nonRetryableError);

        expect(failingFn).toHaveBeenCalledTimes(2);
    });

    test('an attempt that settles leaves no timeout timer behind', async () => {
        vi.useFakeTimers();
        try {
            await expect(
                runWithRetryPolicy(async () => 'done', { startToCloseTimeout: '1 minute' }),
            ).resolves.toBe('done');
            expect(vi.getTimerCount()).toBe(0);

            await expect(
                runWithRetryPolicy(
                    async () => {
                        throw new Error('simulated failure');
                    },
                    { startToCloseTimeout: '1 minute', maximumAttempts: 1 },
                ),
            ).rejects.toThrow('simulated failure');
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
});
