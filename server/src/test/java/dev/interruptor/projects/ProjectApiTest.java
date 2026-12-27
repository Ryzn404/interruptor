package dev.interruptor.projects;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import dev.interruptor.support.ApiTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.util.List;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

class ProjectApiTest extends ApiTestSupport {

    @Autowired
    private EntityManagerFactory entityManagers;

    @Test
    void creatingAProjectCreatesThreeEnvironmentsWithDistinctSdkKeys() {
        String admin = adminToken();
        String project = createProject(admin);

        assertThat(get(admin, "/api/admin/projects/{p}", project)).hasStatus(HttpStatus.OK).bodyJson()
                .extractingPath("$.environments[*].key").asArray()
                .containsExactly("development", "staging", "production");

        String environments = body(get(admin, "/api/admin/projects/{p}/environments", project));
        List<String> keys = JsonPath.read(environments, "$[*].sdkKey");
        assertThat(keys).hasSize(3).doesNotHaveDuplicates();
        assertThat(keys.get(2)).startsWith("int-production-").hasSize("int-production-".length() + 32);
        assertThat(JsonPath.<List<Integer>>read(environments, "$[*].version")).containsOnly(1);
    }

    @Test
    void listingManyProjectsRunsAsManyQueriesAsListingFew() {
        String admin = adminToken();
        createProject(admin);
        long few = queriesToList(admin);
        for (int i = 0; i < 3; i++) createProject(admin);

        assertThat(queriesToList(admin)).isEqualTo(few);
        assertThat(get(admin, "/api/admin/projects")).bodyJson()
                .extractingPath("$[*].environments.length()").asArray().contains(3);
    }

    private long queriesToList(String admin) {
        Statistics statistics = entityManagers.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long before = statistics.getPrepareStatementCount();
        get(admin, "/api/admin/projects");
        return statistics.getPrepareStatementCount() - before;
    }

    @Test
    void duplicateProjectKeyReturns409() {
        String admin = adminToken();
        String project = createProject(admin);

        assertThat(mvc.post().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"key\":\"%s\",\"name\":\"Outro\"}".formatted(project)))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson().extractingPath("$.detail").asString().contains(project);
    }

    @Test
    void invalidProjectKeyReturns400() {
        assertThat(mvc.post().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, bearer(adminToken()))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"key\":\"Loja Nova\",\"name\":\"Loja\"}"))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").asString().startsWith("key:");
    }

    @Test
    void unknownProjectReturns404() {
        assertThat(get(adminToken(), "/api/admin/projects/{p}/flags", "nao-existe"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson().extractingPath("$.detail").asString().contains("nao-existe");
    }

    @Test
    void renamesAndDeletesAProject() {
        String admin = adminToken();
        String project = createProject(admin);

        assertThat(mvc.put().uri("/api/admin/projects/{p}", project).header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Loja Renomeada\"}"))
                .hasStatus(HttpStatus.OK).bodyJson().extractingPath("$.name").isEqualTo("Loja Renomeada");
        assertThat(mvc.delete().uri("/api/admin/projects/{p}", project).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(get(admin, "/api/admin/projects/{p}", project)).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void newEnvironmentGetsADisabledConfigForEveryExistingFlag() {
        String admin = adminToken();
        String project = createProject(admin);
        assertThat(createFlag(admin, project, "novo-checkout")).hasStatus(HttpStatus.CREATED);

        assertThat(mvc.post().uri("/api/admin/projects/{p}/environments", project).header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"key\":\"qa\",\"name\":\"QA\"}"))
                .hasStatus(HttpStatus.CREATED).bodyJson()
                .hasPathSatisfying("$.sdkKey", key -> assertThat(key).asString().startsWith("int-qa-"));

        assertThat(get(admin, "/api/admin/projects/{p}/flags/{f}", project, "novo-checkout")).hasStatus(HttpStatus.OK).bodyJson()
                .extractingPath("$.environments.qa.enabled").isEqualTo(false);
    }

    @Test
    void deletingAnEnvironmentRemovesIt() {
        String admin = adminToken();
        String project = createProject(admin);

        assertThat(mvc.delete().uri("/api/admin/projects/{p}/environments/{e}", project, "staging")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(get(admin, "/api/admin/projects/{p}/environments", project)).bodyJson()
                .extractingPath("$[*].key").asArray().containsExactly("development", "production");
    }

    @Test
    void rotatingTheSdkKeyReplacesIt() {
        String admin = adminToken();
        String project = createProject(admin);
        String before = sdkKey(admin, project, "production");

        assertThat(mvc.post().uri("/api/admin/projects/{p}/environments/{e}/sdk-key", project, "production")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.OK);

        assertThat(sdkKey(admin, project, "production")).isNotEqualTo(before).startsWith("int-production-");
    }

    @Test
    void viewerCanListProjectsButNotCreateThem() {
        String viewer = viewerToken();
        assertThat(get(viewer, "/api/admin/projects")).hasStatus(HttpStatus.OK);
        assertThat(mvc.post().uri("/api/admin/projects").header(HttpHeaders.AUTHORIZATION, bearer(viewer))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"key\":\"x\",\"name\":\"X\"}"))
                .hasStatus(HttpStatus.FORBIDDEN);
    }
}
