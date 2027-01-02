# Add a security job

The practice Ubuntu servers are plain data in the browser (`web/src/security`). A job is a start, a few checks and a request.

**Add**

1. The job in `web/src/security/patching.ts`, `mailing.ts` or a file of its own that `jobs.ts` lists, and its name in `catalog.ts`.
2. Its line in `src/VeyraLabs.Api/Learning/PlaceJobs.cs` (`security-<id>`) and in `PlaceJobTests.cs`.
3. In `web/world-tests/security.spec.ts`: two ways that solve it, and each half-right way with the check that refuses it.
4. A line in `sources/security.json` for each fact that the job depends on.

**The parts**

| File | Holds |
| --- | --- |
| `job.ts` | What a job is made of: checks, what is seen from outside, findings to sort, the job's own step |
| `machine.ts`, `services.ts` | A server: files with owners, packages, services that keep the settings they started with, its firewall |
| `world.ts` | All servers of a job, and what reaches what (`connect`, `reaches`) |
| `programs.ts`, `packages.ts`, `redis.ts`, `parceline.ts`, `dns.ts` | The commands. `../terminal` has the line reader and the text commands, which the cloud jobs use too |
| `nginx.ts`, `sites.ts` | What nginx does with a request, and the two companies' sites |
| `sshd.ts` | The SSH server's settings, signing in with a password or a key, and what it writes down |
| `accounts.ts` | Accounts and groups on a server with `/etc/shadow`: `useradd`, `usermod`, `userdel` and the rest |
| `zone.ts`, `mail.ts`, `senders.ts` | Zone files, the SPF, DKIM and DMARC checks, and who sends mail for the company |

**Traps**

- Grade what happens, never the commands: a stranger asks, the office asks, a week of mail passes.
- Check again on a copy after `reboot`. What was only set in a running program has to fail.
- A service reads its files when it starts or reloads. Ask what is `live`, not what the file says.
- Harm that a real job could not undo, such as a stopped print run, goes in `past` and stays.
- Use invented companies, `.example` names and the documentation addresses only. Real CVE numbers need their real versions.
- `Seen from outside` shows what happens and never why.

**Test**: `npx playwright test -c playwright.world.config.ts security cloud` in `web`, then `.\vl check --changed`.
