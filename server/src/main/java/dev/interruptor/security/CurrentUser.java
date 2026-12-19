package dev.interruptor.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Nome de quem está fazendo a requisição, para a auditoria. */
public final class CurrentUser {

    public static final String SYSTEM = "sistema";

    private CurrentUser() {}

    public static String username() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null || !auth.isAuthenticated() || auth.getName() == null ? SYSTEM : auth.getName();
    }
}
