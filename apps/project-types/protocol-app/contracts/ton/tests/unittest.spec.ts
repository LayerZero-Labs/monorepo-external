import { Cell } from '@ton/core';
import assert from 'assert';
import { createRequire } from 'module';

import { GlobalTestResults } from './utils/types/GlobalTestResults';
import { getTestSummary, runUnitTests, throwIfFailedTest } from './utils/UnitTestHelpers';

const require = createRequire(import.meta.url);

// 1. Define your test suites with just the file basename (no path, no extension).
//    Include the display name if it differs from the basename.
const testSuites = [
    // These need to follow the path of your build artifacts
    // i.e. [TestName] -> ../build/[TestName].test.compiled.json
    // e.g. Msglib -> ../build/Msglib.test.compiled.json

    // Library tests
    'MsglibPacketCodec',
    'LzClasses',
    'LzClassesSerde',
    'UlnSendConfig',
    'UlnReceiveConfig',
    'MsgData',
    'MsgDataSerde',
    'LzUtil',
    'BaseContract',
    'Classlib',
    'PipelinedOutOfOrder',
    'PipelinedOutOfOrderSerde',
    'TxnContext',

    // Endpoint tests
    'Controller',
    'ActionsSerde',
    'Controller.permissions',
    'Controller.assertions',
    'Endpoint',
    'Endpoint.permissions',
    'EndpointSetEpConfigDefaults',
    'EndpointSerde',
    'ChannelSend',
    'ChannelSerde',
    'ChannelMsglibSendCallback',
    'ChannelReceive',
    'ChannelReceiveCallback',
    'ChannelCommitPacket',
    'ChannelReceiveView',
    'ChannelBurn',
    'ChannelBurnDefaultConfig',
    'ChannelInitialize',
    'ChannelNilify',
    'ChannelNilifyDefaultConfig',
    'ChannelMsglibIntegration',
    'ChannelConfig',
    'Channel.permissions',

    // OApp tests
    // 'Counter',
    // 'Counter.permissions',
    // 'Counter.setters',

    // Msglib tests
    // 'SmlManager',
    // 'SmlManager.permissions',
    // 'SmlConnection',
    // 'SmlConnection.permissions',

    // ULN tests
    'UlnMsgDataSerde',
    'UlnManager',
    'UlnManagerPermissions',
    'UlnManagerUtil',
    'Uln',
    'UlnPermissions',
    'UlnManagement',
    'UlnUtil',
    'UlnSerde',
    'UlnSend',
    'UlnSendWithDefaultExecFeeLib',
    'UlnSendWithArbExecFeeLib',
    'UlnSendWithOpExecFeeLib',
    'UlnSendWithArbDvnFeeLib',
    'UlnSendWithOpDvnFeeLib',
    'UlnSendWithDefaultDvnFeeLib',
    'UlnConnection',
    'UlnConnectionSerde',
    'UlnConnectionPermissions',
    'UlnSendWorkerFactory',

    // Price Feed Cache tests
    'PriceFeedCache',
    'PriceFeedCacheSerde',
    'PriceFeedCache',

    // Fee Lib tests
    'badFeeLib1',
    'badFeeLib2',
    'badFeeLib3',
    'badFeeLib4',
    'badFeeLib5',
    'badFeeLib6',
    'badFeeLib7',
    'badFeeLib8',
    'badFeeLib9',
    'badFeeLib10',
    'badFeeLib11',
    'badFeeLib12',
    'PriceFeedFeeLibSerde',
    'ExecutorFeeLibSerde',
    'DvnFeeLibSerde',

    // Proxy tests
    'Proxy',
    'Proxy.permissions',

    // Worker tests
    'WorkerCore',
    'WorkerCoreSerde',
    'WorkerCoreMsgDataSerde',
    'Executor',
    'ExecutorPermissions',
    'ExecutorSerde',
    'Dvn',
    'DvnPermissions',
    'DvnSerde',
];

// 2. Initialize your global test results
let globalTestResults: GlobalTestResults = {};

// 3. Run each test suite in a loop
for (const testName of testSuites) {
    // 4. Load the compiled code from the build artifacts
    const path = `../build/${testName}.test.compiled.json`;
    const { hex } = require(path) as { hex: string };

    // 5. Ensure the artifact is valid
    assert(typeof hex === 'string', `Invalid artifact for ${path}`);

    // 6. Run each of the unit tests
    globalTestResults = runUnitTests(testName, Cell.fromHex(hex), globalTestResults);
}

// TODO: make this look nicer
// eslint-disable-next-line no-undef
afterAll(() => {
    let printString = '';
    for (const testName in globalTestResults) {
        printString += '\x1b[0m' + getTestSummary(testName, globalTestResults[testName]);
    }
    console.log(printString);

    // 7. Throw if any tests failed, required for ci/cd to throw on error
    for (const testName in globalTestResults) {
        throwIfFailedTest(testName, globalTestResults[testName] ?? {});
    }

    // 8. Validate the hash of the compiled contracts
    // Note that if there are any breaking compiler changes, or we fix & redeploy any of these contracts, this will fail and must be updated
    // Map of contract name to expected base64 hash
    // We only check the hashes of contracts that are part of our production deployment
    const expectedBase64Hashes: { [contract: string]: string } = {
        Dvn: 'Tt3FrfGCN03d+GOCanPAcYpGqCy5ppJuzCHJ590tU4A=',
        Executor: '9jBIv98b+i+739rTkYbYN55CnnAmmttwPBNH5/xvaXE=',
        PriceFeedCache: 'e48Of4GF7AmCHulpdO/JLb46bIJp9SMmesJSIMo87hs=',
        Proxy: 'tUsyjFpxmbdwCurMLGjUHkUnlSrbbdbZ2nZ3ZzwHjXI=',
        Controller: 'XRkTmE0gELD6GkWAjzwqK3+U+6Vx2iANy+EZ/1FbEtg=',
        Endpoint: 'uufzrOFC2iK4s4tt2xoOC+Oyrg8PhndXshBxkUnwkwo=',
        Channel: 'RgwcYv1NmLpoO9JVUqsNgw63Yd4G7xhYo+w5SEKSIOw=',
        UlnManager: 'qQN6ipF3wosU4gVQY/upXOxxCTsgSa9NFke4VZBpibA=',
        Uln: 'BqsySC+qRfm5wMLcyT3CIh6jLZntxkomrX40K1Fsi5Y=',
        UlnConnection: 'OjRYjAKZOIe9deOW9iuatfXp0UVDK143a/EIwRSqTEY=',
    };

    for (const [contract, expectedHash] of Object.entries(expectedBase64Hashes)) {
        const path = `../build/${contract}.compiled.json`;
        const { hashBase64 } = require(path) as { hashBase64: string };
        assert(
            hashBase64 === expectedHash,
            `Base64 hash mismatch for ${contract}: expected ${expectedHash}, got ${hashBase64}`,
        );
    }
});
// comment to trigger changeset
