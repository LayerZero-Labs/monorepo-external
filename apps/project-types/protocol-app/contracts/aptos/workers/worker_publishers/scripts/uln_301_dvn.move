script {
    fun uln_301_dvn(publisher: &signer, dvn_address: address) {
        let dvn_signer = &deployer::object_code_deployment::get_code_object_signer(publisher, dvn_address);

        uln_301::msglib::set_worker_config_for_fee_lib_routing_opt_in(dvn_signer, true);
    }
}