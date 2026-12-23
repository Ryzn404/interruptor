package dev.interruptor.users;

import static org.assertj.core.api.Assertions.assertThat;

import dev.interruptor.support.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

class UserApiTest extends ApiTestSupport {

    /** O bcrypt só usa 72 bytes, e letra com acento ocupa 2. */
    @Test
    void aPasswordOver72BytesGives400() {
        assertThat(create("ç".repeat(37), "\"VIEWER\"")).hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").asString().contains("72 bytes");
        assertThat(create("ç".repeat(36), "\"VIEWER\"")).hasStatus(HttpStatus.CREATED);
    }

    /** Número no lugar do papel escolhia pela posição: 0 criava um ADMIN. */
    @Test
    void aNumericRoleGives400() {
        assertThat(create("senha-boa-1", "0")).hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").asString().contains("role");
    }

    private MvcTestResult create(String password, String role) {
        return mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"%s\",\"password\":\"%s\",\"role\":%s}".formatted(unique("u"), password, role))
                .exchange();
    }
}
