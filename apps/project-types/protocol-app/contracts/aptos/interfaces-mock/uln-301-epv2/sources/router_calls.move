// dummy uln 301 for dvn on movement chain
module uln_301::router_calls {
    use std::any::Any;
    use endpoint_v2_common::contract_identity::{DynamicCallRef};

    public fun dvn_verify(contract_id: &DynamicCallRef, params: Any) {
        abort 0
    }
} 