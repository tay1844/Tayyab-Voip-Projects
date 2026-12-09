/**
 * Security Rules Verification Suite (Conceptual / Emulator Specification)
 * Verifies that all "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unauthenticated Read/List on /documents',
    expected: 'PERMISSION_DENIED',
    condition: 'request.auth == null',
  },
  {
    id: 2,
    name: 'Unverified Email Create on /documents',
    expected: 'PERMISSION_DENIED',
    condition: 'request.auth.token.email_verified == false',
  },
  {
    id: 3,
    name: 'Cross-Tenant Ownership Spoof (ownerId != auth.uid)',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'other-user-uid' },
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Create (isAdmin: true)',
    expected: 'PERMISSION_DENIED',
    payload: { isAdmin: true },
  },
  {
    id: 5,
    name: 'Shadow Update on Immutable Fields (ownerId/contentHash)',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'hijacked', contentHash: 'tampered' },
  },
  {
    id: 6,
    name: 'ID Poisoning with Invalid Characters or >128 Length',
    expected: 'PERMISSION_DENIED',
    docId: 'bad$id!'.repeat(30),
  },
  {
    id: 7,
    name: 'Timestamp Forgery on createdAt / updatedAt',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 8,
    name: 'Immutable Provenance Tampering (originalFileName)',
    expected: 'PERMISSION_DENIED',
    payload: { originalFileName: 'forged.pdf' },
  },
  {
    id: 9,
    name: 'Oversized extractedText (>40000 chars)',
    expected: 'PERMISSION_DENIED',
    payload: { extractedTextLength: 40001 },
  },
  {
    id: 10,
    name: 'Invalid Enum Value (fileType: "exe", year: "2099")',
    expected: 'PERMISSION_DENIED',
    payload: { fileType: 'exe', year: '2099' },
  },
  {
    id: 11,
    name: 'Orphaned or Cross-User Comment Creation',
    expected: 'PERMISSION_DENIED',
    path: '/documents/otherUsersDoc/comments/c1',
  },
  {
    id: 12,
    name: 'Unfiltered List Query Scraping /documents',
    expected: 'PERMISSION_DENIED',
    query: 'collection(db, "documents") without ownerId == auth.uid',
  },
] as const;
