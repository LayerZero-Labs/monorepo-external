import { iotaDefaultVolumes } from '../config';
import { context } from '../context';
import { SuiWrapper } from './utility/sui-like';

// Initialize IOTA client configuration if it doesn't exist in the Docker volume.
// This prevents interactive prompts on fresh machines.
// Uses mainnet for network operations like --dump-bytecode-as-base64.
const configScript = `
echo "Initializing IOTA client configuration..."
mkdir -p /home/app/.iota/iota_config
iota keytool import "test test test test test test test test test test test junk" ed25519
`;

export const iotaWrapper = new SuiWrapper(context, 'iota', configScript, iotaDefaultVolumes);
