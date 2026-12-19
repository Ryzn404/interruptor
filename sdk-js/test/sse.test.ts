import { describe, expect, it } from 'vitest';
import { createSseParser, type SseEvent } from '../src/sse';

function collect() {
  const events: SseEvent[] = [];
  const parser = createSseParser((event) => events.push(event));
  return { events, parser };
}

describe('createSseParser', () => {
  it('junta um evento que chega quebrado em vários pedaços', () => {
    const { events, parser } = collect();
    parser.push('event: vers');
    parser.push('ion\ndata: {"version"');
    parser.push(': 3}\n');
    expect(events).toEqual([]);
    parser.push('\n');
    expect(events).toEqual([{ event: 'version', data: '{"version": 3}' }]);
  });

  it('ignora comentários usados como heartbeat', () => {
    const { events, parser } = collect();
    parser.push(': ping\n\n: ping\n\nevent: version\ndata: 1\n\n');
    expect(events).toEqual([{ event: 'version', data: '1' }]);
  });

  it('aceita fim de linha \\r\\n, inclusive dividido entre pedaços', () => {
    const { events, parser } = collect();
    parser.push('event: version\r\ndata: 7\r');
    parser.push('\n\r\n');
    expect(events).toEqual([{ event: 'version', data: '7' }]);
  });

  it('usa "message" quando o evento não tem nome e junta várias linhas de data', () => {
    const { events, parser } = collect();
    parser.push('data: a\ndata: b\n\n');
    expect(events).toEqual([{ event: 'message', data: 'a\nb' }]);
  });
});
