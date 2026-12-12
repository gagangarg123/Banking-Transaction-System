package com.banking.transaction.repository;

import com.banking.transaction.models.FailedTransaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;

public interface FailedTransactionRepository extends JpaRepository<FailedTransaction, Long> {

    Optional<FailedTransaction> findByTransactionId(String transactionId);

    // All failed rows newest-first — excludes test/perf transaction IDs
    @Query(nativeQuery = true, value =
        "SELECT * FROM failed_transaction " +
        "WHERE transaction_id NOT REGEXP '^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)' " +
        "ORDER BY created_at DESC")
    List<FailedTransaction> findAllRealOrderByCreatedAtDesc();

    // Group failed transactions by error_category — real data only (test IDs excluded)
    @Query(nativeQuery = true, value =
        "SELECT error_category, COUNT(*) FROM failed_transaction " +
        "WHERE transaction_id NOT REGEXP '^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)' " +
        "GROUP BY error_category")
    List<Object[]> countByCategory();
}
