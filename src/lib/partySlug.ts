/** The address form of a party name. An apostrophe is dropped, and so are initials in brackets. */
export const partySlug = (party: string) => party.replace(/\s*\([^)]*\)/g, "").replace(/['’]/g, "").toLowerCase()
  .normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
