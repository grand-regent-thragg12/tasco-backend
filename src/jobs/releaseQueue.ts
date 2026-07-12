import { Queue, Worker, Job, ConnectionOptions } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { QUEUE_NAMES } from '../utils/constants';

interface ReleaseJobData {
  releaseId: string;
}

// Passed as plain options (not a manually constructed ioredis instance) so
// BullMQ manages the connection with its own bundled ioredis client; the
// app's own `ioredis` dependency has an incompatible major version from
// bullmq's bundled copy, and mixing instances trips a TS structural
// incompatibility between the two Redis client types.
const connection: ConnectionOptions = { url: env.REDIS_URL, maxRetriesPerRequest: null };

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
