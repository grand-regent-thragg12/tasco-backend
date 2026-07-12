import { logger } from '../utils/logger';
import { webhookService } from './webhook.service';
import { WEBHOOK_EVENT_TYPES } from '../utils/constants';

interface NotifyEscrowFundedPayload {
  escrowId: string;
  taskId: string;
}

interface NotifyReleaseConfirmedPayload {
  releaseId: string;
  freelancerId: string;
  totalPayout: number;
}

interface NotifyDisputePayload {
  disputeId: string;
  escrowId: string;
}

/**
 * Thin façade over webhookService.dispatchOutboundEvent used by other services
 * so lifecycle events read as domain actions rather than raw webhook calls.
 * Email/push delivery would be added here alongside the webhook dispatch.
 */
class NotificationService {
  async notifyEscrowFunded(payload: NotifyEscrowFundedPayload): Promise<void> {
    logger.info(payload, 'Notifying subscribers: escrow funded');
    await webhookService.dispatchOutboundEvent(WEBHOOK_EVENT_TYPES.ESCROW_FUNDED, payload);
  }

  async notifyReleaseConfirmed(payload: NotifyReleaseConfirmedPayload): Promise<void> {
    logger.info(payload, 'Notifying subscribers: release confirmed');
    await webhookService.dispatchOutboundEvent(WEBHOOK_EVENT_TYPES.RELEASE_CONFIRMED, payload);
  }

  async notifyDisputeOpened(payload: NotifyDisputePayload): Promise<void> {
    logger.info(payload, 'Notifying subscribers: dispute opened');
    await webhookService.dispatchOutboundEvent(WEBHOOK_EVENT_TYPES.DISPUTE_OPENED, payload);
  }

  async notifyDisputeResolved(payload: NotifyDisputePayload): Promise<void> {
    logger.info(payload, 'Notifying subscribers: dispute resolved');
    await webhookService.dispatchOutboundEvent(WEBHOOK_EVENT_TYPES.DISPUTE_RESOLVED, payload);
  }
}

export const notificationService = new NotificationService();
