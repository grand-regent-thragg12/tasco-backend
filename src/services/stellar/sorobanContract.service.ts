import { rpc as SorobanRpc, Contract, TransactionBuilder } from '@stellar/stellar-sdk';
import { stellarConfig } from '../../config/stellar';
import { keyManagerService } from './keyManager.service';

/**
 * Thin wrapper around Soroban RPC for invoking the escrow smart contract
 * (fund / release / refund) and reading contract state.
 */
class SorobanContractService {
  private readonly rpcServer: SorobanRpc.Server;
  private readonly escrowContract: Contract;

  constructor() {
    this.rpcServer = new SorobanRpc.Server(stellarConfig.sorobanRpcUrl);
    this.escrowContract = new Contract(stellarConfig.escrowContractAddress);
  }

  async getEscrowContractInstance() {
    return this.escrowContract;
  }

  async buildContractCall(method: string, args: unknown[] = []) {
    const sourceAccount = await this.rpcServer.getAccount(keyManagerService.getPublicKey());
    const builder = new TransactionBuilder(sourceAccount, {
      fee: '1000000',
      networkPassphrase: stellarConfig.networkPassphrase,
    });

    // Args are Soroban-native ScVal values built by the caller; kept generic here
    // since contract invocation shapes vary per escrow method (fund/release/refund).
    return builder.addOperation(this.escrowContract.call(method, ...(args as never[])));
  }

  async simulateAndPrepare(transaction: ReturnType<TransactionBuilder['build']>) {
    const simulated = await this.rpcServer.simulateTransaction(transaction);
    return SorobanRpc.assembleTransaction(transaction, simulated).build();
  }
}

export const sorobanContractService = new SorobanContractService();
