package dev.interruptor.client;

/** A chave de SDK de um ambiente deixou de valer: foi girada ou o ambiente foi apagado. */
public record SdkAccessRevokedEvent(long environmentId) {}
