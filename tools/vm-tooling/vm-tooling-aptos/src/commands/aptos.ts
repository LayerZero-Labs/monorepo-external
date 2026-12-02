import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as z from 'zod';

import type { ChainContext } from '@layerzerolabs/vm-tooling';
import { executeToolCommand, type ToolCommandExecutionOptions } from '@layerzerolabs/vm-tooling';

import type { ImageId } from '../config';

const outputSchema = z.object({
    Result: z.array(z.string()),
});

const saveModuleOrder = async (
    processOutput: Awaited<ReturnType<typeof executeToolCommand>>,
    directory: string,
): Promise<void> => {
    await writeFile(
        join(directory, 'modules.json'),
        JSON.stringify(
            outputSchema
                .parse(processOutput.json())
                .Result.map((item) => `${item.split('::')[1]}.mv`),
            null,
            4,
        ) + '\n',
    );
};

export const compile = async (
    context: ChainContext<ImageId>,
    args: string[],
    options: ToolCommandExecutionOptions,
): Promise<void> => {
    const output = await executeToolCommand(
        context,
        'aptos',
        ['move', 'compile', ...args],
        options,
    );
    await saveModuleOrder(output, options.cwd);
};
