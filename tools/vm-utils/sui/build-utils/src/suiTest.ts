/****
 * Usage:
 *    suiTestPackage(pathToContractFolder) - to test a specific contract
 *
 * Process:
 *    1. Runs the requested test operations.
 *    2. Applies Move.test.toml configurations before testing and reverts them after
 *
 * Note: This script uses lz-tool with Docker for consistent Sui tests across environments.
 * The shared volume cache ensures that multiple Docker containers can reuse downloaded packages.
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, glob, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

interface BackupFile {
    original: string;
    backup: string;
}

// Global variable to track current backups for emergency revert
let currentBackups: BackupFile[] | null = null;

async function applyTestToml(contractsDir: string): Promise<BackupFile[]> {
    const backupFiles: BackupFile[] = [];
    const testTomlFiles = (
        await Array.fromAsync(glob(path.resolve(contractsDir, '**', 'Move.test.toml')))
    ).filter((file) => !file.includes('node_modules'));
    console.log('testTomlFiles', testTomlFiles);
    if (testTomlFiles.length === 0) {
        return backupFiles;
    }

    console.log('🔄 Applying Move.test.toml configurations...');

    for (const testTomlFile of testTomlFiles) {
        try {
            const moveTomlFile = testTomlFile.replace('Move.test.toml', 'Move.toml');
            const backupFile = moveTomlFile + '.backup';

            if (existsSync(moveTomlFile)) {
                // Create backup file
                await copyFile(moveTomlFile, backupFile);
                backupFiles.push({ original: moveTomlFile, backup: backupFile });

                // Replace with Move.test.toml content
                const testContent = await readFile(testTomlFile, 'utf8');
                await writeFile(moveTomlFile, testContent);

                console.log(
                    `  ✓ Applied ${path.relative(contractsDir, testTomlFile)} → ${path.relative(contractsDir, moveTomlFile)}`,
                );
                console.log(`  ✓ Backup saved: ${path.relative(contractsDir, backupFile)}`);
            }
        } catch (error) {
            console.error(`  ❌ Failed to apply ${testTomlFile}:`, (error as Error).message);
        }
    }

    console.log(`✅ Applied ${backupFiles.length} Move.test.toml configurations`);
    return backupFiles;
}

async function revertToml(backupFiles: BackupFile[]): Promise<void> {
    console.log('🔄 Reverting Move.toml files back to original...');

    for (const { original, backup } of backupFiles) {
        try {
            if (existsSync(backup)) {
                // Restore from backup file
                await copyFile(backup, original);
                // Remove backup file
                await unlink(backup);
                console.log(`  ✓ Reverted ${original}`);
            }
        } catch (error) {
            console.error(`  ❌ Failed to revert ${original}:`, (error as Error).message);
        }
    }

    console.log(`✅ Reverted ${backupFiles.length} files to original Move.toml`);
}

// Emergency revert function for when process is interrupted
async function emergencyRevert(): Promise<void> {
    if (currentBackups && currentBackups.length > 0) {
        console.log('\n🚨 Process interrupted! Emergency reverting Move.toml files...');
        try {
            await revertToml(currentBackups);
            console.log('✅ Emergency revert completed successfully');
        } catch (error) {
            console.error('❌ Emergency revert failed:', (error as Error).message);
            console.error(
                '⚠️  WARNING: Some files may still have Move.test.toml content instead of original Move.toml!',
            );
        }
    }
    process.exit(1);
}

// Set up signal handlers for graceful cleanup on abort
process.on('SIGINT', emergencyRevert); // Ctrl+C
process.on('SIGTERM', emergencyRevert); // Termination signal
process.on('SIGHUP', emergencyRevert); // Hangup signal

async function test(moduleWorkDir: string): Promise<void> {
    console.log(`Testing ${moduleWorkDir}`);

    const backupFiles = await applyTestToml(moduleWorkDir);

    // Store backups globally for emergency revert
    currentBackups = backupFiles;

    try {
        const { stdout, stderr } = await promisify(execFile)('lz-tool', ['extra', 'sui', 'test'], {
            cwd: moduleWorkDir,
            encoding: 'utf-8',
        });

        console.log(stdout);
        console.error(stderr);
        console.log(`✅ ${moduleWorkDir} tests passed`);
    } catch (error) {
        console.log(`❌ ${moduleWorkDir} tests failed`);
        throw error;
    } finally {
        // Always revert Move.toml files back, even if tests fail
        await revertToml(backupFiles);
        // Clear global backups after successful revert
        currentBackups = null;
    }
}

// TODO Move this into the `vm-tooling` package.
export async function suiTestPackage(moduleFolder: string): Promise<void> {
    console.time('test');
    console.log(`modules: ${moduleFolder}`);

    await test(moduleFolder);

    console.timeEnd('test');
}
