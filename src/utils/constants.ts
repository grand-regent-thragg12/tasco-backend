export const TASK_STATUSES = [
  'draft',
  'open',
  'assigned',
  'in_progress',
  'submitted',
  'completed',
  'disputed',
  'cancelled',
] as const;

export const ESCROW_STATUSES = [
  'pending_funding',
  'funded',
  'held',
  'released',
  'refunded',
  'disputed',
] as const;

export const ASSET_TYPES = ['USDC', 'XLM'] as const;

export const QUEUE_NAMES = {
  RELEASE: 'release-processing',
  WITHDRAWAL: 'withdrawal-processing',
} as const;

export const WEBHOOK_EVENT_TYPES = {
  ESCROW_FUNDED: 'escrow.funded',
  ESCROW_RELEASED: 'escrow.released',
  RELEASE_CONFIRMED: 'release.confirmed',
  DISPUTE_OPENED: 'dispute.opened',
  DISPUTE_RESOLVED: 'dispute.resolved',
} as const;
