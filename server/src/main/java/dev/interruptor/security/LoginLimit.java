package dev.interruptor.security;

import dev.interruptor.common.TooManyAttemptsException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Component;

/**
 * Limita as senhas erradas de cada usuário, com a mesma resposta para quem não existe. Conta em memória, como os
 * streams: o servidor é uma instância só, e recusar uma enxurrada não ocupa o banco.
 */
@Component
class LoginLimit {

    private static final Duration WINDOW = Duration.ofMinutes(15);
    private static final int MAX_FROM_CLIENT = 5;
    /** Soma de todos os endereços. O navegador que já entrou na conta fica de fora: quem ataca não tranca o dono. */
    private static final int MAX_FROM_STRANGERS = 50;

    /** De onde vem a tentativa: um navegador que já entrou nesta conta ou, sem isso, um endereço. */
    record Client(String id, boolean known) {}

    private record Key(String username, String clientId, int max) {}

    private record Window(int wrong, Instant endsAt) {}

    /** Na ordem da primeira senha errada, que também é a de vencimento. */
    private final Map<Key, Window> windows = new LinkedHashMap<>();
    /** Senhas sendo conferidas agora. Cada uma ocupa uma vaga, ou pedidos simultâneos passariam todos do limite. */
    private final Map<Key, Integer> checking = new HashMap<>();
    private final ReentrantLock lock = new ReentrantLock();
    private final Condition checked = lock.newCondition();
    private final InstantSource clock;

    LoginLimit() {
        this(Clock.systemUTC());
    }

    LoginLimit(InstantSource clock) {
        this.clock = clock;
    }

    <T> T attempt(String username, Client client, Supplier<T> login) {
        Key own = new Key(username, client.id(), MAX_FROM_CLIENT);
        List<Key> keys = client.known() ? List.of(own) : List.of(own, new Key(username, null, MAX_FROM_STRANGERS));
        start(keys);
        boolean wrongPassword = false;
        try {
            T result = login.get();
            forget(own);
            return result;
        } catch (BadCredentialsException e) {
            wrongPassword = true;
            throw e;
        } finally {
            finish(keys, wrongPassword);
        }
    }

    /** Ocupa uma vaga em cada contagem. Se as que restam estão com senhas em conferência, espera: podem ser certas. */
    private void start(List<Key> keys) {
        lock.lock();
        try {
            while (isFull(keys)) checked.awaitUninterruptibly();
            for (Key key : keys) checking.merge(key, 1, Integer::sum);
        } finally {
            lock.unlock();
        }
    }

    private boolean isFull(List<Key> keys) {
        Instant now = clock.instant();
        Iterator<Window> oldest = windows.values().iterator();
        while (oldest.hasNext() && !oldest.next().endsAt().isAfter(now)) oldest.remove();

        boolean full = false;
        for (Key key : keys) {
            Window window = windows.get(key);
            int wrong = window == null ? 0 : window.wrong();
            if (wrong >= key.max()) throw new TooManyAttemptsException(Duration.between(now, window.endsAt()));
            full |= wrong + checking.getOrDefault(key, 0) >= key.max();
        }
        return full;
    }

    private void finish(List<Key> keys, boolean wrongPassword) {
        lock.lock();
        try {
            Window first = new Window(1, clock.instant().plus(WINDOW));
            for (Key key : keys) {
                checking.computeIfPresent(key, (k, count) -> count == 1 ? null : count - 1);
                if (wrongPassword) windows.merge(key, first, (open, one) -> new Window(open.wrong() + 1, open.endsAt()));
            }
            checked.signalAll();
        } finally {
            lock.unlock();
        }
    }

    private void forget(Key key) {
        lock.lock();
        try {
            windows.remove(key);
        } finally {
            lock.unlock();
        }
    }
}
