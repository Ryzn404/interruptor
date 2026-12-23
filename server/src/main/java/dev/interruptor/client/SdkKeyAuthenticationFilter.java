package dev.interruptor.client;

import dev.interruptor.projects.EnvironmentRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.preauth.PreAuthenticatedAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Autentica a API de cliente pelo cabeçalho {@value #HEADER}. A chave é conferida no banco a cada
 * requisição, então uma chave girada deixa de valer na hora. Sem chave válida a requisição segue
 * anônima e a autorização responde 401.
 */
public class SdkKeyAuthenticationFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-SDK-Key";
    static final String INVALID_KEY = "A chave enviada em X-SDK-Key não existe ou foi trocada. Copie a chave atual no painel.";

    private final EnvironmentRepository environments;
    private final SecurityContextHolderStrategy contexts = SecurityContextHolder.getContextHolderStrategy();

    public SdkKeyAuthenticationFilter(EnvironmentRepository environments) {
        this.environments = environments;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String key = request.getHeader(HEADER);
        if (key != null && !key.isBlank()) {
            environments.findBySdkKey(key).ifPresent(environment -> {
                var principal = new SdkPrincipal(environment.getId(), environment.getProject().getKey(),
                        environment.getKey(), key);
                SecurityContext context = contexts.createEmptyContext();
                context.setAuthentication(new PreAuthenticatedAuthenticationToken(principal, null,
                        List.of(new SimpleGrantedAuthority("ROLE_SDK"))));
                contexts.setContext(context);
            });
        }
        chain.doFilter(request, response);
    }
}
