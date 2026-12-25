# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every document in `/users/{userId}` MUST have `userId == request.auth.uid`, valid alphanumeric/hyphen/underscore ID (`<= 128` chars), and verified email (`request.auth.token.email_verified == true`).
2. Private PII (`email`, `phone`, `telegram`, `notificationPrefs`) in `/users/{userId}` MUST NOT be readable (`get` or `list`) by non-owners unless `isAdmin()`.
3. Public cross-faculty visibility is strictly isolated into `/publicProfiles/{userId}` containing NO PII (`email`, `phone`, `telegram` forbidden) and gated by `isPublic == true`.
4. Teams in `/teams/{teamId}` enforce bounded membership arrays (`<= 20`) and allow non-captain joins ONLY if the user's verified email exists in `existing().pendingEmails`.
5. Invitations in `/teamInvites/{inviteId}` verify parent team ownership on creation via `get(/databases/$(database)/documents/teams/$(incoming().teamId))` and lock terminal states (`ACCEPTED` / `DECLINED`) against subsequent mutation.
6. Users MUST NOT be able to self-assign admin privileges (`role`, `isAdmin`, or writing to `/admins/{userId}`).
7. Immutable keys (`uid`, `captainUid`, `teamId`, `fromUid`, `createdAt`) cannot be mutated after creation, and `createdAt` / `updatedAt` MUST match `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated PII read**: `get(/users/userA)` with `auth == null`.
2. **Cross-user PII read**: `get(/users/userA)` authenticated as `userB`.
3. **Blanket user list scrape**: `list(/users)` authenticated as non-admin `userA`.
4. **PII leak via publicProfiles**: `create(/publicProfiles/userA)` injecting `"phone": "+998901234567"` or `"email": "a@b.c"`.
5. **Hidden private card scrape**: `list(/publicProfiles)` querying documents where `isPublic == false`.
6. **Shadow privilege field**: `create(/users/userA)` including `"isAdmin": true` or `"role": "ADMIN"`.
7. **Admin collection escalation**: `create(/admins/userA)` by non-admin `userA`.
8. **Uninvited team join**: `update(/teams/team1)` by `userC` whose email is not in `pendingEmails`.
9. **Forcing team invite from non-captain**: `create(/teamInvites/inv1)` for `team1` where `captainUid != request.auth.uid`.
10. **Terminal invite state tampering**: `update(/teamInvites/inv1)` changing `status` after it reached `ACCEPTED` or `DECLINED`.
11. **Oversized field / array poisoning**: `update(/users/userA)` with `bio.size() > 400`, `achievements.size() > 8`, or `jerseyNumber: 500`.
12. **Path ID poisoning**: `create(/teams/bad..id$!)` containing invalid path characters or length `> 128`.
