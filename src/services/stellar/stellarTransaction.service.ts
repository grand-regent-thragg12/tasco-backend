import {
  Horizon,
  TransactionBuilder,
  Transaction,
  FeeBumpTransaction,
} from '@stellar/stellar-sdk';
import { stellarConfig } from '../../config/stellar';
import { logger } from '../../utils/logger';
import { keyManagerService } from './keyManager.service';

export interface SubmitResult {
  hash: string;
  successful: boolean;
  ledger?: number;
}

/**
 * Builds, signs, submits, and polls Stellar transactions against Horizon.
 * Business logic (which payment/operation to build) lives in the calling
 * service (e.g. releaseService, withdrawalService); this class only owns
 * the submission/confirmation mechanics.
 */
class StellarTransactionService {
  private readonly server: Horizon.Server;

  constructor() {
    this.server = new Horizon.Server(stellarConfig.horizonUrl);
  }

  async loadAccount(publicKey: string) {
    return this.server.loadAccount(publicKey);
  }

  sign(transaction: Transaction | FeeBumpTransaction): Transaction | FeeBumpTransaction {
    transaction.sign(keyManagerService.getSigningKeypair());
    return transaction;
  }

  async submit(transaction: Transaction | FeeBumpTransaction): Promise<SubmitResult> {
    try {
      const response = await this.server.submitTransaction(transaction);
      return {
        hash: response.hash,
        successful: response.successful,
        ledger: response.ledger,
      };
    } catch (error) {
      logger.error({ error }, 'Stellar transaction submission failed');
      throw error;
    }
  }

  async pollForConfirmation(hash: string, timeoutMs = 30_000): Promise<SubmitResult> {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      try {
        const record = await this.server.transactions().transaction(hash).call();
        // `record.ledger` is a lazy link-follower (CallFunction<LedgerRecord>)
        // on Horizon transaction records, not the ledger sequence number;
        // the numeric sequence is exposed separately as `ledger_attr`.
        return { hash: record.hash, successful: record.successful, ledger: record.ledger_attr };
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    throw new Error(`Timed out waiting for confirmation of transaction ${hash}`);
  }

  newTransactionBuilder(account: Awaited<ReturnType<StellarTransactionService['loadAccount']>>) {
    return new TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: stellarConfig.networkPassphrase,
    });
  }
}

export const stellarTransactionService = new StellarTransactionService();
