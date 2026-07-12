import { Queue, Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { QUEUE_NAMES } from '../utils/constants';

interface ReleaseJobData {
  releaseId: string;
}

const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
connection.on('error', (error) => logger.error({ error }, 'Redis connection error (release queue)'));

export const releaseQueue = new Queue<ReleaseJobData>(QUEUE_NAMES.RELEASE, { connection });

async function processReleaseJob(job: Job<ReleaseJobData>): Promise<void> {
  const { releaseService } = await import('../services/release.service');
  const { stellarTransactionService } = await import('../services/stellar/stellarTransaction.service');
  const { notificationService } = await import('../services/notification.service');

  const release = await releaseService.getReleaseById(job.data.releaseId);

  try {
    // Building the actual payment/path-payment operation for `release` is
    // delegated to assetRouterService + stellarTransactionService once the
    // escrow contract's release method signature is finalized; this worker
    // owns the submit -> confirm -> notify orchestration around it.
    const submission = await stellarTransactionService.pollForConfirmation(
      release.releaseTxHash ?? '',
    ).catch(() => null);

    if (submission?.successful) {
      await releaseService.markConfirmed(release.id);
      await notificationService.notifyReleaseConfirmed({
        releaseId: release.id,
        freelancerId: release.freelancerId,
        totalPayout: Number(release.totalPayout),
      });
    } else {
      await releaseService.markFailed(release.id);
    }
  } catch (error) {
    logger.error({ error, releaseId: release.id }, 'Release job failed');
    await releaseService.markFailed(release.id);
    throw error;
  }
}

export function startReleaseWorker(): Worker<ReleaseJobData> {
  return new Worker<ReleaseJobData>(QUEUE_NAMES.RELEASE, processReleaseJob, {
    connection,
    concurrency: 5,
  });
}
