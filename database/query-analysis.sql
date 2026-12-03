-- =====================================================================
-- Query Analysis — EXPLAIN ANALYZE on key project queries
-- Assignment requirement: demonstrate EXPLAIN ANALYZE usage in MySQL
-- Run in MySQL Workbench: File → Open → Execute (⚡)
-- Requires MySQL 8.0.18+
-- =====================================================================

USE banking_transaction_system;

-- =====================================================================
-- Q1: Account lookup by account_number
-- Used by: findByAccountNumber / findByAccountNumberWithLock
-- Called on EVERY deposit/withdraw/transfer — hottest path
-- Expected: index lookup on uk_account_number
-- =====================================================================
EXPLAIN ANALYZE
SELECT * FROM account WHERE account_number = 'ACC-1234567890';

-- =====================================================================
-- Q2: Transaction lookup by transaction_id (idempotency check)
-- Used by: existsByTransactionId — runs before every transaction
-- Expected: index lookup on uk_transaction_id
-- =====================================================================
EXPLAIN ANALYZE
SELECT * FROM bank_transactions WHERE transaction_id = 'TXN-DEMO-001';

-- =====================================================================
-- Q3: Account transaction history
-- Used by: findBySourceAccountOrDestinationAccount
-- Customer dashboard + admin transaction page
-- Expected: index on source/destination + filesort for ORDER BY
-- =====================================================================
EXPLAIN ANALYZE
SELECT * FROM bank_transactions
WHERE source_account = 'ACC-123' OR destination_account = 'ACC-123'
ORDER BY created_at DESC
LIMIT 20;

-- =====================================================================
-- Q4: Report — Top 10 accounts by transaction volume
-- Used by: ReportService.getTopAccounts()
-- UNION ALL of source + destination, grouped count
-- =====================================================================
EXPLAIN ANALYZE
SELECT acc, COUNT(*) AS txn_count
FROM (
    SELECT source_account AS acc FROM bank_transactions
    WHERE source_account IS NOT NULL
    UNION ALL
    SELECT destination_account AS acc FROM bank_transactions
    WHERE destination_account IS NOT NULL
) t
GROUP BY acc
ORDER BY txn_count DESC
LIMIT 10;

-- =====================================================================
-- Q5: Report — Failed transactions grouped by reason
-- Used by: FailedTransactionRepository / ReportService.getFailureSummary()
-- =====================================================================
EXPLAIN ANALYZE
SELECT error_category, COUNT(*) AS cnt
FROM failed_transaction
GROUP BY error_category
ORDER BY cnt DESC;

-- =====================================================================
-- Q6: Report — Daily transaction amounts by type
-- Used by: ReportService.getDailyAmounts(from, to)
-- =====================================================================
EXPLAIN ANALYZE
SELECT DATE(created_at) AS day, transaction_type, SUM(amount) AS total
FROM bank_transactions
WHERE status = 'SUCCESS'
GROUP BY day, transaction_type
ORDER BY day;

-- =====================================================================
-- Q7: Customer login lookup
-- Used by: AuthService → customerRepository.findByEmail
-- Runs on every login
-- Expected: index lookup on uk_customer_email
-- =====================================================================
EXPLAIN ANALYZE
SELECT * FROM customers WHERE email = 'test@example.com';

-- =====================================================================
-- Q8: Customer transaction history across all accounts (report)
-- Used by: ReportService.getCustomerHistory()
-- =====================================================================
EXPLAIN ANALYZE
SELECT t.* FROM bank_transactions t
JOIN account a ON t.source_account = a.account_number
               OR t.destination_account = a.account_number
WHERE a.customer_id = 1
ORDER BY t.created_at DESC
LIMIT 50;
