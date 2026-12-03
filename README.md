# Banking Transaction System

A concurrent, audit-ready banking backend built with **Java 17, Spring Boot, Spring Data JPA and MySQL 8**, plus a **React (Vite) frontend**. It processes deposits, withdrawals and transfers safely under heavy concurrent load — correct balances, no lost updates, no negative balances — with full transaction auditability, idempotency and reporting.

**Status:** Complete and tested — 50,000-transaction load benchmarks, concurrency/rollback/idempotency integration tests, and evidence reports are included under `evidence/`.

## Table of contents

- Features
- Tech stack
- Architecture
- Project structure
- Getting started
- REST API
- How correctness is guaranteed
- Performance results
- Testing & evidence
- Database

## Features

| Area | What works |
|---|---|
| Customers | Create/list/fetch customers, admin & customer roles |
| Accounts | Open accounts (unique account number), freeze/unfreeze, balance, daily limits |
| Transactions | Deposit, withdrawal, transfer — all with `SUCCESS` / `FAILED` / `REJECTED` outcomes |
| Failed transactions | Every failure persisted to `failed_transaction` with category + reason |
| Audit | `transaction_audit` rows per operation — account, type, result, thread, duration |
| Idempotency | `transactionId` uniqueness enforced at application + DB (`uk_transaction_id`) level |
| Reversal | Compensating reversal transactions for successful operations |
| Reports | Top accounts by volume, failures by reason, daily amounts by type, customer history, threshold queries |
| Auth | JWT login, BCrypt passwords, role-based access (ADMIN / CUSTOMER) |
| Email | SMTP notifications — login credentials + account details |
| Multi-account | One customer can hold multiple accounts (UI selector + APIs) |
| Frontend | React admin + customer dashboards — transactions, accounts, reports, auth |
| Performance | 50k-transaction benchmarks at 1/5/10/20 workers with balance-conservation proof |

## Tech stack

| Layer | Technology |
|---|---|
| Language | Java 17 |
| Framework | Spring Boot, Spring MVC, Spring Data JPA, Bean Validation |
| Database | MySQL 8 (InnoDB, `DECIMAL` money columns) |
| Build | Maven |
| Security | JWT (jjwt), BCrypt, Spring Security |
| Frontend | React + Vite |
| Testing | JUnit 5, Mockito, `@SpringBootTest` integration tests |
| Logging | SLF4J + Logback (structured fields: txnId, account, amount, reason) |

## Architecture

```
React UI (admin/customer)
      │  JWT-authenticated REST calls
      ▼
Controllers ── @Valid DTOs ──► Services (@Transactional boundary)
                                   │
                    TransactionService ──► AccountRepository
                    (row locks, limits,    (FOR UPDATE,
                     idempotency, audit)     optimistic @Version)
                                   │
                    Repositories ──► MySQL 8
                    (customers, account, bank_transactions,
                     transaction_audit, failed_transaction)
```

- **Controllers** validate input and return DTOs — never entities.
- **Services** own all business rules inside `@Transactional` methods.
- **Repositories** run DB calls; account access uses `findByAccountNumberWithLock` (`SELECT … FOR UPDATE`).

## Project structure

```
Newgen-project/
├── transaction (1)/transaction/          ← Spring Boot backend (Maven)
│   ├── pom.xml
│   ├── src/main/java/com/banking/transaction/
│   │   ├── controller/   Auth, Customer, Account, Transaction, Report controllers
│   │   ├── service/      TransactionService, CustomerService, AccountService,
│   │   │                 ReportService, ReversalService, AuthService
│   │   ├── repository/   JPA repositories (pessimistic-lock queries)
│   │   ├── models/       Customer, Account, Transaction, TransactionAudit,
│   │   │                 FailedTransaction
│   │   ├── dto/          request/response DTOs
│   │   └── config/       SecurityConfig, JwtAuthFilter, CorsConfig,
│   │                     ExecutorServiceFactory
│   ├── src/test/java/...  unit + @SpringBootTest integration tests
│   └── evidence/          ← benchmark + test evidence (phase-5, phase-6)
├── frontend/              ← React + Vite UI
├── database/              ← schema.sql, seed-data.sql, reports.sql, query-analysis.sql
└── docs/                  ← architecture, database-design, entity-relationship,
                             design-document, performance-benchmark
```

## Getting started

### Prerequisites

- JDK 17+
- MySQL 8 on `localhost:3306`
- Maven

### 1. Configure database

`src/main/resources/application.properties` already points to `jdbc:mysql://localhost:3306/banking_transaction_system` — adjust credentials if needed. `ddl-auto=update` creates tables on startup.

### 2. Run backend

```powershell
cd "transaction (1)\transaction"
mvn spring-boot:run
```

Backend starts on **http://localhost:8080**.

### 3. Run frontend

```powershell
cd ..\..\frontend
npm install
npm run dev
```

### 4. Seed data (optional)

```sql
source database/seed-data.sql   -- sample customers, accounts, transactions
```

## REST API

Base URL: `http://localhost:8080/api` — most endpoints require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/login` | Login → JWT |
| POST/GET | `/customers`, `/customers/{id}` | Customer CRUD |
| POST/GET | `/accounts`, `/accounts/{id}` | Account CRUD, freeze/unfreeze |
| POST | `/transactions/deposit` | Credit an account |
| POST | `/transactions/withdrawal` | Debit an account |
| POST | `/transactions/transfer` | Move money between accounts |
| GET | `/transactions`, `/transactions/{txnId}` | Transaction history |
| GET | `/reports/...` | Admin reports |

Transaction request shape:

```json
{
  "transactionId": "TXN-1001",
  "type": "TRANSFER",
  "amount": 500.00,
  "sourceAccount": "ACC1234567890",
  "destinationAccount": "ACC0987654321"
}
```

## How correctness is guaranteed

### Database transaction boundaries
Each `deposit`/`withdraw`/`transfer` runs in a single `@Transactional` method — balance change, transaction record, audit and failure record commit together or roll back together.

### Pessimistic locking
```java
@Lock(LockModeType.PESSIMISTIC_WRITE)
Account findByAccountNumberWithLock(String accountNumber);   // SELECT … FOR UPDATE
```
Concurrent writers on the same account serialize — no lost updates, no negative balances.

### Deadlock avoidance
Transfers lock both accounts in **sorted account-number order**, so A→B and B→A can never deadlock.

### Idempotency
Two layers: application-level `existsByTransactionId` check returns `FAILED` for duplicates, and `bank_transactions.transaction_id` is `UNIQUE` at the DB level as a backstop.

### Money handling
`BigDecimal` in Java, `DECIMAL` in MySQL — no floating-point money.

### Auditability
Every outcome (SUCCESS/FAILED/REJECTED) writes `bank_transactions` + `transaction_audit` (+ `failed_transaction` for failures) — thread name, duration and reason included.

## Performance results

50,000 mixed transactions per run (25-account pool, HikariCP=10), measured by `TransactionPerformanceTest`:

| Workers | Time (s) | TPS | Avg ms | Balanced |
|---|---|---|---|---|
| 1  | 507.15 | 98.59  | 19.63 | ✅ |
| 5  | 232.08 | 215.44 | 27.65 | ✅ |
| 10 | 162.76 | **307.20** | 35.67 | ✅ |
| 20 | 164.80 | 303.40 | 69.06 | ✅ |

Every run verified **exact balance conservation** across all 25 accounts (`actual == expected`, `nonNegative=true`).

**Finding:** throughput peaks at ~10 workers — the HikariCP pool (10 connections) is the bottleneck, so 20 workers show diminishing returns (oversubscription overhead). Full analysis in `evidence/phase-5-performance/benchmark-results.md`.

## Testing & evidence

| Suite | Covers |
|---|---|
| `TransactionPerformanceTest` | 50k txns at 1/5/10/20 workers + auto-cleanup |
| `MultiThreadedTransactionCorrectnessTest` | ₹10,000 account, concurrent ₹6,000 + ₹7,000 withdrawals → exactly one succeeds |
| `TransactionRollbackIntegrationTest` | Audit-failure injection → deposit/withdrawal/transfer all roll back |
| `TransactionIdempotencyIntegrationTest` | Duplicate `transactionId` rejected; balance applied once |
| `AccountIntegrationTest` | Real-DB account creation, freeze/unfreeze, multi-account, duplicates |
| `TransactionServiceTest`, `AccountServiceTest`, `CustomerServiceTest` | Unit tests (Mockito) |
| `TransactionRetrievalIntegrationTest` | History/filter endpoints on real DB |
| Repository tests (`@DataJpaTest`) | Custom queries incl. `FOR UPDATE` lock lookup |

Evidence (surefire reports + result summaries) lives in `transaction (1)/transaction/evidence/` — see `phase-5-performance/` and `phase-6/`.

Run everything:

```powershell
cd "transaction (1)\transaction"
mvn test
```

## Database

Tables: `customers`, `account`, `bank_transactions`, `transaction_audit`, `failed_transaction` — DDL in `database/schema.sql`, seed data in `database/seed-data.sql`, report queries in `database/reports.sql`, `EXPLAIN ANALYZE` query analysis in `database/query-analysis.sql`. Design notes in `docs/` (architecture, database-design, entity-relationship, design-document, performance-benchmark).
