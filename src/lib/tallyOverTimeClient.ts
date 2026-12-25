/**
 * The controls of the chart over time. All counting and drawing is in
 * tallyOverTime.ts; this file only reads the controls and puts the result on
 * the page. If anything here throws, the chart the build drew stays as it was.
 */
import {
  MEASURES, captionOf, countDays, dayNumber, isoOf, longDate, readHash, renderParties, renderPlot, renderTable, settle, slugOf, startOf, viewOf, writeHash,
  type State, type TallySeries,
} from "./tallyOverTime";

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
  find("all").addEventListener("click", () => move({ hidden: [] }, false));
  find("none").addEventListener("click", () => move({ hidden: series.parties.map(slugOf) }, false));
  find("known").addEventListener("click", (e) => {
    move({ start: (e.currentTarget as HTMLElement).dataset.start! });
    startRange.focus();
  });
  find("reset").addEventListener("click", () => { move(own); startRange.focus(); });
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
  window.addEventListener("hashchange", () => {
    const next = readHash(series, location.hash, own);
    if (next) { state = next; draw(); }
  });

  draw();
  summary.setAttribute("aria-live", "polite");
  root.dataset.live = "";
  if (!same(state, own)) root.scrollIntoView();
}
