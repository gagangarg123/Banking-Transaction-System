package com.banking.transaction.config;

import com.banking.transaction.models.Admin;
import com.banking.transaction.repository.AdminRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

// Seeds the default admin on startup if the admins table is empty.
// Password is BCrypt-hashed — never stored in plain text.
@Component
public class AdminSeeder implements CommandLineRunner {

    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;

    public AdminSeeder(AdminRepository adminRepository, PasswordEncoder passwordEncoder) {
        this.adminRepository = adminRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        if (adminRepository.count() > 0) return;   // already seeded

        Admin admin = new Admin(
                "System Admin",
                "admin@bankingsystem.com",
                passwordEncoder.encode("admin123"));
        adminRepository.save(admin);
        System.out.println("[AdminSeeder] Default admin created: admin@bankingsystem.com");
    }
}
