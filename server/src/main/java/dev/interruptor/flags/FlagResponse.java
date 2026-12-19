package dev.interruptor.flags;

import dev.interruptor.evaluation.Rule;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Uma flag com a configuração de cada ambiente, na ordem dos ambientes. */
public record FlagResponse(String key, String name, String description, Instant createdAt,
        Map<String, ConfigResponse> environments) {

    public record ConfigResponse(boolean enabled, boolean defaultValue, int rolloutPercentage, List<Rule> rules,
            Instant updatedAt) {
        static ConfigResponse of(FlagConfig c) {
            return new ConfigResponse(c.isEnabled(), c.isDefaultValue(), c.getRolloutPercentage(), c.getRules(), c.getUpdatedAt());
        }
    }
}
