package com.banking.transaction.dto;

public class TopAccountReportDTO {

    private String accountNumber;
    private long transactionCount;

    public TopAccountReportDTO() {
    }

    public TopAccountReportDTO(String accountNumber, long transactionCount) {
        this.accountNumber = accountNumber;
        this.transactionCount = transactionCount;
    }

    public String getAccountNumber() { return accountNumber; }
    public void setAccountNumber(String accountNumber) { this.accountNumber = accountNumber; }
    public long getTransactionCount() { return transactionCount; }
    public void setTransactionCount(long transactionCount) { this.transactionCount = transactionCount; }
}
