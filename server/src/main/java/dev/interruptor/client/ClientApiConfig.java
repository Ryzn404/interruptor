package dev.interruptor.client;

import dev.interruptor.projects.EnvironmentRepository;
import dev.interruptor.security.ProblemResponses;
import jakarta.servlet.DispatcherType;
import java.time.Duration;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * Cadeia da API de cliente ({@code /api/client/**}), avaliada antes da cadeia admin: autenticada pela
 * chave de SDK, sem sessão e aberta a qualquer origem, porque o navegador do usuário final chama
 * direto e sem cookies. Liga também o agendador do heartbeat dos streams.
 */
@Configuration
@EnableScheduling
public class ClientApiConfig {

    @Bean
    @Order(1)
    SecurityFilterChain clientApi(HttpSecurity http, EnvironmentRepository environments, ProblemResponses problems)
            throws Exception {
        AuthenticationEntryPoint unauthorized = (request, response, e) -> {
            String key = request.getHeader(SdkKeyAuthenticationFilter.HEADER);
            String detail = key == null || key.isBlank()
                    ? "Envie a chave de SDK do ambiente no cabeçalho X-SDK-Key."
                    : "A chave enviada em X-SDK-Key não existe ou foi trocada. Copie a chave atual no painel.";
            problems.write(response, HttpStatus.UNAUTHORIZED, "Não autenticado", detail, request.getRequestURI());
        };
        http.securityMatcher("/api/client/**")
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .addFilterBefore(new SdkKeyAuthenticationFilter(environments), AnonymousAuthenticationFilter.class)
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        .anyRequest().hasRole("SDK"))
                .exceptionHandling(errors -> errors.authenticationEntryPoint(unauthorized));
        return http.build();
    }

    private static UrlBasedCorsConfigurationSource corsSource() {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(List.of(CorsConfiguration.ALL));
        cors.setAllowedMethods(List.of("GET", "POST"));
        cors.setAllowedHeaders(List.of(SdkKeyAuthenticationFilter.HEADER, HttpHeaders.IF_NONE_MATCH,
                HttpHeaders.CONTENT_TYPE, HttpHeaders.ACCEPT));
        cors.setExposedHeaders(List.of(HttpHeaders.ETAG));
        cors.setMaxAge(Duration.ofHours(1));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/client/**", cors);
        return source;
    }
}
