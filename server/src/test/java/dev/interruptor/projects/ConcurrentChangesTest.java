package dev.interruptor.projects;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import dev.interruptor.flags.FlagService.ConfigPatch;
import dev.interruptor.flags.FlagService;
import dev.interruptor.support.ApiTestSupport;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Duas mudanças ao mesmo tempo: nenhuma pode desfazer a outra. */
class ConcurrentChangesTest extends ApiTestSupport {

    @Autowired
    private FlagService flags;

    @Autowired
    private ProjectService projects;

    @Autowired
    private EnvironmentRepository environments;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Test
    void simultaneousPatchesOfTheSameFlagKeepBothChanges() throws Exception {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "novo-checkout");
        patchConfig(admin, project, "novo-checkout", "production", "{\"enabled\":true}");
        CountDownLatch turnedOff = new CountDownLatch(1);

        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
                patchAsAdmin(project, new ConfigPatch(false, null, null, null));
                turnedOff.countDown();
                pause(Duration.ofMillis(400));
            }));
            turnedOff.await();
            patchAsAdmin(project, new ConfigPatch(null, null, 10, null));
            first.get();
        }

        String flag = body(get(admin, "/api/admin/projects/{p}/flags/{f}", project, "novo-checkout"));
        assertThat((Boolean) JsonPath.read(flag, "$.environments.production.enabled")).isFalse();
        assertThat((Integer) JsonPath.read(flag, "$.environments.production.rolloutPercentage")).isEqualTo(10);
    }

    @Test
    void rotatingTheKeyDoesNotRestoreAnOlderVersion() {
        String admin = adminToken();
        String project = createProject(admin);
        long id = environments.findBySdkKey(sdkKey(admin, project, "production")).orElseThrow().getId();
        long before = version(admin, project, "production");
        TransactionTemplate rotation = new TransactionTemplate(transactionManager);
        TransactionTemplate anotherChange = new TransactionTemplate(transactionManager);
        anotherChange.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        rotation.executeWithoutResult(tx -> {
            Environment environment = environments.findById(id).orElseThrow();
            anotherChange.executeWithoutResult(other -> environments.bumpVersion(id));
            environment.replaceSdkKey(unique("int-prod-nova"));
        });

        assertThat(version(admin, project, "production")).isEqualTo(before + 1);
    }

    /** Quem chega depois leva 409 (criar) ou 404 (excluir), nunca 500. */
    @Test
    void creatingOrDeletingTheSameThingAtTheSameTimeHasOneWinner() throws Exception {
        String admin = adminToken();
        String project = createProject(admin);
        String sameProject = "{\"key\":\"%s\",\"name\":\"Loja\"}".formatted(unique("proj"));
        String sameUser = "{\"username\":\"%s\",\"password\":\"senha-boa-1\",\"role\":\"VIEWER\"}".formatted(unique("ana"));
        String key = "{\"key\":\"promo\",\"name\":\"Promo\"}";
        String projectUri = "/api/admin/projects/" + project;

        assertThat(together(() -> post(admin, "/api/admin/projects", sameProject))).containsExactly(201, 409, 409, 409, 409);
        assertThat(together(() -> post(admin, "/api/admin/users", sameUser))).containsExactly(201, 409, 409, 409, 409);
        assertThat(together(() -> post(admin, projectUri + "/flags", key))).containsExactly(201, 409, 409, 409, 409);
        assertThat(together(() -> post(admin, projectUri + "/environments", key))).containsExactly(201, 409, 409, 409, 409);
        assertThat(together(() -> delete(admin, projectUri + "/flags/promo"))).containsExactly(204, 404, 404, 404, 404);
        assertThat(together(() -> delete(admin, projectUri + "/environments/promo"))).containsExactly(204, 404, 404, 404, 404);
        assertThat(together(() -> delete(admin, projectUri))).containsExactly(204, 404, 404, 404, 404);
    }

    /** Sem esperar, a flag não veria o ambiente que ainda não foi gravado e ficaria sem configuração nele. */
    @Test
    void aFlagCreatedWhileAnEnvironmentIsBornExistsInIt() throws Exception {
        String admin = adminToken();
        String project = createProject(admin);
        CountDownLatch environmentCreated = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
                projects.createEnvironment(project, "qa", "QA");
                environmentCreated.countDown();
                pause(Duration.ofMillis(400));
            }));
            environmentCreated.await();
            assertThat(createFlag(admin, project, "promo")).hasStatus(HttpStatus.CREATED);
            first.get();
        }

        assertThat(get(admin, "/api/admin/projects/{p}/flags/promo", project)).bodyJson()
                .extractingPath("$.environments.qa.enabled").isEqualTo(false);
    }

    /** PATCH travava a flag e depois o ambiente; excluir o ambiente, o contrário: deadlock. */
    @Test
    void changingAFlagWhileItsEnvironmentIsDeletedNeverFails() throws Exception {
        String admin = adminToken();
        String project = createProject(admin);
        createFlag(admin, project, "promo");
        List<Integer> statuses = new ArrayList<>();
        for (int i = 0; i < 15; i++) {
            String environment = "e" + i;
            post(admin, "/api/admin/projects/" + project + "/environments", "{\"key\":\"%s\",\"name\":\"x\"}".formatted(environment));
            statuses.addAll(together(List.of(
                    () -> patchConfig(admin, project, "promo", environment, "{\"enabled\":true}"),
                    () -> delete(admin, "/api/admin/projects/" + project + "/environments/" + environment))));
        }

        assertThat(statuses).isSubsetOf(200, 204, 404);
    }

    private MvcTestResult post(String token, String uri, String json) {
        return mvc.post().uri(uri).header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON).content(json).exchange();
    }

    private MvcTestResult delete(String token, String uri) {
        return mvc.delete().uri(uri).header(HttpHeaders.AUTHORIZATION, bearer(token)).exchange();
    }

    private static List<Integer> together(Callable<MvcTestResult> call) throws Exception {
        return together(Collections.nCopies(5, call));
    }

    /** Dispara as chamadas no mesmo instante e devolve os status em ordem crescente. */
    private static List<Integer> together(List<Callable<MvcTestResult>> calls) throws Exception {
        CyclicBarrier start = new CyclicBarrier(calls.size());
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<Integer>> results = calls.stream().map(call -> pool.submit(() -> {
                start.await();
                return call.call().getResponse().getStatus();
            })).toList();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> result : results) statuses.add(result.get());
            Collections.sort(statuses);
            return statuses;
        }
    }

    private void patchAsAdmin(String project, ConfigPatch patch) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                ADMIN_USER, null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
        try {
            flags.patchConfig(project, "novo-checkout", "production", patch);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private static void pause(Duration duration) {
        try {
            Thread.sleep(duration);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
