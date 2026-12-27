package dev.interruptor.client;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Conexões SSE abertas, por ambiente. Avisa a nova versão depois do commit de cada mudança, manda um
 * comentário a cada 20 s para a conexão não cair por ociosidade (e para descobrir quem já saiu) e
 * fecha os streams de um ambiente quando a chave dele deixa de valer.
 *
 * <p>Ao desligar, fecha todos antes de o servidor web esperar as requisições em andamento: um stream
 * nunca termina sozinho e seguraria o desligamento até o limite de 30 s.
 *
 * <p>Cada envio roda na própria thread virtual: um cliente que parou de ler trava o envio até o container
 * desistir dele, e isso não pode segurar quem fez a mudança nem os outros clientes. Por isso os avisos podem
 * chegar fora de ordem, e o SDK compara a versão com a que já tem.
 */
@Component
public class StreamRegistry implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(StreamRegistry.class);

    private final Map<Long, Set<SseEmitter>> streams = new ConcurrentHashMap<>();
    private final RulesetService rulesets;
    private volatile boolean running;

    public StreamRegistry(RulesetService rulesets) {
        this.rulesets = rulesets;
    }

    @Override
    public void start() {
        running = true;
    }

    @Override
    public void stop() {
        running = false;
        List.copyOf(streams.keySet()).forEach(this::closeAll);
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    /**
     * Registra antes de ler a versão: uma mudança que entre no meio chega pelo aviso, então o cliente
     * nunca fica parado numa versão velha. O mesmo vale para a chave: trocada antes da leitura, dá 401;
     * depois, o aviso já encontra este stream.
     */
    public SseEmitter open(SdkPrincipal sdk) {
        long environmentId = sdk.environmentId();
        SseEmitter emitter = new SseEmitter(0L);
        streams.compute(environmentId, (id, group) -> {
            Set<SseEmitter> emitters = group == null ? ConcurrentHashMap.newKeySet() : group;
            emitters.add(emitter);
            return emitters;
        });
        emitter.onCompletion(() -> remove(environmentId, emitter));
        emitter.onTimeout(() -> remove(environmentId, emitter));
        emitter.onError(e -> remove(environmentId, emitter));
        try {
            sendVersion(environmentId, emitter, rulesets.currentVersion(sdk));
            if (!running) closeAll(environmentId);
        } catch (RuntimeException e) {
            remove(environmentId, emitter);
            throw e;
        }
        log.debug("Stream aberto no ambiente {} ({} conexões)", environmentId, openConnections(environmentId));
        return emitter;
    }

    public int openConnections(long environmentId) {
        Set<SseEmitter> group = streams.get(environmentId);
        return group == null ? 0 : group.size();
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onRulesetChanged(RulesetChangedEvent event) {
        for (SseEmitter emitter : snapshot(event.environmentId())) {
            Thread.startVirtualThread(() -> sendVersion(event.environmentId(), emitter, event.version()));
        }
    }

    /** O SDK recebe o fim do stream, reconecta e leva 401 com a chave antiga. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onAccessRevoked(SdkAccessRevokedEvent event) {
        closeAll(event.environmentId());
    }

    private void closeAll(long environmentId) {
        Set<SseEmitter> group = streams.remove(environmentId);
        if (group == null) return;
        for (SseEmitter emitter : group) {
            Thread.startVirtualThread(() -> close(environmentId, emitter));
        }
    }

    private static void close(long environmentId, SseEmitter emitter) {
        try {
            emitter.complete();
        } catch (RuntimeException e) {
            log.debug("Stream do ambiente {} já estava fechado", environmentId, e);
        }
    }

    @Scheduled(fixedRate = 20, timeUnit = TimeUnit.SECONDS)
    void heartbeat() {
        for (Long environmentId : List.copyOf(streams.keySet())) {
            for (SseEmitter emitter : snapshot(environmentId)) {
                Thread.startVirtualThread(() -> send(environmentId, emitter, SseEmitter.event().comment("ping")));
            }
        }
    }

    private void sendVersion(long environmentId, SseEmitter emitter, long version) {
        send(environmentId, emitter, SseEmitter.event().name("version").data("{\"version\":" + version + "}"));
    }

    private void send(long environmentId, SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
        } catch (IOException | RuntimeException e) {
            // Cliente que saiu: o container encerra a requisição; aqui só paramos de avisar.
            remove(environmentId, emitter);
            log.debug("Stream do ambiente {} removido: {}", environmentId, e.toString());
        }
    }

    private List<SseEmitter> snapshot(long environmentId) {
        Set<SseEmitter> group = streams.get(environmentId);
        return group == null ? List.of() : List.copyOf(group);
    }

    private void remove(long environmentId, SseEmitter emitter) {
        streams.computeIfPresent(environmentId, (id, group) -> {
            group.remove(emitter);
            return group.isEmpty() ? null : group;
        });
    }
}
