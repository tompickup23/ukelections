#!/usr/bin/env node
// Work out, for each of the 650 constituencies, which constituencies border it
// and which local authorities it overlaps, and write
// data/geography/pcon24-links.json. Also work out which constituency each ward
// and county division lies in, and write data/geography/ward26-seats.json.
//
// Why: 534 of the 650 seat pages had one internal link pointing at them (their
// region hub), seat pages linked to no council page, and council pages linked
// to seats only where the council and the seat share a slug. The seat and
// council templates read this file so every link is generated from the
// boundaries, never typed.
//
// Inputs, both committed and both ONS (Open Geography Portal, BGC):
//   data/geography/pcon24-bgc.geojson  Westminster constituencies, July 2024
//   data/geography/lad24-bgc.geojson   local authority districts, December 2024
//   data/geography/wd26-bgc.geojson    wards, May 2026
//   data/geography/ced26-bgc.geojson   county electoral divisions, May 2026
//
// Method.
//   Neighbours: two seats border each other when their outlines share at least
//   two vertices. Both files are thinned with a shared-border simplifier
//   (scripts/lib/simplify-shared-borders.mjs), so a common border keeps
//   identical points on each side.
//   Councils: a grid of points is laid over the seat; each point inside the
//   seat is assigned to the authority that contains it. An authority is kept
//   when it holds at least MIN_SHARE of the seat's points or the seat holds at
//   least MIN_SHARE of the authority's own points. That is a share of land
//   area, not of electors, and it drops slivers left by generalisation.
//
// Usage: node scripts/build-seat-geography-links.mjs [--check]
//   --check  exit 1 if the committed file differs from a fresh run

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data/geography/pcon24-links.json");
const GRID = 70;
const MIN_SHARE = 0.03;
const MIN_SHARED_VERTICES = 2;

const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), "utf8")).features;
const polygons = (geometry) => (geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates]);

function shape(feature, code, name) {
  const polys = polygons(feature.geometry);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polys) for (const [x, y] of poly[0]) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { code: feature.properties[code], name: feature.properties[name], polys, bbox: [minX, minY, maxX, maxY] };
}

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function contains(s, x, y) {
  const [minX, minY, maxX, maxY] = s.bbox;
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  for (const poly of s.polys) {
    if (!inRing(x, y, poly[0])) continue;
    if (poly.slice(1).some((hole) => inRing(x, y, hole))) continue;
    return true;
  }
  return false;
}

/** Grid points inside a shape. Longitude and latitude are treated as a plane,
 *  which is sound for a share of one seat's own area. */
function gridPoints(s) {
  const [minX, minY, maxX, maxY] = s.bbox;
  const out = [];
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
    const x = minX + ((i + 0.5) / GRID) * (maxX - minX);
    const y = minY + ((j + 0.5) / GRID) * (maxY - minY);
    if (contains(s, x, y)) out.push([x, y]);
  }
  return out;
}

const seats = read("data/geography/pcon24-bgc.geojson").map((f) => shape(f, "PCON24CD", "PCON24NM"));
const lads = read("data/geography/lad24-bgc.geojson").map((f) => shape(f, "LAD24CD", "LAD24NM"));

// Neighbours.
const seatsAtVertex = new Map();
for (const seat of seats) {
  const seen = new Set();
  for (const poly of seat.polys) for (const ring of poly) for (const [x, y] of ring) seen.add(`${x},${y}`);
  for (const key of seen) {
    if (!seatsAtVertex.has(key)) seatsAtVertex.set(key, []);
    seatsAtVertex.get(key).push(seat.code);
  }
}
const shared = new Map();
for (const codes of seatsAtVertex.values()) {
  if (codes.length < 2) continue;
  for (const a of codes) for (const b of codes) {
    if (a >= b) continue;
    const key = `${a}|${b}`;
    shared.set(key, (shared.get(key) || 0) + 1);
  }
}
const neighbours = new Map(seats.map((s) => [s.code, new Set()]));
for (const [key, n] of shared) {
  if (n < MIN_SHARED_VERTICES) continue;
  const [a, b] = key.split("|");
  neighbours.get(a).add(b);
  neighbours.get(b).add(a);
}

// Councils.
const overlaps = (a, b) => a.bbox[0] <= b.bbox[2] && b.bbox[0] <= a.bbox[2] && a.bbox[1] <= b.bbox[3] && b.bbox[1] <= a.bbox[3];
const ladPoints = new Map();
const pointsOfLad = (lad) => {
  if (!ladPoints.has(lad.code)) ladPoints.set(lad.code, gridPoints(lad));
  return ladPoints.get(lad.code);
};

const out = {};
for (const seat of seats) {
  const points = gridPoints(seat);
  const near = lads.filter((lad) => overlaps(seat, lad));
  const councils = [];
  for (const lad of near) {
    const ofSeat = points.filter(([x, y]) => contains(lad, x, y)).length / Math.max(1, points.length);
    const own = pointsOfLad(lad);
    const ofLad = own.filter(([x, y]) => contains(seat, x, y)).length / Math.max(1, own.length);
    if (ofSeat >= MIN_SHARE || ofLad >= MIN_SHARE) {
      councils.push({ lad24cd: lad.code, name: lad.name, share_of_seat: Number(ofSeat.toFixed(2)), share_of_council: Number(ofLad.toFixed(2)) });
    }
  }
  councils.sort((a, b) => b.share_of_seat - a.share_of_seat || a.name.localeCompare(b.name, "en-GB"));
  out[seat.code] = {
    name: seat.name,
    neighbours: [...neighbours.get(seat.code)].sort(),
    councils,
  };
}

// Wards and county divisions: which seat or seats each one lies in. A contest
// page can then name the constituency its ward is in, and a seat page can list
// only the by-elections inside it. A seat is kept when it holds at least
// WARD_MIN_SHARE of the ward's own grid points.
const WARD_GRID = 24;
const WARD_MIN_SHARE = 0.1;
const WARD_OUT = join(ROOT, "data/geography/ward26-seats.json");
const wardShapes = [
  ...read("data/geography/wd26-bgc.geojson").map((f) => shape(f, "WD26CD", "WD26NM")),
  ...read("data/geography/ced26-bgc.geojson").map((f) => shape(f, "CED26CD", "CED26NM")),
];
const wardSeats = {};
let wardsUnplaced = 0;
for (const ward of wardShapes) {
  const [minX, minY, maxX, maxY] = ward.bbox;
  const points = [];
  for (let i = 0; i < WARD_GRID; i++) for (let j = 0; j < WARD_GRID; j++) {
    const x = minX + ((i + 0.5) / WARD_GRID) * (maxX - minX);
    const y = minY + ((j + 0.5) / WARD_GRID) * (maxY - minY);
    if (contains(ward, x, y)) points.push([x, y]);
  }
  const found = [];
  for (const seat of seats) {
    if (!overlaps(ward, seat)) continue;
    const share = points.filter(([x, y]) => contains(seat, x, y)).length / Math.max(1, points.length);
    if (share >= WARD_MIN_SHARE) found.push({ pcon24cd: seat.code, share: Number(share.toFixed(2)) });
  }
  found.sort((a, b) => b.share - a.share || a.pcon24cd.localeCompare(b.pcon24cd));
  if (!found.length) wardsUnplaced++;
  else wardSeats[ward.code] = found;
}
const wardPayload = {
  method:
    "Each May 2026 ward and county electoral division is laid over the July 2024 constituencies on a 24 by 24 grid. A constituency is listed when it holds at least 10% of the ward's land area; share is that fraction. Shares are of land area, not electors.",
  sources: [
    "Office for National Statistics, Open Geography Portal, Wards (May 2026) Boundaries UK BGC",
    "Office for National Statistics, Open Geography Portal, County Electoral Divisions (May 2026) Boundaries EN BGC",
    "Office for National Statistics, Open Geography Portal, Westminster Parliamentary Constituencies (July 2024) Boundaries UK BGC",
  ],
  built_by: "scripts/build-seat-geography-links.mjs",
  wards: wardSeats,
};
const wardText = `${JSON.stringify(wardPayload)}\n`;

const payload = {
  method:
    "Neighbours: constituencies whose outlines share at least two vertices. Councils: local authority districts holding at least 3% of the constituency's land area, or with at least 3% of their own land area inside it, on a 70 by 70 grid. Shares are of land area, not electors.",
  sources: [
    "Office for National Statistics, Open Geography Portal, Westminster Parliamentary Constituencies (July 2024) Boundaries UK BGC",
    "Office for National Statistics, Open Geography Portal, Local Authority Districts (December 2024) Boundaries UK BGC",
  ],
  built_by: "scripts/build-seat-geography-links.mjs",
  seats: out,
};
const text = `${JSON.stringify(payload, null, 1)}\n`;
if (process.argv.includes("--check")) {
  const same = readFileSync(OUT, "utf8") === text && readFileSync(WARD_OUT, "utf8") === wardText;
  console.log(same ? "pcon24-links.json and ward26-seats.json are up to date" : "a committed file differs from a fresh run");
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, text);
writeFileSync(WARD_OUT, wardText);
console.log(`${Object.keys(wardSeats).length} wards and divisions placed, ${wardsUnplaced} not placed; ${Object.values(wardSeats).filter((w) => w.length > 1).length} split between seats`);
const counts = Object.values(out);
console.log(`${counts.length} seats; neighbours min ${Math.min(...counts.map((c) => c.neighbours.length))} max ${Math.max(...counts.map((c) => c.neighbours.length))}; ${counts.filter((c) => !c.councils.length).length} with no council; ${counts.filter((c) => !c.neighbours.length).length} with no neighbour`);
