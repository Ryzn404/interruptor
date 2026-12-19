// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { EvaluationContext, InterruptorClient, Ruleset } from '../src/index';
import { evaluate } from '../src/index';
import { InterruptorProvider, useFlag } from '../src/react';
import { flag, ruleset } from './fake-server';

/** Cliente em memória: o teste troca o ruleset e dispara `change`. */
function memoryClient() {
  let current: Ruleset | undefined;
  const listeners = new Set<(keys: string[]) => void>();
  const client = {
    ready: () => Promise.resolve(),
    isEnabled: (key: string, context: EvaluationContext = {}, fallback = false) =>
      current ? evaluate(current.flags[key], context, fallback).value : fallback,
    evaluate: (key: string, context: EvaluationContext = {}, fallback = false) =>
      current ? evaluate(current.flags[key], context, fallback) : { value: fallback, reason: 'CLIENT_NOT_READY' as const },
    on: (_event: string, listener: (keys: string[]) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getRuleset: () => current,
    close: () => undefined,
  } as unknown as InterruptorClient;
  const publish = (next: Ruleset) => {
    current = next;
    for (const listener of listeners) listener(Object.keys(next.flags));
  };
  return { client, publish };
}

function Checkout() {
  const enabled = useFlag('novo-checkout', { userKey: 'u1', country: 'BR' });
  return <p>{enabled ? 'checkout novo' : 'checkout antigo'}</p>;
}

afterEach(cleanup);

describe('useFlag', () => {
  it('mostra o fallback antes do ruleset e se atualiza quando a flag muda', () => {
    const { client, publish } = memoryClient();
    render(
      <InterruptorProvider client={client}>
        <Checkout />
      </InterruptorProvider>,
    );
    expect(screen.getByText('checkout antigo')).toBeTruthy();

    act(() => publish(ruleset(1, [flag('novo-checkout')])));
    expect(screen.getByText('checkout novo')).toBeTruthy();

    act(() => publish(ruleset(2, [flag('novo-checkout', { enabled: false })])));
    expect(screen.getByText('checkout antigo')).toBeTruthy();
  });

  it('respeita o contexto: regra de país que não bate devolve o valor padrão', () => {
    const { client, publish } = memoryClient();
    render(
      <InterruptorProvider client={client}>
        <Checkout />
      </InterruptorProvider>,
    );

    const rules = [{ attribute: 'country', operator: 'in' as const, values: ['PT'] }];
    act(() => publish(ruleset(1, [flag('novo-checkout', { rules })])));

    expect(screen.getByText('checkout antigo')).toBeTruthy();
  });

  it('fora do InterruptorProvider lança um erro que explica o que fazer', () => {
    const original = console.error;
    console.error = () => undefined;
    try {
      expect(() => render(<Checkout />)).toThrow(/InterruptorProvider/);
    } finally {
      console.error = original;
    }
  });
});
