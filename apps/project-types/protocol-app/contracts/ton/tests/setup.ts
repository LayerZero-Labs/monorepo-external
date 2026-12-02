// @ton/test-utils registers its matchers on @jest/globals only; register them on vitest's expect.
import {
    compareAddressForTest,
    compareCellForTest,
    compareSliceForTest,
} from '@ton/test-utils/dist/test/comparisons';
import type { CompareResult } from '@ton/test-utils/dist/test/interface';
import { compareTransactionForTest } from '@ton/test-utils/dist/test/transaction';
import { expect } from 'vitest';

const wrapComparer =
    <TExpected>(comparer: (actual: unknown, expected: TExpected) => CompareResult) =>
    (actual: unknown, expected: TExpected): { pass: boolean; message: () => string } => {
        const result = comparer(actual, expected);
        return {
            pass: result.pass,
            message: () => (result.pass ? result.negMessage() : result.posMessage()),
        };
    };

expect.extend({
    toEqualAddress: wrapComparer(compareAddressForTest),
    toEqualCell: wrapComparer(compareCellForTest),
    toEqualSlice: wrapComparer(compareSliceForTest),
    toHaveTransaction: wrapComparer(compareTransactionForTest),
});
