package com.banking.transaction.service;

import com.banking.transaction.dto.TopAccountReportDTO;
import com.banking.transaction.models.Transaction;
import com.banking.transaction.repository.AccountRepository;
import com.banking.transaction.repository.FailedTransactionRepository;
import com.banking.transaction.repository.TransactionRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
public class ReportService {

    private final TransactionRepository transactionRepository;
    private final FailedTransactionRepository failedTransactionRepository;
    private final AccountRepository accountRepository;

    public ReportService(TransactionRepository transactionRepository,
                         FailedTransactionRepository failedTransactionRepository,
                         AccountRepository accountRepository) {
        this.transactionRepository = transactionRepository;
        this.failedTransactionRepository = failedTransactionRepository;
        this.accountRepository = accountRepository;
    }

    @Transactional(readOnly = true)
    public List<TopAccountReportDTO> getTopAccounts() {
        return transactionRepository.topAccountsByVolume().stream()
                .map(r -> new TopAccountReportDTO((String) r[0], (Long) r[1]))
                .toList();
    }

    // Accounts having more than :threshold transactions
    @Transactional(readOnly = true)
    public List<Map<String, Object>> getAccountsAboveCount(long threshold) {
        return transactionRepository.accountsAboveTransactionCount(threshold).stream()
                .map(r -> Map.<String, Object>of(
                        "accountNumber", r[0], //account number
                        "transactionCount", ((Number) r[1]).longValue())) //transaction count
                .toList();
    }

    // Failed transactions grouped by error_category (from failed_transaction table)
    @Transactional(readOnly = true)
    public List<Map<String, Object>> getFailureSummary() {
        return failedTransactionRepository.countByCategory().stream()
                .map(r -> Map.<String, Object>of("reason", r[0], "count", r[1]))
                .toList();
    }

    // All failed_transaction rows, newest first — for the admin failed-transactions page
    @Transactional(readOnly = true)
    public List<com.banking.transaction.models.FailedTransaction> getFailedTransactionRows() {
        return failedTransactionRepository.findAllRealOrderByCreatedAtDesc();
    }

    // Daily totals per transaction type, completed txns only, [from, to] inclusive
    @Transactional(readOnly = true)
    public List<Map<String, Object>> getDailyAmounts(LocalDate from, LocalDate to) {
        LocalDateTime f = from.atStartOfDay();
        LocalDateTime tEnd = to.plusDays(1).atStartOfDay();
        return transactionRepository.dailyAmounts(f, tEnd).stream()
                .map(r -> Map.<String, Object>of(
                        "date", r[0].toString(),
                        "type", r[1].toString(),
                        "totalAmount", r[2]))
                .toList();
    }

    // Paged transaction history across all of a customer's accounts
    @Transactional(readOnly = true) //used for transaction operations 
    public List<Map<String, Object>> getCustomerHistory(Long customerId, int page, int size,
                                                         LocalDate from, LocalDate to) {
        List<String> accs = accountRepository.findByCustomerId(customerId).stream() //find all accounts from customerId
                .map(a -> a.getAccountNumber()).toList(); //only extract account numbers
        if (accs.isEmpty()) return List.of(); 

        LocalDateTime f = from == null ? null : from.atStartOfDay(); //localdate to localdatetime
        LocalDateTime tEnd = to == null ? null : to.plusDays(1).atStartOfDay();

        return transactionRepository.findCustomerHistory(accs, f, tEnd,
                        PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt")))
                .getContent().stream()
                .map(t -> Map.<String, Object>of( 
                        "transactionId", t.getTransactionId(),
                        "type", t.getType().name(),
                        "amount", t.getAmount(),
                        "status", t.getStatus().name(),
                        "timestamp", t.getCreatedAt()))
                .toList(); //map transaction data to a list of maps 
    }
}
