/** Sem a barra do fim, comum em endereço copiado: o servidor recusa `//api`, e o login culparia a senha. */
export const API_URL = (process.env.INTERRUPTOR_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");
export const TOKEN_COOKIE = "interruptor_token";
export const DEVICE_COOKIE = "interruptor_device";
/** Sem isto, um servidor que aceita a conexão e não responde deixaria a tela esperando por minutos. */
export const API_TIMEOUT_MS = 15_000;
/** O mesmo limite do servidor. */
const MAX_BODY_BYTES = 1_000_000;

/** Corpo do pedido, ou `null` se passar do limite. Lê aos poucos: o login é público e não pode encher a memória. */
export async function readBody(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}
