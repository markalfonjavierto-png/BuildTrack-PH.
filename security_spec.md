# BuildTrack PH Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User private profiles at `/users/{userId}/private/{docId}` are readable and writable only by the owning verified user (`request.auth.uid == userId`) or a verified platform admin.
2. **Company Isolation**: Every `/companies/{companyId}` workspace and its subcollections (`members`, `clients`, `projects`, `auditLogs`) require an authenticated, email-verified user who is either the company owner (`ownerUid == request.auth.uid`) or an active member in `/companies/{companyId}/members/{request.auth.uid}`.
3. **Immutable Ownership & Timestamps**: `ownerUid`, `companyId`, and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
4. **No Self-Assigned Privileges**: Users cannot write to `/admins/{adminId}` and cannot elevate their own role in `/companies/{companyId}/members/{memberId}` unless they are the company owner or platform admin.
5. **Terminal State Locking**: Projects with `status == 'Completed'` or `status == 'Cancelled'` cannot be modified by non-admin users.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/companies/comp_1` with `auth = null`.
2. **Email Spoofing (Unverified Email)**: Write `/companies/comp_1` with `email = "markalfonjavierto@gmail.com"` and `email_verified = false`.
3. **Cross-User PII Leak**: Read `/users/user_a/private/profile` while authenticated as `user_b`.
4. **Identity Spoofing on Create**: Create `/companies/comp_2` with `ownerUid: "someone_else"` when authenticated as `user_a`.
5. **Shadow / Ghost Field Injection**: Create `/companies/comp_1/clients/c1` including an undeclared field `isVerified: true`.
6. **Path Variable ID Poisoning**: Create `/companies/comp_1/clients/bad$id!!` with invalid characters in document ID.
7. **Resource Exhaustion (Oversized String)**: Create `/companies/comp_1/projects/p1` with `title` exceeding 240 characters.
8. **Client-Provided Backdated Timestamp**: Create `/companies/comp_1/projects/p1` with `createdAt` set to a client timestamp instead of `request.time`.
9. **Cross-Company Subcollection Access**: Read or write `/companies/comp_a/projects/p1` while authenticated as `user_b` (member only of `comp_b`).
10. **Self-Role Escalation**: Member with role `staff` updates `/companies/comp_1/members/user_b` to `role: "owner_admin"`.
11. **Terminal State Mutation**: Non-admin updates a `Completed` project at `/companies/comp_1/projects/p_done`.
12. **Blanket List Scraping**: List `/companies` without filtering by `ownerUid == request.auth.uid`.
