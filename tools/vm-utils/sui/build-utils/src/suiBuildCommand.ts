import { suiBuild } from './suiBuild';
import { resolveDependenciesForVerifiableBuild } from './suiDependencyResolver';
import { suiTestPackage } from './suiTest';
import { prepareSourceZipFile } from './suiVerifiableZipComposer';
import { updateNpmDependencies } from './updateNpmDependencies';

export interface SuiBuildOptions {
    suiVersion?: string;
}

export const suiBuildCommand = async (target: string, options?: SuiBuildOptions) => {
    switch (process.argv[2]) {
        case 'dependencies':
            await resolveDependenciesForVerifiableBuild(target);
            break;
        case 'build': {
            const args = process.argv.slice(3);
            let dumpBytecode = !args.includes('--no-dump-bytecode');

            await suiBuild(target, dumpBytecode, options?.suiVersion);
            await prepareSourceZipFile(target, `${target}/build/verificationData.json`);
            break;
        }
        case 'test':
            await suiTestPackage(target);
            break;
        case 'update-npm-dependencies':
            await updateNpmDependencies(target);
            break;
        default:
            throw new Error(`Unknown build command: ${process.argv[2]}`);
    }
};
