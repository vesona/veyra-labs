# Add a Linux problem

**Add** `src/VeyraLabs.Api/Exercises/Content/<id>.exercise.json`. It is found automatically; change nothing else.

**Start** with `.\vl new problem <id>`, which writes:

```json
{
  "id": "inventory-example",
  "extends": "inventory",
  "version": 1,
  "title": "What the learner sees in the list",
  "category": "Networking",
  "difficulty": 2,
  "ticket": "What the person reporting it says. The service on port {port} stopped finding its database.",
  "learningObjectives": ["One thing they will be able to do"],
  "skills": ["networking", "log-analysis"],
  "operations": [{ "op": "set_hosts_entry", "args": { "name": "db.veyra.internal", "address": "10.66.4.17" } }],
  "checks": [
    { "id": "running", "type": "service_active", "label": "The service is still running", "collateral": true },
    { "id": "name", "type": "name_resolves_locally", "label": "The database name resolves to this host" }
  ],
  "hints": ["A nudge", "Where to look", "What it means", "The exact fix"],
  "rootCause": "What was wrong and why it showed this way.",
  "takeaways": ["Worth remembering next time"],
  "solution": ["sudo sed -i 's/^.*db.veyra.internal.*/127.0.0.1 db.veyra.internal/' /etc/hosts"]
}
```

**Test**: `.\vl check` ([testing.md](testing.md)). It starts the problem, expects it to be broken and `solution` to fix it, and
plays it through the app. Add wrong fixes that must be refused to `<id>.play.json`.

## Fields

- `extends`: `"inventory"` (`Exercises/Bases/inventory.json`: installs the service, starts and enables it, checks it
  runs, answers, starts at boot, keeps its token private and its code unchanged) or `"account"`. State only what
  differs. A check with the same `id` replaces the base's; your own `set_service_state` replaces the last step.
- `ticket` needs a `{name}` filled from `variables` (the base may supply it), so another try reads differently.
- `difficulty` is 1 to 4. Four `hints`, from vague to exact.
- `ifNotMet` on a check: shown when it fails. Say how to look for what is wrong, never the answer. Commands, options and paths in hints, `ifNotMet` and takeaways go between backticks, so they stand out from the words around them.
- `needs`: `"vm"` or `"ai"`, only for what cannot be simulated or checked without a virtual machine or an AI model. Lists
  then say "Virtual machine only" or "AI only" and can filter by it. A job in a place sets `Needs` in `Learning/PlaceJobs.cs`.
- `skills`: each is a row under Progress, and one topic has one row. Use a name from `Learning/SkillAreas.cs`: work on swap is
  `storage`, on cron `scheduling`, on sudo `users-groups` (`Learning/SkillNames.cs` lists what belongs where). A test fails on a second
  name for the same topic. Only a topic that none of them covers is added to `SkillAreas.cs`, and to `skillNames` in
  `web/src/lib/api.ts` when its id does not read well by itself.
- `keywords`: narrower words to find an RHCSA task or a project by, such as `["cron"]`. Learners never see them as topics.
- `lessons`: lesson ids to read after a miss, for a task that no lesson lists under `practice`.
- `approaches`, only for more than one sound fix: `[{ "how": "", "when": "", "solution": [""] }]`. Each is tested.
- `pitfalls`: `[{ "tried": "", "why": "" }]`. Ways that look right and fall short, shown after the good ones.
- `answerNote`, for an RHCSA task whose `solution` alone explains too little: a sentence or two shown below the commands of
  "Show answer", such as which lines are typed answers. `rhcsa-users-switch.exercise.json` is an example. A task of a mock exam takes one too.
- `judgment`, for difficulty 4: `[{ "question": "", "best": "", "others": [""], "why": "" }]`. Asked after submitting,
  unscored: order of work, risk, what to tell the user. See `inventory-port-and-firewall.exercise.json`.
- `interview` and `ticketNote`, for a problem that is about asking: `support-vague-report.exercise.json` is the example,
  and `support-says-hacked` and `support-broke-the-shop` are two different kinds of caller.
  `interview` writes what the two people say: each question has `id`, `text`, `answer`, `words` (to match it when typed)
  and may have `after` (a follow-up), `learned` (kept under "What you know") and `key` (named afterwards if not asked).
  A question that asks somebody to try it takes `notYet`: what they say while a check still fails, first failing one
  wins, and `answer` is what they say once all pass. It checks the server, so it can be asked again.
  Include questions that lead nowhere. `ticketNote` lists what a note holds (`label`, `words`, `tip`) and an `example`.
  The feedback only looks for those words, so keep them specific.
- `layers: true`, for a network fault: after the job the learner sees which of name, way, listening, firewall and
  answer they looked at before their first change (`Services/NetworkLayers.cs`). Simulated server only, not scored.
- `cause`, only for a new kind of fault: one sentence naming it, asked back later as a question.

## Operations (`args`)

| Operation | Arguments |
|---|---|
| `set_service_state` | `running`, `enabled`: `"true"` or `"false"` |
| `set_config_access` | `owner`, `group`: `root` or `veyrasvc`; `mode`: `600`, `640`, `644`, `400` |
| `set_config_value` | `key`: `PORT` or `DB_HOST`; `value` |
| `set_program_access` | `mode`: `600` or `644` |
| `set_hosts_entry` | `name` ending `.veyra.internal`; `address` like `10.66.x.x` |
| `set_name_sources` | `sources`: `myhostname` |
| `set_firewall` | `port`; `mode`: `block` or `allowlist` |
| `install_rival_service` | `port` |
| `add_unit_dropin` | `user`: `nobody` |
| `set_unit_program` | `program`: `app.py`, `main.py` or `inventory.py` |
| `install_status_site` | `team`; `port` 8080 to 8099; `bind`: `::1` (after `install_page_source`) |
| `install_runaway_process`, `install_report_job` | none |
| `install_backup_job`, then `fill_backup_disk` | `data` for the job; none for the disk |
| `install_lab_user`, then `set_user_locked`, `set_user_expired`, `set_user_shell`, `set_lab_user_group` | see an `account-*` problem |
| `install_collector`, `install_session_store` (full disk, no inodes) | none |
| `add_unit_setting` | `setting`: `workdir`, `envfile` or `requires` |
| `install_notice_board` (Docker, simulated server only) | `with`: `file`, `database` or `running`; `port` 8080 to 8099 |
| `install_team_git` (Git server with pull requests and a pipeline, simulated server only) | `story`: `review`, `undo`, `lost`, `red` or `build`: what has happened before the learner comes |
| `install_home_file` | `path` in the home folder, `text` |
| `install_home_database` (simulated server only) | `path`, and the `sql` that makes it. For more rows than a file here should hold |
| `install_ops_sudo_rule`, `install_handbook` (after `install_lab_user`) | see a `sudo-*` or `folder-*` problem |

The exact arguments of every operation are the patterns in `../Veyra/src/Veyra.Labs/Environments/`.

Checks (`type`): `service_active`, `service_enabled`, `http_health` (port), `service_user`, `config_private`,
`program_unchanged`, `rival_stopped`, `rival_not_at_boot`, `name_resolves_locally`, `port_open_at_boot` (port),
`firewall_kept`, `user_unlocked`, `user_not_expired`, `user_shell_bash`, `lab_user_in_group`, `runaway_calm`,
`runaway_calm_at_boot`, `report_written`, `report_account`, `report_folder_guarded`, `collector_running`,
`collector_at_boot`, `collector_space_freed`, `export_runs`, `shop_has_inodes`, `shop_checkout_runs`,
`shop_settings_kept`, `ops_can_restart`, `ops_no_root_shell`, `ops_no_other_service`, `handbook_readable`,
`handbook_private`. For the notice board, each with `port`: the `board_…` checks in `../Veyra/src/Veyra.Labs/Environments/Board.cs`.
For the team’s Git server: the `team_git_…` checks in `TeamGit.cs` beside it.
For a database of the learner's: `home_sql_true` (`path`, `query` that answers 1) and `home_sql_fast` (`path`, `query` or `file`,
`answer`, `most` steps, `before`): see `database-slow-desk.exercise.json`.
A check that only guards against a
side effect gets `"collateral": true`.

## New problem

A new problem can be asked for straight away: its subjects come from the words in its id and from its skills
(`Ai/LabPicker.cs`). A test fails if it ends up with none. For a new composable fault, add it to `FaultTopics` there.

## Walk me through it

A new Linux problem can be walked through with nothing written for it (`Services/WalkPlan.cs`): the changes are its
`solution`, split at `&&` and `;`, and the looks around them come from the command and the check types. A new check type
can add a symptom look in `Symptom`. A composed fault needs its repair in `FaultCatalog.RepairCommands`. `WalkPlanTests`
plays every problem. Commands never come from a model.

## Traps

- The simulator knows a limited set of commands (`sed` takes `s/a/b/` and `/a/d`). It cannot tell you how Linux really
  behaves: a new kind of fault also needs a run on a real lab VM, which needs the owner's permission.
- A check that already passes on the broken server must be `"collateral": true`. If the ticket asks for it as well, leave
  the mark out: it is then still needed to solve the problem, and a simulated server gives no points for it. The base's
  `running` and `health` checks are not marked, so restate the one your fault leaves passing, as `running` is above.
- A check must accept every sound fix, not only the one in `solution`.
- A task left open keeps the server it started with, also after an update, but takes the new ticket and checks. So do not
  give a file, user or setting another name without need. If you must, or if the task needs a new file, raise `version` and
  add a line to `Renamed` or `Grown` in `Services/Attempts.cs`. Changing only text needs neither.
- A new operation or check is code in Veyra. A new first operation also needs its skills and tools in
  `Exercises/Families.cs`.

Playing it on a VM records the version it was checked on in `content-checks.json` (see [testing](testing.md)).
