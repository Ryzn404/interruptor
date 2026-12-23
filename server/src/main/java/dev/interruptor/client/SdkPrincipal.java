package dev.interruptor.client;

/** Quem chama a API de cliente: o ambiente dono da chave de SDK enviada. */
public record SdkPrincipal(long environmentId, String projectKey, String environmentKey, String sdkKey) {}
