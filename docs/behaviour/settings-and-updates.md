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

## Updates

- Checking is off until you agree. It asks GitHub for the list of releases, at most once a day. **Check now** asks at any time.
- Nothing is downloaded or installed by itself.
- **Update now** works on a downloaded copy. It checks the maker's signature, swaps the program and restarts.
  If the new one does not start, the old one comes back. Your data folder stays.
