package dev.interruptor.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import dev.interruptor.common.TooManyAttemptsException;
import dev.interruptor.security.LoginLimit.Client;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.LockSupport;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.InternalAuthenticationServiceException;

class LoginLimitTest {

    private static final Client HERE = new Client("203.0.113.7", false);
    private static final Client ELSEWHERE = new Client("198.51.100.1", false);
    private static final Client KNOWN_BROWSER = new Client("navegador", true);

    private Instant now = Instant.parse("2026-12-23T12:00:00Z");
    private final LoginLimit limit = new LoginLimit(() -> now);

    @Test
    void theSixthTryFromTheSamePlaceWaitsUntilTheWindowEnds() {
        for (int i = 0; i < 5; i++) {
            wrong("ana", HERE);
            now = now.plus(Duration.ofMinutes(1));
        }

        assertThat(refused("ana", HERE)).isEqualTo(Duration.ofMinutes(10));
        // Insistir não aumenta a espera, e os outros não pagam por isso.
        assertThat(refused("ana", HERE)).isEqualTo(Duration.ofMinutes(10));
        wrong("ana", ELSEWHERE);
        wrong("bia", HERE);

        now = now.plus(Duration.ofMinutes(10));
        enter("ana", HERE);
    }

    @Test
    void theRightPasswordClearsTheCountOfThatPlace() {
        for (int round = 0; round < 3; round++) {
            for (int i = 0; i < 4; i++) wrong("ana", HERE);
            enter("ana", HERE);
        }
    }

    @Test
    void aServerFailureIsNotAWrongPassword() {
        for (int i = 0; i < 60; i++) {
            assertThatExceptionOfType(InternalAuthenticationServiceException.class).isThrownBy(() -> limit.attempt("ana", HERE, () -> {
                throw new InternalAuthenticationServiceException("banco fora do ar");
            }));
        }
        enter("ana", HERE);
    }

    @Test
    void manyAddressesHitACeilingAndTheKnownBrowserStillGetsIn() {
        for (int i = 0; i < 49; i++) wrong("ana", new Client("203.0.113." + i, false));
        enter("ana", ELSEWHERE);
        wrong("ana", new Client("203.0.113.200", false));

        assertThat(refused("ana", ELSEWHERE)).isEqualTo(Duration.ofMinutes(15));
        wrong("bia", ELSEWHERE);
        enter("ana", KNOWN_BROWSER);
        for (int i = 0; i < 5; i++) wrong("ana", KNOWN_BROWSER);
        refused("ana", KNOWN_BROWSER);
    }

    @Test
    void simultaneousTriesDoNotGetPastTheLimit() {
        AtomicInteger checked = new AtomicInteger();
        List<Future<String>> tries = together(200, () -> {
            checked.incrementAndGet();
            throw new BadCredentialsException("errada");
        });

        assertThat(checked).hasValue(5);
        assertThat(tries).filteredOn(login -> login.exceptionNow() instanceof TooManyAttemptsException).hasSize(195);
    }

    /** Vários robôs de teste com o mesmo usuário, por exemplo: esperam a vez, e nenhum é recusado. */
    @Test
    void simultaneousRightPasswordsAllGetIn() {
        assertThat(together(40, () -> "entrou")).allMatch(login -> login.state() == Future.State.SUCCESS);
    }

    /** Muitos logins do mesmo lugar no mesmo instante, com uma conferência de senha que demora como a de verdade. */
    private List<Future<String>> together(int count, Supplier<String> login) {
        List<Future<String>> all = new ArrayList<>();
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < count; i++) {
                all.add(pool.submit(() -> limit.attempt("ana", HERE, () -> {
                    LockSupport.parkNanos(Duration.ofMillis(30).toNanos());
                    return login.get();
                })));
            }
        }
        return all;
    }

    private void enter(String username, Client client) {
        assertThat(limit.attempt(username, client, () -> "entrou")).isEqualTo("entrou");
    }

    private void wrong(String username, Client client) {
        assertThatExceptionOfType(BadCredentialsException.class).isThrownBy(() -> limit.attempt(username, client, () -> {
            throw new BadCredentialsException("errada");
        }));
    }

    /** Recusada antes de conferir a senha, mesmo a certa. Devolve quanto falta. */
    private Duration refused(String username, Client client) {
        TooManyAttemptsException e = catchThrowableOfType(TooManyAttemptsException.class,
                () -> limit.attempt(username, client, () -> "entrou"));
        assertThat(e).as("recusa").isNotNull();
        return e.retryAfter();
    }
}
