# IPSF Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Privilege Isolation**: Users cannot self-assign elevated roles (`super_admin`, `branch_director`, `department_manager`, `section_lead`) on profile creation or update; non-bootstrapped accounts start as `volunteer`.
2. **PII Separation**: Private user records (`email`, `phone`, `country`) live in `/users/{uid}` readable only by the owner or `super_admin`. Directory listings use `/userPublicProfiles/{uid}` which contains zero PII.
3. **Referential Integrity**: A `/registrations/{regId}` document cannot be created unless its referenced `/events/{eventId}` exists. An `/announcements/{annId}/comments/{commentId}` cannot be created unless its parent `/announcements/{annId}` exists.
4. **Immutable Audit & Certificate Verification**: `/auditLogs/{logId}` entries are append-only (`update` and `delete` denied). `/publicCertificates/{verificationId}` exposes single-document `get` by ID without PII for public QR verification while restricting `list` queries to authenticated owners/supervisors.
5. **Temporal Integrity**: `createdAt`, `updatedAt`, and `issuedAt` must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Creating `/users/u1` with `{ role: "super_admin" }` as a non-bootstrap user -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Creating `/events/e1` with extra field `{ isFeatured: true }` -> `PERMISSION_DENIED`.
3. **Spoofed Email Bootstrap**: Signing in with `email: "saba.ti.co.2027@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Authenticated user `u2` attempting `get /users/u1` -> `PERMISSION_DENIED`.
5. **Blanket User List Scraping**: Non-admin user attempting `list /users` -> `PERMISSION_DENIED`.
6. **Orphaned Registration**: Creating `/registrations/r1` referencing nonexistent `eventId: "missing-event"` -> `PERMISSION_DENIED`.
7. **Volunteer Hours Tampering**: Volunteer updating their own registration's `hoursStatus` to `"approved"` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating `/orgUnits/<200-char-invalid-id!@#>` -> `PERMISSION_DENIED`.
9. **Spoofed Timestamp**: Creating `/announcements/a1` with client-backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
10. **Audit Log Tampering**: Super Admin attempting to `update` or `delete` `/auditLogs/log1` -> `PERMISSION_DENIED`.
11. **Terminal Event Mutation**: Non-super-admin attempting to edit an event whose `status` is `"completed"` -> `PERMISSION_DENIED`.
12. **Unauthenticated Certificate Scraping**: Unauthenticated user attempting `list /publicCertificates` -> `PERMISSION_DENIED`.
