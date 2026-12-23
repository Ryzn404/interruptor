import { redirect } from "next/navigation";
import { expect, it, vi } from "vitest";
import ProjectPage from "./page";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

it("o endereço do projeto, sem seção, abre as flags", async () => {
  await ProjectPage({ params: Promise.resolve({ project: "loja" }) });
  expect(redirect).toHaveBeenCalledWith("/p/loja/flags");
});
