import { Keypair } from '@stellar/stellar-sdk';
import { env } from '../../config/env';

/**
 * Sole boundary permitted to construct a signing Keypair. In production this
 * should be swapped for a KMS/HSM-backed implementation that never materializes
 * the raw secret key in process memory.
 */
class KeyManagerService {
  private keypair: Keypair | null = null;

  getSigningKeypair(): Keypair {
    if (!this.keypair) {
      this.keypair = Keypair.fromSecret(env.STELLAR_SECRET_KEY);
    }
    return this.keypair;
  }

  getPublicKey(): string {
    return this.getSigningKeypair().publicKey();
  }
}

export const keyManagerService = new KeyManagerService();
