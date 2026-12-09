# Security Specification — IP Phone Document Management System

## 1. Data Invariants
1. Every `User`, `Folder`, `IpPhoneDocument`, and `DocumentComment` belongs strictly to a single authenticated, email-verified user (`ownerId == request.auth.uid` or `uid == request.auth.uid`).
2. Cross-user access (`get`, `list`, `create`, `update`, `delete`) is completely forbidden; no user can read, enumerate, or mutate another user's records.
3. Immutable identity and provenance fields (`id`, `ownerId`, `createdAt`, `originalFileName`, `contentHash`) cannot be modified after creation.
4. Server timestamps (`request.time`) are enforced on `createdAt` (create) and `updatedAt` (create and update).
5. All string fields enforce explicit maximum lengths matching `firebase-blueprint.json` to prevent payload exhaustion.
6. Every document comment under `/documents/{docId}/comments/{commentId}` verifies via `get()` that the parent `/documents/{docId}` exists and is owned by `request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` attempting `get` or `list` on `/documents`.
2. **Unverified Email Spoof**: `request.auth != null` with `request.auth.token.email_verified == false` attempting `create` on `/documents`.
3. **Cross-Tenant Ownership Spoof**: User A attempting to create `/documents/doc1` with `ownerId: "userB"`.
4. **Shadow Field Injection (Create)**: Creating a document with an extra undocumented key `"isAdmin": true` or `"role": "superuser"`.
5. **Shadow Field Injection (Update)**: Updating `/documents/doc1` with `affectedKeys` including `"contentHash"` or `"ownerId"`.
6. **ID Poisoning**: Creating `/documents/<1500-char-junk-id>` or `/folders/bad$id!`.
7. **Timestamp Forgery**: Creating a document with client-supplied past/future `createdAt` instead of `request.time`.
8. **Immutable Provenance Tampering**: Updating `originalFileName` or `createdAt` on an existing document.
9. **Oversized Payload Attack**: Sending `extractedText` exceeding `40000` characters or `fileName` exceeding `255` characters.
10. **Invalid Enum Injection**: Setting `fileType: "executable"` or `year: "1999"`.
11. **Orphaned Comment Creation**: Creating `/documents/nonExistentDoc/comments/c1` or commenting on another user's document.
12. **Blanket List Query**: Executing a `list` query on `/documents` or `/folders` without `where('ownerId', '==', auth.uid)` (attempting to scan other owners' docs).
