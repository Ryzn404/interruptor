const encoder = new TextEncoder();

const C1 = 0xcc9e2d51;
const C2 = 0x1b873593;

function scramble(k: number): number {
  k = Math.imul(k, C1);
  k = (k << 15) | (k >>> 17);
  return Math.imul(k, C2);
}

/**
 * MurmurHash3 x86 de 32 bits sobre os bytes UTF-8 do texto.
 * Devolve um inteiro sem sinal (0 a 2^32 - 1), igual ao `Murmur3.hash32` do servidor Java.
 */
export function murmur3_32(input: string, seed = 0): number {
  const data = encoder.encode(input);
  const length = data.length;
  const blocks = length >>> 2;
  let h = seed >>> 0;

  for (let i = 0; i < blocks; i++) {
    const o = i * 4;
    const k = data[o]! | (data[o + 1]! << 8) | (data[o + 2]! << 16) | (data[o + 3]! << 24);
    h ^= scramble(k);
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }

  const tail = blocks * 4;
  let k = 0;
  switch (length & 3) {
    case 3:
      k ^= data[tail + 2]! << 16;
    // falls through
    case 2:
      k ^= data[tail + 1]! << 8;
    // falls through
    case 1:
      k ^= data[tail]!;
      h ^= scramble(k);
  }

  h ^= length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Grupo de 0 a 99 em que o usuário cai para esta flag. O mesmo par sempre dá o mesmo grupo. */
export function bucketOf(flagKey: string, userKey: string): number {
  return murmur3_32(`${flagKey}:${userKey}`) % 100;
}
