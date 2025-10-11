#!/bin/bash
if [ -f .env ]; then
  export $(cat .env | sed 's/#.*//g' | xargs)
fi

forge create --rpc-url $BASE_SEPOLIA_RPC_URL \
  --private-key $PRIVATE_KEY \
  --etherscan-api-key $BASESCAN_API_KEY \
  --verify \
  --broadcast \
  src/NodeRegistry.sol:NodeRegistry