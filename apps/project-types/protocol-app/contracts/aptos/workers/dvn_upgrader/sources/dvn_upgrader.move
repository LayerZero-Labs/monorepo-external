module dvn_upgrader::dvn_upgrader {
    use std::aptos_hash;
    use std::object::{Self, address_from_constructor_ref, ExtendRef};
    use std::option;
    use std::table::{Self, Table};
    use std::vector;

    use deployer::object_code_deployment;
    use endpoint_v2_common::bytes32::{Bytes32, from_bytes32, keccak256};
    use endpoint_v2_common::serde;
    use endpoint_v2_common::universal_config;
    use worker_common::multisig;

    // ==================================================== Errors ===================================================
    // Keep the same error codes as worker_common::multisig_store
    const EDVN_INCORRECT_SIGNATURE: u64 = 2;
    const EDVN_DUPLICATE_PK: u64 = 4;
    const EDVN_LESS_THAN_QUORUM: u64 = 5;
    const EINVALID_SIGNATURE_LENGTH: u64 = 6;
    const EEXPIRED_SIGNATURE: u64 = 7;
    const EHASH_ALREADY_USED: u64 = 8;
    const EDVN_NOT_INITIALIZED: u64 = 9;
    const EINVALID_DVN_OBJECT: u64 = 10;

    // ==================================================== Constants ===================================================
    const SIGNATURE_SIZE: u64 = 65;  // 64 bytes signature + 1 byte recovery id

    // ==================================================== Structs ===================================================
    struct Store has key {
        dvn_owner_extend_ref: ExtendRef,
        used_hashes: Table<Bytes32, bool>,
    }

    // ==================================================== Public Functions ===================================================
    /// Initialize the dvn_owner object and store its ExtendRef
    fun init_module(account: &signer) {
        // Create the dvn_owner object. DVN should transfer ownership to this object.
        let constructor_ref = &object::create_named_object(account, b"dvn_owner");

        // Store the ExtendRef and initialize the used_hashes table.
        move_to(account, Store {
            dvn_owner_extend_ref: object::generate_extend_ref(constructor_ref),
            used_hashes: table::new(),
        });

        // Burn the ownership of the dvn_owner object so that the object signer can only be obtained from the ExtendRef.
        object::transfer_raw(account, address_from_constructor_ref(constructor_ref), @0x0);
    }

    /// Permissionless function to upgrade the DVN contract. Anyone can call this function, but it requires:
    /// 1. Valid signatures from DVN signers meeting the quorum threshold
    /// 2. A non-expired timestamp
    /// 3. A unique hash (not previously used) of the upgrade parameters
    /// @param metadata_serialized: The serialized metadata of the new code
    /// @param code: The vector of new module bytecodes
    /// @param dvn_object: The address of the DVN contract to upgrade
    /// @param signatures: The concatenated signatures from DVN signers
    /// @param expiration: The timestamp after which this upgrade request expires
    public entry fun upgrade(
        metadata_serialized: vector<u8>,
        code: vector<vector<u8>>,
        dvn_object: address,
        signatures: vector<u8>,
        expiration: u64,
    ) acquires Store {
        assert!(dvn_object != @0x0, EINVALID_DVN_OBJECT);
        // Get the signer from the dvn_owner object's ExtendRef
        let owner_signer = &object::generate_signer_for_extending(&store().dvn_owner_extend_ref);
        
        // Upgrade the code, early exit if owner_signer is not the owner of the DVN object
        object_code_deployment::upgrade(
            owner_signer,
            metadata_serialized,
            code,
            dvn_object,
        );
        // Create the hash to verify signatures against
        let hash = upgrade_hash(
            metadata_serialized,
            code,
            dvn_object,
            vid(),
            expiration,
        );

        // Verify the signatures against the hash and mark the hash as used to prevent replay attacks
        assert_all_and_add_to_history(
            dvn_object,
            &signatures,
            expiration,
            hash,
        );
    }

    /// Transfer ownership of a DVN object to a new address. This function requires:
    /// 1. The current owner of the DVN object must be this contract's dvn_owner object
    /// 2. Valid signatures from DVN signers meeting the quorum threshold
    /// 3. A non-expired timestamp
    /// 4. A unique hash (not previously used) of the transfer parameters
    /// @param dvn_object: The address of the DVN object to transfer
    /// @param to: The address to transfer ownership to
    /// @param signatures: The concatenated signatures from DVN signers
    /// @param expiration: The timestamp after which this transfer request expires
    public entry fun transfer_ownership(
        dvn_object: address,
        to: address,
        signatures: vector<u8>,
        expiration: u64,
    ) acquires Store {
        assert!(dvn_object != @0x0, EINVALID_DVN_OBJECT);
        // Create transfer ownership hash
        let hash = ownership_transfer_hash(
            dvn_object,
            to,
            vid(),
            expiration,
        );

        // Verify signatures and add to history
        assert_all_and_add_to_history(
            dvn_object,
            &signatures,
            expiration,
            hash,
        );

        // Get dvn_owner signer and transfer ownership
        let owner_signer = &object::generate_signer_for_extending(&store().dvn_owner_extend_ref);
        object::transfer_raw(owner_signer, dvn_object, to);
    }

    // ==================================================== View Functions ===================================================
    #[view]
    /// The address that DVN should transfer ownership to
    public fun dvn_owner(): address acquires Store {
        let extend_ref = &store().dvn_owner_extend_ref;
        object::address_from_extend_ref(extend_ref)
    }

    #[view]
    /// The VID used by this contract to in payload hashes for contract
    public fun vid(): u32 {
        universal_config::eid() % 30_000
    }

    #[view]
    /// The payload for the upgrade action
    public fun upgrade_payload(
        metadata_serialized: vector<u8>,
        code: vector<vector<u8>>,
        dvn_object: address,
        vid: u32,
        expiration: u64,
    ): vector<u8> {
        let payload = vector[];
        serde::append_bytes(&mut payload, function_signature(b"upgrade"));
        serde::append_bytes(&mut payload, metadata_serialized);
        serde::append_address(&mut payload, dvn_object);
        serde::append_u32(&mut payload, vid);
        serde::append_u64(&mut payload, expiration);
        for (i in 0..vector::length(&code)) {
            let code_bytes = *vector::borrow(&code, i);
            serde::append_u64(&mut payload, vector::length(&code_bytes));
            serde::append_bytes(&mut payload, code_bytes);
        };
        payload
    }

    #[view]
    /// The hash for the upgrade action
    public fun upgrade_hash(
        metadata_serialized: vector<u8>,
        code: vector<vector<u8>>,
        dvn_object: address,
        vid: u32,
        expiration: u64,
    ): Bytes32 {
        let payload = upgrade_payload(metadata_serialized, code, dvn_object, vid, expiration);
        keccak256(payload)
    }

    #[view]
    /// The payload for the ownership_transfer action
    public fun ownership_transfer_payload(
        dvn_object: address,
        to: address,
        vid: u32,
        expiration: u64,
    ): vector<u8> {
        let payload = vector[];
        serde::append_bytes(&mut payload, function_signature(b"transfer_ownership"));
        serde::append_address(&mut payload, dvn_object);
        serde::append_address(&mut payload, to);
        serde::append_u32(&mut payload, vid);
        serde::append_u64(&mut payload, expiration);
        payload
    }

    #[view]
    /// The hash for the ownership transfer action
    public fun ownership_transfer_hash(
        dvn_object: address,
        to: address,
        vid: u32,
        expiration: u64,
    ): Bytes32 {
        let payload = ownership_transfer_payload(dvn_object, to, vid, expiration);
        keccak256(payload)
    }

    #[view]
    /// The function signature is a unique 4 byte representation for each the DVN multisig actions initiable through this contract
    public fun function_signature(function_name: vector<u8>): vector<u8> {
        vector::slice(&aptos_hash::keccak256(std::bcs::to_bytes(&function_name)), 0, 4)
    }

    // ==================================================== Private Functions ===================================================

    /// Asserts that the signatures provided correspond to the DVN public keys and meet the expected quorum threshold for the DVN
    fun assert_signatures_verified(
        dvn_object: address,
        signatures_joined: &vector<u8>,
        hash: Bytes32,
    ) {
        let signatures = &split_signatures(signatures_joined);
        let quorum = multisig::get_quorum(dvn_object);
        let signers = multisig::get_signers(dvn_object);
        assert_signatures_verified_internal(signatures, hash, &signers, quorum);
    }

    /// Asserts that the signatures provided correspond to the provided public keys and meet the provided quorum threshold
    fun assert_signatures_verified_internal(
        signatures: &vector<vector<u8>>,
        hash: Bytes32,
        multisig_signers: &vector<vector<u8>>,
        quorum: u64,
    ) {
        assert!(quorum > 0 && vector::length(multisig_signers) > 0, EDVN_NOT_INITIALIZED);
        let signatures_count = vector::length(signatures);
        assert!(signatures_count >= quorum, EDVN_LESS_THAN_QUORUM);

        let pub_keys_verified = &mut vector[];
        for (i in 0..signatures_count) {
            let pubkey_bytes = recover_pubkey(vector::borrow(signatures, i), hash);
            assert!(vector::contains(multisig_signers, &pubkey_bytes), EDVN_INCORRECT_SIGNATURE);
            assert!(!vector::contains(pub_keys_verified, &pubkey_bytes), EDVN_DUPLICATE_PK);
            vector::push_back(pub_keys_verified, pubkey_bytes);
        }
    }

    /// Adds an action's unique hash to the local contract history to avoid replays if the signature is valid, the hash has not been used, and the action has not yet expired
    fun assert_all_and_add_to_history(
        dvn_object: address,
        signatures: &vector<u8>,
        expiry: u64,
        hash: Bytes32,
    ) acquires Store {
        assert_not_expired(expiry);
        assert_signatures_verified(dvn_object, signatures, hash);
        assert!(!was_hash_used(hash), EHASH_ALREADY_USED);
        add_hash_to_used(hash);
    }

    /// Recovers the public key from the provided signature and hash
    fun recover_pubkey(signature_with_recovery: &vector<u8>, hash: Bytes32): vector<u8> {
        let signature = vector::slice(signature_with_recovery, 0, 64);
        let recovery_id = *vector::borrow(signature_with_recovery, 64);

        let ecdsa_signature = std::secp256k1::ecdsa_signature_from_bytes(signature);
        let pubkey = std::secp256k1::ecdsa_recover(
            from_bytes32(hash),
            recovery_id,
            &ecdsa_signature,
        );
        assert!(std::option::is_some(&pubkey), EDVN_INCORRECT_SIGNATURE);
        std::secp256k1::ecdsa_raw_public_key_to_bytes(option::borrow(&pubkey))
    }

    /// Splits a concatenated signature byte vector into a vector of individual signatures
    fun split_signatures(signatures: &vector<u8>): vector<vector<u8>> {
        let bytes_length = vector::length(signatures);
        assert!(bytes_length % SIGNATURE_SIZE == 0, EINVALID_SIGNATURE_LENGTH);

        let signatures_vector = vector[];
        let i = 0;
        while (i < bytes_length) {
            let signature = vector::slice(signatures, i, i + SIGNATURE_SIZE);
            vector::push_back(&mut signatures_vector, signature);
            i = i + SIGNATURE_SIZE;
        };
        signatures_vector
    }

    inline fun assert_not_expired(expiration: u64) {
        let current_time = std::timestamp::now_seconds();
        assert!(expiration > current_time, EEXPIRED_SIGNATURE);
    }

    inline fun was_hash_used(hash: Bytes32): bool {
        let dvn_used_hashes = &store().used_hashes;
        table::contains(dvn_used_hashes, hash)
    }

    inline fun add_hash_to_used(hash: Bytes32) {
        let dvn_used_hashes = &mut store_mut().used_hashes;
        table::add(dvn_used_hashes, hash, true);
    }

    // ==================================================== Helpers ===================================================
    inline fun store(): &Store { borrow_global(@dvn_upgrader) }

    inline fun store_mut(): &mut Store { borrow_global_mut(@dvn_upgrader) }

    // ==================================================== Test ===================================================
    #[test_only]
    public fun assert_not_expired_for_test(expiration: u64) {
        assert_not_expired(expiration);
    }

    #[test_only]
    public fun get_pubkey_for_test(signature_with_recovery: vector<u8>, hash: Bytes32): vector<u8> {
        recover_pubkey(&signature_with_recovery, hash)
    }

    #[test_only]
    public fun assert_signatures_verified_internal_for_test(
        signatures: vector<vector<u8>>,
        hash: Bytes32,
        multisig_signers: vector<vector<u8>>,
        quorum: u64,
    ) {
        assert_signatures_verified_internal(&signatures, hash, &multisig_signers, quorum);
    }

    #[test_only]
    public fun split_signatures_for_test(signatures: &vector<u8>): vector<vector<u8>> {
        split_signatures(signatures)
    }

    #[test_only]
    public fun init_module_for_test() {
        let account = std::account::create_signer_for_test(@dvn_upgrader);
        init_module(&account);
    }

    #[test_only]
    public fun assert_all_and_add_to_history_for_test(
        dvn_object: address,
        signatures: vector<u8>,
        expiry: u64,
        hash: Bytes32,
    ) acquires Store {
        assert_all_and_add_to_history(dvn_object, &signatures, expiry, hash);
    }
} 