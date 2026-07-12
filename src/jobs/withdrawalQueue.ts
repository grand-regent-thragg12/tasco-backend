import { Queue, Worker, Job, ConnectionOptions } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { QUEUE_NAMES } from '../utils/constants';

interface WithdrawalJobData {
  withdrawalId: string;
}

// See src/jobs/releaseQueue.ts for why this is a plain options object rather
// than a manually constructed ioredis instance (avoids a version conflict
// between this project's `ioredis` dependency and bullmq's bundled copy).
const connection: ConnectionOptions = { url: env.REDIS_URL, maxRetriesPerRequest: null };

export const withdrawalQueue = new Queue<WithdrawalJobData>(QUEUE_NAMES.WITHDRAWAL, { connection });

async function processWithdrawalJob(job: Job<WithdrawalJobData>): Promise<void> {
  const { withdrawalService } = await import('../services/withdrawal.service');
  const { stellarTransactionService } = await import('../services/stellar/stellarTransaction.service');

  try {
    // As with releases, the payment operation build/sign/submit is delegated
    // to stellarTransactionService + assetRouterService; this worker owns
    // the submit -> confirm orchestration and status bookkeeping.
    const submission = await stellarTransactionService
      .pollForConfirmation(job.data.withdrawalId)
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
