package dev.interruptor.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

import dev.interruptor.projects.EnvironmentRepository;
import dev.interruptor.support.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

class ClientApiTest extends ApiTestSupport {

    private static final String SDK_KEY = "X-SDK-Key";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private StreamRegistry streams;

    @Autowired
    private EnvironmentRepository environments;

    private MvcTestResult ruleset(String sdkKey) {
        return mvc.get().uri("/api/client/ruleset").header(SDK_KEY, sdkKey).exchange();
    }

    /** Projeto com a flag novo-checkout ligada só em production. */
    private String projectWithFlag(String admin) {
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}");
        return project;
    }

    @Test
    void missingOrInvalidKeyReturns401AsProblemJson() {
        assertThat(mvc.get().uri("/api/client/ruleset"))
                .hasStatus(HttpStatus.UNAUTHORIZED)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson().extractingPath("$.detail").asString().contains("X-SDK-Key");
        assertThat(ruleset("int-production-chave-que-nao-existe")).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void adminTokenDoesNotOpenTheClientApi() {
        assertThat(mvc.get().uri("/api/client/ruleset").header(HttpHeaders.AUTHORIZATION, bearer(adminToken())))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void rulesetHasOnlyTheEnvironmentOfTheKeyAndAnEtagWithTheVersion() {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        long version = version(admin, project, "production");

        assertThat(ruleset(sdkKey(admin, project, "production")))
                .hasStatus(HttpStatus.OK)
                .hasHeader(HttpHeaders.ETAG, "\"" + version + "\"")
                .bodyJson()
                .hasPathSatisfying("$.project", v -> assertThat(v).isEqualTo(project))
                .hasPathSatisfying("$.environment", v -> assertThat(v).isEqualTo("production"))
                .hasPathSatisfying("$.version", v -> assertThat(v).isEqualTo((int) version))
                .hasPathSatisfying("$.flags.novo-checkout.enabled", v -> assertThat(v).isEqualTo(true))
                .hasPathSatisfying("$.flags.novo-checkout.rolloutPercentage", v -> assertThat(v).isEqualTo(100));
        assertThat(ruleset(sdkKey(admin, project, "development"))).bodyJson()
                .extractingPath("$.flags.novo-checkout.enabled").isEqualTo(false);
    }

    @Test
    void matchingIfNoneMatchReturns304UntilSomethingChanges() {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        String key = sdkKey(admin, project, "production");
        String etag = ruleset(key).getResponse().getHeader(HttpHeaders.ETAG);

        assertThat(mvc.get().uri("/api/client/ruleset").header(SDK_KEY, key).header(HttpHeaders.IF_NONE_MATCH, etag))
                .hasStatus(HttpStatus.NOT_MODIFIED);

        patchConfig(admin, project, "novo-checkout", "production", "{\"rolloutPercentage\":25}");
        MvcTestResult changed = mvc.get().uri("/api/client/ruleset").header(SDK_KEY, key)
                .header(HttpHeaders.IF_NONE_MATCH, etag).exchange();
        assertThat(changed).hasStatus(HttpStatus.OK).bodyJson()
                .extractingPath("$.flags.novo-checkout.rolloutPercentage").isEqualTo(25);
        assertThat(changed.getResponse().getHeader(HttpHeaders.ETAG)).isNotEqualTo(etag);
    }

    @Test
    void evaluateReturnsValueAndReasonForEachFlag() {
        String admin = adminToken();
        String project = projectWithFlag(admin);

        assertThat(mvc.post().uri("/api/client/evaluate").header(SDK_KEY, sdkKey(admin, project, "production"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"context\":{\"userKey\":\"usuario-1\",\"country\":\"BR\"},\"flagKeys\":[\"novo-checkout\",\"nao-existe\"]}"))
                .hasStatus(HttpStatus.OK).bodyJson()
                .hasPathSatisfying("$.environment", v -> assertThat(v).isEqualTo("production"))
                .hasPathSatisfying("$.results.novo-checkout.value", v -> assertThat(v).isEqualTo(true))
                .hasPathSatisfying("$.results.novo-checkout.reason", v -> assertThat(v).isEqualTo("IN_ROLLOUT"))
                .hasPathSatisfying("$.results.nao-existe.reason", v -> assertThat(v).isEqualTo("FLAG_NOT_FOUND"));
    }

    @Test
    void aDeletedFlagDisappearsFromTheRuleset() {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        mvc.delete().uri("/api/admin/projects/{p}/flags/{f}", project, "novo-checkout")
                .header(HttpHeaders.AUTHORIZATION, bearer(admin)).exchange();

        assertThat(ruleset(sdkKey(admin, project, "production"))).bodyJson()
                .extractingPath("$.flags").asMap().isEmpty();
    }

    @Test
    void afterRotationTheOldKeyIsRejectedAtOnce() {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        String oldKey = sdkKey(admin, project, "production");

        mvc.post().uri("/api/admin/projects/{p}/environments/{e}/sdk-key", project, "production")
                .header(HttpHeaders.AUTHORIZATION, bearer(admin)).exchange();

        assertThat(ruleset(oldKey)).hasStatus(HttpStatus.UNAUTHORIZED);
        assertThat(ruleset(sdkKey(admin, project, "production"))).hasStatus(HttpStatus.OK);
    }

    @Test
    void streamSendsTheCurrentVersionOnConnectAndTheNewVersionAfterAChange() throws Exception {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        long version = version(admin, project, "production");

        MvcResult stream = mockMvc.perform(MockMvcRequestBuilders.get("/api/client/stream").header(SDK_KEY, sdkKey(admin, project, "production")))
                .andExpect(request().asyncStarted())
                .andReturn();
        assertThat(stream.getResponse().getContentType()).startsWith(MediaType.TEXT_EVENT_STREAM_VALUE);
        assertThat(stream.getResponse().getHeader("X-Accel-Buffering")).isEqualTo("no");
        assertThat(stream.getResponse().getContentAsString())
                .contains("event:version").contains("{\"version\":" + version + "}");

        patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":false}");

        await().untilAsserted(() ->
                assertThat(stream.getResponse().getContentAsString()).contains("{\"version\":" + (version + 1) + "}"));
    }

    @Test
    void rotatingTheKeyClosesTheOpenStreamsOfThatEnvironment() throws Exception {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        String key = sdkKey(admin, project, "production");
        long environmentId = environments.findBySdkKey(key).orElseThrow().getId();
        mockMvc.perform(MockMvcRequestBuilders.get("/api/client/stream").header(SDK_KEY, key)).andExpect(request().asyncStarted());
        assertThat(streams.openConnections(environmentId)).isEqualTo(1);

        mvc.post().uri("/api/admin/projects/{p}/environments/{e}/sdk-key", project, "production")
                .header(HttpHeaders.AUTHORIZATION, bearer(admin)).exchange();

        assertThat(streams.openConnections(environmentId)).isZero();
    }

    @Test
    void deletingTheEnvironmentOrTheProjectClosesItsStreams() throws Exception {
        String admin = adminToken();
        String project = projectWithFlag(admin);
        long staging = openStream(sdkKey(admin, project, "staging"));
        long production = openStream(sdkKey(admin, project, "production"));

        assertThat(mvc.delete().uri("/api/admin/projects/{p}/environments/{e}", project, "staging")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(streams.openConnections(staging)).isZero();
        assertThat(streams.openConnections(production)).isEqualTo(1);

        assertThat(mvc.delete().uri("/api/admin/projects/{p}", project).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(streams.openConnections(production)).isZero();
    }

    private long openStream(String key) throws Exception {
        mockMvc.perform(MockMvcRequestBuilders.get("/api/client/stream").header(SDK_KEY, key))
                .andExpect(request().asyncStarted());
        return environments.findBySdkKey(key).orElseThrow().getId();
    }

    @Test
    void corsPreflightAcceptsTheSdkHeaderAndResponsesExposeTheEtag() {
        assertThat(mvc.options().uri("/api/client/ruleset")
                        .header(HttpHeaders.ORIGIN, "http://loja.exemplo")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "x-sdk-key,if-none-match"))
                .hasStatus(HttpStatus.OK)
                .hasHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .headers().hasHeaderSatisfying(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS,
                        values -> assertThat(String.join(",", values).toLowerCase()).contains("x-sdk-key"));

        String admin = adminToken();
        String project = projectWithFlag(admin);
        assertThat(mvc.get().uri("/api/client/ruleset").header(SDK_KEY, sdkKey(admin, project, "production"))
                        .header(HttpHeaders.ORIGIN, "http://loja.exemplo"))
                .hasStatus(HttpStatus.OK)
                .headers().hasHeaderSatisfying(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS,
                        values -> assertThat(String.join(",", values)).contains("ETag"));
    }
}
