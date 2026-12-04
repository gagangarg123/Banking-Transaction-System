# System Architecture

## 1. Overview

Three-tier application — each tier has a single responsibility:

```
┌──────────────┐   HTTPS + JWT   ┌─────────────────────┐   JDBC    ┌───────────┐
│ React (Vite) │ ──────────────► │  Spring Boot Backend │ ───────► │  MySQL 8  │
│ Admin+Custom │                 │  REST · JPA · Security│          │  InnoDB   │
└──────────────┘                 └─────────────────────┘          └───────────┘
        │                                │
        │                          SMTP (EmailService)
        ▼                                ▼
   Browser UI                  ExecutorService (perf tests)
```

- **React (Vite)** — admin & customer portals, JWT-authenticated SPA.
- **Spring Boot** — REST APIs, business logic, security, transaction processing.
- **MySQL 8** — customers, accounts, transactions, audit, failures.
- **SMTP** — credentials + account-details emails.
- **ExecutorService** — bounded pools for the 50k benchmark.

## 2. Backend Layers

| Layer | Package | Responsibility |
|---|---|---|
| Controller | `controller/` | HTTP endpoints, `@Valid` DTOs, JSON responses |
| Service | `service/` | Business rules, `@Transactional`, locking, idempotency |
| Repository | `repository/` | JPA queries incl. `FOR UPDATE` lock lookups |
| Model | `models/` | `@Entity` table mappings |
| DTO | `dto/` | API request/response — entities never exposed |
| Exception | `exception/` | Domain exceptions + `GlobalExceptionHandler` |
| Config | `config/` | Security, JWT filter, CORS, executor factory |

## 3. Security Flow

```
Request → CorsConfig → JwtAuthFilter → SecurityConfig → Controller
                          │                    │
                          │                    └─ /api/auth/** public,
                          │                       rest authenticated
                          └─ verify Bearer JWT → set SecurityContext
                             (email + role: ADMIN / CUSTOMER)
```

- `JwtService` — issues/verifies HMAC-signed tokens (`sub`, `role`, `exp`).
- `PasswordEncoder` — BCrypt hashing for passwords.

## 4. Transaction Pipeline

Every money operation follows the same pipeline inside `TransactionService`:

```
Request DTO (@Valid)
   │
   ▼
1. Duplicate check ──existsByTransactionId──► FAILED (persisted)
   │
   ▼
2. Row lock ──findByAccountNumberWithLock──► SELECT … FOR UPDATE
   │   (transfer locks both accounts in sorted order → deadlock-free)
   ▼
3. Rules: exists? ACTIVE? balance OK? limits OK?
   │ fail ──► FAILED/REJECTED + failed_transaction row
   ▼
4. Update balance + bank_transactions row + transaction_audit row(s)
   │
   ▼
5. COMMIT  — or ROLLBACK on any exception
```

## 5. Database

MySQL 8 `banking_transaction_system`, InnoDB:

| Table | Stores |
|---|---|
| customers | name, unique email, phone, BCrypt password |
| account | account_number UK, customer FK, balance ≥ 0, status, limits, version |
| bank_transactions | unique transaction_id, type, status, amount, accounts |
| transaction_audit | thread, duration, result — append-only, no FK |
| failed_transaction | error_category, reason, stack trace |

ER diagram → `entity-relationship.md` · DDL → `database/schema.sql`

## 6. Key Flows

### 6.1 Request flow (transfer)

UI → JWT → `TransactionController` → `TransactionService.transfer()`
→ sorted `FOR UPDATE` locks → checks → debit/credit → save txn + 2 audits → commit → response + log.

### 6.2 Concurrent processing

`TransactionPerformanceTest` → 50k mixed tasks → bounded `ExecutorService` (1/5/10/20 workers)
→ same `TransactionService` path → `FOR UPDATE` serializes accounts → cleanup after run.

### 6.3 Error handling

| Failure | Behavior |
|---|---|
| Bad input (`@Valid`) | 400 JSON via `GlobalExceptionHandler` |
| Business rule | FAILED/REJECTED + audit + `failed_transaction` |
| Unexpected error | Rollback → 500 `{status, message}` |
| Email failure | Warn log only — DB unaffected |

## 7. Service Classification & Call Flow

All backend services and how a request travels through them:

```
                        ┌─────────────────────────────────────────────┐
                        │              CONTROLLERS                    │
                        │ Auth · Customer · Account · Transaction     │
                        │ Report · Reversal · Health                   │
                        └──────────────────┬──────────────────────────┘
                                           │ @Valid DTOs
        ┌──────────────────────────────────┼──────────────────────────────────┐
        ▼                                  ▼                                  ▼
┌───────────────┐                ┌──────────────────┐               ┌──────────────────┐
│  AuthService  │                │ TransactionService│              │  AccountService  │
│ login → JWT   │                │ deposit/withdraw │              │ create/freeze/   │
│               │                │ transfer/reverse │              │ limits           │
└───────┬───────┘                └────────┬─────────┘              └────────┬─────────┘
        │                                 │                                 │
        ▼                                 ▼                                 ▼
┌───────────────┐                ┌──────────────────┐               ┌──────────────────┐
│ CustomerService│               │ ReversalService  │               │ ReportService    │
│ CRUD + email  │                │ compensating txn │               │ 5 SQL reports    │
└───────┬───────┘                └────────┬─────────┘              └────────┬─────────┘
        │                                 │                                 │
        └──────────────┬──────────────────┴──────────────────┬──────────────┘
                       ▼                                     ▼
              ┌─────────────────┐                  ┌─────────────────┐
              │   EmailService  │                  │    JwtService   │
              │ SMTP credentials│                  │ token issue/    │
              │ + acct details  │                  │ verify          │
              └─────────────────┘                  └─────────────────┘
                       │                                     │
                       ▼                                     ▼
              ┌─────────────────────────────────────────────────────┐
              │                 REPOSITORIES                        │
              │ CustomerRepo · AccountRepo (FOR UPDATE) ·          │
              │ TransactionRepo · AuditRepo · FailedRepo           │
              └──────────────────────────┬──────────────────────────┘
                                         ▼
                              ┌─────────────────────┐
                              │   MySQL 8           │
                              │ customers · account │
                              │ bank_transactions   │
                              │ transaction_audit   │
                              │ failed_transaction  │
                              └─────────────────────┘
```

### Service classification

| Category | Services | Role |
|---|---|---|
| **Auth** | `AuthService`, `JwtService` | Login, token issue/verify, BCrypt |
| **Core banking** | `TransactionService`, `ReversalService` | deposit/withdraw/transfer + reversal |
| **Administration** | `CustomerService`, `AccountService`, `AdminOnboardingService` | CRUD, freeze, limits, onboarding |
| **Reporting** | `ReportService` | 5 SQL reports |
| **Notification** | `EmailService` | SMTP credentials + account details |
| **Infra** | `ExecutorServiceFactory` | bounded thread pools for benchmarks |

### Example call chain — customer transfer

```
Transfer.jsx → POST /api/transactions/transfer
  → TransactionController.transfer()        (@Valid TransferRequest)
    → TransactionService.transfer()         (@Transactional)
      → existsByTransactionId check
      → findByAccountNumberWithLock ×2      (sorted FOR UPDATE)
      → balance/limit checks
      → balance updates + save txn + 2 audits
      → COMMIT → TransactionResponse
```

## 8. Design Decisions

- **Pessimistic locking** (`FOR UPDATE`) over pure optimistic — hot accounts, deterministic serialization.
- **Sorted lock order** for transfers — circular wait impossible.
- **Two-layer idempotency** — app check + `uk_transaction_id` DB constraint.
- **Soft links** (account_number / transaction_id, no FK) — audit survives rollback.
- **`REQUIRES_NEW`** for `failed_transaction` — failure record commits even when main txn rolls back.
- **DTOs everywhere** — API contract decoupled from entities.

## 9. Related Docs

- `design-document.md` — full technical design + testing evidence
- `database-design.md` — schema & constraints
- `entity-relationship.md` — ER diagram
- `performance-benchmark.md` — 50k benchmark analysis
- `../database/reports.sql` · `query-analysis.sql` — report + EXPLAIN ANALYZE queries
