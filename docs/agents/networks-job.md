# Add a network job

Practice networks are plain data in the browser (`web/src/networks`). A job is a start, a few checks and a request.

**Add**

1. The job in a file of its own that `jobs.ts` lists, and its name in `catalog.ts`. Write the start as router and switch
   configuration (`configured`, `configuredSwitch`), and give it at least three rounds with other addresses and other mistakes.
2. Its line in `src/VeyraLabs.Api/Learning/PlaceJobs.cs` (`networks-<id>`) and in `PlaceJobTests.cs`.
3. In `web/world-tests/networks.spec.ts`: two ways that solve every round, and each half-right way with the checks that refuse it.
4. A line in `sources/networks.json` for each fact that the job depends on.

**The parts**

| File | Holds |
| --- | --- |
| `model.ts`, `wiring.ts` | Routers, computers and cables, and which interfaces work |
| `packets.ts`, `lists.ts`, `nat.ts` | One packet and its answer, router by router (`attempt`, `reaches`) |
| `routes.ts`, `ospf.ts`, `bgp.ts`, `tunnels.ts` | What each router knows, worked out from the settings (`view`) and never stored |
| `firewall.ts` | The router’s zone-based firewall: the rule, its commands and what they print |
| `vlans.ts` | Switches: where a frame gets to, by access ports, trunks and native VLAN |
| `layer2.ts`, `security.ts` | Bundles (EtherChannel), spanning tree, and port security |
| `grammar.ts`, `ios.ts`, `aces.ts` | The router’s command line. A command is one line in a table |
| `switchIos.ts`, `switchShow.ts` | The switch’s command line and what it prints |
| `cli.ts` | What the two command lines share |
| `show.ts`, `iosText.ts` | What show commands print, and the configuration as text |
| `pc.ts`, `session.ts` | The computers’ command line, and the window for every device |
| `job.ts` | What jobs share: building a network, and asking what reaches what |

**Traps**

- Grade what gets through, never the commands. Try neighbouring addresses too (`lets`), or a line that is too wide passes.
- Check again on `restarted(w)`. What was not saved has to fail.
- Try what must not work from odd source ports as well (`KNOCKS`).
- A world that has been looked at must not be changed in place: `view` remembers its result. Make a copy.
- `What people see now` and the map show what happens and never why.
- Use the documentation addresses and AS numbers only (RFC 5737, RFC 5398).

**Test**: `npx playwright test -c playwright.world.config.ts networks` in `web`, then `.\vl check --changed`.
After a change to OSPF or BGP, compare with FRR again: the same configuration, each router in a network namespace.
