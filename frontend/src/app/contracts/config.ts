import { defineChain, type Address, type Chain } from 'viem';
import { sepolia } from 'viem/chains';
import { DEPLOYED_FACTORY, DEPLOY_BLOCK } from './deployed';

const NOT_DEPLOYED = '0x0000000000000000000000000000000000000000' as const;

export const hardhatLocal = defineChain({
  id: 31337,
  name: 'Hardhat',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } },
});

interface NetworkConfig {
  chain: Chain;
  factory: Address;
  fromBlock: bigint;
  rpcUrl?: string;
}

export const NETWORKS: Record<'local' | 'sepolia', NetworkConfig> = {
  local: {
    chain: hardhatLocal,
    factory: DEPLOYED_FACTORY.local ?? NOT_DEPLOYED,
    fromBlock: DEPLOY_BLOCK.local ?? 0n,
  },

  sepolia: {
    chain: sepolia,
    factory: DEPLOYED_FACTORY.sepolia ?? NOT_DEPLOYED,
    fromBlock: DEPLOY_BLOCK.sepolia ?? 0n,
    rpcUrl: 'https://sepolia.infura.io/v3/e135b29169b542f5b703dec1df5fe6f0',
  },
};

export const ACTIVE_NETWORK = NETWORKS.local;

export const ACTIVE_CHAIN = ACTIVE_NETWORK.chain;
export const FACTORY_ADDRESS = ACTIVE_NETWORK.factory;
export const RPC_URL = ACTIVE_NETWORK.rpcUrl;
export const FROM_BLOCK = ACTIVE_NETWORK.fromBlock;
