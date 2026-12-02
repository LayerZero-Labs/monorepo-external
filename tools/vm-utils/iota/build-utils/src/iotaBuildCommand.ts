import { iotaBuild } from './iotaBuild';
import { prepareSourceZipFile } from './iotaVerifiableZipComposer';

export interface IotaBuildOptions {
    iotaVersion?: string;
}

export const iotaBuildCommand = async (target: string, options?: IotaBuildOptions) => {
    // Default to 'build' if no command is provided
    const command = process.argv[2] || 'build';

    switch (command) {
        case 'build': {
            const args = process.argv.slice(3);
            let dumpBytecode = !args.includes('--no-dump-bytecode');

            await iotaBuild(target, dumpBytecode, options?.iotaVersion);
            await prepareSourceZipFile(target, `${target}/build/verificationData.json`);
            break;
        }
    }
};
