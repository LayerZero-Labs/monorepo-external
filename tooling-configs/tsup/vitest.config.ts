import { configDefaults, defineConfig } from 'vitest/config';

const exclude = [...configDefaults.exclude, 'test/fixtures/**'];

export default defineConfig({
    test: {
        exclude,
        typecheck: {
            enabled: true,
            include: ['**/*.test.ts'],
            exclude,
            tsconfig: 'tsconfig.test.json',
        },
    },
});
