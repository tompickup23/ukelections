# Manifest of downloaded files

No downloaded file is committed. Ipsos's terms permit use of its published polls with attribution, but the same page also reserves copying and redistribution of site content, so the workbook is kept out of the repository and recorded here instead. Anyone re-running the score downloads it from the publisher.

| File | Publisher | URL | Downloaded (UTC) | Bytes | Last-Modified (server) | sha256 |
|---|---|---|---|---|---|---|
| `ipsos-mrp-2024-constituency-estimates-data.xlsx` | Ipsos UK | https://www.ipsos.com/sites/default/files/ipsos-mrp-2024-constituency-estimates-data.xlsx | 2026-11-28 23:01 | 223,485 | Wed, 26 Jun 2024 14:14:23 GMT | `0b45ff40e84c4bb00d394293f86e74d811b6b49fc9e5f14f3cea7664f6176bb6` |

Derived file (also not committed): `ipsos-2024-mrp.csv`, the workbook's "Constituency data" sheet written out by `extract_ipsos.py`, 632 data rows, sha256 `2eb69eea5961b9de3abafeb8cac46bd18da1b0565b33f77fb683444fda2ff8fc`.

The workbook was saved into its own new, empty folder and treated as untrusted: only cell values were read, with `openpyxl` in read-only, values-only mode, and Python was run with `-I` from outside that folder.

## What the file is

- Sheet "Details", fieldwork note: Ipsos "interviewed 19,689 adults aged 18+ residing in Great Britain. Data collection took place between 7-12 June 2024".
- Sheet "Constituency data": one row per Great Britain constituency (632), ONS code, name, region, country, and for each of Conservative, Labour, Liberal Democrats, Reform UK, Green, Other, Plaid Cymru and SNP an estimate with low and high bounds, plus a seat category. Shares are fractions; a party not modelled in a seat is "NA".
- The publisher's page is dated 18 June 2024 (`datePublished` 2024-06-18T18:45:00+02:00). The server's Last-Modified date on the workbook is 26 June 2024. The workbook's seat leaders reproduce the totals on the 18 June page (Labour 453, Conservative 115, Liberal Democrats 38, SNP 15, Reform UK 3, Green 3), counted here, so it is taken to be the 18 June release.

## To reproduce

```bash
mkdir -p /tmp/ipsos-2024 && curl -L -o /tmp/ipsos-2024/ipsos.xlsx https://www.ipsos.com/sites/default/files/ipsos-mrp-2024-constituency-estimates-data.xlsx
shasum -a 256 /tmp/ipsos-2024/ipsos.xlsx
uv run --with openpyxl python -I research/ge-public-estimates-2026-11/extract_ipsos.py /tmp/ipsos-2024/ipsos.xlsx /tmp/ipsos-2024-mrp.csv
node research/ge-public-estimates-2026-11/score.mjs --ipsos=/tmp/ipsos-2024-mrp.csv
```

The score also needs `data/history/dc-historic-results.json`, which is gitignored and present only on the owner's machine and vps-main.
