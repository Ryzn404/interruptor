package dev.interruptor.flags;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.InstanceOfAssertFactories.LIST;

import dev.interruptor.support.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

class FlagApiTest extends ApiTestSupport {

    @Test
    void aNewFlagStartsDisabledInEveryEnvironment() {
        String admin = adminToken();
        String project = createProject(admin);

        assertThat(createFlag(admin, project, "novo-checkout")).hasStatus(HttpStatus.CREATED).bodyJson()
                .hasPathSatisfying("$.environments.development.enabled", v -> assertThat(v).isEqualTo(false))
                .hasPathSatisfying("$.environments.production.defaultValue", v -> assertThat(v).isEqualTo(false))
                .hasPathSatisfying("$.environments.production.rolloutPercentage", v -> assertThat(v).isEqualTo(100))
                .hasPathSatisfying("$.environments.staging.rules", v -> assertThat(v).asInstanceOf(LIST).isEmpty());
    }

    /** O banco guarda microssegundos, e o relógio do Java dá mais que isso. */
    @Test
    void writingReturnsTheSameDatesAsReading() {
        String admin = adminToken();
        String project = createProject(admin);
        String flag = "/api/admin/projects/{p}/flags/{f}";

        String created = body(createFlag(admin, project, "novo-checkout"));
        assertThat(created).isEqualTo(body(get(admin, flag, project, "novo-checkout")));

        String changed = body(patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}"));
        assertThat(changed).isEqualTo(body(get(admin, flag, project, "novo-checkout")));
    }

    @Test
    void duplicateFlagKeyReturns409() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");

        assertThat(createFlag(admin, project, "novo-checkout")).hasStatus(HttpStatus.CONFLICT);
    }

    @Test
    void togglingChangesOnlyThatEnvironment() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");

        assertThat(patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}"))
                .hasStatus(HttpStatus.OK).bodyJson()
                .hasPathSatisfying("$.environments.production.enabled", v -> assertThat(v).isEqualTo(true))
                .hasPathSatisfying("$.environments.development.enabled", v -> assertThat(v).isEqualTo(false));
    }

    @Test
    void patchUpdatesRulesRolloutAndDefaultValueAndKeepsTheRest() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}");

        String json = """
                {"defaultValue": true, "rolloutPercentage": 50,
                 "rules": [{"attribute": "country", "operator": "in", "values": ["BR", "PT"]}]}""";
        assertThat(patchConfig(admin, project, "novo-checkout", "production", json))
                .hasStatus(HttpStatus.OK).bodyJson()
                .hasPathSatisfying("$.environments.production.enabled", v -> assertThat(v).isEqualTo(true))
                .hasPathSatisfying("$.environments.production.defaultValue", v -> assertThat(v).isEqualTo(true))
                .hasPathSatisfying("$.environments.production.rolloutPercentage", v -> assertThat(v).isEqualTo(50))
                .hasPathSatisfying("$.environments.production.rules[0].values", v -> assertThat(v).asInstanceOf(LIST).containsExactly("BR", "PT"));
    }

    @Test
    void everyChangeProducesAStrictlyHigherRulesetVersion() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        long v0 = version(admin, project, "production");

        patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}");
        long v1 = version(admin, project, "production");
        patchConfig(admin, project, "novo-checkout", "production", "{\"rolloutPercentage\":10}");
        long v2 = version(admin, project, "production");

        assertThat(v1).isGreaterThan(v0);
        assertThat(v2).isGreaterThan(v1);
        assertThat(version(admin, project, "development")).isEqualTo(v0);
    }

    @Test
    void aPatchThatChangesNothingKeepsTheVersionAndWritesNoAudit() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        long before = version(admin, project, "production");

        assertThat(patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":false}")).hasStatus(HttpStatus.OK);

        assertThat(version(admin, project, "production")).isEqualTo(before);
        assertThat(get(admin, "/api/admin/projects/{p}/audit?flagKey={f}", project, "novo-checkout")).bodyJson()
                .extractingPath("$.items[*].action").asArray().containsExactly("FLAG_CREATED");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            {"rules":[{"attribute":"country","operator":"in","values":[]}]}            | Regra 1: informe pelo menos um valor.
            {"rules":[{"attribute":"age","operator":"greaterThan","values":["abc"]}]}  | Regra 1: greaterThan exige um número (ex.: 18 ou 2.5).
            {"rules":[{"attribute":"country","operator":"equals","values":["BR","PT"]}]} | Regra 1: equals aceita exatamente um valor.
            {"rules":[{"attribute":"","operator":"in","values":["BR"]}]}               | Regra 1: informe o atributo.
            {"rules":[{"attribute":"country","operator":"startsWith","values":["B"]}]} | Regra 1: operador "startsWith" desconhecido. Use equals, in, contains, greaterThan ou lessThan.
            {"rolloutPercentage":150}                                                 | rolloutPercentage deve ficar entre 0 e 100.
            """)
    void invalidChangesAreRejectedWithoutSaving(String json, String message) {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");

        assertThat(patchConfig(admin, project, "novo-checkout", "production", json))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").isEqualTo(message);
        assertThat(get(admin, "/api/admin/projects/{p}/flags/{f}", project, "novo-checkout")).bodyJson()
                .hasPathSatisfying("$.environments.production.rules", v -> assertThat(v).asInstanceOf(LIST).isEmpty())
                .hasPathSatisfying("$.environments.production.rolloutPercentage", v -> assertThat(v).isEqualTo(100));
    }

    @Test
    void auditRecordsActorActionBeforeAndAfterNewestFirst() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}");
        patchConfig(admin, project, "novo-checkout", "production", "{\"rolloutPercentage\":30}");
        createFlag(admin, project, "outra-flag");

        assertThat(get(admin, "/api/admin/projects/{p}/audit?flagKey={f}", project, "novo-checkout"))
                .hasStatus(HttpStatus.OK).bodyJson()
                .hasPathSatisfying("$.items[*].action", v -> assertThat(v).asInstanceOf(LIST)
                        .containsExactly("FLAG_CONFIG_UPDATED", "FLAG_CONFIG_UPDATED", "FLAG_CREATED"))
                .hasPathSatisfying("$.items[0].actor", v -> assertThat(v).isEqualTo(ADMIN_USER))
                .hasPathSatisfying("$.items[0].environment", v -> assertThat(v).isEqualTo("production"))
                .hasPathSatisfying("$.items[0].before.rolloutPercentage", v -> assertThat(v).isEqualTo(100))
                .hasPathSatisfying("$.items[0].after.rolloutPercentage", v -> assertThat(v).isEqualTo(30))
                .hasPathSatisfying("$.items[1].before.enabled", v -> assertThat(v).isEqualTo(false))
                .hasPathSatisfying("$.items[1].after.enabled", v -> assertThat(v).isEqualTo(true))
                .hasPathSatisfying("$.hasMore", v -> assertThat(v).isEqualTo(false));

        assertThat(get(admin, "/api/admin/projects/{p}/audit", project)).bodyJson()
                .extractingPath("$.items[0].flagKey").isEqualTo("outra-flag");
    }

    @Test
    void updatesNameAndDescription() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");

        assertThat(mvc.put().uri("/api/admin/projects/{p}/flags/{f}", project, "novo-checkout")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Checkout em uma etapa\",\"description\":\"Nova versão do checkout\"}"))
                .hasStatus(HttpStatus.OK).bodyJson()
                .extractingPath("$.name").isEqualTo("Checkout em uma etapa");
    }

    @Test
    void deletingAFlagRemovesItAndIsAudited() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        long before = version(admin, project, "production");

        assertThat(mvc.delete().uri("/api/admin/projects/{p}/flags/{f}", project, "novo-checkout")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(get(admin, "/api/admin/projects/{p}/flags/{f}", project, "novo-checkout")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(version(admin, project, "production")).isGreaterThan(before);
        assertThat(get(admin, "/api/admin/projects/{p}/audit", project)).bodyJson()
                .extractingPath("$.items[0].action").isEqualTo("FLAG_DELETED");
    }

    @Test
    void viewerCannotToggleFlags() {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");

        assertThat(patchConfig(viewerToken(), project, "novo-checkout", "production", "{\"enabled\":true}"))
                .hasStatus(HttpStatus.FORBIDDEN);
    }
}
