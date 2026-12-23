// Endereço do servidor para quem está no navegador. Sem a variável (dev), é o mesmo computador que serve o painel:
// assim o celular que o abre pelo IP da rede também acha o servidor.
export const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_INTERRUPTOR_API_URL ?? `http://${typeof location === "undefined" ? "localhost" : location.hostname}:8080`;
