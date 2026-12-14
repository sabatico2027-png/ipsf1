/**
 * Security Rules Specification Verification Matrix for IPSF
 * Verifies the "Dirty Dozen" invariants against firestore.rules
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, path: '/users/attacker', operation: 'create', payload: { uid: 'attacker', role: 'super_admin' }, expected: 'PERMISSION_DENIED' },
  { id: 2, path: '/events/evt1', operation: 'create', payload: { id: 'evt1', isFeatured: true }, expected: 'PERMISSION_DENIED' },
  { id: 3, path: '/users/spoof', operation: 'create', payload: { email: 'saba.ti.co.2027@gmail.com', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 4, path: '/users/victim', operation: 'get', actor: 'otherUser', expected: 'PERMISSION_DENIED' },
  { id: 5, path: '/users', operation: 'list', actor: 'volunteer', expected: 'PERMISSION_DENIED' },
  { id: 6, path: '/registrations/r1', operation: 'create', payload: { eventId: 'nonexistent' }, expected: 'PERMISSION_DENIED' },
  { id: 7, path: '/registrations/r1', operation: 'update', payload: { hoursStatus: 'approved' }, actor: 'volunteer', expected: 'PERMISSION_DENIED' },
  { id: 8, path: '/orgUnits/invalid!id', operation: 'create', payload: { id: 'invalid!id' }, expected: 'PERMISSION_DENIED' },
  { id: 9, path: '/announcements/a1', operation: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 10, path: '/auditLogs/l1', operation: 'delete', actor: 'super_admin', expected: 'PERMISSION_DENIED' },
  { id: 11, path: '/events/completedEvt', operation: 'update', actor: 'section_lead', expected: 'PERMISSION_DENIED' },
  { id: 12, path: '/publicCertificates', operation: 'list', actor: 'unauthenticated', expected: 'PERMISSION_DENIED' },
] as const;
