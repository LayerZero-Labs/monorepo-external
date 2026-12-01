import { describe, expect, it } from 'vitest';

import { entryPointSortPlugin } from '../entry-point-sort-plugin';
import { createPackageTsupConfig } from '../index';

describe('package tsup config', () => {
    it('sorts entry points in an esbuild plugin', () => {
        expect(createPackageTsupConfig().esbuildPlugins).toContain(entryPointSortPlugin);
    });
});
