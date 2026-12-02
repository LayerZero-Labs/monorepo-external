import {
    createExcludeWorkspaceDependencySourcesPruner,
    DockerRegistryMirror,
    type Image,
    type Tool,
    type VersionCombination,
} from '@layerzerolabs/vm-tooling';

// Aptos, Initia, and Movement contracts currently use Git dependencies in Move.toml instead of local
// workspace paths. The contract package is bind-mounted into Docker, and the Move CLI resolves those
// dependencies through its .move cache, so source copies from other workspace packages can be
// excluded.
const aptosScopedWorkspacePruner = createExcludeWorkspaceDependencySourcesPruner('aptos');
const initiaScopedWorkspacePruner = createExcludeWorkspaceDependencySourcesPruner('initia');
const movementScopedWorkspacePruner = createExcludeWorkspaceDependencySourcesPruner('movement');

export const tools: readonly [Tool, ...Tool[]] = [
    {
        name: 'aptos',
        scopedWorkspacePruner: aptosScopedWorkspacePruner,
        defaultVolumes: [
            {
                type: 'isolate',
                containerPath: '/root/.move',
                name: 'aptos',
                locked: true,
            },
        ],
    },
    {
        name: 'initiad',
        scopedWorkspacePruner: initiaScopedWorkspacePruner,
        defaultVolumes: [
            {
                type: 'isolate',
                containerPath: '/root/.move',
                name: 'initia',
                // Locked like aptos above: concurrent same-tool builds share this Move git-dep
                // cache, and parallel `git fetch`/reset of a dependency races to exit 128.
                locked: true,
            },
        ],
    },
    {
        name: 'movement',
        scopedWorkspacePruner: movementScopedWorkspacePruner,
        defaultVolumes: [
            {
                type: 'isolate',
                containerPath: '/root/.move',
                name: 'movement',
                locked: true,
            },
        ],
    },
];

export const images = {
    ['aptos:aptos-4.7.0-patch-1']: {
        name: 'aptos',
        versions: {
            aptos: '4.7.0',
        },
        patch: 1,
    },
    ['aptos:aptos-4.7.0-patch-2']: {
        name: 'aptos',
        versions: {
            aptos: '4.7.0',
        },
        patch: 2,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['initia:initiad-0.6.3-patch-1']: {
        name: 'initia',
        versions: {
            initiad: '0.6.3',
        },
        patch: 1,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['initia:initiad-1.4.7']: {
        name: 'initia',
        versions: {
            initiad: '1.4.7',
        },
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['movement:movement-3.5.0-patch-1']: {
        name: 'movement',
        versions: {
            movement: '3.5.0',
        },
        patch: 1,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['aptos:aptos-7.8.1-movefmt-1.0.8-patch-2']: {
        name: 'aptos',
        versions: {
            aptos: '7.8.1',
            movefmt: '1.0.8',
        },
        dependencies: {
            aptosFramework: 'aptos-release-v1.36',
        },
        patch: 2,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
} satisfies Record<string, Image>;

export type ImageId = keyof typeof images;

export const versionCombinations: [VersionCombination<ImageId>, ...VersionCombination<ImageId>[]] =
    [
        {
            images: {
                aptos: 'aptos:aptos-4.7.0-patch-2',
                initiad: 'initia:initiad-0.6.3-patch-1',
                movement: 'movement:movement-3.5.0-patch-1',
            },
        },
        {
            images: {
                aptos: 'aptos:aptos-4.7.0-patch-2',
                initiad: 'initia:initiad-0.6.3-patch-1',
            },
            stable: true,
        },
        {
            images: {
                aptos: 'aptos:aptos-7.8.1-movefmt-1.0.8-patch-2',
            },
        },
        {
            images: {
                initiad: 'initia:initiad-1.4.7',
            },
        },
    ];
