import * as vitest from 'vitest';

import { testTools } from '@layerzerolabs/vm-tooling';

import { images, versionCombinations } from './config';

testTools(vitest, images, versionCombinations, {
    blueprint: [
        'node',
        '-e',
        'console.log(require("/usr/local/lib/node_modules/@ton/blueprint/package.json").version)',
    ],
});
