import crypto from 'crypto';
import { WebhookDirection, WebhookEventStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../utils/logger';

interface OutboundSubscriber {
  url: string;
}

// In a full deployment this would be sourced from a subscribers table or
// environment-driven config; kept as a static list for the scaffold.
const OUTBOUND_SUBSCRIBERS: OutboundSubscriber[] = [];

class WebhookService {
  verifySignature(rawBody: string, signature: string): boolean {
    const expected = crypto
      .createHmac('sha256', env.WEBHOOK_SIGNING_SECRET)
      .update(rawBody)
      .digest('hex');

    const expectedBuffer = Buffer.from(expected);
    const signatureBuffer = Buffer.from(signature);

    // timingSafeEqual throws (rather than returning false) when the two
    // buffers differ in length, so any signature header that isn't exactly
    // the expected hex-digest length -- an empty string, a truncated value,
    // garbage input -- would crash this call with an uncaught RangeError
    // instead of being rejected as an invalid signature.
    if (expectedBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, signatureBuffer);
  }

  async recordInboundEvent(eventType: string, txHash: string | null, payload: unknown) {
    const data = {
      direction: WebhookDirection.inbound,
      eventType,
      txHash,
      payload: payload as never,
      status: WebhookEventStatus.received,
    };

    // The dedup key is (txHash, eventType). Coercing a null txHash to ''
    // would make every hash-less event of the same eventType collide on
    // that key, silently dropping all but the first -- e.g. two distinct
    // "ping"-style events with no associated transaction would be treated
    // as duplicates of each other. Only dedupe when there's an actual hash
    // to dedupe against; hash-less events are always recorded as new rows.
    if (txHash === null) {
      return prisma.webhookEvent.create({ data });
    }

    return prisma.webhookEvent.upsert({
      where: { txHash_eventType: { txHash, eventType } },
      update: {},
      create: data,
    });
  }

  async markEventProcessed(id: string) {
    return prisma.webhookEvent.update({
      where: { id },
      data: { status: WebhookEventStatus.processed },
    });
  }

  async dispatchOutboundEvent(eventType: string, payload: unknown): Promise<void> {
    const body = JSON.stringify({ eventType, payload, timestamp: new Date().toISOString() });
    const signature = crypto.createHmac('sha256', env.WEBHOOK_SIGNING_SECRET).update(body).digest('hex');

    await prisma.webhookEvent.create({
      data: {
        direction: WebhookDirection.outbound,
        eventType,
        payload: payload as never,
        status: WebhookEventStatus.received,
      },
    });

    await Promise.all(
      OUTBOUND_SUBSCRIBERS.map(async (subscriber) => {
        try {
          await fetch(subscriber.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Tasco-Signature': signature },
            body,
          });
        } catch (error) {
          logger.error({ error, subscriber }, `Failed to deliver webhook event ${eventType}`);
        }
      }),
    );
  }
}

export const webhookService = new WebhookService();
