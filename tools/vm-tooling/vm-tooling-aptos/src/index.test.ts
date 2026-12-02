import * as vitest from 'vitest';

import { testTools } from '@layerzerolabs/vm-tooling';

import { images, versionCombinations } from './config';

testTools(vitest, images, versionCombinations, {
    aptos: ['aptos', '--version'],
    initiad: ['initiad', 'version'],
    movement: ['movement', '--version'],
    movefmt: ['movefmt', '--version'],
});
