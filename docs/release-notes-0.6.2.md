# Veyra Labs 0.6.2: security fixes

**Security.** This release fixes security problems in 0.6.1 and earlier. Please update.

- The most serious one could run a saved PowerShell script on your computer without asking for your code. A script
  task now runs your script only when you run, check or submit it with that code.
- Folders and files on other computers are refused where the app asks for a path, and only this computer can connect.
- On Linux, the data folder can now only be read by your own account.
- If you work on the source: the `drive` and `shots` tools now only accept their own requests.

Veyra Labs has no sign-in, so another account on the same computer can still reach it while it is running. Use it on a
computer you do not share. A sign-in is planned for a later version.

Nothing else has changed since 0.6.1, and your progress stays where it is.

Built with Veyra 46429ac.

**Windows:** download the zip, unzip it and double-click `Start Veyra Labs.cmd`.
**Linux (x64, preview):** download the tar.gz.
