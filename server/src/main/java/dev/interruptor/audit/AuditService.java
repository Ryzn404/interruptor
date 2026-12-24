package dev.interruptor.audit;

import dev.interruptor.security.CurrentUser;
import jakarta.persistence.criteria.Predicate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class AuditService {

    public record Item(long id, Instant createdAt, String actor, AuditAction action, String project, String environment,
            String flagKey, JsonNode before, JsonNode after) {}

    public record AuditPage(List<Item> items, boolean hasMore) {}

    private static final int MAX_PAGE_SIZE = 100;

    private final AuditEventRepository events;
    private final JsonMapper json;

    public AuditService(AuditEventRepository events, JsonMapper json) {
        this.events = events;
        this.json = json;
    }

    /** Grava na mesma transação da mudança: ou as duas ficam, ou nenhuma. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(String projectKey, String environmentKey, String flagKey, AuditAction action, Object before, Object after) {
        events.save(new AuditEvent(projectKey, environmentKey, flagKey, CurrentUser.username(), action,
                before == null ? null : json.writeValueAsString(before),
                after == null ? null : json.writeValueAsString(after)));
    }

    /**
     * Do mais novo para o mais antigo, a partir do evento {@code before} (o último da página
     * anterior). Com número de página, um evento novo empurraria os outros e repetiria itens.
     */
    @Transactional(readOnly = true)
    public AuditPage list(String projectKey, String flagKey, Long before, int size) {
        int pageSize = Math.clamp(size, 1, MAX_PAGE_SIZE);
        Specification<AuditEvent> filter = (event, query, cb) -> {
            List<Predicate> where = new ArrayList<>();
            if (hasText(projectKey)) where.add(cb.equal(event.get("projectKey"), projectKey));
            if (hasText(flagKey)) where.add(cb.equal(event.get("flagKey"), flagKey));
            if (before != null) where.add(cb.lessThan(event.get("id"), before));
            return cb.and(where);
        };
        // Um a mais que a página, só para saber se ainda há o que carregar.
        List<AuditEvent> found = events.findBy(filter,
                query -> query.sortBy(Sort.by("id").descending()).limit(pageSize + 1).all());
        List<Item> items = found.stream().limit(pageSize).map(this::item).toList();
        return new AuditPage(items, found.size() > pageSize);
    }

    /** As flags que aparecem no histórico do projeto, inclusive as que já foram apagadas. */
    @Transactional(readOnly = true)
    public List<String> flagKeys(String projectKey) {
        return events.findFlagKeys(projectKey);
    }

    private Item item(AuditEvent e) {
        return new Item(e.getId(), e.getCreatedAt(), e.getActor(), e.getAction(), e.getProjectKey(), e.getEnvironmentKey(),
                e.getFlagKey(), tree(e.getBeforeState()), tree(e.getAfterState()));
    }

    private JsonNode tree(String state) {
        return state == null ? null : json.readTree(state);
    }

    private static boolean hasText(String text) {
        return text != null && !text.isBlank();
    }
}
