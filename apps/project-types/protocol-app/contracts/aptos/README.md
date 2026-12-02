# LayerZero EndpointV2 Aptos Contracts

## Overview

The Smart Contracts for LayerZero EndpointV2 on aptos follow EVM specs with some minor differences which are highlighted
in the EVM differences section.

## EVM Differences

### Worker Registration (registry.move)

- Since we use routers as a solution for dynamic dispatch and a contract swapping equivalent on EVM, the send side
  information such as fee_lib and price_feed address must be registered by the worker so that the routers know how to
  route to the correct module based on the worker's configuration in the registry.

### Worker Send and Receive side (fee_lib.move/price_feed.move)

- Due to the dependency tree of Aptos, the send and receive side functions of workers are split up where the send side
  used for quoting and sending are mostly placed in the fee_lib.
  - Instead of the msglib directly calling the worker for send and estimateFeeOnSend, the msglib calls the feelib
    which is a dependency of the msglib. Worker programs also depend on their feelib/routers where they can set those
    fees so that it can be consumed on quote/send.

### Worker

## Architecture Diagram:

https://excalidraw.com/#room=18b0f5c3d8a5ae99e463,RNqerOKbANulOBsMkYzdeA
