import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlaygroundPage from "./page";

vi.mock("next/navigation", () => ({ useParams: () => ({ project: "loja" }) }));

const created = vi.hoisted(() => [] as { sdkKey: string; close: ReturnType<typeof vi.fn> }[]);
vi.mock("interruptor-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("interruptor-sdk")>();
  return {
    ...actual,
    createClient: ({ sdkKey }: { sdkKey: string }) => {
      const close = vi.fn();
      created.push({ sdkKey, close });
      return {
        ready: () => Promise.resolve(),
        isEnabled: () => false,
        evaluate: (_k: string, _c: unknown, fallback = false) => ({ value: fallback, reason: "CLIENT_NOT_READY" }),
        on: () => () => undefined,
        getRuleset: () => undefined,
        close,
      };
    },
  };
});

const environments = [
  { key: "staging", name: "Staging", sdkKey: "sdk-staging", version: 1 },
  { key: "production", name: "Produção", sdkKey: "sdk-production", version: 1 },
];

afterEach(() => {
  cleanup();
  created.length = 0;
  vi.unstubAllGlobals();
});

describe("Playground", () => {
  it("fecha o cliente anterior ao trocar de ambiente e o atual ao sair", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify(environments), { status: 200, headers: { "content-type": "application/json" } }))));
    const { unmount } = render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <PlaygroundPage />
      </SWRConfig>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(created.map((c) => c.sdkKey)).toEqual(["sdk-production"]);

    await userEvent.selectOptions(screen.getByLabelText("Ambiente"), "staging");
    expect(created.map((c) => c.sdkKey)).toEqual(["sdk-production", "sdk-staging"]);
    expect(created[0].close).toHaveBeenCalledTimes(1);
    expect(created[1].close).not.toHaveBeenCalled();

    unmount();
    expect(created[1].close).toHaveBeenCalledTimes(1);
  });
});
