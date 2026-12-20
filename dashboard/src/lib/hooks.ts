import { useMe } from "./api";

/** VIEWER só lê; ADMIN também escreve. Enquanto carrega, não libera escrita. */
export function useCanWrite() {
  const { data } = useMe();
  return data?.role === "ADMIN";
}
