package dev.interruptor.security;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.List;
import org.springframework.security.authentication.AuthenticationManager;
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
            @NotBlank(message = "é obrigatório") String username,
            @NotBlank(message = "é obrigatória") String password) {}

    record Me(String username, String role) {}

    record LoginResponse(String token, Instant expiresAt, Me user) {}

    private final AuthenticationManager authenticationManager;
    private final TokenService tokens;

    AuthController(AuthenticationManager authenticationManager, TokenService tokens) {
        this.authenticationManager = authenticationManager;
        this.tokens = tokens;
    }

    @PostMapping("/login")
    LoginResponse login(@Valid @RequestBody LoginRequest request) {
        Authentication auth = authenticationManager.authenticate(
                UsernamePasswordAuthenticationToken.unauthenticated(request.username(), request.password()));
        String role = auth.getAuthorities().iterator().next().getAuthority().replaceFirst("^ROLE_", "");
        TokenService.IssuedToken issued = tokens.issue(auth.getName(), role);
        return new LoginResponse(issued.token(), issued.expiresAt(), new Me(auth.getName(), role));
    }

    @GetMapping("/me")
    Me me(@AuthenticationPrincipal Jwt jwt) {
        List<String> roles = jwt.getClaimAsStringList("roles");
        return new Me(jwt.getSubject(), roles == null || roles.isEmpty() ? "" : roles.getFirst());
    }
}
