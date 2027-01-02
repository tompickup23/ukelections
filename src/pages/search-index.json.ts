import type { APIRoute } from "astro";
import { getPublicSearchEntries } from "../lib/site";
import { loadAreaLookup } from "../lib/areaLookupData";

export const prerender = true;
export const GET: APIRoute = () => {
  const index = loadAreaLookup();
  const entries = new Map(getPublicSearchEntries().map(entry => [entry.href, { ...entry } as Record<string, unknown>]));
  for (const lookup of [...index.constituencies, ...index.wards, ...index.councils]) {
    entries.set(lookup.href, {
      title: lookup.name, description: lookup.secondary, kind: "page", priority: 0,
      ...entries.get(lookup.href), href: lookup.href, lookup,
    });
  }
  for (const district of index.districts) {
    // A council listed by its 2027 page is filed under that address.
    const entry = entries.get(district.href) ?? entries.get(district.href_2027 ?? "");
    if (entry) entry.district = district;
  }
  return new Response(JSON.stringify([...entries.values()]), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
