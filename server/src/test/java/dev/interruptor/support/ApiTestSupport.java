package dev.interruptor.support;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.io.UnsupportedEncodingException;
import java.util.List;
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

    // ---- atalhos da API admin ----

    protected String createProject(String token) {
        String key = unique("proj");
        assertThat(mvc.post().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"key\":\"%s\",\"name\":\"Projeto %s\"}".formatted(key, key)))
                .hasStatus(HttpStatus.CREATED);
        return key;
    }

    protected MvcTestResult createFlag(String token, String project, String flagKey) {
        return mvc.post().uri("/api/admin/projects/{p}/flags", project).header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"%s\",\"name\":\"Flag %s\",\"description\":\"Criada no teste\"}".formatted(flagKey, flagKey))
                .exchange();
    }

    protected MvcTestResult patchConfig(String token, String project, String flag, String env, String json) {
        return mvc.patch().uri("/api/admin/projects/{p}/flags/{f}/environments/{e}", project, flag, env)
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON).content(json)
                .exchange();
    }

    protected MvcTestResult get(String token, String uri, Object... vars) {
        return mvc.get().uri(uri, vars).header(HttpHeaders.AUTHORIZATION, bearer(token)).exchange();
    }

    protected long version(String token, String project, String env) {
        List<Integer> versions = JsonPath.read(body(get(token, "/api/admin/projects/{p}/environments", project)),
                "$[?(@.key == '" + env + "')].version");
        return versions.getFirst();
    }

    protected String sdkKey(String token, String project, String env) {
        List<String> keys = JsonPath.read(body(get(token, "/api/admin/projects/{p}/environments", project)),
                "$[?(@.key == '" + env + "')].sdkKey");
        return keys.getFirst();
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
