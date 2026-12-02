import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { globSync } from 'glob';

type AptosSources = {
    sources: Record<
        string,
        Record<string, { ignore?: string[]; dest: { pattern?: string; replace: string } }>
    >;
};

const workdir = path.dirname(fileURLToPath(import.meta.url));
const { sources } = JSON.parse(
    fs.readFileSync(path.join(workdir, 'aptos-sources.json'), 'utf8'),
) as AptosSources;
const manifestPath = path.join(workdir, '.aptos-sources-copied.json');
const readManifest = (): string[] => {
    try {
        return JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as string[];
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
    }
};
const previous = readManifest();
const current = new Set<string>();

let copied = 0;
for (const [target, candidates] of Object.entries(sources)) {
    const targetDir = path.resolve(workdir, target);
    for (const [pattern, option] of Object.entries(candidates)) {
        const files = globSync(pattern, {
            cwd: targetDir,
            ignore: option.ignore ?? [],
            nodir: true,
            posix: true,
        });
        const regex = new RegExp(option.dest.pattern ?? '', 'g');
        for (const file of files) {
            const source = path.resolve(targetDir, file);
            const dest = path.resolve(workdir, file.replace(regex, option.dest.replace));
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            if (fs.lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink()) {
                fs.unlinkSync(dest);
            }
            fs.copyFileSync(source, dest);
            current.add(path.relative(workdir, dest));
            copied++;
        }
    }
}
let removed = 0;
for (const file of previous) {
    const ignored = spawnSync('git', ['check-ignore', '-q', file], { cwd: workdir }).status === 0;
    if (!current.has(file) && ignored) {
        fs.rmSync(path.join(workdir, file), { force: true });
        removed++;
    }
}
fs.writeFileSync(manifestPath, JSON.stringify([...current].sort(), null, 4) + '\n');
console.log(`Copied ${copied} Move files from the Aptos packages, removed ${removed} stale copies`);
