package dev.interruptor.users;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Gestão de usuários do painel. Só ADMIN (regra em SecurityConfig). */
@RestController
@RequestMapping("/api/admin/users")
class UserController {

    record CreateUserRequest(
            @NotNull(message = "é obrigatório")
            @Pattern(regexp = "[a-z0-9][a-z0-9._-]{2,63}", message = "use de 3 a 64 letras minúsculas, números, ponto, hífen ou sublinhado")
            String username,
            @NotNull(message = "é obrigatória") @Size(min = 8, max = 72, message = "deve ter de 8 a 72 caracteres")
            String password,
            @NotNull(message = "é obrigatório") Role role) {}

    record UserResponse(String username, Role role, Instant createdAt) {
        static UserResponse of(AppUser user) {
            return new UserResponse(user.getUsername(), user.getRole(), user.getCreatedAt());
        }
    }

    private final UserService users;

    UserController(UserService users) {
        this.users = users;
    }

    @GetMapping
    List<UserResponse> list() {
        return users.list().stream().map(UserResponse::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    UserResponse create(@Valid @RequestBody CreateUserRequest request) {
        return UserResponse.of(users.create(request.username(), request.password(), request.role()));
    }
}
