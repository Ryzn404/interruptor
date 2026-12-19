package dev.interruptor.support;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.io.UnsupportedEncodingException;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** Base dos testes de API: contexto completo, H2 em memória e login real por JWT. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class ApiTestSupport {

    public static final String ADMIN_USER = "admin";
    public static final String ADMIN_PASSWORD = "admin-test-123";

    @Autowired
    protected MockMvcTester mvc;

    protected static String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }

    protected MvcTestResult login(String username, String password) {
        return mvc.post().uri("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password))
                .exchange();
    }

    protected String tokenFor(String username, String password) {
        MvcTestResult result = login(username, password);
        assertThat(result).hasStatus(HttpStatus.OK);
        return JsonPath.read(body(result), "$.token");
    }

    protected String adminToken() {
        return tokenFor(ADMIN_USER, ADMIN_PASSWORD);
    }

    /** Cria um VIEWER novo e devolve o token dele. */
    protected String viewerToken() {
        String username = unique("leitor");
        MvcTestResult created = mvc.post().uri("/api/admin/users")
                .header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"%s\",\"password\":\"senha-leitor-1\",\"role\":\"VIEWER\"}".formatted(username))
                .exchange();
        assertThat(created).hasStatus(HttpStatus.CREATED);
        return tokenFor(username, "senha-leitor-1");
    }

    protected static String bearer(String token) {
        return "Bearer " + token;
    }

    protected static String body(MvcTestResult result) {
        try {
            return result.getResponse().getContentAsString();
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }
}
