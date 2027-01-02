# Add a cloud job

The practice AWS account is plain data in the browser (`web/src/cloud`). A job is a start, a few checks and a request.

**Add**

1. The job in `web/src/cloud/jobs.ts`, and its name in `catalog.ts`.
2. Its line in `src/VeyraLabs.Api/Learning/PlaceJobs.cs` (`cloud-<id>`) and in `PlaceJobTests.cs`.
3. In `web/world-tests/cloud.spec.ts`: two ways that solve it, and each half-right way with the check that refuses it.
4. A line in `sources/cloud.json` for each fact about AWS that the job depends on.

**The parts**

| File | Holds |
| --- | --- |
| `model.ts` | The account: networks, servers, roles, buckets. Plain data, so it can be saved and compared |
| `reach.ts`, `access.ts` | What reaches what, and who may do what. Jobs are graded with these |
| `operations.ts` | `call(cloud, caller, service, operation, input)`: AWS's own operations with their JSON. It knows nothing of the command line, so another tool, such as one for infrastructure as code, can use it |
| `ec2.ts`, `iam.ts`, `s3.ts`, `cloudfront.ts`, `cloudtrail.ts`, `alerting.ts` | The operations themselves. `alerting.ts` has EventBridge, SNS, CloudWatch Logs and alarms |
| `vault.ts` | KMS keys, secrets and database passwords (`cloud.vault`), and who may use a key |
| `watch.ts`, `patterns.ts` | Users, the history of changes and what carries an event to a mail. Only present in a job that uses them (`cloud.watch`) |
| `cli.ts`, `output.ts`, `shapes.json` | The `aws` command. The shapes come from `tools/aws-shapes.py`: add a command there, run it, and write its operation |
| `shell.ts`, `programs.ts` | The terminal, and `curl`, `nc`, `ssh` and the rest |

**Traps**

- Set the start up with `call`, not by hand, so that it can only be a state AWS allows.
- Grade what happens, never the commands. Ask from several sides: a stranger, the office, another server in the network.
- To grade an alert, do the thing on a copy of the account and see whether the mail arrives (`heard` in `jobs.ts`).
- A new part of the account must be optional in `model.ts`, or work saved before it is thrown away.
- Something real that is not simulated throws `NotSimulated`. It must never be ignored in silence.
- Check behaviour in AWS's documentation, and output against the real `aws` with a mock server (`pip install awscli moto[server]`).
- The page's drawing shows what exists. It must never show what is wrong.

**Test**: `npx playwright test -c playwright.world.config.ts cloud` in `web`, then `.\vl check --changed`.
