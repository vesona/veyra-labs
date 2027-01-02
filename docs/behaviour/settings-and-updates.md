# Settings and updates

## Settings

All settings are listed in `web/src/lib/settings.json`, with their defaults and choices. The groups are: look, tabs,
reading and layout, terminal, simulated desktop, start and keyboard, practice, RHCSA study, operations room,
3D places, SOC shifts, lab partner and AI, notices and updates, and lab VMs.

The AI can propose a change to a setting from one sentence. Nothing changes until you accept it. Changes that reach VMs
or the internet always need your yes.

**Desktop light or dark** (Simulated desktop, and first in a desktop's own Appearance window) is one choice for every
desktop, style and problem: as the style has it, always as the system is, always light or always dark. The **Dark
windows** switch in the Linux quick settings sets always light or always dark.

## Warnings and errors that name a setting

A message that sends you to Settings names the part (for example **Settings, AI server**) and shows a link to it. The
list of places is `web/src/lib/fix.ts`; a message uses the same words.

## Sending to an AI that is not on this computer

- The lab partner asks once for each server address, at the first question, whether terminal text, app records, added pictures and the screen may go too. Until the yes, the server refuses them (`allowServer` must name the server in use). A no still lets questions through.
- The answer is one setting (`web/src/lib/aiSharing.ts`, kept in the browser), also used by the change record review and shown in Settings and on the privacy page. Raise `KINDS` there when more kinds of data would go.
- A cloud button by the model name says the AI is online and opens what is sent. A local AI shows none of this.

## Privacy and data

The page lists what is stored and every address the app goes to (`web/src/lib/online.json`). A test fails when the code
names an address that is not listed. Short lines link to it beside connecting an AI, lab VMs, scripts and first start.

## Updates

- Checking is off until you agree. It asks GitHub for the list of releases, at most once a day. **Check now** asks at any time.
- Nothing is downloaded or installed by itself.
- **Update now** works on a downloaded copy. It checks the maker's signature, swaps the program and restarts.
  If the new one does not start, the old one comes back. Your data folder stays.
- **Keep the previous version** (on by default, Settings, Updates, downloaded copies only; the AI can propose it) keeps
  the old program beside the new one, as `VeyraLabs.Api.previous`. Off, it is removed at the next start after an update
  that worked: never during the update or its first run, so a version that does not start can always be taken out.
  Going back by hand means closing the app and starting that file; older versions may not read newer saved work.
- The database copy from before an update (`before-update.db`) is always kept. Storage can remove either one.
