script {
    fun uln_301_executor(publisher: &signer, executor_address: address) {
        let executor_signer = &deployer::object_code_deployment::get_code_object_signer(publisher, executor_address);

        uln_301::msglib::set_worker_config_for_fee_lib_routing_opt_in(executor_signer, true);
    }
}