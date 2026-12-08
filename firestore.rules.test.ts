/**
 * Security Rules Verification Contract (Dirty Dozen Assertions)
 * Run against Firebase Rules Emulator if installed, or audited statically alongside ESLint security-rules plugin.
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
  { name: 'Value poisoning oversized description (>600 chars)', expected: 'PERMISSION_DENIED' },
] as const;
