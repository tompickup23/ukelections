/**
 * Turns the league table's drawing into a PNG and hands it over. Loaded only
 * when a reader goes to save one. The fonts are the page's own files, put inside
 * the drawing because a picture cannot fetch them.
 */
import sans400 from "@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff2?url";
import sans600 from "@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff2?url";
import serif600 from "@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2?url";
import { CARD, cardFile, cardSvg } from "./tallyCard";
import type { League, TableView } from "./tallyLeague";
import type { TallySeries } from "./tallyOverTime";

const FACES: Array<[family: string, weight: number, address: string]> = [["Source Sans 3", 400, sans400], ["Source Sans 3", 600, sans600], ["Source Serif 4", 600, serif600]];

const dataUrl = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result as string);
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});
let fonts: Promise<string> | null = null;
export function loadFonts(): Promise<string> {
  fonts ??= Promise.all(FACES.map(async ([family, weight, address]) => {
    const answer = await fetch(address);
    if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
    return `@font-face{font-family:'${family}';font-weight:${weight};src:url(${await dataUrl(await answer.blob())}) format('woff2')}`;
  })).then((faces) => faces.join(""));
  // A failed fetch is tried again the next time.
  fonts.catch(() => { fonts = null; });
  return fonts;
}

async function png(svg: string): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), CARD);
  const draw = () => canvas.getContext("2d")!.drawImage(image, 0, 0);
  // Safari can report the picture ready before the fonts inside it are, so it is drawn a second time.
  draw();
  await new Promise((done) => setTimeout(done, 150));
  draw();
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("No picture was made"))), "image/png"));
}

/** Shares on a phone or tablet, where a download is hard to find, and downloads elsewhere. */
export async function saveCard(series: TallySeries, l: League, view: TableView): Promise<"saved" | "shared" | "cancelled"> {
  const blob = await png(cardSvg(series, l, view, await loadFonts()));
  const name = cardFile(l, view);
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "cancelled";
    }
  }
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  link.click();
  // Long enough to answer the question Safari on a phone asks before it downloads.
  setTimeout(() => URL.revokeObjectURL(link.href), 120_000);
  return "saved";
}
