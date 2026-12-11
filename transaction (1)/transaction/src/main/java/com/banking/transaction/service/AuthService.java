package com.banking.transaction.service;

import com.banking.transaction.dto.LoginRequest;
import com.banking.transaction.dto.LoginResponse;
import com.banking.transaction.exception.ApiException;
import com.banking.transaction.models.Admin;
import com.banking.transaction.models.Customer;
import com.banking.transaction.repository.AdminRepository;
import com.banking.transaction.repository.CustomerRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
public class AuthService {
    private final CustomerRepository customerRepository;
    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(CustomerRepository customerRepository,
                       AdminRepository adminRepository,
                       PasswordEncoder passwordEncoder,
                       JwtService jwtService) {
        this.customerRepository = customerRepository;
        this.adminRepository = adminRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        String email = request.getEmail().trim().toLowerCase(Locale.ROOT);

        // Admin login — admins table + BCrypt (same flow as customers)
        Admin admin = adminRepository.findByEmail(email).orElse(null);
        if (admin != null) {
            if (!passwordEncoder.matches(request.getPassword(), admin.getPasswordHash())) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
            }
            return new LoginResponse(
                    jwtService.generateToken(admin.getEmail(), "ADMIN"),
                    admin.getEmail(), admin.getName(), "ADMIN");
        }

        Customer customer = customerRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED,
                        "Invalid email or password"));

        if (customer.getPassword() == null
                || !passwordEncoder.matches(request.getPassword(), customer.getPassword())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }

        // No role column yet — every customer logs in as CUSTOMER.
        // Admin role can be added later (separate users table or role column).
        String token = jwtService.generateToken(customer.getEmail(), "CUSTOMER");
        return new LoginResponse(token, customer.getEmail(), customer.getName(),
                "CUSTOMER", customer.getId());
    }
}
