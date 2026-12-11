// Hash routes, no router library: the static build works from any sub-path.

import { useEffect, useState } from "react";

export const PAGES = [
  { id: "flux", label: "Flux" },
  { id: "verificare", label: "Verificare" },
  { id: "prezentare", label: "Prezentare" },
  { id: "test", label: "Test" },
  { id: "adoptie", label: "Adopție" },
  { id: "despre", label: "Despre" },
] as const;

export type PageId = (typeof PAGES)[number]["id"];

export interface Route {
  page: PageId;
  /** A claim id on Verificare, a slide id on Prezentare. */
  param: string | null;
}

const isPage = (s: string): s is PageId => PAGES.some((p) => p.id === s);

export function parseHash(hash: string): Route {
  const [page = "", param] = hash.replace(/^#\/?/, "").split("/");
  return { page: isPage(page) ? page : "flux", param: param ? decodeURIComponent(param) : null };
}

export function hrefFor(page: PageId, param?: string | null): string {
  return `#/${page}${param ? `/${encodeURIComponent(param)}` : ""}`;
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    if (!window.location.hash) window.history.replaceState(null, "", "#/flux");
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function navigate(page: PageId, param?: string | null): void {
  const next = hrefFor(page, param);
  if (window.location.hash !== next) window.location.hash = next;
}
