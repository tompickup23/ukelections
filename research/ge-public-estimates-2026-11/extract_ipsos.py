"""Convert the Ipsos 2024 MRP workbook's "Constituency data" sheet to CSV.

Usage (run from outside the download folder, with -I so nothing there is imported):
  uv run --with openpyxl python -I extract_ipsos.py <ipsos.xlsx> <out.csv>

The workbook is untrusted input: only cell values are read (data_only), no
macros or formulas are evaluated, and nothing is written back to it.
"""
import csv
import sys

import openpyxl

src, out = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src, read_only=True, data_only=True)
ws = wb["Constituency data"]
rows = list(ws.iter_rows(values_only=True))
header = [str(h) for h in rows[0]]
with open(out, "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(header)
    n = 0
    for r in rows[1:]:
        if r[0] is None:
            continue
        w.writerow(["" if v is None else v for v in r])
        n += 1
print(f"wrote {n} rows to {out}")
