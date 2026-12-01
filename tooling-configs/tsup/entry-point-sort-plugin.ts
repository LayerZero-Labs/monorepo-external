import type { Options } from 'tsup';

type EsbuildPlugin = NonNullable<Options['esbuildPlugins']>[number];

const isStringArray = (values: readonly unknown[]): values is string[] =>
    values.every((value) => typeof value === 'string');

// tsup expands entry globs with an asynchronous crawl that returns sibling directories in race
// order, and esbuild's chunk names and cross-chunk import order depend on the order of entry
// points. A plugin keeps the sort in packages that override esbuild options.
export const entryPointSortPlugin = {
    name: 'entry-point-sort',
    setup: ({ initialOptions }: Pick<Parameters<EsbuildPlugin['setup']>[0], 'initialOptions'>) => {
        if (
            Array.isArray(initialOptions.entryPoints) &&
            isStringArray(initialOptions.entryPoints)
        ) {
            initialOptions.entryPoints = initialOptions.entryPoints.toSorted();
        }
    },
} satisfies EsbuildPlugin;
