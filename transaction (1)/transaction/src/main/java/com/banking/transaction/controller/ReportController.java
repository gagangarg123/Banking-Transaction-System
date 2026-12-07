package com.banking.transaction.controller;

import com.banking.transaction.dto.TopAccountReportDTO;
import com.banking.transaction.service.ReportService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    // GET /api/reports/top-accounts
    @GetMapping("/top-accounts")
    public List<TopAccountReportDTO> topAccounts() {
        return reportService.getTopAccounts();
    }

    // GET /api/reports/accounts-above-transaction-count?threshold=3
    @GetMapping("/accounts-above-transaction-count")
    public List<Map<String, Object>> accountsAboveCount(@RequestParam long threshold) {
        return reportService.getAccountsAboveCount(threshold);
    }

    // GET /api/reports/failure-summary — failed txns grouped by error_category
    @GetMapping("/failure-summary")
    public List<Map<String, Object>> failureSummary() {
        return reportService.getFailureSummary();
    }

    // GET /api/reports/failed-transactions — same data, name the frontend expects
    @GetMapping("/failed-transactions")
    public List<Map<String, Object>> failedTransactions() {
        return reportService.getFailureSummary();
    }

    // GET /api/reports/failed-transaction-rows — raw failed_transaction rows (admin page)
    @GetMapping("/failed-transaction-rows")
    public List<com.banking.transaction.models.FailedTransaction> failedTransactionRows() {
        return reportService.getFailedTransactionRows();
    }

    // GET /api/reports/daily-transaction-amounts?from=YYYY-MM-DD&to=YYYY-MM-DD
    @GetMapping("/daily-transaction-amounts")
    public List<Map<String, Object>> dailyAmounts(@RequestParam String from,
                                                  @RequestParam String to) {
        return reportService.getDailyAmounts(java.time.LocalDate.parse(from),
                                             java.time.LocalDate.parse(to));
    }

    // GET /api/reports/customer/{customerId}/transactions?page=0&size=10&from=&to=
    @GetMapping("/customer/{customerId}/transactions")
    public List<Map<String, Object>> customerHistory(@PathVariable Long customerId,
            @RequestParam(defaultValue = "0") int page, //pagination used for transactions 
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String from, 
            @RequestParam(required = false) String to) {
        return reportService.getCustomerHistory(customerId, page, size,
                from == null ? null : java.time.LocalDate.parse(from), //parse string to localdate
                to == null ? null : java.time.LocalDate.parse(to));
    }
}
