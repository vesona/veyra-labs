# Add a cloud email case

A case from a company's Microsoft 365 records: sign-ins, the audit log and mail flow. No code and no engine change.

**Add** `src/VeyraLabs.Api/Investigations/Scenarios/<id>/` with `lab.json` (as for any [investigation](investigation.md))
and `cloud.json`. Copy the case closest to yours. `Investigations/CloudCases.cs` reads it.

- `days`, `briefing`, `whatHappened`, `objectives`, `steps` (`id`, `after`, `within`), `events`, `questions`.
- The company, its staff and their ordinary week are made from the seed. You write only what is special.
- An event has a `type` (`signin`, `spray`, `rule`, `forwarded`, `mail`), `day`, `at` (UTC), and as needed `times`, `every`
  (minutes), `from` (`office`, `home`, `attacker`, `attacker2`), `session`, `result`, `step` and `bad`.
- `bad` marks the intruder's records. A case with any needs `"intruder"` in `lab.json`; a harmless one has none.
- `{target}`, `{attacker}`, `{outside}`, `{supplier}`, `{bookkeeper}` and the rest are filled in (see `CloudCases.cs`).
- A question's `evidence` is a step: its first records are the proof.
- Some rule in `Soc/Alerts.cs` must fire on the case.

Result codes: 0 signed in; 50126 wrong name or password; 50074 and 500121 password accepted, second step not passed;
53003 blocked by policy.

**Test**: `.\vl run dotnet test tests/VeyraLabs.Tests --filter "DisplayName~<id>"`, then a test of your own in
`AddedMailCaseTests.cs` for a right and a wrong response.
