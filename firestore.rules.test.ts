/**
 * Security Rules Verification Contract (Dirty Dozen Assertions)
 * Audited statically alongside @firebase/eslint-plugin-security-rules.
 */

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated create on tour_venues', expected: 'PERMISSION_DENIED' },
  { name: 'Spoofed ownerId on tour_venues create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field isVerified on tour_venues create', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid ID >128 chars on reservations', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email on venue_events create', expected: 'PERMISSION_DENIED' },
  { name: 'Non-owner get/list on reservations PII', expected: 'PERMISSION_DENIED' },
  { name: 'List unpublished tour_venues by non-owner', expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded scenes array (>8) on tour_venues', expected: 'PERMISSION_DENIED' },
  { name: 'Client-forged createdAt timestamp', expected: 'PERMISSION_DENIED' },
  { name: 'Update reservation after terminal cancelled status', expected: 'PERMISSION_DENIED' },
  { name: 'Guest mutating tableAssignment during cancel action', expected: 'PERMISSION_DENIED' },
  { name: 'Value poisoning javascript:/blob: URL inside scenes[1].mediaUrl', expected: 'PERMISSION_DENIED' },
] as const;
