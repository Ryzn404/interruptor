import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import RootLayout, { metadata } from "./layout";

it("o tradutor do navegador não mexe no painel", () => {
  const html = renderToStaticMarkup(<RootLayout>conteúdo</RootLayout>);
  expect(html).toMatch(/^<html[^>]* translate="no"/);
  expect(metadata.other).toEqual({ google: "notranslate" });
});
