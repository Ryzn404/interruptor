package dev.interruptor.flags;

import dev.interruptor.common.Timestamps;
import dev.interruptor.evaluation.FlagDefinition;
import dev.interruptor.evaluation.Rule;
import dev.interruptor.projects.Environment;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;

/** Estado de uma flag em um ambiente. */
@Entity
@Table(name = "flag_config")
public class FlagConfig {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "flag_id")
    private Flag flag;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "environment_id")
    private Environment environment;

    @Column(nullable = false)
    private boolean enabled;

    @Column(name = "default_value", nullable = false)
    private boolean defaultValue;

    @Column(name = "rollout_percentage", nullable = false)
    private int rolloutPercentage;

    @Convert(converter = RuleListConverter.class)
    @Column(nullable = false, length = 65535)
    private List<Rule> rules;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected FlagConfig() {}

    /** Flag nova: desligada, valor padrão false, rollout 100 e sem regras. */
    public static FlagConfig initial(Flag flag, Environment environment) {
        FlagConfig config = new FlagConfig();
        config.flag = flag;
        config.environment = environment;
        config.rolloutPercentage = 100;
        config.rules = List.of();
        config.updatedAt = Timestamps.now();
        return config;
    }

    void apply(Boolean enabled, Boolean defaultValue, Integer rolloutPercentage, List<Rule> rules) {
        if (enabled != null) this.enabled = enabled;
        if (defaultValue != null) this.defaultValue = defaultValue;
        if (rolloutPercentage != null) this.rolloutPercentage = rolloutPercentage;
        if (rules != null) this.rules = List.copyOf(rules);
    }

    void touch() {
        this.updatedAt = Timestamps.now();
    }

    public FlagDefinition toDefinition() {
        return new FlagDefinition(flag.getKey(), enabled, defaultValue, rolloutPercentage, rules);
    }

    public Flag getFlag() {
        return flag;
    }

    public Environment getEnvironment() {
        return environment;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public boolean isDefaultValue() {
        return defaultValue;
    }

    public int getRolloutPercentage() {
        return rolloutPercentage;
    }

    public List<Rule> getRules() {
        return rules;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
