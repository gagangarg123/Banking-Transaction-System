# Database Entity-Relationship (ER) Documentation

Banking Transaction Processing System — **MySQL 8 (InnoDB)**, mapped with Spring Data JPA / Hibernate (`ddl-auto=update`).

Database: `banking_transaction_system`

## Entity-Relationship Overview

```
customers (1) ────────< account (N)
                          │  (linked by account_number, not FK)
                          ▼
transaction ────────< transaction_audit   (linked by transaction_id)
        └──────────< failed_transaction   (linked by transaction_id)
```

- `account.customer_id` → `customers.id` — the only real FK.
- Transactions reference accounts by **`account_number` string** (business key), not numeric IDs.
- `transaction_audit` and `failed_transaction` reference `transaction.transaction_id` — audit trail is append-only, no FK (kept independent so audit survives).

## Table Catalog

### customers

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, AUTO_INCREMENT | Surrogate key |
| name | VARCHAR(100) | NOT NULL | Customer name |
| email | VARCHAR(150) | NOT NULL, UNIQUE `uk_customer_email` | Login identifier |
| phone | VARCHAR(20) | NOT NULL | Contact number |
| password | VARCHAR(255) | NOT NULL (JPA-added) | BCrypt hash |
| created_at | DATETIME(6) | NOT NULL | Creation timestamp |
| updated_at | DATETIME(6) | NOT NULL | Last update |

### account

| Column | Type | Constraints | Description |
|---|---|---|---|
| account_id | BIGINT | PK, AUTO_INCREMENT | Internal ID |
| account_number | VARCHAR(255) | NOT NULL, UNIQUE `uk_account_number` | Business account number (used in APIs + row locks) |
| customer_id | BIGINT | NOT NULL, FK → customers.id | Owner |
| balance | DECIMAL(19,4) | NOT NULL | Current balance (never negative — enforced in service) |
| status | VARCHAR(255) | NOT NULL | ACTIVE / INACTIVE / FROZEN |
| account_type | VARCHAR(255) | NOT NULL | SAVINGS / CURRENT |
| daily_withdrawal_limit | DECIMAL(19,4) | NOT NULL | Daily withdrawal cap |
| daily_transfer_limit | DECIMAL(19,4) | NOT NULL | Daily transfer cap |
| version | BIGINT | nullable | JPA `@Version` optimistic lock |
| created_at / updated_at | DATETIME(6) | NOT NULL | Timestamps |

Indexes: `uk_account_number` (unique), `idx_account_customer (customer_id)`.

### transaction

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | BIGINT | PK, AUTO_INCREMENT | Internal ID |
| transaction_id | VARCHAR(64) | NOT NULL, UNIQUE `uk_transaction_id` | Idempotency key — client-supplied, never reused |
| type | VARCHAR(255) | NOT NULL | DEPOSIT / WITHDRAWAL / TRANSFER / REVERSAL |
| status | VARCHAR(255) | NOT NULL | SUCCESS / FAILED / REJECTED |
| amount | DECIMAL(19,4) | NOT NULL | Transaction amount (BigDecimal-safe) |
| source_account | VARCHAR(20) | nullable | Debited account number (null for DEPOSIT) |
| destination_account | VARCHAR(20) | nullable | Credited account number (null for WITHDRAWAL) |
| failure_reason | TEXT | nullable | Reason for FAILED/REJECTED |
| processed_by | VARCHAR(100) | nullable | Thread name that processed it |
| reversed | (JPA-added boolean) | default false | Marks compensated transactions |
| created_at / updated_at | DATETIME(6) | NOT NULL | Timestamps |

Indexes: `uk_transaction_id` (unique — idempotency backstop), `idx_txn_source`, `idx_txn_destination`, `idx_txn_status`.

### transaction_audit

Append-only processing trail — one row per account touched per operation.

| Column | Type | Description |
|---|---|---|
| id | BIGINT | PK |
| transaction_id | VARCHAR(64) | Links to transaction (no FK — survives rollback of parent) |
| account_number | VARCHAR(20) | Account affected |
| operation | VARCHAR(20) | DEPOSIT / WITHDRAWAL / TRANSFER |
| result | VARCHAR(20) | SUCCESS / FAILED / REJECTED |
| thread_name | VARCHAR(100) | Worker thread (concurrency evidence) |
| duration_ms | BIGINT | Processing time |
| error_message | TEXT | Failure detail |
| created_at | DATETIME(6) | Timestamp |

Indexes: `idx_audit_txn_id`, `idx_audit_thread`.

### failed_transaction

Reporting table for failed/rejected attempts.

| Column | Type | Description |
|---|---|---|
| id | BIGINT | PK |
| transaction_id | VARCHAR(64) | Same business ID |
| account_number | VARCHAR(20) | Affected account |
| operation | VARCHAR(20) | Operation type |
| amount | DECIMAL(19,4) | Attempted amount |
| error_category | VARCHAR(50) | INSUFFICIENT_BALANCE / ACCOUNT_NOT_FOUND / DAILY_LIMIT_EXCEEDED / DUPLICATE_TRANSACTION / ACCOUNT_INACTIVE |
| error_message | TEXT | Human-readable reason |
| stack_trace | TEXT | Exception trace when applicable |
| thread_name | VARCHAR(100) | Worker thread |
| created_at | DATETIME(6) | Timestamp |

Indexes: `idx_failed_txn_id`, `idx_failed_reason`.

## Integrity rules enforced in service layer

- `balance` never negative — checked under `FOR UPDATE` row lock.
- `transaction_id` unique — duplicate submissions rejected (idempotency).
- Accounts referenced by `account_number` — `uk_account_number` guarantees uniqueness.
- Daily limits checked per account before debit.
- Only ACTIVE accounts transact; FROZEN/INACTIVE rejected.

## Design notes

- **No FK on transaction→account**: accounts are addressed by business `account_number` so locks and audit stay decoupled from surrogate IDs.
- **Audit independence**: `transaction_audit` has no FK to `transaction` — audit rows must persist even for rolled-back/failed operations.
- **`version` column**: JPA optimistic locking on `account` complements pessimistic `FOR UPDATE` reads.
