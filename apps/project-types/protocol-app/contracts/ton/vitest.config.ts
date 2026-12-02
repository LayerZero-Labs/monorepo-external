import { defineConfig } from '@layerzerolabs/vitest-configuration';

export default defineConfig({
    test: {
        include: ['tests/**/*.spec.ts'],
        setupFiles: ['tests/setup.ts'],
        // tests/utils/UnitTestHelpers.ts uses the jest-style global describe/it/expect
        globals: true,
        testTimeout: 600 * 1000,
    },
});
