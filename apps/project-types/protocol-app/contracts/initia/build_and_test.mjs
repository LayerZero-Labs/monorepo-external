#!/usr/bin/env node

/****
 * Usage:
 *    ./build_and_test.mjs compile [contract_name] - to compile a specific contract, if no contract name is provided, all contracts will be compiled
 *    ./build_and_test.mjs test [contract_name] - to test a specific contract, if no contract name is provided, all contracts will be tested
 */

import { fileURLToPath } from 'url';
import { $, fs } from 'zx';
import path from 'node:path';
import * as toml from 'toml';
import { globSync } from 'glob';

const INITIAD_VERSION = '0.6.3';
const workdir = path.dirname(fileURLToPath(import.meta.url)) + '/';
const allAddresses = {};
const allModuleAddresses = {};
let addressesCounter = 0;

function parseModule(moveFile) {
    const rawData = fs.readFileSync(moveFile, { recursive: true });
    const tomlObject = toml.parse(rawData.toString());
    const dir = path.dirname(moveFile);
    const moduleName = path.relative(workdir, dir);
    const dependencies = tomlObject['dependencies'];

    allModuleAddresses[moduleName] = {
        dir,
        name: tomlObject['package']['name'],
        dependencies: Object.entries(dependencies)
            .filter(([dep]) => dep !== 'InitiaStdlib')
            .map(([dep, spec]) =>
                spec.local ? path.relative(workdir, path.resolve(dir, spec.local)) : dep,
            ),
        addresses: [],
    };

    for (const key of Object.keys(tomlObject['addresses'])) {
        if (allAddresses[key] === undefined) {
            const tomlObjectAddress = tomlObject.addresses[key];
            allAddresses[key] =
                tomlObjectAddress === '_'
                    ? '0x' + (addressesCounter++).toString(16)
                    : tomlObjectAddress;
        }
        allModuleAddresses[moduleName].addresses.push(key);
    }
    return moduleName;
}

function findModule(moduleName) {
    return (
        allModuleAddresses[moduleName] ??
        Object.values(allModuleAddresses).find((module) => module.name === moduleName)
    );
}

function getModuleAddresses(moduleName) {
    const module = findModule(moduleName);
    if (module === undefined) {
        throw new Error(`Module ${moduleName} not found`);
    }
    const dependencies = module.dependencies;
    const addresses = module.addresses;
    const retval = {};
    for (const addr of addresses) {
        retval[addr] = allAddresses[addr];
    }
    for (const dep of dependencies) {
        const depAddresses = getModuleAddresses(dep);
        for (const key of Object.keys(depAddresses)) {
            if (retval[key] === undefined) {
                retval[key] = depAddresses[key];
            }
        }
    }
    return retval;
}

async function compile(moduleName) {
    const workdir = allModuleAddresses[moduleName].dir;
    console.log(`Building ${moduleName} in ${workdir}`);
    const moduleAddresses = getModuleAddresses(moduleName);
    const addresses = Object.keys(moduleAddresses)
        .map((key) => `${key}=${moduleAddresses[key]}`)
        .join(',');
    const args = [
        '--trace',
        '--verbose',
        '--skip-fetch-latest-git-deps',
        '--named-addresses',
        addresses,
    ];
    await $({
        cwd: workdir,
        verbose: true,
        stdio: ['inherit', 'pipe', process.stderr],
    })`pnpm exec lz-tool -c ${workdir} --initiad-version ${INITIAD_VERSION} initiad move build ${args}`;
    return 0;
}

async function test(moduleName) {
    const workdir = allModuleAddresses[moduleName].dir;
    console.log(`Testing ${moduleName} in ${workdir}`);
    await $({
        cwd: workdir,
        verbose: true,
        stdio: ['inherit', 'pipe', process.stderr],
    })`pnpm exec lz-tool -c ${workdir} --initiad-version ${INITIAD_VERSION} initiad move test --install-dir /tmp/test-build --dev`;
}

const args = process.argv.slice(2);
if (args.length === 0) {
    throw new Error("please provide a task type: 'test' or 'compile'");
}
const taskType = args[0];
const moduleNames = args[1] !== undefined ? args[1].split(',') : [];

async function main() {
    let contracts = globSync(workdir + '**/Move.toml', {
        ignore: ['**/build/**', '**/node_modules/**'],
    });
    contracts.sort();
    const modules = new Set();
    for (const contract of contracts) {
        const moduleName = parseModule(contract);
        if (args.length === 2) {
            if (
                moduleNames.includes(moduleName) ||
                moduleNames.includes(allModuleAddresses[moduleName].name)
            ) {
                modules.add(moduleName);
            }
        } else {
            modules.add(moduleName);
        }
    }
    console.time(taskType);
    console.log(`modules: ${Array.from(modules).join(', ')}`);
    for (const module of modules) {
        if (taskType === 'test') {
            await test(module);
        } else {
            await compile(module);
        }
    }
    console.timeEnd(taskType);
    return 0;
}

(async () => {
    const code = await main();
    process.exit(code);
})();
