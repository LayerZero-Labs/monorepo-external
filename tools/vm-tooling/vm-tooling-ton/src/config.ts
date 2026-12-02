import {
    DockerRegistryMirror,
    type Image,
    type Tool,
    type VersionCombination,
} from '@layerzerolabs/vm-tooling';

export const tools: readonly [Tool, ...Tool[]] = [
    {
        name: 'blueprint',
    },
];

export const images = {
    ['ton:blueprint-0.25.0-beta.1-patch-2']: {
        name: 'ton',
        versions: {
            blueprint: '0.25.0-beta.1',
        },
        patch: 2,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['ton:blueprint-0.25.0-beta.1-patch-3']: {
        name: 'ton',
        versions: {
            blueprint: '0.25.0-beta.1',
        },
        patch: 3,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
    ['ton:blueprint-0.25.0-beta.1-patch-4']: {
        name: 'ton',
        versions: {
            blueprint: '0.25.0-beta.1',
        },
        patch: 4,
        mirrorRegistries: [DockerRegistryMirror.PUBLIC_GAR],
    },
} satisfies Record<string, Image>;

export type ImageId = keyof typeof images;

export const versionCombinations: [VersionCombination<ImageId>, ...VersionCombination<ImageId>[]] =
    [
        {
            // In TON's offchain SDK, we derive contract addresses dynamically from their
            // bytecode and initial state even for contracts deployed already.
            // Therefore, we cannot update the compiler version even when the minor version is the same
            // since it would change the resulting bytecode and thus the contract address.
            images: {
                blueprint: 'ton:blueprint-0.25.0-beta.1-patch-2',
            },
            stable: true,
        },
    ];
