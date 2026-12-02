import { runCli } from '@layerzerolabs/vm-tooling';

import * as aptosCommands from './commands/aptos';
import { images, tools, versionCombinations } from './config';

const context = { tools, images, versionCombinations };

export const main = (): Promise<void> =>
    runCli(context, (program, parseGlobalOptions) => {
        const extra = program.command('extra').description('Extra commands for VM tooling');
        const aptos = extra.command('aptos');

        aptos
            .command('compile')
            .description('Compile Aptos contracts and generate the module order file')
            .argument('[args...]', 'Arguments to pass to `aptos move compile` command')
            .passThroughOptions(true)
            .allowUnknownOption()
            .action(async (args: string[]) =>
                aptosCommands.compile(context, args, await parseGlobalOptions(program)),
            );
    });
