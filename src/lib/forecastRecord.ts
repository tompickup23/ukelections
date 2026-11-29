/**
 * Page-side access to the forecast record (data/transparency/model-record.json,
 * written by scripts/build-model-record.mjs).
 *
 * The council by-election card is the one part not stored in the file: it is
 * resolved here from the scoreboard ledger at build time, so it moves as
 * results land, with live and retrospective entries never mixed.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadScoreboard } from "./byelectionScoreboard";

export const FORECAST_RECORD_PATH = "/forecast-record/";
export const MODEL_RECORD_FILE = "data/transparency/model-record.json";

let cache: any = null;

export function loadModelRecord(): any {
  if (!cache) cache = JSON.parse(readFileSync(path.join(process.cwd(), MODEL_RECORD_FILE), "utf8"));
  return cache;
}

/** Fill a test card that reads from the ledger, or return it unchanged. */
export function resolveLedgerSide(side: any, board: any): any {
  if (!side?.from_ledger) return side;
  const block = (board?.[side.from_ledger] || []).find((b: any) => b.forecaster === side.forecaster);
  if (!block || !block.score?.contests) return { ...side, called: null, of: null };
  return { ...side, called: block.score.called, of: block.score.contests, pending: block.pending ?? 0 };
}

export function resolvedTests(record: any = loadModelRecord(), board: any = loadScoreboard()): any[] {
  return (record.tests || []).map((t: any) => ({
    ...t,
    live: resolveLedgerSide(t.live, board),
    backtest: resolveLedgerSide(t.backtest, board),
  }));
}

/** "1,623 of 2,897 (56.0%)": the count first, the rate never alone. */
export function countWithShare(called: number | null, of: number | null): string {
  if (called == null || !of) return "";
  return `${called.toLocaleString("en-GB")} of ${of.toLocaleString("en-GB")} (${((100 * called) / of).toFixed(1)}%)`;
}

export type RecordKind = "live" | "backtest" | "rival";
export interface RecordRow {
  label: string;
  value: number | null;
  display?: string | null;
  kind: RecordKind;
  note?: string | null;
  blank?: string | null;
  word?: string | null;
}

const GH = "https://github.com/tompickup23/ukelections";
const share = (called: number | null, of: number | null) => (called == null || !of ? null : (100 * called) / of);

/** A short citation for a source key: publisher (year), or a repository file. */
export function cite(record: any, key: string | null | undefined): { text: string; href: string | null } {
  if (!key) return { text: "", href: null };
  if (key.startsWith("research:")) {
    const r = record.research_figures?.[key.slice(9)];
    if (!r) return { text: key, href: null };
    return { text: `${r.file}, PR ${r.pr}`, href: r.url };
  }
  const s = record.sources?.[key];
  if (!s) return { text: key, href: null };
  if (s.publisher === "UK Elections") return { text: s.location, href: s.url ?? `${GH}/blob/main/${s.location}` };
  const year = (String(s.date).match(/\d{4}/) || ["n.d."])[0];
  return { text: `${s.publisher} (${year})`, href: s.url ?? null };
}

/** One chart per measure, every stage a row, blank where never scored. */
export function stageCharts(record: any): { measure: any; rows: RecordRow[] }[] {
  const stages = record.stages || [];
  return (record.measures || []).map((m: any) => ({
    measure: m,
    rows: stages.map((st: any): RecordRow => {
      const c = st.cells.find((x: any) => x.measure === m.id);
      return {
        label: st.label,
        value: c ? share(c.called, m.of) : null,
        display: c ? countWithShare(c.called, m.of) : null,
        kind: (c?.kind ?? st.kind) as RecordKind,
        note: c?.note ?? null,
        word: c?.word ?? null,
        blank: "not scored on this measure",
      };
    }),
  }));
}

const RIVAL_KIND: Record<string, RecordKind> = { rival: "rival", site_live: "live", site_backtest: "backtest" };

/** A rival row that reads the site's live record from the ledger, filled at build time. */
export function resolveRivalRow(r: any, board: any): any {
  if (!r?.from_ledger) return r;
  const block = (board?.[r.from_ledger] || []).find((b: any) => b.forecaster === r.ledger_forecaster);
  if (!block || !block.score?.contests) return { ...r, value: null, display: null };
  const { called, contests } = block.score;
  return { ...r, value: (100 * called) / contests, display: countWithShare(called, contests) };
}

/** One chart per rival measure that has rows; a measure with none renders nothing. */
export function rivalCharts(record: any, board: any = null): { m: any; rows: RecordRow[] }[] {
  return (record.rivals || [])
    .filter((m: any) => (m.rows || []).length > 0)
    .map((m: any) => ({
      m,
      rows: m.rows.map((raw: any): RecordRow => {
        const r = resolveRivalRow(raw, board);
        const c = cite(record, r.source);
        return {
          label: r.forecaster,
          value: r.value,
          display: r.display,
          blank: "no scored entries yet",
          kind: RIVAL_KIND[r.kind] ?? "rival",
          note: `${r.coverage}${r.comparable_with_uke ? "; comparable with this site's figure" : ""}${r.carried ? `; carried from ${r.carried}, not checked since` : ""}. Source: ${c.text}`,
        };
      }),
    }));
}
