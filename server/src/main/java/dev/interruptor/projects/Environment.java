package dev.interruptor.projects;

import dev.interruptor.common.Timestamps;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.DynamicUpdate;

/** @DynamicUpdate grava só as colunas alteradas: girar a chave não regrava uma versão antiga. */
@Entity
@DynamicUpdate
@Table(name = "environment")
public class Environment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id")
    private Project project;

    @Column(name = "env_key", nullable = false, length = 64)
    private String key;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(name = "sdk_key", nullable = false, unique = true, length = 128)
    private String sdkKey;

    /** Sobe a cada mudança no ruleset; vira o ETag da API de cliente. */
    @Column(name = "ruleset_version", nullable = false)
    private long rulesetVersion;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Environment() {}

    public Environment(Project project, String key, String name, String sdkKey, int sortOrder) {
        this.project = project;
        this.key = key;
        this.name = name;
        this.sdkKey = sdkKey;
        this.sortOrder = sortOrder;
        this.rulesetVersion = 1;
        this.createdAt = Timestamps.now();
    }

    public Long getId() {
        return id;
    }

    public Project getProject() {
        return project;
    }

    public String getKey() {
        return key;
    }

    public String getName() {
        return name;
    }

    public String getSdkKey() {
        return sdkKey;
    }

    void replaceSdkKey(String sdkKey) {
        this.sdkKey = sdkKey;
    }

    public long getRulesetVersion() {
        return rulesetVersion;
    }

    public int getSortOrder() {
        return sortOrder;
    }
}
