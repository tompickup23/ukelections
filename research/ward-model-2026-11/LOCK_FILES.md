# The files behind the May 2027 forecast, fixed

28 December 2026. Research. No forecast is changed. Code: `lock_files.py`. Record: `results/lock_files.json`.

## What is fixed

The list comes from watching the two steps run (`lock_inputs.py build` and `lock_inputs.py refit all`) and noting every data file they opened. There are 36: the ward history, the training data, the ward make-up, the boundaries, the polls and the earlier trials they are compared with.

- 15 are in this repository. The record gives each one's hash and the commit that holds it.
- 21 are outside it, because most of their sources state no open licence. The record gives each one's hash. A read-only copy of each is kept in `~/ukelections-research-cache/lock-2027/files`, 108 MB in all.

The record also gives the versions of Python and of the packages used.

## How it is used

`python lock_files.py run` compares every file with the record first, then does the refit. It stops if it opens a data file that has changed or is not in the record. A file already in the record can only be replaced by naming it.

## Checks

- Both steps were repeated and gave the same files and figures, byte for byte.
- The guard stopped each of four deliberate faults: one byte added to the ward make-up file, an attempt to record that changed file, a file missing from the record, and a file that changes after the first check.
- The full guarded refit then ran to the end with the same figures as before.

## One file replaced by name

`data/results/may-2026/local-and-mayor.merged.json` was replaced in the record later on 28 December 2026, when 68 missing ward results were added to it. No result already in it changed. The build step reads only the corrected wards from it. Run again on the new file, it gave the same training data and the same ward make-up, byte for byte, so no forecast moves. Running `scripts/merge-may2026-results.mjs` again writes a new date into the file and so changes its hash.

## What stays open

- **Three things are chosen on the lock date:** the polls, any contests held since the data was built, and the ward and council lists. The refit here still uses the trial's polls and ward list. The final run needs those swapped, and the new files added to the record by name.
- **The copies are on one computer.** If it is lost, the hashes show what the files were but do not bring them back.
- The record proves the files have not changed since 28 December 2026. It does not show they are right; the checks on the data are in `REPAIR.md`, `LOCK_INPUTS.md` and the documents they name.
