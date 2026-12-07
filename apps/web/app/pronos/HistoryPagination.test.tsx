import type { PredictionHistoryOptions } from "@repo/db";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { historyHref } from "./history-href";
import { HistoryPagination } from "./HistoryPagination";

const QUERY: PredictionHistoryOptions = {
  page: 2,
  pageSize: 25,
  filter: "rates",
  sort: "recents",
};

function render(page: number, pageCount: number): string {
  return renderToStaticMarkup(
    <HistoryPagination
      page={page}
      pageCount={pageCount}
      pageHref={(target) => historyHref({ ...QUERY, page: target })}
    />,
  );
}

describe("HistoryPagination", () => {
  it("n'affiche rien quand tout tient sur une page", () => {
    expect(render(1, 1)).toBe("");
    expect(render(1, 0)).toBe("");
  });

  it("construit les liens précédent et suivant avec la fonction reçue", () => {
    const html = render(2, 3);
    expect(html).toContain('href="/pronos?par-page=25&amp;resultat=rates#historique"');
    expect(html).toContain('href="/pronos?page=3&amp;par-page=25&amp;resultat=rates#historique"');
    expect(html).toContain('rel="prev"');
    expect(html).toContain('rel="next"');
    expect(html).toContain("Page 2 sur 3");
  });

  it("n'a pas de lien précédent sur la première page", () => {
    const html = render(1, 3);
    expect(html).not.toContain("Précédent");
    expect(html).toContain("Suivant");
  });

  it("n'a pas de lien suivant sur la dernière page", () => {
    const html = render(3, 3);
    expect(html).toContain("Précédent");
    expect(html).not.toContain("Suivant");
  });

  it("nomme la navigation « Pages de l’historique » par défaut, ou avec le nom reçu", () => {
    expect(render(1, 2)).toContain('aria-label="Pages de l’historique"');
    const html = renderToStaticMarkup(
      <HistoryPagination page={1} pageCount={2} pageHref={String} label="Pages des pronos" />,
    );
    expect(html).toContain('aria-label="Pages des pronos"');
  });
});
