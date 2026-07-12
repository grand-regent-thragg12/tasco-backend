import { Networks } from '@stellar/stellar-sdk';
import { env } from './env';

export const stellarConfig = {
  network: env.STELLAR_NETWORK,
  networkPassphrase: env.STELLAR_NETWORK === 'pubnet' ? Networks.PUBLIC : Networks.TESTNET,
  horizonUrl: env.STELLAR_HORIZON_URL,
  sorobanRpcUrl: env.STELLAR_SOROBAN_RPC_URL,
  usdcContractAddress: env.USDC_CONTRACT_ADDRESS,
  escrowContractAddress: env.ESCROW_CONTRACT_ADDRESS,
} as const;
