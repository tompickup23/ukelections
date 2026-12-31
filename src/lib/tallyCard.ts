/**
 * The picture a reader saves from the league table: 1080 by 1350, for a phone.
 *
 * Drawn from the same rows as the table on the page, so it holds whatever dates
 * and view the reader chose. It always carries the dates counted, the site and
 * the source, because it leaves the page behind. No text is under 30 pixels.
 * Colours are fixed here: a picture has no light or dark theme of its own.
 */
import { ADJUSTED, NET_KEY, barTop, isGroup, leagueSpan, leagueTitle, pictureName, pollsScale, signedTenth, type League, type LeagueRow, type PollsRow, type TableView } from "./tallyLeague";
import { dayAfter } from "../../scripts/lib/byelection-tally.mjs";
import { esc, signed, type TallySeries } from "./tallyOverTime";

export const CARD = { width: 1080, height: 1350 };
const [W, H, EDGE] = [CARD.width, CARD.height, 56];
const INK = "#171b1f", SOFT = "#545c63", PAPER = "#f6f2ea", RULE = "#dcd3c1", GROUND = "#0f1317", ON_GROUND = "#f4f6f7", QUIET = "#c4ccd2", BRIGHT = "#e3d9c3", BAND = "#cfc6b3";
/** Drawn round every party colour, so a pale one shows on the pale ground. */
const RIM = `stroke="${INK}" stroke-opacity=".45" stroke-width="1.5"`;
const MARK = `<rect x="2" y="2" width="36" height="44" rx="5" fill="${BRIGHT}"/><path d="M12 17l16 16M28 17L12 33" stroke="${GROUND}" stroke-width="6.5" stroke-linecap="round" fill="none"/>`;
function wrap(text: string, most: number): string[] {
  const lines = [""];
  for (const word of text.split(" ")) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (next.length > most && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

const text = (x: number, y: number, words: string | number, size: number, more = "") => `<text x="${x}" y="${y}" font-size="${size}" ${more}>${esc(String(words))}</text>`;
const END = 'text-anchor="end"', BOLD = 'font-weight="600"';
// A family whose name holds a digit must be in quotes, or the browser drops it.
const SERIF = `font-family="'Source Serif 4', serif" font-weight="600"`;
const axis = (x: number, h: number) => `<rect x="${x - 0.75}" y="0" width="1.5" height="${h}" fill="${INK}"/>`;

/** `fonts` is @font-face rules with the font files inside them: a picture cannot fetch one. */
export function cardSvg(series: TallySeries, l: League, view: TableView, fonts = ""): string {
  const rows: Array<LeagueRow | PollsRow> = view === "polls" ? l.polls ?? [] : l.rows;
  const wins = view === "net" && !l.changes;
  const title = wrap(leagueTitle(series, l, view), 33);
  const small = title.length > 2;
  const step = small ? 60 : 67;
  const base = 172 + (title.length - 1) * step;
  const bandEnd = base + 108;
  const archive = dayAfter(l.start) <= series.league!.archiveTo;
  const source = archive ? "Democracy Club, Local Elections Archive Project" : "Democracy Club, councils' declarations";
  const foot = view === "polls"
    ? ["Coloured dot: the result. Black line: what national polls pointed to.", "Grey band: if the polls were right, nine in ten results fall here.", ADJUSTED, "Sources: Democracy Club, councils; polls listed on Wikipedia."]
    : [...(l.ranked ? [] : ["Too few contests to compare parties: alphabetical order."]),
      ...(wins ? ["A win is one seat filled at a by-election."] : [`${NET_KEY.slice(0, -1)}, against the party holding`, `the seat when it fell vacant${l.known < l.contests ? ` (known for ${l.known} of ${l.contests})` : ""}.`]),
      `Source: ${source}.`];

  const top = bandEnd + 68;
  const footTop = H - 34 - (foot.length - 1) * 37 - 30;
  const step2 = Math.min(92, (footTop - 24 - top) / Math.max(1, rows.length));
  const size = Math.max(30, Math.min(38, Math.floor(step2 * 0.62)));
  const [right, heads] = [W - EDGE, bandEnd + 50];
  const max = barTop(l.rows);
  const [low, high] = pollsScale(l.polls ?? []);

  const drawn = rows.map((r, i) => {
    const y = top + i * step2;
    const mid = y + step2 / 2 + size * 0.34;
    const group = isGroup(r.key) && !isGroup(rows[i - 1]?.key ?? "");
    const bh = Math.min(38, step2 * 0.56);
    const by = (step2 - bh) / 2;
    const big = Math.min(52, step2 * 0.82);
    let out = `<rect x="${EDGE}" y="${group ? y - 2 : y}" width="${W - 2 * EDGE}" height="${group ? 4 : 1.5}" fill="${group ? INK : RULE}"/>`
      + `<rect x="${EDGE}" y="${y + by}" width="12" height="${bh}" rx="2" fill="${r.colour}" ${RIM}/>${text(EDGE + 28, mid, pictureName(r.key), size, BOLD)}`;
    if ("polls" in r) {
      const [x0, wide] = [400, 330];
      const x = (v: number) => ((v - low) / (high - low)) * wide;
      const R = Math.min(19, step2 * 0.27);
      out += `<g transform="translate(${x0} ${y})">${axis(x(0), step2)}<rect x="${x(r.low)}" y="${step2 / 2 - R}" width="${x(r.high) - x(r.low)}" height="${R * 2}" rx="6" fill="${BAND}"/>`
        + `<rect x="${x(r.polls) - 3}" y="${step2 / 2 - R * 1.45}" width="6" height="${R * 2.9}" fill="${INK}"/><circle cx="${x(r.net)}" cy="${step2 / 2}" r="${R * 0.85}" fill="${r.colour}" stroke="${PAPER}" stroke-width="4"/><circle cx="${x(r.net)}" cy="${step2 / 2}" r="${R * 0.85 - 2}" fill="none" ${RIM}/></g>`
        + text(840, mid, signedTenth(r.polls), size, `${END} fill="${SOFT}"`) + text(right, mid + 4, signed(r.net), big, `${SERIF} ${END}`);
    } else if (wins) {
      const wide = 330;
      out += `<rect x="400" y="${y + by}" width="${(r.won / max) * wide}" height="${bh}" fill="${r.colour}" ${r.won ? RIM : ""}/>`
        + text(840, mid + 4, r.won.toLocaleString("en-GB"), big, `${SERIF} ${END}`) + text(right, mid, r.stood.toLocaleString("en-GB"), size, `${END} fill="${SOFT}"`);
    } else {
      // Room beside each bar for its number.
      const [centre, unit] = [648, 98 / max];
      const [lost, gained] = [r.lost! * unit, r.gained! * unit];
      out += text(468, mid, r.won, size, END)
        + `<g transform="translate(0 ${y})"><rect x="${centre - lost}" y="${by}" width="${lost}" height="${bh}" fill="${r.colour}" fill-opacity=".22" ${lost ? RIM : ""}/><rect x="${centre}" y="${by}" width="${gained}" height="${bh}" fill="${r.colour}" ${gained ? RIM : ""}/>${axis(centre, step2)}</g>`
        + text(centre - lost - 9, mid, r.lost!, size - 2, END) + text(centre + gained + 9, mid, r.gained!, size - 2) + text(right, mid + 4, signed(r.net!), big, `${SERIF} ${END}`);
    }
    return out;
  }).join("");

  const columns = view === "polls" ? text(840, heads, "Polls", 30, END) + text(right, heads, "Result", 30, END)
    : wins ? text(840, heads, "Won", 30, END) + text(right, heads, "Stood in", 30, END)
      : text(468, heads, "Won", 30, END) + text(638, heads, "Lost", 30, END) + text(658, heads, "Gained", 30) + text(right, heads, "Net", 30, END);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Source Sans 3', sans-serif" fill="${INK}">${fonts ? `<style>${fonts}</style>` : ""}`
    + `<rect width="${W}" height="${H}" fill="${PAPER}"/><rect width="${W}" height="${bandEnd}" fill="${GROUND}"/><rect width="${W}" height="12" fill="${BRIGHT}"/>`
    + `<g transform="translate(${EDGE - 2} 48) scale(.9)">${MARK}</g><g fill="${ON_GROUND}">${text(EDGE + 48, 82, "UK Elections", 32, SERIF)}${title.map((line, i) => text(EDGE, 172 + i * step, line, small ? 54 : 61, `${SERIF} letter-spacing="-1"`)).join("")}</g>`
    + `<g fill="${BRIGHT}">${text(right, 82, "ukelections.co.uk", 30, `${BOLD} ${END}`)}</g><g fill="${QUIET}">${text(EDGE, base + 60, leagueSpan(l, view), 32)}</g>`
    + `<g fill="${SOFT}">${columns}</g>${drawn}<rect x="${EDGE}" y="${top + rows.length * step2}" width="${W - 2 * EDGE}" height="1.5" fill="${RULE}"/>`
    + `<g fill="${SOFT}">${foot.map((line, i) => text(EDGE, H - 34 - (foot.length - 1 - i) * 37, line, 30)).join("")}</g></svg>`;
}

/** Names the dates counted, so two saved pictures never share a name. */
export const cardFile = (l: League, view: TableView) => `uk-elections-${view === "polls" ? "against-the-polls" : l.changes ? "seats-gained-and-lost" : "seats-won"}-${dayAfter(l.start)}-to-${l.end}.png`;
