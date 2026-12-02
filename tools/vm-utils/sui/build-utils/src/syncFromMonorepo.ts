/**
 * Script to sync Sui code from old monorepo
 * This syncs examples with dynamic dependency resolution for both protocol and OFT packages
 *
 * Usage:
 *   ./syncFromMonorepo.ts <OLD_MONOREPO_PATH> [OPTIONS]
 *
 * Arguments:
 *   OLD_MONOREPO_PATH  Path to the old monorepo (e.g., /path/to/monorepo)
 *
 * Options:
 *   -d, --dry-run      Show what would be synced without actually syncing
 *   -s, --show-diff    Show content differences for changed files
 *   -o, --only         Only sync the specified folders (comma separated list)
 *   -h, --help         Show help message
 *
 * Example:
 *   ./syncFromMonorepo.ts /Users/username/workspace/monorepo
 *   ./syncFromMonorepo.ts /Users/username/workspace/monorepo --dry-run
 *   ./syncFromMonorepo.ts /Users/username/workspace/monorepo --dry-run --show-diff
 *   ./syncFromMonorepo.ts /Users/username/workspace/monorepo --dry-run --show-diff --only protocol,oft
 */

import { globSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as tmp from 'tmp';
import { parse } from 'toml';
import { $ } from 'zx';

import { transformTomls } from './suiDependencyResolver';
import { updateNpmDependencies } from './updateNpmDependencies';
import { getFullyQualifiedRepoRootPath, pathExists } from './utils/files';

// Colors for output
const colors = {
    RED: '\x1b[0;31m',
    GREEN: '\x1b[0;32m',
    YELLOW: '\x1b[1;33m',
    BLUE: '\x1b[0;34m',
    GRAY: '\x1b[0;90m',
    NC: '\x1b[0m', // No Color
};

interface SyncOptions {
    dryRun: boolean;
    oldMonorepoPath: string;
    showDiff: boolean;
    only: string[];
}

function showUsage(): void {
    console.log(`Usage: ./syncFromMonorepo.ts <OLD_MONOREPO_PATH> [OPTIONS]

Arguments:
  OLD_MONOREPO_PATH  Path to the old monorepo (e.g., /path/to/monorepo)

Options:
  -d, --dry-run      Show what would be synced without actually syncing
  -s, --show-diff    Show content differences for changed files
  -o, --only         Only sync the specified folders (comma separated list)
  -h, --help         Show this help message

Example:
  ./syncFromMonorepo.ts /Users/username/workspace/monorepo
  ./syncFromMonorepo.ts /Users/username/workspace/monorepo --dry-run
  ./syncFromMonorepo.ts /Users/username/workspace/monorepo --dry-run --show-diff
  ./syncFromMonorepo.ts /Users/username/workspace/monorepo --dry-run --show-diff --only protocol,oft`);
}

type Folder = {
    source: string;
    dest: string;
    name: string;
};

const folderMapping = (sourceMonorepoPath: string, newMonorepo: string): Folder[] => [
    {
        source: `${sourceMonorepoPath}/packages/layerzero-v2/sui/contracts/oapps/oft`,
        dest: `${newMonorepo}/contracts/oft/sui`,
        name: 'oft',
    },
    {
        source: `${sourceMonorepoPath}/packages/layerzero-v2/sui/contracts`,
        dest: `${newMonorepo}/apps/project-types/protocol-app/contracts/sui`,
        name: 'protocol',
    },
    {
        source: `${sourceMonorepoPath}/packages/layerzero-v2/sui/contracts/oapps/oft/examples`,
        dest: `${newMonorepo}/apps/project-types/my-example-oft-app/contracts/sui`,
        name: 'examples',
    },
];

function parseArguments(): SyncOptions | null {
    const args = process.argv.slice(2);

    // Check for help flag
    if (args.includes('-h') || args.includes('--help')) {
        showUsage();
        return null;
    }

    // Check minimum arguments
    if (args.length < 1) {
        console.error(`${colors.RED}Error: Missing required argument${colors.NC}`);
        showUsage();
        process.exit(1);
    }

    let oldMonorepoPath = '';
    let dryRun = false;
    let showDiff = false;
    let only: string[] = [];
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '-d' || arg === '--dry-run') {
            dryRun = true;
        } else if (arg === '-s' || arg === '--show-diff') {
            showDiff = true;
        } else if (arg === '-o' || arg === '--only') {
            only = args[i + 1].split(',');
            i++;
        } else if (!arg.startsWith('-')) {
            if (!oldMonorepoPath) {
                oldMonorepoPath = arg;
            }
        }
    }

    if (!oldMonorepoPath) {
        console.error(
            `${colors.RED}Error: Missing required OLD_MONOREPO_PATH argument${colors.NC}`,
        );
        showUsage();
        process.exit(1);
    }

    return { oldMonorepoPath, dryRun, showDiff, only };
}

async function syncDirectoryTree(
    sourceDir: string,
    destDir: string,
    dryRun: boolean,
    showDiff: boolean,
    exludeList: string[],
): Promise<void> {
    // If this directory itself is a Move contract, sync it directly
    if (await isMoveContract(sourceDir)) {
        await syncContract(sourceDir, destDir, dryRun, showDiff);
        return;
    }

    // Otherwise, it's a directory tree - sync its contents
    console.log(`${colors.GREEN}${dryRun ? 'Checking' : 'Syncing'} ${sourceDir}...${colors.NC}`);

    if (!dryRun) {
        await fs.mkdir(destDir, { recursive: true });
    }

    // Sync each subdirectory that contains Move.toml

    const sync = async (rootPath: string, destRootPath: string) => {
        const entries = await fs.readdir(rootPath, { withFileTypes: true });
        for (const entry of entries) {
            if (entry.name === 'dependencies' || entry.name === 'node_modules') {
                continue;
            }
            if (exludeList.includes(path.join(rootPath, entry.name))) {
                continue;
            }
            if (entry.isDirectory()) {
                const sourcePath = path.join(rootPath, entry.name);
                const destPath = path.join(destRootPath, entry.name);
                if (await isMoveContract(sourcePath)) {
                    await syncContract(sourcePath, destPath, dryRun, showDiff);
                } else {
                    await sync(sourcePath, destPath);
                }
            }
        }
    };
    await sync(sourceDir, destDir);
}

async function validatePaths(options: SyncOptions, foldersToSync: Folder[]): Promise<void> {
    for (const folder of foldersToSync) {
        // Validate old monorepo path exists
        if (!(await pathExists(folder.source))) {
            console.error(
                `${colors.RED}Error: Old monorepo path does not exist: ${folder.source}${colors.NC}`,
            );
            process.exit(1);
        }
    }

    for (const folder of foldersToSync) {
        if (!(await pathExists(folder.dest))) {
            console.log(
                `${colors.YELLOW}Error: Destination directory not found, creating: ${folder.dest}${colors.NC}`,
            );
            if (!options.dryRun) {
                await fs.mkdir(folder.dest, { recursive: true });
            }
        }
    }
    return;
}

async function isMoveContract(dir: string): Promise<boolean> {
    return pathExists(path.join(dir, 'Move.toml'));
}

async function transformMoveTOMLContent(moveTomlPath: string): Promise<string> {
    return await transformTomls(moveTomlPath, './dependencies');
}

async function fixMoveTOMLDependencies(moveTomlPath: string, dryRun: boolean): Promise<void> {
    if (!(await pathExists(moveTomlPath)) || dryRun) {
        return;
    }
    const transformedContent = await transformMoveTOMLContent(moveTomlPath);

    // Use atomic write to avoid race conditions
    // Create a temporary file first, then rename it to the target
    const tempFileObj = tmp.fileSync({
        prefix: 'move_toml_',
        postfix: '.tmp',
        keep: false,
    });

    try {
        await fs.writeFile(tempFileObj.name, transformedContent);
        // Atomic rename operation
        await fs.rename(tempFileObj.name, moveTomlPath);
        // Update package.json dependencies
        await updateNpmDependencies(path.dirname(moveTomlPath));
    } catch (error) {
        // Clean up temp file if rename fails
        try {
            tempFileObj.removeCallback();
        } catch {}
        throw error;
    }

    const moveTomlParsed = parse(transformedContent);
    const deps = moveTomlParsed.dependencies || {};

    for (const depName of Object.keys(deps)) {
        const isLocal = !!deps[depName].local;
        if (isLocal) {
            console.log(`    Updated dependency: ${depName} -> ${deps[depName].local}`);
        }
    }
}

async function showDirectoryDiff(
    sourceDir: string,
    destDir: string,
    showContent: boolean,
): Promise<void> {
    // Check if destination directory exists
    if (!(await pathExists(destDir))) {
        console.log(`    ${colors.GREEN}New directory ${destDir} (will be created)${colors.NC}`);
        return;
    }

    try {
        // Use diff to compare directories
        const diffArgs = [
            '-rq', // recursive and brief (only show files that differ)
            '--exclude=build',
            '--exclude=node_modules',
            '--exclude=.turbo',
            '--exclude=*.bak',
            '--exclude=package.json',
            '--exclude=build.ts',
            sourceDir,
            destDir,
        ];

        // Execute diff command (it returns non-zero exit code when differences exist)
        try {
            await $`diff ${diffArgs}`.quiet();
            console.log(`    ${colors.GREEN}✓ No changes${colors.NC}`);
        } catch (diffError: any) {
            // diff returns exit code 1 when differences exist, which is expected
            const output = diffError.stdout || '';

            if (output) {
                const lines = output.split('\n').filter((line: string) => line.trim());
                const filesOnly: string[] = [];
                const filesDiffer: string[] = [];

                for (const line of lines) {
                    if (line.includes('Only in')) {
                        filesOnly.push(line);
                    } else if (line.includes('differ')) {
                        filesDiffer.push(line);
                    }
                }

                if (filesOnly.length > 0 || filesDiffer.length > 0) {
                    console.log(`    ${colors.YELLOW}Changes detected:${colors.NC}`);

                    // Show files that are only in source or dest
                    filesOnly.forEach((line) => {
                        const match = line.match(/Only in (.+): (.+)/);
                        if (match) {
                            const [, dir, file] = match;
                            if (dir.includes(sourceDir)) {
                                console.log(
                                    `      ${colors.GREEN}+ ${file}${colors.NC} (new file)`,
                                );
                            } else {
                                console.log(
                                    `      ${colors.RED}- ${file}${colors.NC} (will be removed)`,
                                );
                            }
                        }
                    });

                    // Show files that differ
                    filesDiffer.forEach((line) => {
                        const match = line.match(/Files (.+) and (.+) differ/);
                        if (match) {
                            const file = path.relative(sourceDir, match[1]);
                            console.log(`      ${colors.YELLOW}~ ${file}${colors.NC} (modified)`);
                        }
                    });

                    // If showContent flag is set, show actual diff content for modified files
                    if (showContent && filesDiffer.length > 0) {
                        console.log(`\n    ${colors.BLUE}Content differences:${colors.NC}`);

                        for (const line of filesDiffer) {
                            const match = line.match(/Files (.+) and (.+) differ/);
                            if (match) {
                                const [, sourceFile, destFile] = match;
                                const fileName = path.relative(sourceDir, sourceFile);
                                console.log(`\n    ${colors.YELLOW}File: ${fileName}${colors.NC}`);

                                // Special handling for Move.toml files to show with dependency replacements
                                if (fileName === 'Move.toml') {
                                    // Securely create a temporary file for the transformed dependencies
                                    const tempFileObj = tmp.fileSync({
                                        prefix: 'move_toml_transformed_',
                                        postfix: '.toml',
                                        keep: false,
                                    });
                                    try {
                                        // Transform using the destination directory for relative path calculation
                                        const transformedContent =
                                            await transformMoveTOMLContent(sourceFile);
                                        await fs.writeFile(tempFileObj.name, transformedContent);

                                        console.log(
                                            `    ${colors.BLUE}(showing with dependency transformations applied)${colors.NC}`,
                                        );

                                        // Show diff between destination and transformed source
                                        try {
                                            const fileDiff =
                                                await $`diff -u --color=always ${destFile} ${tempFileObj.name}`.quiet();
                                            console.log(fileDiff.stdout);
                                        } catch (fileDiffError: any) {
                                            const diffOutput = fileDiffError.stdout || '';
                                            const diffLines = diffOutput.split('\n');
                                            const maxLines = 30;

                                            if (diffLines.length > maxLines) {
                                                console.log(
                                                    diffLines.slice(0, maxLines).join('\n'),
                                                );
                                                console.log(
                                                    `    ${colors.GRAY}... (${diffLines.length - maxLines} more lines)${colors.NC}`,
                                                );
                                            } else {
                                                console.log(diffOutput);
                                            }
                                        }
                                    } finally {
                                        // Clean up temp file
                                        tempFileObj.removeCallback();
                                    }
                                } else {
                                    // Regular diff for non-Move.toml files
                                    try {
                                        // Show unified diff for the specific file
                                        const fileDiff =
                                            await $`diff -u --color=always ${destFile} ${sourceFile}`.quiet();
                                        console.log(fileDiff.stdout);
                                    } catch (fileDiffError: any) {
                                        // Split output into lines and show first 20 lines of diff
                                        const diffOutput = fileDiffError.stdout || '';
                                        const diffLines = diffOutput.split('\n');
                                        const maxLines = 20;

                                        if (diffLines.length > maxLines) {
                                            console.log(diffLines.slice(0, maxLines).join('\n'));
                                            console.log(
                                                `    ${colors.GRAY}... (${diffLines.length - maxLines} more lines)${colors.NC}`,
                                            );
                                        } else {
                                            console.log(diffOutput);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                console.log(`    ${colors.GREEN}✓ No changes${colors.NC}`);
            }
        }
    } catch (error) {
        console.error(`    ${colors.RED}Error comparing directories: ${error}${colors.NC}`);
    }
}

async function executeRsync(sourceDir: string, destDir: string, dryRun: boolean): Promise<void> {
    const rsyncArgs = [
        '-av',
        '--delete',
        '--exclude=build/',
        '--exclude=node_modules/',
        '--exclude=.turbo/',
        '--exclude=*.bak',
        '--exclude=package.json',
        '--exclude=build.ts',
    ];

    if (dryRun) {
        rsyncArgs.push('--dry-run');
    }

    try {
        await $`rsync ${rsyncArgs} ${sourceDir}/ ${destDir}/`;
    } catch (error) {
        console.error(`${colors.RED}Error executing rsync: ${error}${colors.NC}`);
        throw error;
    }
}

async function syncContract(
    sourceDir: string,
    destDir: string,
    dryRun: boolean,
    showDiff: boolean,
): Promise<void> {
    // Skip if not a Move contract
    if (!isMoveContract(sourceDir)) {
        console.log(`  ${colors.YELLOW}Skipping ${sourceDir} (no Move.toml found)${colors.NC}`);
        return;
    }

    console.log(`  ${colors.GREEN}${dryRun ? 'Checking' : 'Syncing'} ${sourceDir}...${colors.NC}`);

    // Show diff if in dry-run mode or if explicitly requested
    if (dryRun || showDiff) {
        await showDirectoryDiff(sourceDir, destDir, showDiff);
    }

    if (!dryRun) {
        // Create destination directory if it doesn't exist
        await fs.mkdir(destDir, { recursive: true });
        // Execute rsync with proper exclusions
        await executeRsync(sourceDir, destDir, dryRun);

        // Fix Move.toml dependencies
        const moveTomlPath = path.join(destDir, 'Move.toml');
        if (await pathExists(moveTomlPath)) {
            console.log(`    Fixing dependencies in Move.toml...`);
            await fixMoveTOMLDependencies(moveTomlPath, dryRun);
        }
    }
}

async function main(): Promise<void> {
    const options = parseArguments();
    console.log('Parsed options: ', options);
    if (!options) {
        return; // Help was shown
    }

    const newMonorepo = await getFullyQualifiedRepoRootPath();
    const foldersToSync = folderMapping(options.oldMonorepoPath, newMonorepo).sort(
        (a, b) => -a.source.localeCompare(b.source),
    );
    await validatePaths(options, foldersToSync);

    if (options.dryRun) {
        console.log(`${colors.BLUE}Running in DRY-RUN mode - no changes will be made${colors.NC}`);
        console.log(
            `${colors.BLUE}Move.toml dependencies would be automatically fixed after sync${colors.NC}`,
        );
    }

    if (options.showDiff) {
        console.log(
            `${colors.BLUE}Content differences will be shown for modified files${colors.NC}`,
        );
    }

    console.log(`${colors.GREEN}━━━ Syncing Sui ━━━${colors.NC}`);

    for (const [index, folder] of foldersToSync.entries()) {
        if (options.only.length > 0 && !options.only.includes(folder.name)) {
            continue;
        }

        console.log('');
        console.log(`${colors.GREEN} Starting Sui Sync...${colors.NC}`);
        console.log(`Sources: ${folder.source} `);
        console.log(`Destination: ${folder.dest}`);
        console.log('');
        // Some directories may be included in other folders, we don't want to sync them again
        const excludeList = foldersToSync.slice(0, index).map((folder) => folder.source);

        await syncDirectoryTree(
            folder.source,
            folder.dest,
            options.dryRun,
            options.showDiff,
            excludeList,
        );

        console.log('');
        console.log(`${colors.GREEN}━━━ Summary for ${folder.source} ━━━${colors.NC}`);

        if (options.dryRun) {
            console.log('Dry run completed. Review the output above to see what would be synced.');
            console.log(
                `${colors.YELLOW}Note: Move.toml dependencies would be automatically fixed after sync${colors.NC}`,
            );
        } else {
            // Validation - count Move.toml files in destination
            const moveTomlFiles = globSync(path.join(folder.dest, '**/Move.toml'))
                .filter((file) => !file.includes('node_modules'))
                .filter((file) => !file.includes('dependencies'));
            console.log(`Contracts synced: ${moveTomlFiles.length} Move.toml files found`);
            console.log('');
            console.log(
                `${colors.GREEN}✓ Move.toml dependencies have been automatically updated${colors.NC}`,
            );
        }
    }

    console.log('');
    console.log(`${colors.GREEN}Done!${colors.NC}`);
}

// Run the script
main().catch((error) => {
    console.error(`${colors.RED}Error: ${error.message}${colors.NC}`);
    process.exit(1);
});
