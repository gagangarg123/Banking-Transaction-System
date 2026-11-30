# 6.3 — Idempotency Tests

## TransactionIdempotencyIntegrationTest — 4/4 pass

Same `transactionId` se transaction do baar call kiya — doosri request reject honi chahiye aur balance **ek hi baar** apply hona chahiye.

| Test | Scenario | Result |
|---|---|---|
| deposit_sameTxnIdTwice_appliedOnce | DEPOSIT ×2 same txnId | 2nd FAILED, balance +500 once, 1 row |
| withdrawal_sameTxnIdTwice_appliedOnce | WITHDRAWAL ×2 same txnId | 2nd FAILED, balance −300 once |
| transfer_sameTxnIdTwice_appliedOnce | TRANSFER ×2 same txnId | 2nd FAILED, src/dst applied once |
| differentTxnIds_bothApply | 2 deposits, different IDs | both SUCCESS (sanity) |

## Bug found & fixed during this test

Withdraw/Transfer duplicate path `recordFailure()` call karte the — jo same `transactionId` se `bank_transactions` row save karta tha → `uk_transaction_id` unique constraint violation. Deposit jaisa plain `FAILED` response return karne ke liye fix kiya (koi row persist nahi hoti duplicate pe).

**Proof:** `existsByTransactionId` check + unique DB constraint — double-submit/retry safe.

**Environment:** Java 21, Spring Boot, MySQL 8, JUnit 5, real DB.
