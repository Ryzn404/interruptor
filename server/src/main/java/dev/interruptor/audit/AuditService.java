package dev.interruptor.audit;

import dev.interruptor.security.CurrentUser;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class AuditService {

    public record Item(long id, Instant createdAt, String actor, AuditAction action, String environment, String flagKey,
            JsonNode before, JsonNode after) {}

    public record AuditPage(List<Item> items, int page, int size, long totalItems) {}

    private final AuditEventRepository events;
    private final JsonMapper json;

    public AuditService(AuditEventRepository events, JsonMapper json) {
        this.events = events;
        this.json = json;
    }

    /** Grava na mesma transação da mudança: ou as duas ficam, ou nenhuma. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(long projectId, String environmentKey, String flagKey, AuditAction action, Object before, Object after) {
        events.save(new AuditEvent(projectId, environmentKey, flagKey, CurrentUser.username(), action,
                before == null ? null : json.writeValueAsString(before),
                after == null ? null : json.writeValueAsString(after)));
    }

    @Transactional(readOnly = true)
    public AuditPage list(long projectId, String flagKey, int page, int size) {
        PageRequest request = PageRequest.of(Math.max(page, 0), Math.clamp(size, 1, 100));
        Page<AuditEvent> result = flagKey == null || flagKey.isBlank()
                ? events.findByProjectIdOrderByCreatedAtDescIdDesc(projectId, request)
                : events.findByProjectIdAndFlagKeyOrderByCreatedAtDescIdDesc(projectId, flagKey, request);
        List<Item> items = result.getContent().stream()
                .map(e -> new Item(e.getId(), e.getCreatedAt(), e.getActor(), e.getAction(), e.getEnvironmentKey(),
                        e.getFlagKey(), tree(e.getBeforeState()), tree(e.getAfterState())))
                .toList();
        return new AuditPage(items, request.getPageNumber(), request.getPageSize(), result.getTotalElements());
    }

    private JsonNode tree(String state) {
        return state == null ? null : json.readTree(state);
    }
}
