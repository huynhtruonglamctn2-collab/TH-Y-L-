# Security Spec — ThủyLộ GIS Cloud Sync

## 1. Data Invariants
1. **Default Deny**: All Firestore paths are denied unless explicitly matched under `/projects/{projectId}`.
2. **Owner Isolation**: A signed-in user may only `get`, `list`, `create`, `update`, or `delete` documents in `/projects` where `ownerId == request.auth.uid`.
3. **Verified Identity**: All writes (`create`, `update`, `delete`) require `request.auth.token.email_verified == true`.
4. **No Shadow Fields**: Incoming documents must match the exact key allowlist (`hasAll` required + `hasOnly` allowed keys).
5. **Immutable Ownership & Identity**: `ownerId`, `projectId`, and `createdAt` cannot change after creation.
6. **Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create and update) must strictly equal `request.time`.
7. **Path Hardening & Size Bounds**: `projectId` must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars. Strings and arrays (`points <= 500`, `branches <= 20`) are strictly bounded to prevent 1MB exhaustion and Denial of Wallet.
8. **No Binary Blobs / PII**: Photos (base64 JPEGs) and heavy KML/GeoJSON reference layers stay strictly local in IndexedDB and are excluded from Firestore documents. No email/phone PII is stored in Firestore.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Anonymous request creates `/projects/proj_1` -> `PERMISSION_DENIED`.
2. **Spoofed Owner**: User A creates `/projects/proj_2` with `ownerId: "user_b"` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/projects/proj_3` -> `PERMISSION_DENIED`.
4. **Cross-User Read**: User A reads `/projects/proj_b` owned by User B -> `PERMISSION_DENIED`.
5. **Blanket List Query**: User A runs unbounded `list` on `/projects` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
6. **Path ID Mismatch**: User A creates `/projects/proj_x` with `projectId: "proj_y"` -> `PERMISSION_DENIED`.
7. **Poisoned Path ID**: User A creates `/projects/<200-char-or-special-chars>` -> `PERMISSION_DENIED`.
8. **Shadow / Ghost Field**: User A creates or updates `/projects/proj_4` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: User A creates `/projects/proj_5` with fake `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Owner Tampering**: User A updates `/projects/proj_6` changing `ownerId` to `"user_b"` -> `PERMISSION_DENIED`.
11. **Oversized Array / String**: User A writes `points` array with 501 items or `name` of 200 chars -> `PERMISSION_DENIED`.
12. **Value Poisoning**: User A updates `zone` to `9` or `totalLengthMeters` to a string -> `PERMISSION_DENIED`.
