import { ActivityNotAvailableError } from '@layerzerolabs/common-error-utils';

import type { CreateSetRoleTransactionsWithSpecializedInput, HasRoleWithSpecializedInput } from '.';

const noRoleManagement = (method: string) =>
    ActivityNotAvailableError.nonRetryable(
        `${method} is not available: the contract has no role management`,
    );

export const generateThrowCreateSetRoleTransactions =
    (): CreateSetRoleTransactionsWithSpecializedInput => async () => {
        throw noRoleManagement('createSetRoleTransactions');
    };

export const generateThrowHasRole = (): HasRoleWithSpecializedInput => async () => {
    throw noRoleManagement('hasRole');
};

export const generateThrowRoleManagement = () => {
    return {
        createSetRoleTransactions: generateThrowCreateSetRoleTransactions(),
        hasRole: generateThrowHasRole(),
    };
};
