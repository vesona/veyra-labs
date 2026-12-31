# Veyra Labs

A hands-on IT, networking and security simulator that runs on your own computer. ASP.NET (.NET 11, Native AOT) with a
React front end. The engine is a second repository, [Veyra](https://github.com/vesona/Veyra), expected at `../Veyra`.
Latest release: 0.6.7 (pre-release). Website: <https://vesona.dev>.

@AGENTS.md

## Read next, only as needed

| For | Read |
| --- | --- |
| How the app behaves: questions, grading, scoring, data, AI | [docs/behaviour](docs/behaviour/README.md) |
| Where things stand, unfinished work, known issues | [docs/project-state.md](docs/project-state.md) |
| What the product is for and the owner's standing decisions | [docs/product.md](docs/product.md) |
| How the parts fit together | [docs/architecture.md](docs/architecture.md), then [docs/map.md](docs/map.md) |
| Why something is built the way it is | [docs/decisions.md](docs/decisions.md) |
| Screens and words | [DESIGN.md](DESIGN.md), [docs/writing.md](docs/writing.md) |
| Planned versions | [docs/roadmap.md](docs/roadmap.md) |

## Never without asking the owner

- Push, publish, tag, release or change the website. One yes covers one publish.
- Change or start a real VM, delete a snapshot, or do anything destructive.
- Make a large download, change the owner's computer, switch AI models or start extra agents.
- Make a breaking change to Veyra, or add a package.

## Always

- Improve what exists before adding. No new places, jobs or features unless asked.
- Never discard the owner's uncommitted edits. Work in your own clone, not the owner's main folder.
- Leave `src/VeyraLabs.Api/Mine`, `web/src/mine` and the simulator's `seq` command (the owner wrote it) alone unless asked.
- Put no personal details, passwords or keys in code, commits or outside services.
- The owner practices with the app: keep solutions, causes and clues out of reports and pictures.
- Open no windows or browser tabs on the owner's screen. Stop only the programs you started.
- Test only what you changed; the full browser suite runs once, at the end.
- Report briefly: the result first, what was not checked, and before and after pictures for visual changes.

When the state of the project changes, update [docs/project-state.md](docs/project-state.md) in the same commit.
