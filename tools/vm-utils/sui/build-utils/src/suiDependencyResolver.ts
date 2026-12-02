// The script copies and recursively flattens dependecies of the sui package into a dependencies folder in the package
// It also rewrites the Move.toml files to point to the dependencies folder
// The artifact built this way can be easily ziped and verified by the explorer

import { cp, mkdir, readdir, readFile, rm, writeFile } from 'fs/promises';
import path from 'path';
import { parse } from 'toml';

import { pathExists } from './utils/files';

const rewriteTomls = async (
    moveTomlFolder: string,
    dependenciesDir: string = '../../dependencies',
) => {
    await rewriteToml(path.join(moveTomlFolder, 'Move.toml'), dependenciesDir);
    if (await pathExists(path.join(moveTomlFolder, 'Move.test.toml'))) {
        await rewriteToml(path.join(moveTomlFolder, 'Move.test.toml'), dependenciesDir);
    }
};

export const transformTomls = async (moveTomlPath: string, dependenciesDir: string) => {
    const moveToml = await readFile(moveTomlPath, 'utf-8');
    const moveTomlParsed = parse(moveToml);
    const deps = Object.values(moveTomlParsed.dependencies || {}) as {
        local: string | undefined;
    }[];
    const devDeps = Object.values(moveTomlParsed['dev-dependencies'] || {}) as {
        local: string | undefined;
    }[];
    const updatedMoveToml = [...deps, ...devDeps].reduce((acc, value) => {
        if (value.local) {
            const relativePath = path.parse(value.local);
            return acc.replace(value.local, `${dependenciesDir}/${relativePath.name}`); // ../../../{depname} -> ../../dependencies/{depname}
        }
        return acc;
    }, moveToml);
    return updatedMoveToml;
};

const rewriteToml = async (
    moveTomlPath: string,
    dependenciesDir: string = '../../dependencies',
) => {
    const updatedMoveToml = await transformTomls(moveTomlPath, dependenciesDir);
    await writeFile(moveTomlPath, updatedMoveToml);
};

const EXCLUDED_DIRS = ['build', 'dependencies', 'node_modules'];

// Normalizes a package directory or a Move.toml `local` path into the flattened dependency
// name used inside `dependencies/` (lowercased, `sui-code-` prefix dropped). This is the key
// that ties a `local = "..."` reference to the folder it resolves to.
const toDependencyName = (nameOrPath: string) =>
    path.parse(nameOrPath).name.toLowerCase().replace('sui-code-', '');

// Reads the local (path) dependency names declared by a Move package, spanning both regular
// and dev dependencies across Move.toml and Move.test.toml. Non-local deps (e.g. git-based Sui
// framework packages) are resolved by the Sui CLI and never flattened, so they are ignored.
const readLocalDependencyNames = async (packageDir: string) => {
    const names: string[] = [];
    for (const manifest of ['Move.toml', 'Move.test.toml']) {
        const manifestPath = path.join(packageDir, manifest);
        if (!(await pathExists(manifestPath))) continue;
        const parsed = parse(await readFile(manifestPath, 'utf-8'));
        for (const section of ['dependencies', 'dev-dependencies']) {
            const deps = Object.values(parsed[section] || {}) as { local?: string }[];
            for (const dep of deps) {
                if (dep.local) names.push(toDependencyName(dep.local));
            }
        }
    }
    return names;
};

// Indexes every Move package available in a consumer's node_modules/@layerzerolabs, keyed by
// its flattened dependency name. A dependency may be published either as a standalone Move
// package (its own Move.toml at the package root, e.g. an app's oft-common) or as a container
// package whose root has no Move.toml but whose subdirectories are Move packages (e.g.
// protocol-v2-sui-contracts). This is the pool of candidates; the closure walk selects from it.
const indexAvailablePackages = async (root: string) => {
    const packagesByName = new Map<string, string>();

    const addPackage = (folder: string) => {
        const name = toDependencyName(folder);
        if (!packagesByName.has(name)) {
            packagesByName.set(name, folder);
        }
    };

    // Collect Move packages nested inside a container, without descending into a package's internals.
    const collectFromContainer = async (folder: string) => {
        const entries = await readdir(folder, { withFileTypes: true });
        for (const entry of entries) {
            if (!(entry.isDirectory() || entry.isSymbolicLink())) continue;
            if (EXCLUDED_DIRS.includes(entry.name)) continue;
            const child = path.join(folder, entry.name);
            if (await pathExists(path.join(child, 'Move.toml'))) {
                addPackage(child);
            } else {
                await collectFromContainer(child);
            }
        }
    };

    const visitLayerZeroDir = async (layerZeroDir: string) => {
        const entries = await readdir(layerZeroDir, { withFileTypes: true });
        for (const entry of entries) {
            if (!(entry.isDirectory() || entry.isSymbolicLink())) continue;
            const packageDir = path.join(layerZeroDir, entry.name);
            if (await pathExists(path.join(packageDir, 'Move.toml'))) {
                addPackage(packageDir);
            } else {
                await collectFromContainer(packageDir);
            }
            const nested = path.join(packageDir, 'node_modules', '@layerzerolabs');
            if (await pathExists(nested)) {
                await visitLayerZeroDir(nested);
            }
        }
    };

    await visitLayerZeroDir(root);
    return packagesByName;
};

// Resolves the transitive set of Move packages the target actually depends on by walking the
// Move.toml dependency graph, starting from the target and following each package's local deps.
// This keeps the flattened output limited to what the target compiles against instead of
// vendoring every package that happens to be installed (e.g. the entire protocol-v2 package).
const resolveClosure = async (target: string, available: Map<string, string>) => {
    const needed = new Set<string>();
    const queue = await readLocalDependencyNames(target);
    while (queue.length > 0) {
        const name = queue.pop()!;
        if (needed.has(name)) continue;
        needed.add(name);
        const source = available.get(name);
        if (source) queue.push(...(await readLocalDependencyNames(source)));
    }
    return needed;
};

export const resolveDependenciesForVerifiableBuild = async (target: string) => {
    console.time('resolveDependencies');
    const root = target;
    const dependenciesDir = path.join(root, 'dependencies');
    if (await pathExists(dependenciesDir)) {
        await rm(dependenciesDir, { recursive: true });
    }
    await mkdir(dependenciesDir, { recursive: true });

    const available = await indexAvailablePackages(
        path.join(root, 'node_modules', '@layerzerolabs'),
    );
    const closure = await resolveClosure(root, available);

    const toCopy = ['Move.toml', 'Move.test.toml', 'Move.lock', 'sources', 'tests'];

    const copyDependency = async (name: string, src: string) => {
        const dest = path.join(dependenciesDir, name);
        await mkdir(dest, { recursive: true });

        await Promise.all(
            toCopy.map(async (file) => {
                if (await pathExists(path.join(src, file))) {
                    await cp(path.join(src, file), path.join(dest, file), { recursive: true });
                }
            }),
        );
        await rewriteTomls(dest);
    };

    for (const name of closure) {
        const src = available.get(name);
        if (!src) {
            throw new Error(
                `Missing Move dependency "${name}" required by ${path.parse(root).name}. ` +
                    `Ensure the package providing it is installed in node_modules/@layerzerolabs.`,
            );
        }
        await copyDependency(name, src);
    }
    await rewriteTomls(root, './dependencies');
    console.timeEnd('resolveDependencies');
};
