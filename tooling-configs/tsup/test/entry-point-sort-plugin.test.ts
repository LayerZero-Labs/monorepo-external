import { describe, expect, it } from 'vitest';

import { entryPointSortPlugin } from '../entry-point-sort-plugin';

describe('entry point sort plugin', () => {
    it('sorts entry point paths', () => {
        const initialOptions = {
            entryPoints: ['src/b/index.ts', 'src/index.ts', 'src/a/index.ts', 'src/a.ts'],
        };

        entryPointSortPlugin.setup({ initialOptions });

        expect(initialOptions.entryPoints).toEqual([
            'src/a.ts',
            'src/a/index.ts',
            'src/b/index.ts',
            'src/index.ts',
        ]);
    });

    it('leaves entry points with output paths unsorted', () => {
        const initialOptions = {
            entryPoints: ['src/b.ts', { in: 'src/a.ts', out: 'a' }],
        };

        entryPointSortPlugin.setup({ initialOptions });

        expect(initialOptions.entryPoints).toEqual(['src/b.ts', { in: 'src/a.ts', out: 'a' }]);
    });

    it('leaves entry points keyed by output path unsorted', () => {
        const initialOptions = {
            entryPoints: { b: 'src/b.ts', a: 'src/a.ts' },
        };

        entryPointSortPlugin.setup({ initialOptions });

        expect(Object.entries(initialOptions.entryPoints)).toEqual([
            ['b', 'src/b.ts'],
            ['a', 'src/a.ts'],
        ]);
    });
});
