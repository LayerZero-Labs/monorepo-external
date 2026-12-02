import { rm } from 'node:fs/promises';
import path from 'node:path';

import type {
    ChainContext,
    ToolCommandExecutionOptions,
    VolumeMapping,
} from '@layerzerolabs/vm-tooling';
import { executeToolCommand, resolveTypeVersions } from '@layerzerolabs/vm-tooling';

import type { ImageId } from '../../config';

type SuiCommand = 'sui' | 'iota';
type SuiSubcommand = 'build' | 'test';

export interface DumpBuildSetup {
    readonly moveArgs: string[];
    cleanup(): Promise<void>;
}

export type PrepareDumpBuild = (
    options: ToolCommandExecutionOptions,
    version: string | undefined,
) => Promise<DumpBuildSetup | undefined>;

// `move test` recompiles into `<install-dir>/build/<Package>`, which defaults to the package's own
// `build/` and wipes the artifacts (`build.json`, `verificationData.json`) that `move build`
// left there. Dependents read those while the package's `test` task runs in parallel, so tests
// compile elsewhere unless the caller picks an install dir. Relative so it stays inside the Docker
// bind mount; under `build/` so it is gitignored and never hashed as a turbo input.
const TEST_INSTALL_DIR = path.join('build', '.test');

export class SuiWrapper {
    constructor(
        private readonly context: ChainContext<ImageId>,
        private readonly command: SuiCommand,
        private readonly configScript: string,
        private readonly defaultVolumes: readonly VolumeMapping[],
        private readonly prepareDumpBuild?: PrepareDumpBuild,
    ) {}

    public async run(
        subcommand: SuiSubcommand,
        args: string[],
        options: ToolCommandExecutionOptions,
    ): Promise<void> {
        if (options.volumes.length) {
            throw new Error(`Volume option is not supported by the \`${this.command}\` wrapper`);
        }

        if (options.customEntrypoint !== undefined) {
            throw new Error(
                `customEntrypoint option is not supported by the \`${this.command}\` wrapper`,
            );
        }

        const installDirArgs =
            subcommand === 'test' && !hasInstallDir(args)
                ? ['--install-dir', TEST_INSTALL_DIR]
                : [];

        let dumpBuild: DumpBuildSetup | undefined;
        try {
            await this.initializeConfig(options);
            await this.downloadDependencies(subcommand, [...installDirArgs, ...args], options);

            if (
                this.prepareDumpBuild &&
                subcommand === 'build' &&
                args.includes('--dump-bytecode-as-base64')
            ) {
                dumpBuild = await this.prepareDumpBuild(
                    options,
                    resolveTypeVersions(this.context, options.versions ?? {})[this.command],
                );
            }

            await executeToolCommand(
                this.context,
                this.command,
                [
                    'move',
                    ...(dumpBuild?.moveArgs ?? []),
                    subcommand,
                    '--skip-fetch-latest-git-deps',
                    ...installDirArgs,
                    ...args,
                ],
                {
                    ...options,
                    volumes: this.defaultVolumes,
                },
            );
        } finally {
            await dumpBuild?.cleanup();
            if (installDirArgs.length) {
                await rm(path.resolve(options.cwd, TEST_INSTALL_DIR), {
                    recursive: true,
                    force: true,
                });
            }
        }
    }

    // Initialize config in the Docker volume if it doesn't exist.
    // Routed through the image ENTRYPOINT (no `customEntrypoint`) so the
    // configScript runs as the host user via gosu.
    private async initializeConfig(options: ToolCommandExecutionOptions): Promise<void> {
        if (!this.configScript.trim()) return;
        await executeToolCommand(this.context, this.command, [], {
            ...options,
            volumes: this.defaultVolumes.map((volume) => ({ ...volume, locked: true })),
            script: this.configScript,
        });
    }

    // Fetch dependencies into the shared Docker volume with a lock.
    // `--fetch-deps-only` still compiles into the install dir, so it gets the same
    // `--install-dir` as the real command.
    // TODO Fetch dependencies with a read write lock.
    private async downloadDependencies(
        subcommand: SuiSubcommand,
        args: string[],
        options: ToolCommandExecutionOptions,
    ): Promise<void> {
        await executeToolCommand(
            this.context,
            this.command,
            ['move', subcommand, '--fetch-deps-only', ...installDirOf(args)],
            {
                ...options,
                volumes: this.defaultVolumes.map((volume) => ({ ...volume, locked: true })),
            },
        );
    }
}

const isInstallDirFlag = (arg: string): boolean =>
    arg === '--install-dir' || arg.startsWith('--install-dir=');

const hasInstallDir = (args: string[]): boolean => args.some(isInstallDirFlag);

const installDirOf = (args: string[]): string[] => {
    const index = args.findIndex(isInstallDirFlag);
    if (index === -1) return [];
    return args[index] === '--install-dir'
        ? args.slice(index, index + 2)
        : args.slice(index, index + 1);
};
