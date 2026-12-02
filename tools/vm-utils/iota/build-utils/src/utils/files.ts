import { stat } from 'node:fs/promises';

/**
 * Check if a path exists in the filesystem
 * @param path - The path to check
 * @returns true if the path exists, false otherwise
 */
export async function pathExists(path: string): Promise<boolean> {
    try {
        await stat(path);
        return true;
    } catch (err: any) {
        return err.code !== 'ENOENT' ? true : false;
    }
}
