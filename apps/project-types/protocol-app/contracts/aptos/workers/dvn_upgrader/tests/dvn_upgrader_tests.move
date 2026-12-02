#[test_only]
module dvn_upgrader::dvn_upgrader_tests {
    use std::account::create_signer_for_test;
    use std::object;

    use dvn_upgrader::dvn_upgrader;
    use endpoint_v2_common::bytes32::to_bytes32;
    use endpoint_v2_common::serde::flatten;
    use endpoint_v2_common::universal_config;
    use worker_common::multisig;

    const VID: u32 = 1;

    fun setup(current_time: u64, dvn_object_constructor_ref: &object::ConstructorRef) {
        universal_config::init_module_for_test(VID);
        dvn_upgrader::init_module_for_test();
        let quorum = 2;
        let pubkey1 = x"512cd07ee622a1890938c0b3497ae483cd6cf4ebf6479e1b2b72e8a8433d11ad51308d2454d749a74fa9386af0cafea4803a41e796a095cc546be75eb8cffebe";
        let pubkey2 = x"e0387d671a23b10e00783a1c99fb0fa63fb1a857f4d11269b88b784acb756248b58138db7050dd513ab72a6c0cf5049878ba80568d2196fceee328e382bd0715";
        let signers = vector[pubkey1, pubkey2];
        let dvn_object_signer = object::generate_signer(dvn_object_constructor_ref);
        multisig::initialize_for_worker(&dvn_object_signer, quorum, signers);
        let native_framework = &create_signer_for_test(@std);
        std::timestamp::set_time_has_started_for_testing(native_framework);
        std::timestamp::update_global_time_for_test_secs(current_time);
    }

    #[test]
    public fun test_assert_not_expired() {
        let native_framework = &create_signer_for_test(@std);
        std::timestamp::set_time_has_started_for_testing(native_framework);
        std::timestamp::update_global_time_for_test_secs(1000);

        dvn_upgrader::assert_not_expired_for_test(1000000);
        dvn_upgrader::assert_not_expired_for_test(1500);
        dvn_upgrader::assert_not_expired_for_test(1001);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EEXPIRED_SIGNATURE)]
    public fun test_assert_not_expired_fails_if_expired() {
        let native_framework = &create_signer_for_test(@std);
        std::timestamp::set_time_has_started_for_testing(native_framework);
        std::timestamp::update_global_time_for_test_secs(1000);

        dvn_upgrader::assert_not_expired_for_test(1000);
    }

    #[test]
    fun test_get_pubkey() {
        let expiration = 1677465966;
        let expected_pubkey = x"512cd07ee622a1890938c0b3497ae483cd6cf4ebf6479e1b2b72e8a8433d11ad51308d2454d749a74fa9386af0cafea4803a41e796a095cc546be75eb8cffebe";
        let signature_with_recovery = x"d24d3cc55ddebd1c77545e0730d3829cd0f0a0541586d3ce4fcf48a4e65bed0d6e9d04cee07021695cda68e30e3a848809a6d742a67771617207ac8eac5f466c01";
        let dvn_object = @0x123;
        let to = @0x456;
        let vid = 1;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, vid, expiration);
        let generated_pubkey = dvn_upgrader::get_pubkey_for_test(signature_with_recovery, hash);
        assert!(generated_pubkey == expected_pubkey, 0);
    }

    #[test]
    fun test_assert_signatures_verified_internal() {
        let expiration = 1677465966;
        let pubkey1 = x"512cd07ee622a1890938c0b3497ae483cd6cf4ebf6479e1b2b72e8a8433d11ad51308d2454d749a74fa9386af0cafea4803a41e796a095cc546be75eb8cffebe";
        let pubkey2 = x"e0387d671a23b10e00783a1c99fb0fa63fb1a857f4d11269b88b784acb756248b58138db7050dd513ab72a6c0cf5049878ba80568d2196fceee328e382bd0715";
        let dvn_signers = vector[pubkey1, pubkey2];

        let signature1 = x"d24d3cc55ddebd1c77545e0730d3829cd0f0a0541586d3ce4fcf48a4e65bed0d6e9d04cee07021695cda68e30e3a848809a6d742a67771617207ac8eac5f466c01";
        let signature2 = x"4dc558488e2a16640c6e6627d7158b3d2213d467725dba170f5cd9db998d0102698b00cdf7ce88a2558373ec01f31012565d15861d9019a53c116ad4685854b000";
        let signatures = vector[signature1, signature2];

        let quorum = 2;
        let dvn_object = @0x123;
        let to = @0x456;
        let vid = 1;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, vid, expiration);
        dvn_upgrader::assert_signatures_verified_internal_for_test(signatures, hash, dvn_signers, quorum);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EDVN_LESS_THAN_QUORUM)]
    fun test_assert_signatures_verified_internal_fails_if_quorum_not_met() {
        let expiration = 1677465966;
        let pubkey1 = x"512cd07ee622a1890938c0b3497ae483cd6cf4ebf6479e1b2b72e8a8433d11ad51308d2454d749a74fa9386af0cafea4803a41e796a095cc546be75eb8cffebe";
        let pubkey2 = x"e0387d671a23b10e00783a1c99fb0fa63fb1a857f4d11269b88b784acb756248b58138db7050dd513ab72a6c0cf5049878ba80568d2196fceee328e382bd0715";
        let dvn_signers = vector[pubkey1, pubkey2];

        let signature1 = x"d24d3cc55ddebd1c77545e0730d3829cd0f0a0541586d3ce4fcf48a4e65bed0d6e9d04cee07021695cda68e30e3a848809a6d742a67771617207ac8eac5f466c01";
        let signatures = vector[signature1];

        let quorum = 2;
        let dvn_object = @0x123;
        let to = @0x456;
        let vid = 1;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, vid, expiration);
        dvn_upgrader::assert_signatures_verified_internal_for_test(signatures, hash, dvn_signers, quorum);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EDVN_INCORRECT_SIGNATURE)]
    fun test_assert_signatures_verified_internal_fails_if_any_signature_is_invalid() {
        let expiration = 1677465966;
        let pubkey1 = x"512cd07ee622a1890938c0b3497ae483cd6cf4ebf6479e1b2b72e8a8433d11ad51308d2454d749a74fa9386af0cafea4803a41e796a095cc546be75eb8cffebe";
        let pubkey2 = x"e0387d671a23b10e00783a1c99fb0fa63fb1a857f4d11269b88b784acb756248b58138db7050dd513ab72a6c0cf5049878ba80568d2196fceee328e382bd0715";
        let dvn_signers = vector[pubkey1, pubkey2];

        let signature1 = x"d24d3cc55ddebd1c77545e0730d3829cd0f0a0541586d3ce4fcf48a4e65bed0d6e9d04cee07021695cda68e30e3a848809a6d742a67771617207ac8eac5f466c01";
        let signature2 = x"aaaa7d05832d808934f88e3f53ff2002e71125031543806964c0b1537f3abb694593f3b6b49f87caa1ca96e0cb955c24cb0865be8fc331b44a0afaf95480031f01";  // invalid
        let signatures = vector[signature1, signature2];

        let quorum = 2;
        let dvn_object = @0x123;
        let to = @0x456;
        let vid = 1;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, vid, expiration);
        dvn_upgrader::assert_signatures_verified_internal_for_test(signatures, hash, dvn_signers, quorum);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EDVN_NOT_INITIALIZED)]
    fun test_assert_signatures_verified_internal_fails_if_quorum_is_zero() {
        let expiration = 1677465966;
        let signatures = vector[];
        let quorum = 0;
        let pubkey1 = x"512cd07ee622a1890938c0b3497ae483cd6cf4ebf6479e1b2b72e8a8433d11ad51308d2454d749a74fa9386af0cafea4803a41e796a095cc546be75eb8cffebe";
        let dvn_signers = vector[pubkey1];
        let dvn_object = @0x123;
        let to = @0x456;
        let vid = 1;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, vid, expiration);
        dvn_upgrader::assert_signatures_verified_internal_for_test(signatures, hash, dvn_signers, quorum);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EDVN_NOT_INITIALIZED)]
    fun test_assert_signatures_verified_internal_fails_if_signers_is_empty() {
        let expiration = 1677465966;
        let signatures = vector[];
        let quorum = 1;
        let dvn_signers = vector[];
        let dvn_object = @0x123;
        let to = @0x456;
        let vid = 1;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, vid, expiration);
        dvn_upgrader::assert_signatures_verified_internal_for_test(signatures, hash, dvn_signers, quorum);
    }

    #[test]
    fun test_split_and_join_signatures() {
        let signature1 = x"d24d3cc55ddebd1c77545e0730d3829cd0f0a0541586d3ce4fcf48a4e65bed0d6e9d04cee07021695cda68e30e3a848809a6d742a67771617207ac8eac5f466c01";
        let signature2 = x"4dc558488e2a16640c6e6627d7158b3d2213d467725dba170f5cd9db998d0102698b00cdf7ce88a2558373ec01f31012565d15861d9019a53c116ad4685854b000";
        let signature3 = x"535e6f18117f1940ba3afef15d72dfc28cd0ab88ffa6d276c04c9d639f744352224f1c5a52046ef3962d444d15c6462dfe123665586e704b74704be22bcc8e1c00";
        let joined = flatten(vector[signature1, signature2, signature3]);

        let expected = vector[signature1, signature2, signature3];
        assert!(dvn_upgrader::split_signatures_for_test(&joined) == expected, 0);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EINVALID_SIGNATURE_LENGTH)]
    fun test_split_signatures_fails_if_invalid_length() {
        // 64 bytes instead of 65
        let signatures = x"d24d3cc55ddebd1c77545e0730d3829cd0f0a0541586d3ce4fcf48a4e65bed0d6e9d04cee07021695cda68e30e3a848809a6d742a67771617207ac8eac5f466c";
        dvn_upgrader::split_signatures_for_test(&signatures);
    }

    #[test]
    fun test_get_function_signature() {
        assert!(dvn_upgrader::function_signature(b"upgrade") == x"6351f469", 0);
        assert!(dvn_upgrader::function_signature(b"transfer_ownership") == x"05af7a22", 1);
    }

    #[test]
    fun test_build_transfer_ownership_payload() {
        let dvn_object = @0x123;
        let to = @0x456;
        let payload = dvn_upgrader::ownership_transfer_payload(dvn_object, to, VID, 2000);
        let expected_payload = x"05af7a22000000000000000000000000000000000000000000000000000000000000012300000000000000000000000000000000000000000000000000000000000004560000000100000000000007d0";
        assert!(payload == expected_payload, 0);
    }

    #[test]
    fun test_create_transfer_ownership_hash() {
        let dvn_object = @0x123;
        let to = @0x456;
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object, to, VID, 2000);
        let expected_hash = to_bytes32(x"40c714e9311c2ff6055ff0ec74036e390b3017bc1333b72d7c8dda33adc71d85");
        assert!(hash == expected_hash, 0);
    }

    #[test]
    fun test_build_upgrade_payload() {
        let metadata_serialized = x"01020304";
        let code = vector<vector<u8>>[x"05060708", x"090a0b0c"];
        let dvn_object = @0x123;
        let payload = dvn_upgrader::upgrade_payload(metadata_serialized, code, dvn_object, VID, 2000);
        let expected_payload = x"6351f4690102030400000000000000000000000000000000000000000000000000000000000001230000000100000000000007d00000000000000004050607080000000000000004090a0b0c";
        assert!(payload == expected_payload, 0);
    }

    #[test]
    fun test_create_upgrade_hash() {
        let metadata_serialized = x"01020304";
        let code = vector<vector<u8>>[x"05060708", x"090a0b0c"];
        let dvn_object = @0x123;
        let hash = dvn_upgrader::upgrade_hash(metadata_serialized, code, dvn_object, VID, 2000);
        let expected_hash = to_bytes32(x"f6826fe3f48dbfb5bfe5da7343e349bb11c2cff809804ec742bbbc680b9c487b");
        assert!(hash == expected_hash, 0);
    }

    #[test]
    fun test_init_module() {
        dvn_upgrader::init_module_for_test();
        assert!(object::is_object(dvn_upgrader::dvn_owner()), 0);
        let owner_object = object::address_to_object<object::ObjectCore>(dvn_upgrader::dvn_owner());
        assert!(object::is_owner(owner_object, @0x0), 0);
    }

    #[test]
    fun test_assert_all_and_add_to_history() {
        // Setup
        let expiration = 1677465966;
        let dvn_owner_signer = create_signer_for_test(@0x123);
        let constructor_ref = object::create_named_object(&dvn_owner_signer, b"dvn");
        setup(expiration - 1, &constructor_ref);

        let dvn_object_address = object::address_from_constructor_ref(&constructor_ref);

        // Create valid signatures
        let signature1 = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde01";
        let signature2 = x"a66a8ec435632a5ef27ef4157b562942b701b6c08c1fb4ccc9b42ed2f733719f0e02412aae38feb66011a5254396f8517ce37072cb381f3c8fde71bd7d6fb86001";
        let signatures = flatten(vector[signature1, signature2]);

        // Create hash
        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object_address, @0x123, VID, expiration);

        dvn_upgrader::assert_all_and_add_to_history_for_test(dvn_object_address, signatures, expiration, hash);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EEXPIRED_SIGNATURE)]
    fun test_assert_all_and_add_to_history_fails_if_expired() {
        let expiration = 1677465966;
        let dvn_owner_signer = create_signer_for_test(@0x123);
        let constructor_ref = object::create_named_object(&dvn_owner_signer, b"dvn");
        setup(expiration, &constructor_ref);

        let dvn_object_address = object::address_from_constructor_ref(&constructor_ref);

        let signature1 = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde01";
        let signature2 = x"a66a8ec435632a5ef27ef4157b562942b701b6c08c1fb4ccc9b42ed2f733719f0e02412aae38feb66011a5254396f8517ce37072cb381f3c8fde71bd7d6fb86001";
        let signatures = flatten(vector[signature1, signature2]);

        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object_address, @0x123, VID, expiration);
        dvn_upgrader::assert_all_and_add_to_history_for_test(dvn_object_address, signatures, expiration, hash);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EDVN_LESS_THAN_QUORUM)]
    fun test_assert_all_and_add_to_history_fails_if_quorum_not_met() {
        let expiration = 1677465966;
        let dvn_owner_signer = create_signer_for_test(@0x123);
        let constructor_ref = object::create_named_object(&dvn_owner_signer, b"dvn");
        setup(expiration - 1, &constructor_ref);

        let dvn_object_address = object::address_from_constructor_ref(&constructor_ref);

        let signature1 = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde01";
        let signatures = flatten(vector[signature1]);

        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object_address, @0x123, VID, expiration);
        dvn_upgrader::assert_all_and_add_to_history_for_test(dvn_object_address, signatures, expiration, hash);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EHASH_ALREADY_USED)]
    fun test_assert_all_and_add_to_history_fails_if_hash_already_used() {
        let expiration = 1677465966;
        let dvn_owner_signer = create_signer_for_test(@0x123);
        let constructor_ref = object::create_named_object(&dvn_owner_signer, b"dvn");
        setup(expiration - 1, &constructor_ref);

        let dvn_object_address = object::address_from_constructor_ref(&constructor_ref);

        let signature1 = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde01";
        let signature2 = x"a66a8ec435632a5ef27ef4157b562942b701b6c08c1fb4ccc9b42ed2f733719f0e02412aae38feb66011a5254396f8517ce37072cb381f3c8fde71bd7d6fb86001";
        let signatures = flatten(vector[signature1, signature2]);

        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object_address, @0x123, VID, expiration);

        // First use of hash - should succeed
        dvn_upgrader::assert_all_and_add_to_history_for_test(dvn_object_address, signatures, expiration, hash);

        // Second use of same hash - should fail
        dvn_upgrader::assert_all_and_add_to_history_for_test(dvn_object_address, signatures, expiration, hash);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EDVN_INCORRECT_SIGNATURE)]
    fun test_assert_all_and_add_to_history_fails_if_any_signature_is_invalid() {
        let expiration = 1677464966;
        let dvn_owner_signer = create_signer_for_test(@0x123);
        let constructor_ref = object::create_named_object(&dvn_owner_signer, b"dvn");
        setup(expiration - 1, &constructor_ref);

        let dvn_object_address = object::address_from_constructor_ref(&constructor_ref);

        // Use one valid signature and one invalid signature
        let valid_signature = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde01";
        // Modified last byte of the valid signature to make it invalid
        let invalid_signature = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde00";
        let signatures = flatten(vector[valid_signature, invalid_signature]);

        let hash = dvn_upgrader::ownership_transfer_hash(dvn_object_address, @0x456, VID, expiration);
        dvn_upgrader::assert_all_and_add_to_history_for_test(dvn_object_address, signatures, expiration, hash);
    }

    #[test]
    fun test_transfer_ownership() {
        let expiration = 1677465966;
        let dvn_owner_signer = create_signer_for_test(@0x123);
        let constructor_ref = object::create_named_object(&dvn_owner_signer, b"dvn");
        setup(expiration - 1, &constructor_ref);
        let dvn_upgrader_owner = dvn_upgrader::dvn_owner();

        let dvn_object_address = object::address_from_constructor_ref(&constructor_ref);
        let dvn_object = object::address_to_object<object::ObjectCore>(dvn_object_address);

        // 1. Transfer DVN object to DVN upgrader owner
        object::transfer_raw(&dvn_owner_signer, dvn_object_address, dvn_upgrader_owner);

        // 2. Transfer ownership back to original owner
        let signature1 = x"aa4a7dda2583efea39ba779efc4d4cc981abfa16c143268e6b933d137279129f0b91e4db0ab74c4afcb15edf3cc1f487178b5a667a137e3383d745a1606c2bde01";
        let signature2 = x"a66a8ec435632a5ef27ef4157b562942b701b6c08c1fb4ccc9b42ed2f733719f0e02412aae38feb66011a5254396f8517ce37072cb381f3c8fde71bd7d6fb86001";
        let signatures = flatten(vector[signature1, signature2]);

        dvn_upgrader::transfer_ownership(dvn_object_address, @0x123, signatures, expiration);

        // Verify ownership was transferred back
        assert!(object::is_owner(dvn_object, @0x123), 0);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EINVALID_DVN_OBJECT)]
    fun test_upgrade_fails_if_dvn_object_is_invalid() {
        dvn_upgrader::upgrade(vector[], vector[], @0x0, vector[], 1677465966);
    }

    #[test]
    #[expected_failure(abort_code = dvn_upgrader::dvn_upgrader::EINVALID_DVN_OBJECT)]
    fun test_transfer_ownership_fails_if_dvn_object_is_invalid() {
        dvn_upgrader::transfer_ownership(@0x0, @0x123, vector[], 1677465966);
    }
    
} 