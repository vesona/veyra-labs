# Log search and alert rules

Security, **Log search** (`/soc?view=logs`). Code: `src/VeyraLabs.Api/Logs`, page `web/src/components/LogSearch.tsx`.

## The language

A part of KQL (Kusto Query Language, Microsoft Sentinel). What runs means what it means there; anything else says that it
is not run here.

- Steps: `where` (`filter`), `project`, `project-away`, `extend`, `summarize`, `sort by` (`order by`), `top`, `take`
  (`limit`), `count`, `distinct`
- Comparing: `== != =~ !~ < <= > >=`, `and`, `or`, `has`, `contains`, `startswith`, `endswith` (with `!` and `_cs`),
  `in`, `in~`, `!in`, `between`
- In `summarize`: `count`, `countif`, `dcount`, `dcountif`, `sum`, `avg`, `min`, `max`, `make_set`
- Functions: `bin`, `ago`, `now`, `hourofday`, `startofday`, `ipv4_is_private`, `isempty`, `isnotempty`, `not`,
  `strcat`, `tolower`, `toupper`, `tostring`

Where it differs from the real tool:

- `now` and `ago()` count from the last record, as the logs have old dates.
- `dcount` is exact; the real one estimates on large data.
- Results are shown in UTC, and only the first 200 rows.
- `join`, `let`, `union`, regular expressions and charts are not run.

Checked against Microsoft Learn (string operators, `summarize`, `sort`, the `SecurityEvent` table), 1 January 2027. Not
compared against a real Kusto engine.

## The table

`SecurityEvent`, with a subset of its real columns. Exercises use generated sign-in days (events 4624 and 4625) from
Veyra, other days for the searches than for the rules. "Try things out" and the lesson use sixteen records written by hand, and need no Veyra.

## Grading

- A **search** passes when the result holds the same answer: the same records, or the same values under any column names,
  beside any other columns. The query is not looked at.
- A **rule**: each row is one alert, and must be about one address (`IpAddress`). It passes when misses, false alarms and
  the number of alerts are within the goal, on the days shown **and** on days that are never shown.
- One way to write it is given only after passing. Passed exercises are kept in `logsearch.json`, and deleted with
  investigations under Clear data.

## Adding an exercise

One entry in `Logs/LogExercises.cs`. `LogSearchTests` checks on many days that it can be passed and not without work.
