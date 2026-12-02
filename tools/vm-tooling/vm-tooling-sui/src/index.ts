import { runCli } from '@layerzerolabs/vm-tooling';

import { iotaWrapper } from './commands/iota';
import { suiWrapper } from './commands/sui';
import { context } from './context';

export const main = (): Promise<void> =>
    runCli(context, (program, parseGlobalOptions) => {
        const extra = program.command('extra').description('Extra commands for VM tooling');

        const iota = extra.command('iota');

        iota.command('build')
            .description(
                'Build IOTA contracts with shared dependency and configuration Docker volumes',
            )
            .argument('[args...]', 'Arguments to pass to `iota move build` command')
            .passThroughOptions(true)
            .allowUnknownOption()
            .action(async (args: string[]) =>
                iotaWrapper.run('build', args, await parseGlobalOptions(program)),
            );

        iota.command('test')
            .description(
                'Test IOTA contracts with shared dependency and configuration Docker volumes',
            )
            .argument('[args...]', 'Arguments to pass to `iota move test` command')
            .passThroughOptions(true)
            .allowUnknownOption()
            .action(async (args: string[]) =>
                iotaWrapper.run('test', args, await parseGlobalOptions(program)),
            );

        const sui = extra.command('sui');

        sui.command('build')
            .description(
                'Build Sui contracts with shared dependency and configuration Docker volumes',
            )
            .argument('[args...]', 'Arguments to pass to `sui move build` command')
            .passThroughOptions(true)
            .allowUnknownOption()
            .action(async (args: string[]) =>
                suiWrapper.run('build', args, await parseGlobalOptions(program)),
            );

        sui.command('test')
            .description(
                'Test Sui contracts with shared dependency and configuration Docker volumes',
            )
            .argument('[args...]', 'Arguments to pass to `sui move test` command')
            .passThroughOptions(true)
            .allowUnknownOption()
            .action(async (args: string[]) =>
                suiWrapper.run('test', args, await parseGlobalOptions(program)),
            );
    });
