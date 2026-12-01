package com.banking.transaction.exception;

import org.springframework.http.HttpStatus;

public class DuplicateTransactionException extends ApiException {
    public DuplicateTransactionException(String transactionId) {
        super(HttpStatus.CONFLICT, "Duplicate transactionId: " + transactionId);
    }
}
