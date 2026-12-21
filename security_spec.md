# Security Specification — BCAS Campus Scheduler

## 1. Data Invariants
1. Every document in `schedules`, `subjects`, `classroomSettings`, and `scheduleHistory` must contain `ownerId == request.auth.uid` on create and remain immutable on update.
2. All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. `list` queries on all collections strictly evaluate `resource.data.ownerId == request.auth.uid || isAdmin()`.
4. All string fields enforce explicit `.size()` bounds; all IDs match `^[a-zA-Z0-9_-]+$`; all dates match `^\d{4}-\d{2}-\d{2}$`; all times match `^\d{2}:\d{2}$`.
5. `timeSlotIds` is strictly bounded (`size() >= 1 && size() <= 8` and `timeSlotIds[0] is string`).
6. `createdAt` / `changedAt` and `updatedAt` must equal `request.time`.
7. `schedules` in terminal states (`Completed`, `Cancelled`) cannot be mutated by non-admin owners.
8. `scheduleHistory` entries are append-only (no update/delete by non-admins) and verify the parent `scheduleId` exists and belongs to the caller.
9. Shadow/extra fields are strictly blocked via `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/schedules/s1`.
2. Spoofed `ownerId` (`"other-user-uid"`) when creating `/schedules/s2`.
3. Unverified email user (`email_verified: false`) writing `/schedules/s3`.
4. Shadow field injection (`{ ..., isAdmin: true }`) on `/schedules/s4`.
5. Oversized `notes` string (> 500 chars) on `/schedules/s5`.
6. Invalid ID path variable (`"../../bad$id"`) on `/schedules/`.
7. Unbounded `timeSlotIds` array (9 elements) or non-string element `[123]`.
8. Forged client timestamp (`createdAt: "2020-01-01T00:00:00Z"`) instead of `request.time`.
9. Updating a `Completed` schedule as non-admin owner.
10. Cross-user `list` query without `ownerId == request.auth.uid`.
11. Creating `/scheduleHistory/h1` pointing to a non-existent or foreign `scheduleId`.
12. Mutating immutable `ownerId` or `createdAt` during an update on `/subjects/sub1`.
