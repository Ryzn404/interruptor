import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/index';
import { conformance } from './conformance-file';

describe('conformidade: conformance/cases.json', () => {
  it('o arquivo tem casos', () => {
    expect(conformance.cases.length).toBeGreaterThan(30);
  });

  it.each(conformance.cases)('$name', ({ flag, context, fallback, expected }) => {
    expect(evaluate(flag ?? undefined, context, fallback ?? false)).toEqual(expected);
  });
});
