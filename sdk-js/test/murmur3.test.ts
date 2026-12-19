import { describe, expect, it } from 'vitest';
import { bucketOf, murmur3_32 } from '../src/index';
import { conformance } from './conformance-file';

describe('murmur3_32', () => {
  it.each(conformance.hash.vectors)('hash de $input (seed $seed) = 0x$hex', ({ input, seed, expected }) => {
    expect(murmur3_32(input, seed)).toBe(expected);
  });
});

describe('bucketOf', () => {
  it.each(conformance.hash.buckets)('$flagKey:$userKey cai no bucket $expected', ({ flagKey, userKey, expected }) => {
    expect(bucketOf(flagKey, userKey)).toBe(expected);
  });

  it('distribui usuários de forma uniforme: rollout de 30% alcança entre 28% e 32%', () => {
    let inside = 0;
    for (let i = 0; i < 10_000; i++) {
      if (bucketOf('distribuicao', `usuario-${i}`) < 30) inside++;
    }
    expect(inside).toBeGreaterThanOrEqual(2_800);
    expect(inside).toBeLessThanOrEqual(3_200);
  });
});
