package dev.interruptor.client;

/** O ruleset de um ambiente mudou e agora está na versão {@code version}. */
public record RulesetChangedEvent(long environmentId, long version) {}
