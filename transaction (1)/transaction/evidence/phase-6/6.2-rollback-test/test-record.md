# 6.2 — Rollback Tests

## TransactionRollbackIntegrationTest — 4/4 pass

Audit repository ko mock karke failure inject ki — balance update ke BAAD audit save fail → poora transaction rollback.

| Test | Scenario | Result |
|---|---|---|
| transfer_auditFailure_rollsBackBothBalances | TRANSFER + audit fail | source/dest unchanged, no txn row |
| transfer_success_commitsBothBalances | TRANSFER normal | 600/400 balances persisted |
| deposit_auditFailure_rollsBackBalance | DEPOSIT + audit fail | balance stays 0 |
| withdrawal_auditFailure_rollsBackBalance | WITHDRAWAL + audit fail | balance stays 1000 |

**Proof:** `@Transactional` rollback — audit failure pe balances + transaction record sab revert. Teeno transaction types (DEPOSIT/WITHDRAWAL/TRANSFER) cover hain.

**Environment:** Java 21, Spring Boot, MySQL 8, JUnit 5, Mockito `@MockitoBean`.
