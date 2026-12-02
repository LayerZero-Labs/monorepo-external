import { strFromU8, unzipSync } from 'fflate';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { prepareSourceZipFile } from '../src/iotaVerifiableZipComposer';

const testDirs: string[] = [];

const createTempDir = async () => {
    const dir = path.join(tmpdir(), `zip-composer-${randomUUID()}`);
    await fs.mkdir(dir, { recursive: true });
    testDirs.push(dir);
    return dir;
};

afterEach(async () => {
    await Promise.all(
        testDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
    );
});

describe('prepareSourceZipFile', () => {
    it('zips only Move sources, manifests, and dependencies; drops tests and sensitive files', async () => {
        const source = await createTempDir();
        const out = path.join(await createTempDir(), 'verificationData.json');

        await fs.mkdir(path.join(source, 'sources'), { recursive: true });
        await fs.writeFile(path.join(source, 'sources', 'module.move'), 'module a::m {}');
        await fs.writeFile(path.join(source, 'sources', '.env'), 'SECRET=1');
        await fs.writeFile(path.join(source, 'sources', 'deploy.pem'), 'key');
        await fs.mkdir(path.join(source, 'tests'), { recursive: true });
        await fs.writeFile(path.join(source, 'tests', 'module_tests.move'), 'module a::t {}');
        await fs.mkdir(path.join(source, 'dependencies', 'dep', 'sources'), { recursive: true });
        await fs.writeFile(path.join(source, 'dependencies', 'dep', 'Move.toml'), '[package]\n');
        await fs.writeFile(
            path.join(source, 'dependencies', 'dep', 'sources', 'dep.move'),
            'module d::m {}',
        );
        await fs.writeFile(path.join(source, 'Move.toml'), '[package]\nname = "a"\n');
        await fs.writeFile(
            path.join(source, 'Move.lock'),
            '[move]\nversion = 3\n\n[env]\n\n[env.testnet]\nchain-id = "4c78adac"\n',
        );
        // Never copied at all: not in entriesToKeep.
        await fs.mkdir(path.join(source, 'node_modules', 'pkg'), { recursive: true });
        await fs.writeFile(path.join(source, 'node_modules', 'pkg', 'x.js'), 'x');

        await prepareSourceZipFile(source, out);

        const { sourceCodeZipBase64 } = JSON.parse(await fs.readFile(out, 'utf-8')) as {
            sourceCodeZipBase64: string;
        };
        const unzipped = unzipSync(new Uint8Array(Buffer.from(sourceCodeZipBase64, 'base64')));

        expect(Object.keys(unzipped)).toEqual([
            'Move.lock',
            'Move.toml',
            'dependencies/',
            'dependencies/dep/',
            'dependencies/dep/Move.toml',
            'dependencies/dep/sources/',
            'dependencies/dep/sources/dep.move',
            'sources/',
            'sources/module.move',
        ]);
        // cleanUpLockFile strips [env] sections before zipping.
        expect(strFromU8(unzipped['Move.lock']!)).not.toContain('chain-id');
    });
});
