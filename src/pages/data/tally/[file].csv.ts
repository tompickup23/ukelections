/** The files behind each tally page, from the function that writes the page. */
import type { APIRoute, GetStaticPaths } from "astro";
import { chartFiles, loadTallyViews } from "../../../lib/byElectionTally";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = () =>
  loadTallyViews().flatMap((v) => [...v.files, ...chartFiles(v)].map((f) => ({ params: { file: f.name.replace(/\.csv$/, "") }, props: { csv: f.csv } })));

export const GET: APIRoute = ({ props }) =>
  new Response(props.csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
