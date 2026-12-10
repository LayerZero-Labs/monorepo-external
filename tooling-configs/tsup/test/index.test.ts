import { glob } from 'tinyglobby';
import { assert, describe, expect, it } from 'vitest';

import { entryPointSortPlugin } from '../entry-point-sort-plugin';
import { createPackageTsupConfig } from '../index';

describe('package tsup config', () => {
    it('sorts entry points in an esbuild plugin', () => {
        expect(createPackageTsupConfig().esbuildPlugins).toContain(entryPointSortPlugin);
    });

    it('leaves tests and scripts out of entry points as packages run scripts from source', async () => {
        const { entry } = createPackageTsupConfig();
        assert(Array.isArray(entry));

        expect(await glob(entry, { cwd: new URL('fixtures/package', import.meta.url) })).toEqual([
            'src/index.ts',
        ]);
    });
});
