# Security Specification — Koperasi Konsumen Serba Usaha Pacitan

## 1. Data Invariants
1. Every document in `mail_agenda`, `meeting_minutes`, `meeting_schedules`, `cooperative_settings`, and `meeting_minutes/{meetingId}/attachments` must carry a valid `ownerId` equal to `request.auth.uid` on creation and immutable across updates.
2. Only verified authenticated users (`request.auth != null && request.auth.token.email_verified == true`) may read or write records, and non-admin users may only access or query records where `resource.data.ownerId == request.auth.uid`.
3. Bootstrapped admin (`arisnurhidayanto@gmail.com` with `email_verified == true`) or users registered in `/admins/{uid}` have full administrative access, while regular users cannot elevate themselves into `/admins`.
4. All attachment subcollection documents under `/meeting_minutes/{meetingId}/attachments/{attachmentId}` must validate via `get()`/`exists()` that the parent meeting exists and belongs to the owner or admin, and `incoming().meetingId == meetingId`.
5. All string fields enforce explicit `.size()` bounds matching `firebase-blueprint.json`; all ID path parameters match `^[a-zA-Z0-9_\-]+$` and `<= 128` chars; all timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
6. Once a `meeting_minutes` document reaches `status == 'Disahkan'`, non-admin users cannot overwrite it; admins retain correction override.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: `auth == null` reading `/mail_agenda` or writing `/meeting_minutes/m1`.
2. **Unverified email write**: `auth.token.email_verified == false` attempting to create `/mail_agenda/m1`.
3. **Identity spoofing on create**: User A (`uid: 'u1'`) creating `/mail_agenda/m1` with `ownerId: 'u2'`.
4. **Shadow / Ghost field injection**: User creating `/meeting_minutes/m1` with an extra undeclared field `isApprovedBySystem: true`.
5. **Admin privilege escalation**: Non-admin user writing `/admins/u1` with `{ role: 'admin' }`.
6. **Email spoofing without verification**: Token with `email: 'arisnurhidayanto@gmail.com'` and `email_verified: false` attempting admin list/write.
7. **ID poisoning**: Document ID exceeding 128 characters or containing `/` / `$` / whitespace.
8. **Denial-of-Wallet string bloat**: Writing a 10,000-char `subject` into `/mail_agenda/m1` (limit 240).
9. **Timestamp forgery**: Creating `/mail_agenda/m1` with backdated client `createdAt` not equal to `request.time`.
10. **Immutable field tampering**: Updating `ownerId` or `createdAt` on an existing `/meeting_minutes/m1`.
11. **Orphaned attachment write**: Creating `/meeting_minutes/nonexistent/attachments/a1` or setting `meetingId` != parent wildcard.
12. **Blanket query scraping**: Non-admin running `list` on `/mail_agenda` without `ownerId == request.auth.uid` constraint.
