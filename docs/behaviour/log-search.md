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
- Functions: `bin`, `extract`, `ago`, `now`, `hourofday`, `startofday`, `ipv4_is_private`, `isempty`, `isnotempty`, `not`,
  `strcat`, `tolower`, `toupper`, `tostring`

Where it differs from the real tool:

- `now` and `ago()` count from the last record, as the logs have old dates.
- `dcount` is exact; the real one estimates on large data.
- Results are shown in UTC, and only the first 200 rows.
- `join`, `let`, `union`, `matches regex`, `parse` and charts are not run.
- `extract` with a pattern it cannot read (lookarounds, backreferences, a bracket left open) says so. The real one gives
  empty text.

Compared with Microsoft's Kusto emulator on 1 January 2027 (`tools/kql-compare`). On an empty table, `sum` of lengths
of time shows 0 here and 00:00:00 there. `summarize` does not run sums of its own functions, such as `count() + 1`.

## The tables

`SecurityEvent`, with a subset of its real columns. Exercises use generated sign-in days (events 4624 and 4625) from
Veyra, other days for the searches than for the rules. "Try things out" and the lesson use sixteen records written by hand, and need no Veyra.
The searches' days get a few records more (`LogService.WithLookAlikes`), so that a query which is only nearly right
gives a different answer.

`Syslog`, with a subset of its real columns: what an SSH server, `sudo` and the account tools wrote, one line in each
row. The lessons on password guessing and on accounts, and "Try things out", use a few records written by hand.

## The job about guessed passwords

Security jobs, **Guess your own way in** (`/security/guessing`). On the simulated server files-1 the learner guesses a
password from a test box, reads `/var/log/auth.log`, writes an alert rule below the terminal, and closes the way in.

- The rule's result table is what the query returns on files-1's own records (`web/src/security/sshd.ts` writes them).
- It passes when it names the test box (after 5 or more failed guesses there), and misses and false alarms are none on a
  generated week of the same server and on a week that is never shown (`Logs/SshDays.cs`).
- The SSH server follows `Include`, `Match` (`User`, `Address`, `all`), `PasswordAuthentication`,
  `PubkeyAuthentication`, `AllowUsers` and `DenyUsers` as OpenSSH does. Other real keywords say they are not simulated.
- Left out: the PAM lines a real server also writes, and any limit on how fast one address may try.

## The job about an account left open

Security jobs, **The account nobody closed** (`/security/leaver`). On app-1 the learner signs in from a test box as
somebody who has left, makes an account, reads the records, writes an alert rule, and closes what was open.

- The rule's rows are about a `User`. It must name the account the learner's test ran from, pass on a generated week of
  the same server and on one that is never shown (`Logs/AccountDays.cs`).
- app-1 keeps `/etc/passwd`, `/etc/group` and `/etc/shadow`. Only members of `sudo` can use `sudo`, and every use is
  written to `auth.log`. A locked password still lets a key in. An ended account lets neither in.
- The commands are in `web/src/security/accounts.ts`. `adduser` says it is not simulated.
- Left out: the password `sudo` asks for, the PAM session lines, and `sudoers` rules other than the group.

## Grading

- A **search** passes when the result holds the same answer: the same records, or the same values under any column names,
  beside any other columns. The query is not looked at.
- A **rule**: each row is one alert, and must be about one address (`IpAddress`), or one account in the accounts job. It passes when misses, false alarms and
  the number of alerts are within the goal, on the days shown **and** on days that are never shown.
- One way to write it is given only after passing. Passed exercises are kept in `logsearch.json`, and deleted with
  investigations under Clear data.

## Adding an exercise

One entry in `Logs/LogExercises.cs`. `LogSearchTests` checks on many days that it can be passed and not without work.
