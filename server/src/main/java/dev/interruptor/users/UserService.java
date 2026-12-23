package dev.interruptor.users;

import dev.interruptor.audit.AuditAction;
import dev.interruptor.audit.AuditService;
import dev.interruptor.common.BadRequestException;
import dev.interruptor.common.ConflictException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService implements UserDetailsService {

    /** O bcrypt só usa os primeiros 72 bytes; letra com acento ocupa 2 e emoji, 4. */
    private static final int MAX_PASSWORD_BYTES = 72;

    record UserSnapshot(String username, Role role) {}

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AuditService audit;

    public UserService(AppUserRepository users, PasswordEncoder passwordEncoder, AuditService audit) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.audit = audit;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) {
        AppUser user = users.findByUsername(username)
                .orElseThrow(() -> new UsernameNotFoundException("Usuário não encontrado"));
        return User.withUsername(user.getUsername())
                .password(user.getPasswordHash())
                .roles(user.getRole().name())
                .build();
    }

    @Transactional
    public AppUser create(String username, String rawPassword, Role role) {
        if (users.existsByUsername(username)) {
            throw new ConflictException("Já existe um usuário com o nome " + username + ".");
        }
        if (rawPassword.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw new BadRequestException("password: passa de 72 bytes (letra com acento conta 2 e emoji, 4). Use uma senha menor.");
        }
        AppUser user = users.save(new AppUser(username, passwordEncoder.encode(rawPassword), role));
        audit.record(null, null, null, AuditAction.USER_CREATED, null, new UserSnapshot(username, role));
        return user;
    }

    @Transactional(readOnly = true)
    public List<AppUser> list() {
        return users.findAllByOrderByUsernameAsc();
    }

    @Transactional(readOnly = true)
    public boolean exists(String username) {
        return users.existsByUsername(username);
    }
}
