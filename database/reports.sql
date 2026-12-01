-- ============================================================
-- Banking Transaction System — Report Queries
-- Database: banking_transaction_system (MySQL 8)
-- Tables: bank_transactions, failed_transaction, account, customers
-- ============================================================
USE banking_transaction_system;


-- ============================================================
-- REPORT 1: Top 10 accounts by transaction volume
-- Counts every transaction where the account is source OR destination.
-- Backend: ReportService.getTopAccounts()
-- ============================================================
SELECT acc AS account_number, COUNT(*) AS transaction_count
FROM (
    SELECT destination_account AS acc FROM bank_transactions WHERE destination_account IS NOT NULL
    UNION ALL
    SELECT source_account      AS acc FROM bank_transactions WHERE source_account IS NOT NULL
) t
GROUP BY acc
ORDER BY transaction_count DESC
LIMIT 10;


-- ============================================================
-- REPORT 2: Failed transactions grouped by reason
-- Reads from failed_transaction (persisted failure records).
-- Backend: ReportService.getFailureSummary()
-- ============================================================
SELECT error_category AS reason, COUNT(*) AS count
FROM failed_transaction
GROUP BY error_category
ORDER BY count DESC;

-- Detail view (optional): every failed row with message
SELECT transaction_id, account_number, operation, amount,
       error_category, error_message, thread_name, created_at
FROM failed_transaction
ORDER BY created_at DESC
LIMIT 100;


-- ============================================================
-- REPORT 3: Daily transaction amount by transaction type
-- SUCCESS transactions only, grouped by day + type.
-- Backend: ReportService.getDailyAmounts(from, to)
-- ============================================================
SELECT DATE(created_at)        AS txn_date,
       transaction_type        AS txn_type,
       COUNT(*)                AS txn_count,
       SUM(amount)             AS total_amount
FROM bank_transactions
WHERE status = 'SUCCESS'
  AND DATE(created_at) BETWEEN '2026-01-01' AND '2026-12-31'  -- adjust range
GROUP BY DATE(created_at), transaction_type
ORDER BY txn_date DESC, txn_type;


-- ============================================================
-- REPORT 4: Accounts with more than N transactions
-- Parameterized threshold — change @min_count as needed.
-- Backend: ReportService.getAccountsAboveCount(threshold)
-- ============================================================
SET @min_count = 10;

SELECT acc AS account_number, COUNT(*) AS transaction_count
FROM (
    SELECT destination_account AS acc FROM bank_transactions WHERE destination_account IS NOT NULL
    UNION ALL
    SELECT source_account      AS acc FROM bank_transactions WHERE source_account IS NOT NULL
) t
GROUP BY acc
HAVING COUNT(*) > @min_count
ORDER BY transaction_count DESC;


-- ============================================================
-- REPORT 5: Complete transaction history for a customer
-- Joins customer's accounts -> all their transactions (both sides).
-- Backend: ReportService.getCustomerHistory(customerId, page, size, from, to)
-- ============================================================
SET @customer_id = 1;   -- change to target customer

SELECT t.transaction_id,
       t.transaction_type,
       t.status,
       t.amount,
       t.source_account,
       t.destination_account,
       t.failure_reason,
       t.created_at
FROM bank_transactions t
WHERE t.source_account IN (
        SELECT account_number FROM account WHERE customer_id = @customer_id
      )
   OR t.destination_account IN (
        SELECT account_number FROM account WHERE customer_id = @customer_id
      )
ORDER BY t.created_at DESC;


-- ============================================================
-- BONUS: Daily volume summary (all types, all statuses)
-- Useful for quick sanity checks on any date range.
-- ============================================================
SELECT DATE(created_at) AS txn_date,
       COUNT(*)          AS total_txns,
       SUM(status = 'SUCCESS')  AS success_count,
       SUM(status = 'FAILED')   AS failed_count,
       SUM(status = 'REJECTED') AS rejected_count,
       SUM(amount)       AS total_amount
FROM bank_transactions
WHERE DATE(created_at) = CURDATE()
GROUP BY DATE(created_at);
