package com.banking.transaction.repository;

import com.banking.transaction.models.Transaction;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import java.util.Optional;

public interface TransactionRepository extends JpaRepository<Transaction, Long> {

    boolean existsByTransactionId(String transactionId);

    Optional<Transaction> findByTransactionId(String transactionId);

    // Pessimistic lock on the transaction row — prevents double-reversal races
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM Transaction t WHERE t.transactionId = :transactionId")
    Optional<Transaction> findByTransactionIdWithLock(@Param("transactionId") String transactionId);

    List<Transaction> findBySourceAccountOrDestinationAccountOrderByCreatedAtDesc(
            String sourceAccount, String destinationAccount);

    // to check that withdrawlimit not excceds or not
    @Query("SELECT COALESCE(SUM(t.amount), 0) FROM Transaction t " +
           "WHERE t.sourceAccount = :accountNumber AND t.status = :status " +
           "AND t.type IN :types AND t.createdAt >= :startOfDay")
    BigDecimal sumDailyOutflow(
            @Param("accountNumber") String accountNumber,
            @Param("status") Transaction.TransactionStatus status,
            @Param("types") List<Transaction.TransactionType> types,
            @Param("startOfDay") java.time.LocalDateTime startOfDay);

    // Top accounts by transaction volume — counts a txn for BOTH source and destination
    // Excludes test/perf transaction IDs so reports show real data only
    @Query(nativeQuery = true, value =
        "SELECT acc, COUNT(*) AS cnt FROM (" +
        "  SELECT destination_account AS acc FROM bank_transactions WHERE destination_account IS NOT NULL " +
        "  AND transaction_id NOT REGEXP '^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)' " +
        "  UNION ALL " +
        "  SELECT source_account AS acc FROM bank_transactions WHERE source_account IS NOT NULL " +
        "  AND transaction_id NOT REGEXP '^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)'" +
        ") t GROUP BY acc ORDER BY cnt DESC LIMIT 10")
    List<Object[]> topAccountsByVolume();

    // Accounts having more than :threshold transactions (counted across source+dest)
    @Query(nativeQuery = true, value =
        "SELECT acc, COUNT(*) AS cnt FROM (" +
        "  SELECT destination_account AS acc FROM bank_transactions WHERE destination_account IS NOT NULL " +
        "  AND transaction_id NOT REGEXP '^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)' " +
        "  UNION ALL " +
        "  SELECT source_account AS acc FROM bank_transactions WHERE source_account IS NOT NULL " +
        "  AND transaction_id NOT REGEXP '^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)'" +
        ") t GROUP BY acc HAVING cnt > :threshold ORDER BY cnt DESC")
    List<Object[]> accountsAboveTransactionCount(@Param("threshold") long threshold);

    // Daily totals per transaction type for completed transactions in [from, toEnd)
    @Query(nativeQuery = true, value =
        "SELECT DATE(created_at) AS d, transaction_type AS tp, SUM(amount) AS total " +
        "FROM bank_transactions WHERE status = 'SUCCESS' " +
        "AND created_at >= :from AND created_at < :toEnd " +
        "GROUP BY d, tp ORDER BY d")
    List<Object[]> dailyAmounts(@Param("from") java.time.LocalDateTime from,
                                @Param("toEnd") java.time.LocalDateTime toEnd);

    // All transactions touching any of the customer's accounts, newest first, paged
    @Query("SELECT t FROM Transaction t WHERE (t.sourceAccount IN :accs OR t.destinationAccount IN :accs) " +
           "AND (:from IS NULL OR t.createdAt >= :from) AND (:toEnd IS NULL OR t.createdAt < :toEnd) " +
           "ORDER BY t.createdAt DESC")
    Page<Transaction> findCustomerHistory(@Param("accs") List<String> accs,
            @Param("from") java.time.LocalDateTime from,
            @Param("toEnd") java.time.LocalDateTime toEnd,
            Pageable pageable);
}
