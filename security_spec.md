# Security Specification — Al-Bahjah GTMS

## 1. Data Invariants
1. **Verified Pengurus Pusat Gate**: Only authenticated users with `request.auth.token.email_verified == true` whose email matches an active entry in `/allowed_emails/{email}` (or bootstrap Super Admin `waketumtakosi@albahjah.or.id`) and whose `/users/{uid}` status is `active` can read or write operational collections.
2. **PII Isolation**: `/users/{uid}` contains `email` and is readable ONLY by the document owner (`request.auth.uid == userId`) or `Super Admin`. Non-PII colleague lookup uses `/user_directory/{uid}`.
3. **Role Hierarchy Enforcement**:
   - `Super Admin`: Full CRUD + allowlist/role management (`allowed_emails`, `users`, `user_directory`).
   - `Wakil Ketua Umum`: Full CRUD on `programs`, `directives`, `tasks`, `meetings`, `reports`, `documents`; cannot escalate own role or modify `allowed_emails`.
   - `Kepala Divisi`: Create/update `tasks`, `meetings`, `reports`, `documents`; update operational progress/follow-up fields on `programs` and `directives`; cannot delete `programs` or `directives` or manage users.
   - `Viewer`: Strictly read-only across operational collections; zero write permissions.
4. **Immutable Audit Trail**: `/activity_logs/{logId}` is append-only (`update` and `delete` always denied).
5. **Terminal State Locking**: Completed/approved records (`Selesai`, `Disetujui`, `Dibatalkan`) cannot be modified by `Kepala Divisi`; only `Super Admin` (or `Wakil Ketua Umum` for tasks) can reopen or correct them.
6. **Strict Schema & Temporal Integrity**: Every `create` validates exact `keys().hasAll(...) && keys().hasOnly(...)`, `createdAt == request.time`, `updatedAt == request.time`, and `createdBy == request.auth.uid`. Every `update` validates `isValid[Entity]` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: `{ "email": "waketumtakosi@albahjah.or.id", "email_verified": false }` attempting to read `/users` or write `/tasks` -> MUST BE `PERMISSION_DENIED`.
2. **Self-Role Escalation on Registration**: Viewer user creating `/users/{uid}` with `{ "role": "Super Admin" }` when `/allowed_emails/{email}` assigns `"Viewer"` -> MUST BE `PERMISSION_DENIED`.
3. **Self-Role Escalation on Update**: Kepala Divisi updating `/users/{uid}` with `{ "role": "Super Admin" }` -> MUST BE `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Write**: Authorized user creating a task with extra field `{ "isVerified": true, "secretBypass": 1 }` -> MUST BE `PERMISSION_DENIED` by `keys().hasOnly(...)`.
5. **Viewer Write Attempt**: User with role `"Viewer"` attempting `create` on `/tasks/{taskId}` -> MUST BE `PERMISSION_DENIED`.
6. **PII Cross-Read**: `Kepala Divisi` attempting `get` on another user's `/users/{otherUid}` or `list` on `/users` -> MUST BE `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating a document at `/tasks/<1500-char-junk-id>` -> MUST BE `PERMISSION_DENIED` by `isValidId()`.
8. **Type / Value Poisoning**: Updating `tasks/{id}` with `{ "progress": 999 }` or `{ "title": 12345 }` -> MUST BE `PERMISSION_DENIED` by `isValidTask()`.
9. **Identity Spoofing**: Creating `/tasks/{id}` with `createdBy: "another_user_uid"` -> MUST BE `PERMISSION_DENIED`.
10. **Terminal State Bypass**: `Kepala Divisi` updating a task whose existing `status` is `"Selesai"` -> MUST BE `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating `/programs/{id}` with backdated `createdAt` instead of `request.time` -> MUST BE `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Any user (including `Super Admin`) attempting `update` or `delete` on `/activity_logs/{logId}` -> MUST BE `PERMISSION_DENIED`.
