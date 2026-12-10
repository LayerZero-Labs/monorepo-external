import { context, trace } from '@opentelemetry/api';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createConsoleLogger } from './consoleLogger';
import { LogLevel } from './model';

describe('createConsoleLogger', () => {
    let provider: NodeTracerProvider;

    beforeAll(() => {
        provider = new NodeTracerProvider();
        provider.register();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    afterAll(async () => {
        await provider.shutdown();
        trace.disable();
        context.disable();
    });

    it('leaves logs unchanged when no span is active', () => {
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        const logger = createConsoleLogger(LogLevel.INFO);

        logger.info('plain message');
        logger.info('with meta', { key: 'value' });

        expect(info).toHaveBeenNthCalledWith(1, '[INFO] plain message');
        expect(info).toHaveBeenNthCalledWith(2, '[INFO] with meta', { key: 'value' });
    });

    it('writes traceId and spanId inline on the same log line without altering metadata arguments', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const logger = createConsoleLogger(LogLevel.INFO);
        const meta = { action: 'chain:Read' };
        const err = new Error('boom');

        trace.getTracer('test').startActiveSpan('op', (span) => {
            const { traceId, spanId } = span.spanContext();
            logger.error('check failed', meta);
            logger.warn('bare message');
            logger.warn('with error', err);
            span.end();

            expect(meta).toEqual({ action: 'chain:Read' });
            expect(error).toHaveBeenCalledWith(
                `\x1b[31m[ERROR] [traceId=${traceId} spanId=${spanId}] check failed\x1b[0m`,
                meta,
            );
            expect(warn).toHaveBeenNthCalledWith(
                1,
                `\x1b[33m[WARN] [traceId=${traceId} spanId=${spanId}] bare message\x1b[0m`,
            );
            expect(warn).toHaveBeenNthCalledWith(
                2,
                `\x1b[33m[WARN] [traceId=${traceId} spanId=${spanId}] with error\x1b[0m`,
                err,
            );
        });
    });

    it('preserves raw JSON messages verbatim including integers above Number.MAX_SAFE_INTEGER', () => {
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        const logger = createConsoleLogger(LogLevel.INFO);
        const rawJson = '{"method":"GET","bigInt":9007199254740993}';

        trace.getTracer('test').startActiveSpan('op', (span) => {
            const { traceId, spanId } = span.spanContext();
            logger.info(rawJson);
            span.end();

            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(
                `[INFO] [traceId=${traceId} spanId=${spanId}] ${rawJson}`,
            );
        });
    });

    it('handles non-string messages safely inside an active span', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const logger = createConsoleLogger(LogLevel.INFO);
        const failure = new Error('provider failed');

        trace.getTracer('test').startActiveSpan('op', (span) => {
            const { traceId, spanId } = span.spanContext();
            logger.error(failure as unknown as string);
            logger.error(null as unknown as string);
            span.end();

            expect(error).toHaveBeenNthCalledWith(
                1,
                `\x1b[31m[ERROR] [traceId=${traceId} spanId=${spanId}] Error: provider failed\x1b[0m`,
            );
            expect(error).toHaveBeenNthCalledWith(
                2,
                `\x1b[31m[ERROR] [traceId=${traceId} spanId=${spanId}] null\x1b[0m`,
            );
        });
    });
});
