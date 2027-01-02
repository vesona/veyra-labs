# Security

Veyra Labs is a single-user tool for your own computer.

- It listens on `localhost` only. Do not expose it with port forwarding or a reverse proxy.
- A browser signs in once with a code from a file in the data folder, which only your account can read. Opening the
  app signs your browser in by itself. This keeps other accounts on the computer out. It is not protection against
  programs already running as you.
- What your browser keeps after signing in works only from your own account. The app asks Windows or Linux whose
  program is calling, so it is no use to another account that gets hold of it.
- On Linux, other accounts can see the address your browser is opened with. The app accepts it only from your own
  account (or root). If Linux does not say who is asking, the browser asks for the code instead.
- While the app is closed, another account could put its own page at the same address. Start Veyra Labs and let it open
  the page, and close any tab that you loaded while it was closed.
- To sign every browser out, close the app and delete `sign-in-code.txt` in the data folder.
- Lab VMs should be disposable: the lab user has passwordless sudo, and exercises deliberately break things.
- Use **NAT** while installing a VM and **Host-only** for exercises. Avoid Bridged, which puts the VM on your
  home network. Host-only still lets the VM reach services on your computer that listen on that network.
- The lab SSH key has no passphrase. Do not use it for anything else.
- History and explanations are stored unencrypted in the data folder. An AI API key is encrypted for your account on
  Windows (DPAPI) and stored as plain text elsewhere, which Settings says beside the box. On Linux other accounts cannot
  open the folder, but a backup of it holds the key. Settings, Storage, Delete data can remove them.
- If you turn on update checks, or press Check now, the app asks GitHub for the list of releases. It sends nothing
  about you or the computer beyond what any web request shows, and never downloads or installs anything by itself.
- **Update now** replaces the program only when you press it. The new one must be listed, with its checksum, in a
  `SHA256SUMS.txt` that is signed with the maker's own key. The public half of that key is built into the app; the
  private half is not on GitHub. The download is fetched over HTTPS from GitHub only.
  - This protects against a damaged or cut-off download, a file changed on the way or on GitHub, and a release
    published by someone who took over the GitHub account without also having the key.
  - It does not protect against someone who steals the key and its passphrase, a flaw built into a signed release, or
    a program on your computer that already runs as you (it can replace Veyra Labs without any update). Someone who
    controls the GitHub releases can also hide a newer version, or offer an older signed one that is still newer than
    yours.
  - It says nothing about the first download. Windows does not know the maker, as the program has no code-signing
    certificate.
  - If the new program does not start, the old one is put back. It stays beside the new one as
    `VeyraLabs.Api.previous`, and `before-update.db` in the data folder is your progress from before the update,
    without the AI settings. Delete data lists it, as it still holds work you delete elsewhere.
- The Ubuntu image for a new lab VM is checked against the checksum list on `cloud-images.ubuntu.com`, fetched over
  HTTPS. The list's signature is not checked.
- The Rocky Linux install disc for the real machines is checked against the checksum list on `download.rockylinux.org`,
  fetched over HTTPS. A disc you give yourself is not checked. Making and starting them looks at free memory and disk first.
- The real machines of the RHCSA tasks are throwaway ones with known passwords (`student`, root `redhat`). Unlike lab VMs
  for problems they are on **NAT**, as their tasks install packages, so they can reach the internet; other computers
  cannot reach them. The app signs in with the lab key, only to a private address, and remembers the host key. It deletes
  no machine that installed, or that it could not look into.
- A VM can be registered with an SSH key other than the lab key, as `tools/play.mjs` does. The app uses it only to sign
  in to that VM.
- The 3D places keep their progress and reports in your browser. Delete data and progress export include them.
- A remote AI endpoint receives what you use with AI, such as your explanations and questions, and screen or terminal
  text if you allow it. Do not type real passwords or secrets. The app's Privacy and data page lists every address.
- Online AI services (OpenAI, Anthropic, Google Gemini) are off until you choose one and agree. It then receives what
  you use with AI: questions and writing, tickets, hints, your notes, app facts, and after a problem is finished its
  cause. The lab partner sends screen and terminal text only if you allow it, and is never sent the cause of an open
  problem. Questions are not written in the background with an online service. With Anthropic, a question its safety
  filter declines may be answered by another Claude model.
- A job ad goes to a model only when you ask for it to be read with AI, and to a server that is not on this computer only
  after you tick the box beside it. It is not saved.
- A change record and the app's list of what changed are sent to a server that is not on this computer only after
  you tick the box beside the button, the same rule as the lab partner's screen text.
- A PowerShell or Python script task runs your script on your computer, as you. It can change anything you can, so read it first.
  It is off until you allow it, and needs a code from a file that only your account can read. The code is
  new each time the app starts.
- Tasks about a web API start a small one for the length of one run. It listens on 127.0.0.1 only, on a free port, and wants
  a token made for that run. It reads and writes no files.
- The setup script gives whoever holds the lab key root access to that VM. Read it before you run it.
