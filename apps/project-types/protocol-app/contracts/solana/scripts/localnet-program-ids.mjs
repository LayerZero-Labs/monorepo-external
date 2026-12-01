import fs from 'node:fs';
import path from 'node:path';

const keysDir = path.join(import.meta.dirname, '..', 'default-solana-keys');

const flags = fs
    .readdirSync(keysDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
        const { programPublicKey } = JSON.parse(fs.readFileSync(path.join(keysDir, file), 'utf8'));
        return `--env ${path.basename(file, '.json').toUpperCase()}_ID=${programPublicKey}`;
    });

console.log(flags.join(' '));
