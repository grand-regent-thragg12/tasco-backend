import { Queue, Worker, Job, ConnectionOptions } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { QUEUE_NAMES } from '../utils/constants';

interface WithdrawalJobData {
  withdrawalId: string;
}

// See src/jobs/releaseQueue.ts for why this is a plain options object rather
// than a manually constructed ioredis instance (avoids a version conflict
// between this project's `ioredis` dependency and bullmq's bundled copy),
// and for why lazyConnect is required (avoids an eager, indefinitely-
// retried Redis connection attempt on module import alone).
const connection: ConnectionOptions = {
  url: env.REDIS_URL,
  maxRetriesPerRequest: null,
  lazyConnect: true,
};

export const withdrawalQueue = new Queue<WithdrawalJobData>(QUEUE_NAMES.WITHDRAWAL, { connection });

async function processWithdrawalJob(job: Job<WithdrawalJobData>): Promise<void> {
  const { withdrawalService } = await import('../services/withdrawal.service');
  const { stellarTransactionService } = await import('../services/stellar/stellarTransaction.service');

  const withdrawal = await withdrawalService.getWithdrawalById(job.data.withdrawalId);

  // Same class of bug the release queue had, plus a second one on top: this
  // was polling Horizon using the withdrawal's own database UUID as if it
  // were a Stellar transaction hash, instead of withdrawal.withdrawalTxHash
  // (which, like releaseTxHash, is never set yet since on-chain submission
  // isn't implemented). Fail fast rather than polling a nonsense value for
  // 30s and then recording a false `failed` status.
  if (!withdrawal.withdrawalTxHash) {
    logger.warn(
      { withdrawalId: withdrawal.id },
      'Withdrawal has no on-chain transaction hash yet; submission is not implemented',
    );
    throw new Error(`Withdrawal ${withdrawal.id} has no withdrawalTxHash to poll for confirmation`);
  }

  try {
    // As with releases, the payment operation build/sign/submit is delegated
    // to stellarTransactionService + assetRouterService; this worker owns
    // the submit -> confirm orchestration and status bookkeeping.
    const submission = await stellarTransactionService
      .pollForConfirmation(withdrawal.withdrawalTxHash)
      .catch(() => null);

    if (submission?.successful) {
      await withdrawalService.markSubmitted(job.data.withdrawalId, submission.hash);
      await withdrawalService.markConfirmed(job.data.withdrawalId);
    } else {
      await withdrawalService.markFailed(job.data.withdrawalId);
    }
  } catch (error) {
    logger.error({ error, withdrawalId: job.data.withdrawalId }, 'Withdrawal job failed');
    await withdrawalService.markFailed(job.data.withdrawalId);
    throw error;
  }
}

export function startWithdrawalWorker(): Worker<WithdrawalJobData> {
  return new Worker<WithdrawalJobData>(QUEUE_NAMES.WITHDRAWAL, processWithdrawalJob, {
    connection,
    concurrency: 5,
  });
}
