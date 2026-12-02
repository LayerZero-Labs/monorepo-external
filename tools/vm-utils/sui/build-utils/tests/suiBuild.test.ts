import { describe, expect, it } from 'vitest';

import { parseBuildArtifacts } from '../src/suiBuild';

describe('parseBuildArtifacts', () => {
    it('should parse valid JSON with modules from stdout', () => {
        const stdout =
            '{"modules": ["module1", "module2"], "dependencies": ["dep1"], "digest": [1, 2, 3]}';
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['module1', 'module2'],
            dependencies: ['dep1'],
            digest: [1, 2, 3],
        });
    });

    it('should parse valid JSON with modules from stderr', () => {
        const stdout = '';
        const stderr = '{"modules": ["module1"], "dependencies": [], "digest": [4, 5, 6]}';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['module1'],
            dependencies: [],
            digest: [4, 5, 6],
        });
    });

    it('should return the last JSON when multiple matches exist in stdout', () => {
        const stdout = `
            Some text before
            {"modules": ["first"], "dependencies": [], "digest": [1]}
            More text
            {"modules": ["second"], "dependencies": [], "digest": [2]}
            Final text
        `;
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['second'],
            dependencies: [],
            digest: [2],
        });
    });

    it('should prefer stdout over stderr when both contain matches', () => {
        const stdout = '{"modules": ["stdout"], "dependencies": [], "digest": [1]}';
        const stderr = '{"modules": ["stderr"], "dependencies": [], "digest": [2]}';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['stdout'],
            dependencies: [],
            digest: [1],
        });
    });

    it('should return the last match from stdout when both stdout and stderr have matches', () => {
        const stdout =
            '{"modules": ["first"], "dependencies": [], "digest": [1]}\n{"modules": ["last"], "dependencies": [], "digest": [2]}';
        const stderr = '{"modules": ["stderr"], "dependencies": [], "digest": [3]}';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['last'],
            dependencies: [],
            digest: [2],
        });
    });

    it('should ignore JSON objects without modules key', () => {
        const stdout = '{"other": "value", "dependencies": []}';
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toBeUndefined();
    });

    it('should ignore JSON objects with modules but not as an array', () => {
        const stdout = '{"modules": "not-an-array", "dependencies": [], "digest": [1]}';
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        // The regex should still match, but the JSON structure might be invalid
        // This tests that the regex pattern requires "modules": [
        expect(result).toBeUndefined();
    });

    it('should return undefined when no matching JSON is found', () => {
        const stdout = 'Some random text without JSON';
        const stderr = 'More random text';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toBeUndefined();
    });

    it('should return undefined for empty strings', () => {
        const stdout = '';
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toBeUndefined();
    });

    it('should handle JSON with whitespace and newlines', () => {
        const stdout = `{
            "modules": ["module1", "module2"],
            "dependencies": ["dep1"],
            "digest": [1, 2, 3]
        }`;
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['module1', 'module2'],
            dependencies: ['dep1'],
            digest: [1, 2, 3],
        });
    });

    it('should handle multiple JSON objects with only the last one having modules', () => {
        const stdout = `
            {"other": "value"}
            {"another": "object"}
            {"modules": ["valid"], "dependencies": [], "digest": [1]}
        `;
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['valid'],
            dependencies: [],
            digest: [1],
        });
    });

    it('should handle stderr with undefined/null gracefully', () => {
        const stdout = '{"modules": ["test"], "dependencies": [], "digest": [1]}';
        const stderr = null as unknown as string;

        // The function uses optional chaining (stderr?.match), so null should be handled
        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['test'],
            dependencies: [],
            digest: [1],
        });
    });

    it('should extract JSON from mixed content with other text', () => {
        const stdout = `
            Building contract...
            Compiling modules...
            {"modules": ["mymodule"], "dependencies": ["dep1", "dep2"], "digest": [10, 20, 30]}
            Build complete!
        `;
        const stderr = '';

        const result = parseBuildArtifacts(stdout, stderr);

        expect(result).toEqual({
            modules: ['mymodule'],
            dependencies: ['dep1', 'dep2'],
            digest: [10, 20, 30],
        });
    });
});
