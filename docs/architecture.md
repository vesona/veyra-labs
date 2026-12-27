# Architecture

The short picture. [map.md](map.md) lists folders, [what-is-simulated.md](what-is-simulated.md) says how real each part is.

## The parts

```text
Browser: React, three.js (web/src)
   |  HTTP under /api, and SignalR for terminals. Localhost only, no sign-in.
Server: ASP.NET, .NET 11, Native AOT (src/VeyraLabs.Api), saved data in a local SQLite file
   |-- project reference --> ../Veyra: Veyra.Labs (simulated server, faults, checks)
   |                         and Veyra.Application (generated investigation logs)
   |-- optional ----------> real VMs through VMware and SSH
   '-- optional ----------> a local AI server (OpenAI-style API)
```

## Three simulations, kept apart

| Simulation | Lives in | Used by | Graded in |
| --- | --- | --- | --- |
| A Linux server (files, services, shell) | Veyra | Problems, projects, scripting, Linux desktops | Server |
| Records of a company (logs, alerts) | Veyra and `Investigations`, `Soc` | Investigations, SOC shifts, rule tuning | Server |
| A site network (cables, switch, doors, people) | `web/src/site`, `web/src/world` | 3D places, network operations, network builder | Browser |

They do not report to each other ([site-model.md](site-model.md) says why). Real VMs replace the first one when chosen.

## Things that hold it together

- A problem or project is a JSON file naming approved operations and checks. No file can carry its own script.
- No reflection: every API type is listed in a `JsonSerializerContext`.
- One shared desktop (`web/src/screens/os`) serves problems, projects and the computers in places.
- The app pins the Veyra commit it was built with; [README.md](../README.md#run-from-source) names it.
- A version with `-dev` in its number keeps its own data folder and uses port 5190 (`TestBuild.cs`).
- The update check trusts only this repository, under its new or old owner name.

## Not part of this repository

The website (<https://vesona.dev>) is [vesona/vesona.github.io](https://github.com/vesona/vesona.github.io). Its
desktop and demo pages are built output (its `demo-engine/build.ps1`). Never create a `veyra-labs`
repository under the old owner name: released copies 0.6.0 trust downloads from it.
