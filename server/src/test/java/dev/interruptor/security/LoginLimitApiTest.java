package dev.interruptor.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import dev.interruptor.support.ApiTestSupport;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester.MockMvcRequestBuilder;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

class LoginLimitApiTest extends ApiTestSupport {

    private static final String PASSWORD = "senha-certa-1";
    private static final String PROXY_SECRET = "segredo-do-painel-nos-testes";
    private static final UnaryOperator<MockMvcRequestBuilder> DIRECT = request -> request;

    @Test
    void afterFiveWrongPasswordsTheAnswerIs429WithTheTimeToWait() {
        String address = newAddress();
        String existing = createUser();

        for (String username : new String[] {existing, unique("ninguem")}) {
            for (int i = 0; i < 5; i++) {
                assertThat(login(address, username, "errada", DIRECT)).hasStatus(HttpStatus.UNAUTHORIZED);
            }
            // A resposta é a mesma com a senha certa e com um usuário que não existe.
            MvcTestResult refused = login(address, username, PASSWORD, DIRECT);
            assertThat(refused).hasStatus(HttpStatus.TOO_MANY_REQUESTS).hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                    .bodyJson().extractingPath("$.detail")
                    .isEqualTo("Muitas tentativas com a senha errada. Tente de novo em 15 minutos.");
            assertThat(Integer.parseInt(refused.getResponse().getHeader(HttpHeaders.RETRY_AFTER))).isBetween(840, 900);
        }
        assertThat(login(newAddress(), existing, PASSWORD, DIRECT)).hasStatus(HttpStatus.OK);
    }

    @Test
    void aHeaderThatAnyoneCanWriteDoesNotChangeTheAddress() {
        String address = newAddress();
        String username = createUser();
        for (int i = 0; i < 5; i++) {
            String invented = newAddress();
            assertThat(login(address, username, "errada", request -> request
                    .header("X-Forwarded-For", invented)
                    .header("X-Interruptor-Client-Address", invented)
                    .header("X-Interruptor-Proxy-Secret", "chute"))).hasStatus(HttpStatus.UNAUTHORIZED);
        }
        assertThat(login(address, username, PASSWORD, request -> request.header("X-Interruptor-Client-Address", newAddress())))
                .hasStatus(HttpStatus.TOO_MANY_REQUESTS);
    }

    @Test
    void theDashboardAndTheApiCountTheSamePerson() {
        String dashboard = newAddress();
        String person = newAddress();
        String username = createUser();
        for (int i = 0; i < 5; i++) {
            assertThat(login(dashboard, username, "errada", onBehalfOf(person))).hasStatus(HttpStatus.UNAUTHORIZED);
        }

        assertThat(login(dashboard, username, PASSWORD, onBehalfOf(person))).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(login(person, username, PASSWORD, DIRECT)).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(login(dashboard, username, PASSWORD, onBehalfOf(newAddress()))).hasStatus(HttpStatus.OK);
    }

    @Test
    void aBrowserThatAlreadyEnteredIsNotLockedOutByOthers() {
        String address = newAddress();
        String owner = createUser();
        String neighbour = createUser();
        String ownersBrowser = deviceToken(login(address, owner, PASSWORD, DIRECT));
        String neighboursBrowser = deviceToken(login(address, neighbour, PASSWORD, DIRECT));
        for (int i = 0; i < 5; i++) login(address, owner, "errada", DIRECT);

        assertThat(login(address, owner, PASSWORD, DIRECT)).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(loginFromBrowser(address, owner, neighboursBrowser)).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(loginFromBrowser(address, owner, "nao.e.um.jwt")).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(loginFromBrowser(address, owner, ownersBrowser)).hasStatus(HttpStatus.OK);
    }

    @Test
    void theTokenThatRemembersTheBrowserDoesNotOpenTheApi() {
        String browser = deviceToken(login(newAddress(), createUser(), PASSWORD, DIRECT));

        assertThat(get(browser, "/api/auth/me")).hasStatus(HttpStatus.UNAUTHORIZED);
        assertThat(get(browser, "/api/admin/projects")).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void aUsernameLongerThanAnyRealOneIsRefusedWithoutTakingMemory() {
        assertThat(login(newAddress(), "a".repeat(65), PASSWORD, DIRECT)).hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").isEqualTo("username: deve ter até 64 caracteres");
    }

    private String createUser() {
        String username = unique("dono");
        assertThat(mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\",\"role\":\"VIEWER\"}".formatted(username, PASSWORD)))
                .hasStatus(HttpStatus.CREATED);
        return username;
    }

    private MvcTestResult login(String address, String username, String password, UnaryOperator<MockMvcRequestBuilder> extra) {
        return extra.apply(mvc.post().uri("/api/auth/login").remoteAddress(address).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .exchange();
    }

    private MvcTestResult loginFromBrowser(String address, String username, String deviceToken) {
        return mvc.post().uri("/api/auth/login").remoteAddress(address).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"%s\",\"password\":\"%s\",\"deviceToken\":\"%s\"}".formatted(username, PASSWORD, deviceToken))
                .exchange();
    }

    private static UnaryOperator<MockMvcRequestBuilder> onBehalfOf(String person) {
        return request -> request.header("X-Interruptor-Client-Address", person).header("X-Interruptor-Proxy-Secret", PROXY_SECRET);
    }

    private static String deviceToken(MvcTestResult entered) {
        assertThat(entered).hasStatus(HttpStatus.OK);
        return JsonPath.read(body(entered), "$.deviceToken");
    }

    /** Cada teste usa redes só dele: a contagem é uma só para a suíte inteira. */
    private static String newAddress() {
        long random = UUID.randomUUID().getLeastSignificantBits();
        return "2001:db8:%x:%x::1".formatted((random >>> 16) & 0xffff, random & 0xffff);
    }
}
