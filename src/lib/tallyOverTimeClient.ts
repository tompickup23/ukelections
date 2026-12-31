/**
 * The controls of the chart over time. All counting and drawing is in
 * tallyOverTime.ts; this file only reads the controls and puts the result on
 * the page. If anything here throws, the chart the build drew stays as it was.
 */
import {
  MEASURES, captionOf, countDays, dayNumber, isoOf, longDate, readHash, renderParties, renderPlot, renderTable, settle, slugOf, startOf, viewOf, writeHash,
  type State, type TallySeries,
} from "./tallyOverTime";
import { leagueContests, leagueOf, leagueSpan, leagueTitle, renderPanel, type League, type TableView } from "./tallyLeague";

export function initTallyOverTime(root: HTMLElement): void {
  const find = <E extends HTMLElement = HTMLElement>(part: string) => root.querySelector<E>(`[data-tot="${part}"]`)!;
  const series: TallySeries = JSON.parse(find("series").textContent!);
  const days = countDays(series);
  const own: State = { start: root.dataset.start!, end: root.dataset.end!, measure: MEASURES[0].id, hidden: root.dataset.hidden?.split(".") ?? [] };
  let state = readHash(series, location.hash, own) ?? own;

  const [startRange, endRange, startDate, endDate] = ["start-range", "end-range", "start-date", "end-date"].map((p) => find<HTMLInputElement>(p));
  const summary = find("summary");
  const track = find("track");
  const copied = find("copied");
  const manual = find<HTMLInputElement>("manual");
  const first = dayNumber(series.first);
  const last = dayNumber(series.last);
  for (const input of [startRange, endRange]) Object.assign(input, { min: String(first), max: String(last), step: "1" });
  startDate.min = series.first; startDate.max = isoOf(last - 1);
  endDate.min = isoOf(first + 1); endDate.max = series.last;

  const same = (a: State, b: State) => writeHash(a) === writeHash(b);
  /** The league table, where this page has one. */
  const table = series.league ? root.querySelector<HTMLElement>('[data-tot="league"]') : null;
  const contests = table ? leagueContests(series) : [];
  const save = table ? find<HTMLButtonElement>("save") : null;
  let league: League | null = null;
  let open: string | null = null;
  const tableView = (): TableView => (state.table === "polls" ? "polls" : "net");
  function drawLeague(): void {
    if (!table) return;
    if (!league || league.start !== state.start || league.end !== state.end) league = leagueOf(series, days, contests, state.start, state.end);
    const shown = tableView();
    find("league-title").textContent = leagueTitle(series, league, shown);
    find("league-span").textContent = leagueSpan(league, shown);
    table.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.view === shown));
      if (b.dataset.view === "net") b.textContent = league!.changes ? "Gained and lost" : "Won";
    });
    table.querySelectorAll<HTMLElement>("[data-panel]").forEach((p) => {
      p.hidden = p.dataset.panel !== shown;
      p.innerHTML = p.hidden ? "" : renderPanel(series, league!, shown, contests, { live: true, open });
    });
    save!.hidden = !league.contests || (shown === "polls" && !league.polls);
  }

  /** `parties` false keeps the buttons in place, so the one in use keeps the focus. */
  function draw(parties = true): void {
    const view = viewOf(series, days, state);
    find("plot").innerHTML = renderPlot(series, view);
    find("table").innerHTML = renderTable(series, days, view);
    find("title").textContent = view.measure.title;
    find("caption").textContent = captionOf(series, view);
    if (summary.textContent !== view.sentence) summary.textContent = view.sentence;
    const list = find("parties");
    if (parties) list.innerHTML = renderParties(view, true);
    else list.querySelectorAll<HTMLElement>("[data-party]").forEach((b) => b.setAttribute("aria-pressed", String(!state.hidden.includes(b.dataset.party!))));

    drawLeague();
    const [a, b] = [dayNumber(state.start), dayNumber(state.end)];
    startRange.value = String(a); endRange.value = String(b);
    startRange.setAttribute("aria-valuetext", `after ${longDate(state.start)}`);
    endRange.setAttribute("aria-valuetext", `to ${longDate(state.end)}`);
    // Where the two handles meet, the one that still has room to move is on top.
    startRange.classList.toggle("on-top", a > (first + last) / 2);
    if (document.activeElement !== startDate) startDate.value = state.start;
    if (document.activeElement !== endDate) endDate.value = state.end;
    track.style.setProperty("--from", String((a - first) / (last - first)));
    track.style.setProperty("--to", String((b - first) / (last - first)));

    const at = startOf(series, state);
    root.querySelectorAll<HTMLAnchorElement>(".tally-presets a").forEach((link) => {
      const here = new URL(link.href).pathname;
      if (at?.path === here) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    root.querySelectorAll<HTMLInputElement>('input[name="tot-measure"]').forEach((r) => { r.checked = r.value === state.measure; });

    const moved = state.start !== own.start || state.end !== own.end;
    find("moved").hidden = !moved;
    const page = find<HTMLAnchorElement>("page");
    const other = moved && at && at.path !== location.pathname;
    page.parentElement!.hidden = !other;
    if (other) { page.href = at.path; page.textContent = at.label; }
    const gap = view.gaps[0];
    const begins = gap && gap[0] === a && gap[1] < b ? isoOf(gap[1] - 1) : null;
    const known = find<HTMLButtonElement>("known");
    known.hidden = !begins;
    if (begins) { known.dataset.start = begins; known.textContent = `Start where the record of previous holders begins, ${longDate(isoOf(gap[1]))}`; }
    find<HTMLButtonElement>("reset").disabled = same(state, own);
  }

  let frame = 0;
  let settling = 0;
  /** Redraw at most once a frame, then write the address and let the sentence be read out once the reader stops. */
  function move(next: Partial<State>, parties = true): void {
    state = settle(series, { ...state, ...next });
    summary.setAttribute("aria-busy", "true");
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => draw(parties));
    clearTimeout(settling);
    settling = window.setTimeout(() => {
      summary.setAttribute("aria-busy", "false");
      const address = same(state, own) ? location.pathname + location.search : `#${writeHash(state)}`;
      history.replaceState(history.state, "", address);
    }, 300);
    copied.textContent = "";
    manual.hidden = true;
  }

  /** draw() leaves the box in use alone, so it is given its new date before it takes the focus. */
  const focusStart = () => { startDate.value = state.start; startDate.focus(); };

  startRange.addEventListener("input", () => move({ start: isoOf(Math.min(Number(startRange.value), dayNumber(state.end) - 1)) }));
  endRange.addEventListener("input", () => move({ end: isoOf(Math.max(Number(endRange.value), dayNumber(state.start) + 1)) }));
  // A date typed part way is not a date yet: wait for one inside the record.
  const typed = (input: HTMLInputElement, key: "start" | "end") => {
    input.addEventListener("change", () => {
      if (!input.value || !input.validity.valid) return;
      const other = key === "start" ? { end: input.value >= state.end ? series.last : state.end } : { start: input.value <= state.start ? series.first : state.start };
      move({ [key]: input.value, ...other });
    });
    input.addEventListener("blur", () => { input.value = state[key]; });
  };
  typed(startDate, "start");
  typed(endDate, "end");

  root.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name === "tot-measure") move({ measure: input.value });
  });
  root.addEventListener("click", (e) => {
    const target = e.target as Element;
    const link = target.closest<HTMLAnchorElement>(".tally-presets a");
    if (link && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
      const start = series.starts.find((s) => s.path === new URL(link.href).pathname);
      if (!start) return;
      e.preventDefault();
      move({ start: start.start, end: start.end ?? series.last });
      return;
    }
    const party = target.closest<HTMLElement>("[data-party]")?.dataset.party;
    if (party) move({ hidden: state.hidden.includes(party) ? state.hidden.filter((p) => p !== party) : [...state.hidden, party] }, false);
  });
  table?.addEventListener("click", (e) => {
    const target = e.target as Element;
    const view = target.closest<HTMLElement>("[data-view]")?.dataset.view;
    if (view) { open = null; move({ table: view === "polls" ? "polls" : undefined }, false); return; }
    const from = target.closest<HTMLElement>(".tl-offer")?.dataset.from;
    if (from) { move({ start: from }); focusStart(); return; }
    const row = target.closest<HTMLElement>("[data-row]")?.dataset.row;
    if (!row) return;
    open = open === row ? null : row;
    drawLeague();
    // The button pressed was redrawn, so the focus goes to the one in its place.
    [...table.querySelectorAll<HTMLElement>("[data-row]")].find((b) => b.dataset.row === row)?.focus();
  });
  if (save) {
    const maker = () => import("./tallyCardClient");
    // Fetched as the reader reaches for the button: a phone's share sheet must open soon after the press.
    const ready = () => { maker().then((m) => m.loadFonts()).catch(() => {}); };
    for (const type of ["pointerenter", "touchstart", "focus"]) save.addEventListener(type, ready, { once: true, passive: true });
    // Never disabled: a button that is loses the keyboard's place on the page.
    let making = false;
    save.addEventListener("click", async () => {
      if (making) return;
      making = true;
      const [l, view] = [league!, tableView()];
      copied.textContent = "Making the image";
      try {
        const done = await (await maker()).saveCard(series, l, view);
        copied.textContent = { saved: "Image saved", shared: "Image shared", cancelled: "" }[done];
      } catch {
        copied.textContent = "The image could not be made. Please try again.";
      }
      making = false;
    });
  }
  find("all").addEventListener("click", () => move({ hidden: [] }, false));
  find("none").addEventListener("click", () => move({ hidden: series.parties.map(slugOf) }, false));
  find("known").addEventListener("click", (e) => {
    move({ start: (e.currentTarget as HTMLElement).dataset.start! });
    startRange.focus();
  });
  find("reset").addEventListener("click", () => { open = null; move(own); focusStart(); });
  find("copy").addEventListener("click", async () => {
    const address = `${location.origin}${root.dataset.home}#${writeHash(state)}`;
    try {
      await navigator.clipboard.writeText(address);
      copied.textContent = "Link copied";
    } catch {
      manual.value = address;
      manual.hidden = false;
      manual.focus();
      manual.select();
      copied.textContent = "Copy the link from the box";
    }
  });
  /** "#expected" is the polls view: links to it are older than the switch between the two. */
  const anchored = () => Boolean(table) && location.hash === "#expected";
  window.addEventListener("hashchange", () => {
    // The page's own links to the two views.
    const next = anchored() ? { ...state, table: "polls" as const }
      : table && location.hash === "#seats" ? { ...state, table: undefined } : readHash(series, location.hash, own);
    if (next) { state = next; draw(); }
    if (anchored()) table!.scrollIntoView();
  });

  if (anchored()) state = { ...state, table: "polls" };
  draw();
  summary.setAttribute("aria-live", "polite");
  root.dataset.live = "";
  if (anchored()) table!.scrollIntoView();
  else if (!same(state, own)) root.scrollIntoView();
}
