# Database Entity-Relationship (ER) Documentation

Banking Transaction Processing System — **MySQL 8 (InnoDB)**, mapped with Spring Data JPA / Hibernate (`ddl-auto=update`).

Database: `banking_transaction_system`

## Entity-Relationship Diagram

```mermaid
flowchart LR
    subgraph CUSTOMERS["customers"]
        C1["id BIGINT PK"]
        C2["name VARCHAR(100)"]
        C3["email VARCHAR(150) UK"]
        C4["phone VARCHAR(20)"]
        C5["password VARCHAR(255)"]
        C6["created_at / updated_at DATETIME(6)"]
    end

    subgraph ACCOUNT["account"]
        A1["account_id BIGINT PK"]
        A2["account_number VARCHAR(255) UK"]
        A3["customer_id BIGINT FK"]
        A4["balance DECIMAL(19,4) CHECK ≥ 0"]
        A5["status VARCHAR CHECK ACTIVE/INACTIVE/FROZEN"]
        A6["account_type VARCHAR CHECK SAVINGS/CURRENT"]
        A7["daily_withdrawal_limit / daily_transfer_limit DECIMAL(19,4)"]
        A8["version BIGINT"]
        A9["created_at / updated_at DATETIME(6)"]
    end

    subgraph TRANSACTION["transaction"]
        T1["id BIGINT PK"]
        T2["transaction_id VARCHAR(64) UK"]
        T3["type VARCHAR CHECK DEPOSIT/WITHDRAWAL/TRANSFER/REVERSAL"]
        T4["status VARCHAR CHECK SUCCESS/FAILED/REJECTED"]
        T5["amount DECIMAL(19,4) CHECK > 0"]
        T6["source_account VARCHAR(20)"]
        T7["destination_account VARCHAR(20)"]
        T8["failure_reason TEXT"]
        T9["processed_by VARCHAR(100)"]
        T10["reversed BOOLEAN"]
        T11["created_at / updated_at DATETIME(6)"]
    end

    subgraph AUDIT["transaction_audit"]
        U1["id BIGINT PK"]
        U2["transaction_id VARCHAR(64)"]
        U3["account_number VARCHAR(20)"]
        U4["operation VARCHAR(20)"]
        U5["result VARCHAR(20)"]
        U6["thread_name VARCHAR(100)"]
        U7["duration_ms BIGINT"]
        U8["error_message TEXT"]
        U9["created_at DATETIME(6)"]
    end

    subgraph FAILED["failed_transaction"]
        F1["id BIGINT PK"]
        F2["transaction_id VARCHAR(64)"]
        F3["account_number VARCHAR(20)"]
        F4["operation VARCHAR(20)"]
        F5["amount DECIMAL(19,4)"]
        F6["error_category VARCHAR(50)"]
        F7["error_message TEXT"]
        F8["stack_trace TEXT"]
        F9["thread_name VARCHAR(100)"]
        F10["created_at DATETIME(6)"]
    end

    CUSTOMERS ||--o{ ACCOUNT : "customer_id → id (FK)"
    ACCOUNT ||--o{ TRANSACTION : "account_number = source/destination (soft)"
    TRANSACTION ||--o{ AUDIT : "transaction_id (soft)"
    TRANSACTION ||--o{ FAILED : "transaction_id (soft)"
```

## Relationship notes

### Relationship notes

| Relationship | Type | Link column | FK? |
|---|---|---|---|
| customers → account | 1 : N | `account.customer_id → customers.id` | ✅ real FK |
| account → transaction (source) | 1 : N | `transaction.source_account = account.account_number` | ❌ business key |
| account → transaction (dest) | 1 : N | `transaction.destination_account = account.account_number` | ❌ business key |
| transaction → transaction_audit | 1 : N | `transaction_audit.transaction_id = transaction.transaction_id` | ❌ soft link (audit survives rollback) |
| transaction → failed_transaction | 1 : N | `failed_transaction.transaction_id = transaction.transaction_id` | ❌ soft link |

> **Why soft links:** transactions lock accounts by `account_number` (row-level `FOR UPDATE`), and audit/failed tables must persist even when the parent transaction rolls back — so they reference business keys, not surrogate FKs.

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
