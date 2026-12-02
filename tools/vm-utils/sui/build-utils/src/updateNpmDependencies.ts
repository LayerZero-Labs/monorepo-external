// The script updates the npm dependencies in the package.json file to match the dependencies in the Move.toml file

import * as fs from 'fs/promises';
import path from 'path';
import toml from 'toml';

import { pathExists } from './utils/files';

const suiCodeDependencyPrefix = '@layerzerolabs/sui-code-';
const BUILD_UTILS_SUI_PACKAGE = '@layerzerolabs/build-utils-sui';

const packageJsonTemplate = (packageName: string) => `
    {
        "name": "@layerzerolabs/sui-code-${packageName}",
        "version": "0.0.0",
        "private": true,
        "license": "MIT",
        "files": [
            "sources",
            "Move.toml",
            "Move.lock"
        ],
        "scripts": {
            "build": "pnpm resolve-dependencies && pnpm exec tsx ./build.ts build",
            "clean": "rm -rf ./node_modules .turbo ./dist ./dependencies build",
            "clean-artifacts": "rm -rf Move.lock",
            "resolve-dependencies": "pnpm exec tsx ./build.ts dependencies",
            "test": "pnpm exec tsx ./build.ts test",
            "update-npm-dependencies": "pnpm exec tsx ./build.ts update-npm-dependencies"
        },
        "implicitDependencies": {
        },
        "dependencies": {
        },
        "devDependencies": {
            "${BUILD_UTILS_SUI_PACKAGE}": "workspace:*",
            "@layerzerolabs/vm-tooling-sui": "workspace:*",
            "tsx": "catalog:"
        },
        "publishConfig": {
            "access": "restricted",
            "registry": "https://registry.npmjs.org/"
        }
    }
`;

const buildTsTemplate = () => `
import { suiBuildCommand } from '${BUILD_UTILS_SUI_PACKAGE}';

(async () => suiBuildCommand(__dirname))();

`;

const sortDependencies = (dependencies: Record<string, string>) => {
    return Object.keys(dependencies)
        .sort()
        .reduce((obj, key) => ({ ...obj, [key]: dependencies[key] }), {});
};

export const updateNpmDependencies = async (folder: string) => {
    if (!(await pathExists(path.join(folder, 'package.json')))) {
        const packageName = path.parse(folder).name;
        const packageJson = packageJsonTemplate(packageName);
        await fs.writeFile(path.join(folder, 'package.json'), packageJson, 'utf8');
    }
    if (!(await pathExists(path.join(folder, 'build.ts')))) {
        const buildTs = buildTsTemplate();
        await fs.writeFile(path.join(folder, 'build.ts'), buildTs, 'utf8');
    }

    const packageJson = await fs.readFile(path.join(folder, 'package.json'), 'utf8');
    const packageJsonObject = JSON.parse(packageJson);
    const existingDependencies = (packageJsonObject.dependencies || {}) as Record<string, string>;

    const moveToml = await fs.readFile(path.join(folder, 'Move.toml'), 'utf8');
    const moveTomlObject = toml.parse(moveToml);
    const moveTomlDependencies = [
        ...Object.values(moveTomlObject.dependencies || {}),
        ...Object.values(moveTomlObject['dev-dependencies'] || {}),
    ] as { local: string }[];
    const expectedNpmSuiDependencies = moveTomlDependencies
        .filter((dependency) => !!dependency.local)
        .map((dependency) => {
            const depName = path.parse(dependency.local).name;
            const npmDependency = `${suiCodeDependencyPrefix}${depName}`;
            return npmDependency;
        });
    const nonSuiCodeDependencies = Object.keys(existingDependencies).filter(
        (dependency) => !dependency.startsWith(suiCodeDependencyPrefix),
    );

    const expectedNpmSuiDependenciesObject = Object.fromEntries(
        expectedNpmSuiDependencies.map((dependency) => [dependency, 'workspace:*']),
    );
    const finalDependenciesList = {
        ...Object.fromEntries(
            nonSuiCodeDependencies.map((dependency) => [
                dependency,
                existingDependencies[dependency],
            ]),
        ),
        ...expectedNpmSuiDependenciesObject,
    };

    packageJsonObject.dependencies =
        Object.keys(finalDependenciesList).length > 0
            ? sortDependencies(finalDependenciesList)
            : undefined;
    packageJsonObject.implicitDependencies =
        Object.keys(expectedNpmSuiDependenciesObject).length > 0
            ? sortDependencies(expectedNpmSuiDependenciesObject)
            : undefined;

    await fs.writeFile(
        path.join(folder, 'package.json'),
        `${JSON.stringify(packageJsonObject, null, 4)}\n`,
        'utf8',
    );
};
