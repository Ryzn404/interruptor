package dev.interruptor.security;

import static org.assertj.core.api.Assertions.assertThat;

import dev.interruptor.support.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

class AuthApiTest extends ApiTestSupport {

    @Test
    void loginWithValidCredentialsReturnsATokenThatOpensMe() {
        assertThat(login(ADMIN_USER, ADMIN_PASSWORD)).hasStatus(HttpStatus.OK).bodyJson()
                .hasPathSatisfying("$.token", token -> assertThat(token).asString().isNotBlank())
                .hasPathSatisfying("$.expiresAt", at -> assertThat(at).asString().isNotBlank())
                .extractingPath("$.user.role").isEqualTo("ADMIN");

        assertThat(mvc.get().uri("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(adminToken())))
                .hasStatus(HttpStatus.OK).bodyJson()
                .extractingPath("$.username").isEqualTo(ADMIN_USER);
    }

    @Test
    void wrongPasswordReturns401AsProblemJson() {
        assertThat(login(ADMIN_USER, "senha-errada"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson().extractingPath("$.detail").isEqualTo("Usuário ou senha inválidos.");
    }

    /** O bcrypt ignora o que passa de 72 bytes: a senha certa com qualquer coisa no fim também entrava. */
    @Test
    void theRightPasswordWithExtraLettersReturns401() {
        String username = unique("longa");
        String password = "a".repeat(72);
        assertThat(mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\",\"role\":\"VIEWER\"}".formatted(username, password)))
                .hasStatus(HttpStatus.CREATED);

        assertThat(login(username, password)).hasStatus(HttpStatus.OK);
        assertThat(login(username, password + "b")).hasStatus(HttpStatus.UNAUTHORIZED)
                .bodyJson().extractingPath("$.detail").isEqualTo("Usuário ou senha inválidos.");
    }

    /** O PostgreSQL recusa o caractere nulo: sem esta checagem, qualquer um provocaria um erro 500. */
    @Test
    void aUsernameWithAControlCharacterDoesNotReachTheDatabase() {
        assertThat(login("ad\\u0000min", ADMIN_PASSWORD)).hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").isEqualTo("username: tem um caractere inválido");
    }

    @Test
    void requestsWithoutTokenReturn401AsProblemJson() {
        assertThat(mvc.get().uri("/api/auth/me"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }

    @Test
    void invalidTokenReturns401() {
        assertThat(mvc.get().uri("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer("nao.e.um.jwt")))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void viewerCanReadButCannotWrite() {
        String viewer = viewerToken();

        assertThat(mvc.get().uri("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(viewer)))
                .hasStatus(HttpStatus.OK).bodyJson().extractingPath("$.role").isEqualTo("VIEWER");
        assertThat(mvc.post().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, bearer(viewer))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"key\":\"x\",\"name\":\"X\"}"))
                .hasStatus(HttpStatus.FORBIDDEN)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }

    @Test
    void viewerCannotListUsers() {
        assertThat(mvc.get().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(viewerToken())))
                .hasStatus(HttpStatus.FORBIDDEN);
    }

    @Test
    void adminCreatesUsersAndDuplicatesAreRejected() {
        String admin = adminToken();
        String username = unique("ana");
        String json = "{\"username\":\"%s\",\"password\":\"senha-forte-1\",\"role\":\"VIEWER\"}".formatted(username);

        assertThat(mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .hasStatus(HttpStatus.CREATED).bodyJson()
                .extractingPath("$.username").isEqualTo(username);
        assertThat(mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .hasStatus(HttpStatus.CONFLICT);
        assertThat(mvc.get().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.OK).bodyJson()
                .extractingPath("$[*].username").asArray().contains(ADMIN_USER, username);
    }

    @Test
    void shortPasswordIsRejectedWithA400() {
        assertThat(mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"curta\",\"password\":\"123\",\"role\":\"VIEWER\"}"))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }

    @Test
    void healthEndpointIsPublic() {
        assertThat(mvc.get().uri("/actuator/health")).hasStatus(HttpStatus.OK);
    }
}
