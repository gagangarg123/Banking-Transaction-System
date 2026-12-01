# System Architecture

## 1. Overview

The Banking Transaction Processing System follows a layered architecture. The React frontend, Spring Boot backend and MySQL database have separate responsibilities.

- **React (Vite)** builds the user interface for admin and customer portals.
- **Spring Boot** handles REST APIs, business logic, security (JWT) and transaction processing.
- **MySQL 8** stores customer, account, transaction, audit and failure data.
- **Email (SMTP)** sends account credentials to customers on onboarding.
- A **bounded ExecutorService** drives the concurrent transaction workload used by the performance suite.

## 2. Main Components

### 2.1 Frontend

React + Vite single-page app (`frontend/`):

- **Admin portal** — customers, accounts, transactions, failed transactions, reports.
- **Customer portal** — dashboard, deposit/withdraw, transfers, transaction history, account details.
- JWT stored after login; every API call carries `Authorization: Bearer <token>`.
- Multi-account support: customers can hold many accounts; each page offers an account selector.

### 2.2 Backend

Spring Boot layers (`transaction (1)/transaction/`):

| Layer | Responsibility |
|---|---|
| Controller | Receives API requests, Bean Validation (`@Valid`), returns DTOs |
| Service | Business rules, `@Transactional` boundary, locking, idempotency |
| Repository | Spring Data JPA — DB access, pessimistic lock queries |
| Model (Entity) | JPA mapping to MySQL tables |
| DTO | request/response objects — entities never leak to clients |
| Exception | `ApiException` + `GlobalExceptionHandler` → consistent error JSON |
| Config | `SecurityConfig`, `JwtAuthFilter`, `JwtService`, `CorsConfig`, `ExecutorServiceFactory` |

### 2.3 Transaction Processing

`TransactionService` handles deposit, withdrawal and transfer:

- Every method is `@Transactional` — balance + record + audit commit or roll back together.
- Accounts are locked with `SELECT … FOR UPDATE` (`findByAccountNumberWithLock`).
- Transfers lock both accounts in **sorted order** — deadlock-free.
- `existsByTransactionId` + `uk_transaction_id` UNIQUE — idempotent retries.
- `TransactionPerformanceTest` submits 50,000 transactions through a bounded `ExecutorService` (1/5/10/20 workers).

### 2.4 Email

`spring.mail` (SMTP) configured in `application.properties`. Used during customer onboarding to email login credentials (email + temporary password) to the customer.

### 2.5 Database

MySQL 8 (`banking_transaction_system`), InnoDB:

| Table | Purpose |
|---|---|
| customers | Customer master — name, unique email, phone, BCrypt password |
| account | Accounts — unique account_number, owner FK, balance, status, limits, `@Version` |
| bank_transactions | Every request — unique transaction_id, type, status, accounts, amount |
| transaction_audit | Append-only processing trail — thread, duration, result |
| failed_transaction | Failure reporting — error_category, reason, stack trace |

PKs, FK (`account.customer_id → customers.id`), UNIQUE constraints (`email`, `account_number`, `transaction_id`), CHECK constraints and indexes maintain consistency.

### 2.6 Logging and Exception Handling

SLF4J + Logback with structured `key=value` fields (txnId, account, amount, reason, thread). Every outcome also persists to `transaction_audit`. Custom exceptions (`InsufficientBalanceException`, `DuplicateTransactionException`, `AccountFrozenException`, `InvalidTransactionException`, …) are normalized by `GlobalExceptionHandler`.

## 3. Architecture Diagram

```mermaid
flowchart TB
    subgraph CLIENT["Client Layer"]
        ADMIN["Admin Portal<br/>(React)"]
        CUST["Customer Portal<br/>(React)"]
    end

    subgraph BACKEND["Spring Boot Backend — :8080"]
        SEC["Spring Security<br/>JwtAuthFilter + SecurityConfig"]
        CTRL["Controllers<br/>Auth · Customer · Account<br/>Transaction · Report · Reversal"]
        VAL["Validation<br/>@Valid DTOs"]
        SVC["Services (@Transactional)<br/>TransactionService · AccountService<br/>CustomerService · AuthService<br/>ReportService · ReversalService"]
        REPO["Repositories<br/>JPA + FOR UPDATE locks"]
        EXC["Exceptions<br/>ApiException + GlobalExceptionHandler"]
        MAIL["Email Service<br/>SMTP credentials mail"]
        POOL["ExecutorServiceFactory<br/>bounded thread pool (perf tests)"]
    end

    subgraph DB["MySQL 8 — banking_transaction_system"]
        T1[(customers)]
        T2[(account)]
        T3[(bank_transactions)]
        T4[(transaction_audit)]
        T5[(failed_transaction)]
    end

    ADMIN -->|HTTPS/JSON + JWT| SEC
    CUST  -->|HTTPS/JSON + JWT| SEC
    SEC --> VAL --> CTRL --> SVC --> REPO --> DB
    SVC --> MAIL
    POOL --> SVC
    SVC --> EXC
```

## 4. Request Flow

1. User acts in the React UI (login, deposit, withdraw, transfer, reports).
2. Frontend sends JSON to the Spring Boot REST API with the JWT.
3. `JwtAuthFilter` validates the token; `SecurityConfig` enforces role rules.
4. Controller validates input with Bean Validation and maps DTOs.
5. Service checks business rules inside `@Transactional`.
6. Repository locks account rows (`FOR UPDATE`) and reads/writes MySQL.
7. Balance + transaction + audit + failure records commit atomically.
8. Result returns to the frontend; structured logs record the operation.

## 5. Concurrent Processing Flow

1. `TransactionPerformanceTest` generates a 50,000-item workload (unique `LOAD-M-*` ids).
2. Items are submitted to a bounded `ExecutorService` (1/5/10/20 workers).
3. Each task calls the same `TransactionService` methods as the REST path.
4. `FOR UPDATE` locks serialize access per account; sorted lock order prevents deadlocks.
5. Idempotency check + unique constraint reject duplicates.
6. `@AfterAll` cleanup removes only test-pattern rows — real data is untouched.

## 6. Design Considerations

- Frontend / backend / database responsibilities stay separate.
- Account balance consistency via pessimistic locking + DB transactions.
- Duplicate processing prevented at application and DB levels.
- Negative balances impossible — balance check runs inside the row lock.
- Failures captured in `failed_transaction` + `transaction_audit` with reason and thread.
- Layered design keeps services testable (`@SpringBootTest` integration suite + unit tests).
