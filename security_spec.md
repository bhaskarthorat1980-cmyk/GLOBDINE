# Security Specification — Globedyne Employee Society

## 1. Data Invariants
1. Every document stores pure English ASCII (`^[\x20-\x7E]*$`) text fields regardless of UI language (`en`, `mr`, `hi`).
2. `ownerId` always equals `request.auth.uid` at creation and is immutable on update.
3. `createdAt` equals `request.time` at creation and is immutable; `updatedAt` equals `request.time` on every update.
4. `recovery_sheets/{sheetId}` cannot be mutated after reaching terminal status `posted` (except by `super_admin`).
5. Financial ledger entries in `transactions/{txnId}` are append-only (`update` and `delete` always denied).
6. Members (`role == 'member'`) can read only their own member record, deposits, loans, recovery items, and transactions.
7. Branch managers (`role == 'branch_manager'`) can read only their branch's records and submit adjustments (`actual*`, `remark`, `status: 'submitted_by_branch'`) on recovery sheets sent to their branch.
8. Non-admin users cannot self-assign `super_admin` or `society_admin` roles on `/users/{uid}` creation or update.

## 2. The Dirty Dozen Adversarial Payloads
1. **Role Escalation Create**: `{ uid: "u1", email: "evil@test.com", displayName: "Evil", role: "super_admin" }` -> DENIED.
2. **Unverified Admin Spoof**: `auth.token.email = "bhaskarthorat1980@gmail.com"`, `email_verified: false` -> DENIED.
3. **Shadow Field Injection on Member**: Member create payload with extra key `isApproved: true` -> DENIED (`hasOnly`).
4. **Non-English Script Stored Data**: Member create payload with `fullName: "अमित पाटील"` -> DENIED (ASCII regex).
5. **Poisoned Document ID**: `societies/${'a'.repeat(500)}` -> DENIED (`isValidId`).
6. **Client-Spoofed Timestamp**: Create payload with `createdAt: "2020-01-01"` -> DENIED (`request.time`).
7. **Ledger Tampering**: Update or delete on `/transactions/txn_1` -> DENIED.
8. **Cross-Branch Read**: Branch manager of `br_a` reads `/members/mem_in_br_b` -> DENIED.
9. **Member PII Leak**: Member `m1` lists `/members` without matching `customerId` -> DENIED.
10. **Posted Recovery Sheet Edit**: Society admin updates `/recovery_sheets/rs_1` where `status == 'posted'` -> DENIED.
11. **Branch Manager Self-Post**: Branch manager sets `status: 'posted'` on `/recovery_sheets/rs_1` -> DENIED.
12. **Negative Financial Amount**: Loan create payload with `sanctionedAmount: -50000` -> DENIED (`isNum`).
