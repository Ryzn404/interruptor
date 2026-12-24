package dev.interruptor.audit;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import dev.interruptor.support.ApiTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

class AuditApiTest extends ApiTestSupport {

    @Test
    void deletingAProjectKeepsItsHistory() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "promo");

        assertThat(mvc.delete().uri("/api/admin/projects/{p}", project).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);

        String log = body(get(admin, "/api/admin/audit?projectKey={p}", project));
        assertThat(JsonPath.<List<String>>read(log, "$.items[*].action"))
                .containsExactly("PROJECT_DELETED", "FLAG_CREATED", "PROJECT_CREATED");
        assertThat(JsonPath.<String>read(log, "$.items[0].actor")).isEqualTo(ADMIN_USER);
        assertThat(JsonPath.<String>read(log, "$.items[0].before.name")).isEqualTo("Projeto " + project);
    }

    @Test
    void creatingAUserIsAuditedWithoutThePassword() {
        String admin = adminToken();
        String username = unique("ana");
        assertThat(mvc.post().uri("/api/admin/users").header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"senha-da-ana\",\"role\":\"VIEWER\"}".formatted(username)))
                .hasStatus(HttpStatus.CREATED);

        String log = body(get(admin, "/api/admin/audit?size=100"));

        assertThat(JsonPath.<List<String>>read(log, "$.items[?(@.after.username == '" + username + "')].action"))
                .containsExactly("USER_CREATED");
        assertThat(log).doesNotContain("senha-da-ana");
    }

    @Test
    void theGlobalLogIsOnlyForAdmins() {
        assertThat(get(viewerToken(), "/api/admin/audit")).hasStatus(HttpStatus.FORBIDDEN);
    }

    /** Um evento novo entre uma página e outra não pode repetir nem esconder os antigos. */
    @Test
    void theNextPageContinuesFromTheLastEventSeen() {
        String admin = adminToken();
        String project = createProject(admin);
        for (String flag : List.of("a", "b", "c", "d")) createFlag(admin, project, flag);

        String first = body(get(admin, "/api/admin/projects/{p}/audit?size=2", project));
        createFlag(admin, project, "e");
        int last = JsonPath.read(first, "$.items[1].id");
        String second = body(get(admin, "/api/admin/projects/{p}/audit?size=2&before={id}", project, last));
        int lastOfSecond = JsonPath.read(second, "$.items[1].id");
        String third = body(get(admin, "/api/admin/projects/{p}/audit?size=2&before={id}", project, lastOfSecond));

        assertThat(JsonPath.<List<String>>read(first, "$.items[*].flagKey")).containsExactly("d", "c");
        assertThat(JsonPath.<List<String>>read(second, "$.items[*].flagKey")).containsExactly("b", "a");
        assertThat(JsonPath.<Boolean>read(second, "$.hasMore")).isTrue();
        assertThat(JsonPath.<List<String>>read(third, "$.items[*].action")).containsExactly("PROJECT_CREATED");
        assertThat(JsonPath.<Boolean>read(third, "$.hasMore")).isFalse();
    }

    /** É com esta lista que o painel oferece no filtro as flags que já não existem. */
    @Test
    void theFlagsWithHistoryIncludeTheDeletedOnes() {
        String admin = adminToken();
        String project = createProject(admin);
        String other = createProject(admin);
        for (String flag : List.of("promo", "antiga")) createFlag(admin, project, flag);
        createFlag(admin, other, "de-outro-projeto");
        patchConfig(admin, project, "antiga", "production", "{\"enabled\":true}");
        assertThat(mvc.delete().uri("/api/admin/projects/{p}/flags/antiga", project).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(get(viewerToken(), "/api/admin/projects/{p}/audit/flags", project)).hasStatus(HttpStatus.OK)
                .bodyJson().extractingPath("$").asArray().containsExactly("antiga", "promo");
        assertThat(get(admin, "/api/admin/projects/nao-existe/audit/flags")).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void savingTheSameValuesIsNotAudited() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "promo");

        assertThat(mvc.put().uri("/api/admin/projects/{p}", project).header(HttpHeaders.AUTHORIZATION, bearer(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Projeto %s\"}".formatted(project))).hasStatus(HttpStatus.OK);
        assertThat(mvc.put().uri("/api/admin/projects/{p}/flags/promo", project).header(HttpHeaders.AUTHORIZATION, bearer(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Flag promo\",\"description\":\"Criada no teste\"}")).hasStatus(HttpStatus.OK);

        assertThat(get(admin, "/api/admin/projects/{p}/audit", project)).bodyJson()
                .extractingPath("$.items[*].action").asArray().containsExactly("FLAG_CREATED", "PROJECT_CREATED");
    }
}
