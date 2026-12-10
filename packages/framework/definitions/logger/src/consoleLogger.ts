import { isSpanContextValid, trace } from '@opentelemetry/api';

import type { Logger } from './model';
import { LogLevel } from './model';

const RESET = '\x1b[0m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';

const formatTraceTag = (): string => {
    const spanContext = trace.getActiveSpan()?.spanContext();
    if (!spanContext || !isSpanContextValid(spanContext)) {
        return '';
    }
    return ` [traceId=${spanContext.traceId} spanId=${spanContext.spanId}]`;
};

export const createConsoleLogger = (logLevel: LogLevel): Logger => ({
    log(level, message, ...optionalParams) {
        switch (level) {
            case LogLevel.TRACE:
                this.trace(message, ...optionalParams);
                break;
            case LogLevel.DEBUG:
                this.debug(message, ...optionalParams);
                break;
            case LogLevel.INFO:
                this.info(message, ...optionalParams);
                break;
            case LogLevel.WARN:
                this.warn(message, ...optionalParams);
                break;
            case LogLevel.ERROR:
                this.error(message, ...optionalParams);
                break;
            default:
                console.log(
                    `[INVALID LOG LEVEL ${level}]${formatTraceTag()} ${message}`,
                    ...optionalParams,
                );
        }
    },
    trace(message, ...optionalParams) {
        if (logLevel > LogLevel.TRACE) {
            return;
        }
        console.debug(`[TRACE]${formatTraceTag()} ${message}`, ...optionalParams);
    },
    debug(message, ...optionalParams) {
        if (logLevel > LogLevel.DEBUG) {
            return;
        }
        console.debug(`[DEBUG]${formatTraceTag()} ${message}`, ...optionalParams);
    },
    info(message, ...optionalParams) {
        if (logLevel > LogLevel.INFO) {
            return;
        }
        console.info(`[INFO]${formatTraceTag()} ${message}`, ...optionalParams);
    },
    warn(message, ...optionalParams) {
        if (logLevel > LogLevel.WARN) {
            return;
        }
        console.warn(`${YELLOW}[WARN]${formatTraceTag()} ${message}${RESET}`, ...optionalParams);
    },
    error(message, ...optionalParams) {
        if (logLevel > LogLevel.ERROR) {
            return;
        }
        console.error(`${RED}[ERROR]${formatTraceTag()} ${message}${RESET}`, ...optionalParams);
    },
});
