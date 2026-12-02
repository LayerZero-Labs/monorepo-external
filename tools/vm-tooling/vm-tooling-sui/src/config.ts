import {
    createExcludeWorkspaceDependencySourcesPruner,
    DockerRegistryMirror,
    type Image,
    type Tool,
    type VersionCombination,
    type VolumeMapping,
} from '@layerzerolabs/vm-tooling';

export const suiDefaultVolumes: readonly VolumeMapping[] = [
    {
        type: 'isolate',
        containerPath: '/home/app/.move',
        name: 'sui',
        shared: true,
    },
    {
        type: 'isolate',
        containerPath: '/home/app/.sui',
        name: 'sui-config',
        shared: true,
    },
];

export const iotaDefaultVolumes: readonly VolumeMapping[] = [
    {
        type: 'isolate',
        containerPath: '/home/app/.move',
        name: 'iota',
        shared: true,
    },
    {
        type: 'isolate',
        containerPath: '/home/app/.iota',
        name: 'iota-config',
        shared: true,
    },
];

// Before lz-tool runs, Sui builds copy workspace Move dependencies into the current package's
// dependencies/ directory. Current IOTA contracts use Git dependencies instead of local workspace
// paths. In both cases the current package is bind-mounted into Docker, so source copies from other
// workspace packages can be excluded.
const suiScopedWorkspacePruner = createExcludeWorkspaceDependencySourcesPruner('sui');
const iotaScopedWorkspacePruner = createExcludeWorkspaceDependencySourcesPruner('iota');

export const tools: readonly [Tool, ...Tool[]] = [
    {
        name: 'sui',
        defaultVolumes: suiDefaultVolumes,
        scopedWorkspacePruner: suiScopedWorkspacePruner,
    },
    {
        name: 'iota',
        defaultVolumes: iotaDefaultVolumes,
        scopedWorkspacePruner: iotaScopedWorkspacePruner,
    },
];

export const images = {
    ['sui:sui-1.54.1-patch-6']: {
        name: 'sui',
        versions: {
            sui: '1.54.1',
        },
        patch: 6,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['sui:sui-1.72.5']: {
        name: 'sui',
        versions: {
            sui: '1.72.5',
        },
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['iota:iota-1.28.3']: {
        name: 'iota',
        versions: {
            iota: '1.28.3',
        },
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['iota:iota-1.16.2-patch-2']: {
        name: 'iota',
        versions: {
            iota: '1.16.2',
        },
        patch: 2,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['iota:iota-1.11.0-rc-patch-2']: {
        name: 'iota',
        versions: {
            iota: '1.11.0-rc',
        },
        patch: 2,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['iota:iota-1.9.2-patch-5']: {
        name: 'iota',
        versions: {
            iota: '1.9.2',
        },
        patch: 5,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
} satisfies Record<string, Image>;

export type ImageId = keyof typeof images;

export const versionCombinations: [VersionCombination<ImageId>, ...VersionCombination<ImageId>[]] =
    [
        {
            images: {
                sui: 'sui:sui-1.54.1-patch-6',
                iota: 'iota:iota-1.16.2-patch-2',
            },
            stable: true,
        },
        {
            images: {
                sui: 'sui:sui-1.54.1-patch-6',
                iota: 'iota:iota-1.28.3',
            },
        },
        {
            images: {
                sui: 'sui:sui-1.54.1-patch-6',
                iota: 'iota:iota-1.9.2-patch-5',
            },
        },
        {
            images: {
                sui: 'sui:sui-1.72.5',
                iota: 'iota:iota-1.16.2-patch-2',
            },
        },
        {
            images: {
                iota: 'iota:iota-1.11.0-rc-patch-2',
            },
        },
    ];
