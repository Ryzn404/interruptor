package dev.interruptor.projects;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import dev.interruptor.flags.FlagService;
import dev.interruptor.flags.FlagService.ConfigPatch;
import dev.interruptor.support.ApiTestSupport;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Duas mudanças ao mesmo tempo: nenhuma pode desfazer a outra. */
class ConcurrentChangesTest extends ApiTestSupport {

    @Autowired
    private FlagService flags;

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
