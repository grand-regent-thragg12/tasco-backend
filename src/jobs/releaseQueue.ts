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
//
// lazyConnect defers the actual TCP connection until the first command
// (queue.add(), the worker starting, etc). Without it, ioredis connects
// eagerly the moment this module is imported -- e.g. by any route file
// pulling in release.service.ts -- so simply requiring the app (as any
// test importing app.ts does) triggers a live Redis connection attempt
// with indefinite automatic retries if Redis isn't reachable, hanging
// the process instead of failing or degrading gracefully.
const connection: ConnectionOptions = {
  url: env.REDIS_URL,
  maxRetriesPerRequest: null,
  lazyConnect: true,
};

export const releaseQueue = new Queue<ReleaseJobData>(QUEUE_NAMES.RELEASE, { connection });

async function processReleaseJob(job: Job<ReleaseJobData>): Promise<void> {
  const { releaseService } = await import('../services/release.service');
  const { stellarTransactionService } = await import('../services/stellar/stellarTransaction.service');
  const { notificationService } = await import('../services/notification.service');

  const release = await releaseService.getReleaseById(job.data.releaseId);

  // Building the actual payment/path-payment operation for `release` is
  // delegated to assetRouterService + stellarTransactionService once the
  // escrow contract's release method signature is finalized; this worker
  // owns the submit -> confirm -> notify orchestration around it. Until that
  // exists, releaseTxHash is never set, and polling Horizon with an empty
  // hash string would waste the full 30s timeout on every single job run
  // and then mark a release that was never actually submitted as `failed`.
  // Fail the job fast instead (leaving the release `pending` for BullMQ to
  // retry) rather than recording a false failure.
  if (!release.releaseTxHash) {
    logger.warn(
      { releaseId: release.id },
      'Release has no on-chain transaction hash yet; submission is not implemented',
    );
    throw new Error(`Release ${release.id} has no releaseTxHash to poll for confirmation`);
  }

  try {
    const submission = await stellarTransactionService
      .pollForConfirmation(release.releaseTxHash)
      .catch(() => null);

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
