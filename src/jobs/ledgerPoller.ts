import { ReleaseStatus, WithdrawalStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';
import { stellarTransactionService } from '../services/stellar/stellarTransaction.service';

const PENDING_THRESHOLD_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 60 * 1000;

/**
 * Safety net independent of the inbound webhook: reconciles any release or
 * withdrawal still stuck `pending`/`submitted` past PENDING_THRESHOLD_MS by
 * polling Horizon directly, so reconciliation never solely depends on
 * webhook delivery.
 */
async function reconcileStalePendingReleases(): Promise<void> {
  const cutoff = new Date(Date.now() - PENDING_THRESHOLD_MS);

  const staleReleases = await prisma.release.findMany({
    where: { status: ReleaseStatus.submitted, updatedAt: { lt: cutoff }, releaseTxHash: { not: null } },
  });

  for (const release of staleReleases) {
    try {
      const result = await stellarTransactionService.pollForConfirmation(release.releaseTxHash!, 5000);
      await prisma.release.update({
        where: { id: release.id },
        data: { status: result.successful ? ReleaseStatus.confirmed : ReleaseStatus.failed },
      });
    } catch (error) {
      logger.warn({ error, releaseId: release.id }, 'Ledger poller could not reconcile release');
    }
  }
}

async function reconcileStalePendingWithdrawals(): Promise<void> {
  const cutoff = new Date(Date.now() - PENDING_THRESHOLD_MS);

  const staleWithdrawals = await prisma.withdrawal.findMany({
    where: {
      status: WithdrawalStatus.submitted,
      updatedAt: { lt: cutoff },
      withdrawalTxHash: { not: null },
    },
  });

  for (const withdrawal of staleWithdrawals) {
    try {
      const result = await stellarTransactionService.pollForConfirmation(
        withdrawal.withdrawalTxHash!,
        5000,
      );
      await prisma.withdrawal.update({
        where: { id: withdrawal.id },
        data: { status: result.successful ? WithdrawalStatus.confirmed : WithdrawalStatus.failed },
      });
    } catch (error) {
      logger.warn({ error, withdrawalId: withdrawal.id }, 'Ledger poller could not reconcile withdrawal');
    }
  }
}

export function startLedgerPoller(): NodeJS.Timeout {
  return setInterval(() => {
    reconcileStalePendingReleases().catch((error) => logger.error({ error }, 'Release reconciliation sweep failed'));
    reconcileStalePendingWithdrawals().catch((error) => logger.error({ error }, 'Withdrawal reconciliation sweep failed'));
  }, POLL_INTERVAL_MS);
}
