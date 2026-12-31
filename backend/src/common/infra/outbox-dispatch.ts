import { logWarn } from '../observability/logger.js';
import type { DeliveryResult, NotificationService } from './notification.service.js';
import type { OutboxEventRow, OutboxService } from './outbox.service.js';

/**
 * Shared single-attempt outbox event dispatcher used by both the BullMQ worker
 * (fast path with priority + rate limiting) and OutboxWorkerService (V15 Redis-down fallback).
 */
export async function dispatchOutboxEvent(
  event: OutboxEventRow,
  outbox: OutboxService,
  notifications: NotificationService,
): Promise<DeliveryResult> {
  // Guard against stale-lease reclaims or duplicate BullMQ/inline races before sending
  if (typeof outbox.isStillClaimed === 'function') {
    const stillMine = await outbox.isStillClaimed(event.id, event.attempt_count);
    if (!stillMine) {
      return { outcome: 'delivered' };
    }
  }

  let result: DeliveryResult;
  try {
    if (event.event_type === 'email.invite') {
      result = await notifications.deliverInviteEmail({
        to: String(event.payload.to ?? ''),
        fullName: String(event.payload.fullName ?? ''),
        role: String(event.payload.role ?? ''),
      });
    } else if (event.event_type === 'slack.alert') {
      result = await notifications.deliverSlackAlert(String(event.payload.text ?? ''));
    } else {
      result = {
        outcome: 'permanent',
        error: `Unsupported event type: ${String(event.event_type)}`,
      };
    }
  } catch (err) {
    result = {
      outcome: 'retryable',
      error: err instanceof Error ? err.message : String(err),
    };
  }

  if (result.outcome === 'delivered') {
    await outbox.markDelivered(event.id, undefined, event.attempt_count);
    return result;
  }

  if (result.outcome === 'unconfigured') {
    await outbox.markDelivered(event.id, 'skipped_unconfigured', event.attempt_count);
    return result;
  }

  const nextAttempts = Math.min(event.max_attempts, event.attempt_count + 1);
  const errorMsg = result.error ?? `Delivery ${result.outcome}`;

  if (result.outcome === 'permanent' || nextAttempts >= event.max_attempts) {
    await outbox.markDeadLetter(event.id, nextAttempts, errorMsg, event.attempt_count);
    logWarn('outbox.dead_letter', {
      eventId: event.id,
      eventType: event.event_type,
      attempts: nextAttempts,
      error: errorMsg,
      requestId: event.request_id,
    });
    return result;
  }

  await outbox.scheduleRetry(event.id, nextAttempts, errorMsg, event.attempt_count);
  return result;
}
