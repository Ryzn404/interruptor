export const API_URL = process.env.INTERRUPTOR_API_URL ?? "http://localhost:8080";
export const TOKEN_COOKIE = "interruptor_token";
/** Sem isto, um servidor que aceita a conexão e não responde deixaria a tela esperando por minutos. */
export const API_TIMEOUT_MS = 15_000;
