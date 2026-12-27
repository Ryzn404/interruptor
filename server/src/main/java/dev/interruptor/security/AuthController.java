package dev.interruptor.security;

import dev.interruptor.users.UserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
class AuthController {

    record LoginRequest(
            @NotBlank(message = "é obrigatório")
            @Size(max = 64, message = "deve ter até 64 caracteres")
            @Pattern(regexp = "\\P{Cntrl}*", message = "tem um caractere inválido") String username,
            @NotBlank(message = "é obrigatória") String password,
            String deviceToken) {}

    record Me(String username, String role) {}

    /** {@code deviceToken}: mandado de volta no próximo login, mostra que este navegador já entrou na conta. */
    record LoginResponse(String token, Instant expiresAt, Me user, String deviceToken) {}

    private final AuthenticationManager authenticationManager;
    private final TokenService tokens;
    private final LoginClients clients;
    private final LoginLimit limit;

    AuthController(AuthenticationManager authenticationManager, TokenService tokens, LoginClients clients, LoginLimit limit) {
        this.authenticationManager = authenticationManager;
        this.tokens = tokens;
        this.clients = clients;
        this.limit = limit;
    }

    @PostMapping("/login")
    LoginResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        LoginLimit.Client client = clients.of(http, request.username(), request.deviceToken());
        Authentication auth = limit.attempt(request.username(), client, () -> {
            // Sem isto, a senha certa seguida de qualquer coisa também entraria.
            if (UserService.tooLongForBcrypt(request.password())) throw new BadCredentialsException("Senha longa demais");
            return authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(request.username(), request.password()));
        });
        String role = auth.getAuthorities().iterator().next().getAuthority().replaceFirst("^ROLE_", "");
        TokenService.IssuedToken issued = tokens.issue(auth.getName(), role);
        return new LoginResponse(
                issued.token(), issued.expiresAt(), new Me(auth.getName(), role), tokens.issueDevice(auth.getName()));
    }

    @GetMapping("/me")
    Me me(@AuthenticationPrincipal Jwt jwt) {
        List<String> roles = jwt.getClaimAsStringList("roles");
        return new Me(jwt.getSubject(), roles == null || roles.isEmpty() ? "" : roles.getFirst());
    }
}
