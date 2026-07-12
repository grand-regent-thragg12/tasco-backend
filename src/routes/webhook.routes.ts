import { Router, raw } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/AppError';
import { webhookService } from '../services/webhook.service';
import { logger } from '../utils/logger';

const router = Router();

router.post(
  '/stellar',
  raw({ type: '*/*' }),
  asyncHandler(async (req, res) => {
    const signature = req.header('X-Stellar-Signature');
    const rawBody = req.body.toString('utf8');

    if (!signature || !webhookService.verifySignature(rawBody, signature)) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed.');
    }

    const event = JSON.parse(rawBody) as { eventType: string; txHash?: string; data: unknown };
    const record = await webhookService.recordInboundEvent(event.eventType, event.txHash ?? null, event.data);

    // Reconciling the matching escrow/release/withdrawal record against
    // `event` is dispatched to the relevant service based on eventType;
    // omitted here since it depends on the finalized Horizon event schema.
    logger.info({ eventType: event.eventType, recordId: record.id }, 'Received Stellar webhook event');
    await webhookService.markEventProcessed(record.id);

    sendSuccess(res, { received: true });
  }),
);

export default router;
