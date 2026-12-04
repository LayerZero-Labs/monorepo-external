export const SIGNER_CONTACT_EIP712_DOMAIN = {
    name: 'OneSig Signer Contacts',
    version: '0.0.1',
    chainId: 1,
    verifyingContract: '0x000000000000000000000000000000000000dEaD',
} as const;

export const SIGNER_CONTACT_MAX_REQUEST_LIFETIME_MS = 10 * 60 * 1000;

export const LINK_SIGNER_CONTACT_PRIMARY_TYPE = 'LinkSignerContact';
export const CONFIRM_SIGNER_CONTACT_PRIMARY_TYPE = 'ConfirmSignerContact';
export const UNLINK_SIGNER_CONTACT_PRIMARY_TYPE = 'UnlinkSignerContact';

export const LINK_SIGNER_CONTACT_TYPES = {
    [LINK_SIGNER_CONTACT_PRIMARY_TYPE]: [
        { name: 'environment', type: 'string' },
        { name: 'slackUserId', type: 'string' },
        { name: 'pagerDutyUserId', type: 'string' },
        { name: 'expiry', type: 'uint256' },
    ],
};

export const CONFIRM_SIGNER_CONTACT_TYPES = {
    [CONFIRM_SIGNER_CONTACT_PRIMARY_TYPE]: [
        { name: 'environment', type: 'string' },
        { name: 'code', type: 'string' },
        { name: 'expiry', type: 'uint256' },
    ],
};

export const UNLINK_SIGNER_CONTACT_TYPES = {
    [UNLINK_SIGNER_CONTACT_PRIMARY_TYPE]: [
        { name: 'environment', type: 'string' },
        { name: 'expiry', type: 'uint256' },
    ],
};

export interface LinkSignerContactRequest {
    environment: string;
    slackUserId: string;
    pagerDutyUserId: string;
    expiry: string;
    signature: string;
}

export interface ConfirmSignerContactRequest {
    environment: string;
    code: string;
    expiry: string;
    signature: string;
}

export interface UnlinkSignerContactRequest {
    environment: string;
    expiry: string;
    signature: string;
}

export const SIGNER_CONTACT_PATHS = {
    link: '/signer-contacts/link',
    confirm: '/signer-contacts/confirm',
    unlink: '/signer-contacts/unlink',
} as const;
