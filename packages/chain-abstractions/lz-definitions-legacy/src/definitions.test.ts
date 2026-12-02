import { describe, expect, it } from 'vitest';

import { EndpointId } from './enums';

describe('Definitions', () => {
    it('EndpointId', () => {
        expect(EndpointId).toMatchSnapshot();
    });
});
