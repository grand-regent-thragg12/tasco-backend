import { createApp } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { prisma } from './config/database';
import { startReleaseWorker } from './jobs/releaseQueue';
import { startWithdrawalWorker } from './jobs/withdrawalQueue';
import { startLedgerPoller } from './jobs/ledgerPoller';

async function main(): Promise<void> {
  await prisma.$connect();

  const app = createApp();
  const releaseWorker = startReleaseWorker();
  const withdrawalWorker = startWithdrawalWorker();
  const ledgerPollerHandle = startLedgerPoller();

  const server = app.listen(env.PORT, () => {
    logger.info(`Tasco backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    clearInterval(ledgerPollerHandle);
    server.close();
    await Promise.all([releaseWorker.close(), withdrawalWorker.close()]);
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error({ error }, 'Failed to start Tasco backend');
  process.exit(1);
});
