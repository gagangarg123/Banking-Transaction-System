package com.banking.transaction.repository;

import com.banking.transaction.models.FailedTransaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;

public interface FailedTransactionRepository extends JpaRepository<FailedTransaction, Long> {

    Optional<FailedTransaction> findByTransactionId(String transactionId);

    List<FailedTransaction> findAllByOrderByCreatedAtDesc();

    // Group failed transactions by error_category for the failure-summary report
    @Query("SELECT f.errorCategory, COUNT(f) FROM FailedTransaction f GROUP BY f.errorCategory")
    List<Object[]> countByCategory();
}
