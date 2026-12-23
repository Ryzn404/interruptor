package dev.interruptor.common;

import static org.assertj.core.api.Assertions.assertThat;

import dev.interruptor.support.ApiTestSupport;
import jakarta.servlet.RequestDispatcher;
import java.util.Collections;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.InternalAuthenticationServiceException;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Pedido errado nunca vira 500, e todo erro sai em problem+json com texto em português. */
class ApiErrorsTest extends ApiTestSupport {

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            {"rolloutPercentage":30.5}    | rolloutPercentage
            {"rolloutPercentage":"30"}    | rolloutPercentage
            {"rolloutPercentage":true}    | rolloutPercentage
            {"enabled":1}                 | enabled
            {"enabled":"true"}            | enabled
            {"ligada":true}               | Campo desconhecido: ligada
            {"rules":[{"attribute":"a","operator":"equals","values":["x"],"nao":true}]} | Campo desconhecido: rules[0].nao
            {"rules":"BR"}                | rules
            {"enabled":                   | JSON
            """)
    void patchWithAWrongFieldSaysWhichOneAndChangesNothing(String json, String expected) {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "promo");
        long before = version(admin, project, "production");

        assertProblem(patchConfig(admin, project, "promo", "production", json), HttpStatus.BAD_REQUEST, expected);
        assertThat(version(admin, project, "production")).isEqualTo(before);
    }

    @Test
    void rulesThatDoNotFitGive400() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "promo");

        assertProblem(patchConfig(admin, project, "promo", "production", rules(1, 1, 256)), HttpStatus.BAD_REQUEST,
                "Regra 1: cada valor pode ter até 255 caracteres");
        assertProblem(patchConfig(admin, project, "promo", "production", rules(20, 100, 40)), HttpStatus.BAD_REQUEST,
                "60.000 caracteres");
        assertThat(patchConfig(admin, project, "promo", "production", rules(20, 100, 20))).hasStatus(HttpStatus.OK);
        assertThat(patchConfig(admin, project, "promo", "production", "{\"rules\":[]}")).hasStatus(HttpStatus.OK);
    }

    @Test
    void aHugeKeyGives400() {
        String key = "a" + "-a".repeat(20_000);

        assertProblem(post("/api/admin/projects", "{\"key\":\"%s\",\"name\":\"x\"}".formatted(key)), HttpStatus.BAD_REQUEST, "key:");
    }

    /** O login é público: sem limite, qualquer um encheria a memória do servidor. */
    @Test
    void aBodyThatIsTooBigIsRefusedBeforeItFillsTheMemory() {
        String body = "{\"username\":\"%s\",\"password\":\"x\"}".formatted("a".repeat(1_200_000));

        assertProblem(mvc.post().uri("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body).exchange(),
                HttpStatus.BAD_REQUEST, "1 MB");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            GET    | /api/admin/nada                    | 404 | endereço
            DELETE | /api/admin/projects                | 405 | DELETE
            GET    | /api/admin/projects/x/audit?size=a | 400 | size
            """)
    void routingErrorsAreInPortuguese(String method, String uri, int status, String expected) {
        MvcTestResult result = mvc.method(HttpMethod.valueOf(method)).uri(uri)
                .header(HttpHeaders.AUTHORIZATION, bearer(adminToken())).exchange();

        assertProblem(result, HttpStatus.valueOf(status), expected);
    }

    @Test
    void contentTypeAndAcceptErrorsAreInPortuguese() {
        String admin = bearer(adminToken());

        assertProblem(mvc.post().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.TEXT_PLAIN).content("oi").exchange(), HttpStatus.UNSUPPORTED_MEDIA_TYPE, "application/json");
        assertProblem(mvc.get().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, admin)
                .accept(MediaType.IMAGE_PNG).exchange(), HttpStatus.NOT_ACCEPTABLE, "JSON");
    }

    /** Erros de antes dos controllers, como uma URL recusada pelo firewall do Spring Security, caem em /error. */
    @Test
    void errorsOutsideTheControllersUseTheSameFormat() {
        MvcTestResult result = mvc.get().uri("/error").header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                .requestAttr(RequestDispatcher.ERROR_STATUS_CODE, 400).exchange();

        assertProblem(result, HttpStatus.BAD_REQUEST, "Pedido inválido");
    }

    @ParameterizedTest
    @ValueSource(strings = {"/quebrado", "/login-sem-banco"})
    void anUnexpectedErrorHidesTheDetails(String uri) {
        MockMvcTester standalone = MockMvcTester.of(Collections.singletonList(new BrokenController()),
                builder -> builder.setControllerAdvice(new ApiExceptionHandler()).build());

        MvcTestResult result = standalone.get().uri(uri).exchange();

        assertProblem(result, HttpStatus.INTERNAL_SERVER_ERROR, "Tente de novo");
        assertThat(body(result)).doesNotContain("segredo");
    }

    @RestController
    static class BrokenController {
        @GetMapping("/quebrado")
        String broken() {
            throw new IllegalStateException("segredo interno");
        }

        /** O que o Spring Security lança no login quando o banco não responde. */
        @GetMapping("/login-sem-banco")
        String loginWithoutDatabase() {
            throw new InternalAuthenticationServiceException("segredo interno");
        }
    }

    private MvcTestResult post(String uri, String json) {
        return mvc.post().uri(uri).header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                .contentType(MediaType.APPLICATION_JSON).content(json).exchange();
    }

    private static void assertProblem(MvcTestResult result, HttpStatus status, String expected) {
        assertThat(result).hasStatus(status).hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson().extractingPath("$.detail").asString().contains(expected);
        assertThat(body(result)).doesNotContain("Failed", "not supported", "No static", "Bad Request", "Not Found");
    }

    private static String rules(int rules, int values, int length) {
        String value = "\"" + "x".repeat(length) + "\"";
        String rule = "{\"attribute\":\"a\",\"operator\":\"in\",\"values\":[" + String.join(",", Collections.nCopies(values, value)) + "]}";
        return Collections.nCopies(rules, rule).stream().collect(Collectors.joining(",", "{\"rules\":[", "]}"));
    }
}
