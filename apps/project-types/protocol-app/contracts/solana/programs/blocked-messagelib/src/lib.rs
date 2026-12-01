use anchor_lang::prelude::*;
use messagelib_helper::messagelib_interface::Version;
use program_id::declare_program_id;

declare_program_id!("BLOCKED_MESSAGELIB_ID", "2XrYqmhBMPJgDsb4SVbjV1PnJBprurd5bzRCkHwiFCJB");

#[program]
pub mod blocked_messagelib {
    use super::*;

    pub fn version(_ctx: Context<GetVersion>) -> Result<Version> {
        Ok(Version { major: u64::MAX, minor: u8::MAX, endpoint_version: 2 })
    }
}

#[derive(Accounts)]
pub struct GetVersion {}
