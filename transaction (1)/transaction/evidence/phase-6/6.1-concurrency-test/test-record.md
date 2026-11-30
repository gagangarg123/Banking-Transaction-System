# 6.1 — Concurrency Tests

## MultiThreadedTransactionCorrectnessTest — 1/1 pass

**Scenario:** ₹10,000 balance account pe 2 concurrent withdrawals — ₹6,000 aur ₹7,000 (combined ₹13,000 > ₹10,000).

**Result:**
```
Initial balance : 10000
Withdrawal 1    : 6000  → FAILED (Insufficient balance)
Withdrawal 2    : 7000  → SUCCESS (newBalance=3000)
Success: 1, Failed: 1, Final balance: 3000.0000
```

**Proof:** `FOR UPDATE` pessimistic row lock ne dono withdrawals ko serialize kiya — sirf ek succeed hua, balance kabhi negative nahi hua, koi lost update nahi.

**Environment:** Java 21, Spring Boot, MySQL 8, ExecutorService (2 threads), JUnit 5.
