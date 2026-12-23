package dev.interruptor.client;

import static org.assertj.core.api.Assertions.assertThat;

import dev.interruptor.InterruptorServerApplication;
import dev.interruptor.projects.EnvironmentRepository;
import dev.interruptor.projects.Project;
import dev.interruptor.projects.ProjectService;
import dev.interruptor.support.ApiTestSupport;
import jakarta.servlet.Filter;
import jakarta.servlet.http.HttpServletRequest;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** O que acontece com os streams quando a chave ou o servidor somem no meio do caminho. */
class StreamLifecycleTest extends ApiTestSupport {

    private static final String ROTATE = "X-Test-Rotate";
    private static final String DELETE = "X-Test-Delete";

    @Autowired
    private StreamRegistry streams;

    @Autowired
    private EnvironmentRepository environments;

    /** Troca a chave ou apaga o ambiente depois que a requisição já foi autenticada. */
    @TestConfiguration
    static class ChangeAfterAuthentication {
        @Bean
        FilterRegistrationBean<Filter> changeAfterAuthentication(ProjectService projects) {
            Filter filter = (request, response, chain) -> {
                HttpServletRequest http = (HttpServletRequest) request;
                SecurityContext sdk = SecurityContextHolder.getContext();
                SecurityContextHolder.clearContext();
                if (http.getHeader(ROTATE) != null) projects.rotateSdkKey(http.getHeader(ROTATE), "production");
                if (http.getHeader(DELETE) != null) projects.deleteEnvironment(http.getHeader(DELETE), "production");
                SecurityContextHolder.setContext(sdk);
                chain.doFilter(request, response);
            };
            FilterRegistrationBean<Filter> bean = new FilterRegistrationBean<>(filter);
            bean.setOrder(Ordered.LOWEST_PRECEDENCE);
            return bean;
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {ROTATE, DELETE})
    void aKeyRevokedWhileTheStreamOpensGives401(String change) {
        String admin = adminToken();
        String project = createProject(admin);
        String key = sdkKey(admin, project, "production");
        long environmentId = environments.findBySdkKey(key).orElseThrow().getId();

        MvcTestResult stream = mvc.get().uri("/api/client/stream").header("X-SDK-Key", key).header(change, project)
                .accept(MediaType.TEXT_EVENT_STREAM).asyncExchange();

        assertThat(stream).hasStatus(HttpStatus.UNAUTHORIZED).bodyJson().extractingPath("$.detail").asString().contains("X-SDK-Key");
        assertThat(streams.openConnections(environmentId)).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {ROTATE, DELETE})
    void aKeyRevokedWhileTheRulesetIsReadGives401(String change) {
        String admin = adminToken();
        String project = createProject(admin);
        String key = sdkKey(admin, project, "production");

        assertThat(mvc.get().uri("/api/client/ruleset").header("X-SDK-Key", key).header(change, project))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void shuttingDownDoesNotWaitForOpenStreams() throws Exception {
        ConfigurableApplicationContext app = new SpringApplicationBuilder(InterruptorServerApplication.class).profiles("test")
                .run("--server.port=0", "--spring.datasource.url=jdbc:h2:mem:desligamento;DB_CLOSE_DELAY=-1");
        ProjectService projects = app.getBean(ProjectService.class);
        Project project = projects.create("loja", "Loja");
        String key = projects.environments(project).getFirst().getSdkKey();
        String url = "http://localhost:" + app.getEnvironment().getProperty("local.server.port") + "/api/client/stream";
        try (HttpClient http = HttpClient.newHttpClient()) {
            HttpResponse<InputStream> stream = http.send(HttpRequest.newBuilder(URI.create(url)).header("X-SDK-Key", key).build(),
                    HttpResponse.BodyHandlers.ofInputStream());
            assertThat(stream.body().read()).isPositive();

            Instant start = Instant.now();
            app.close();

            assertThat(Duration.between(start, Instant.now())).isLessThan(Duration.ofSeconds(5));
            stream.body().readAllBytes();
        }
    }
}
