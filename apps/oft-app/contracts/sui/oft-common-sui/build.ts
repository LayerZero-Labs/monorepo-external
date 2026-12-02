import { suiBuildCommand } from '@layerzerolabs/build-utils-sui';

(async () => {
    const args = process.argv.slice(2);
    const dumpBytecode = args.includes('--dump-bytecode');

    await suiBuildCommand(__dirname, { dumpBytecode });
})();
