# Security

Veyra Labs is a single-user tool for your own computer.

- It listens on `localhost` only. Do not expose it with port forwarding or a reverse proxy.
- A browser signs in once with a code from a file in the data folder, which only your account can read. Opening the
  app signs your browser in by itself. This keeps other accounts on the computer out. It is not protection against
  programs already running as you.
- Lab VMs should be disposable: the lab user has passwordless sudo, and exercises deliberately break things.
- Use **NAT** while installing a VM and **Host-only** for exercises. Avoid Bridged, which puts the VM on your
  home network. Host-only still lets the VM reach services on your computer that listen on that network.
- The lab SSH key has no passphrase. Do not use it for anything else.
- History and explanations are stored unencrypted in the data folder. An AI API key is encrypted for your account on
  Windows (DPAPI) and stored unencrypted elsewhere. Settings, Advanced, Delete data can remove them.
- If you turn on update checks, or press Check now, the app asks GitHub for the list of releases. It sends nothing
  about you or the computer beyond what any web request shows, and never downloads or installs anything.
- The Ubuntu image for a new lab VM is checked against the checksum list on `cloud-images.ubuntu.com`, fetched over
  HTTPS. The list's signature is not checked.
- A VM can be registered with an SSH key other than the lab key, as `tools/play.mjs` does. The app uses it only to sign
  in to that VM.
- The 3D places keep their progress and reports in your browser. Delete data and progress export include them.
- A remote AI endpoint receives your explanations and questions. Do not type real passwords or secrets into them.
- Online AI services (OpenAI, Anthropic, Google Gemini) are off until you choose one and agree. It then receives what
  you use with AI: questions and writing, tickets, hints, your notes, app facts, and after a problem is finished its
  cause. The lab partner sends screen and terminal text only if you allow it, and is never sent the cause of an open
  problem. Questions are not written in the background with an online service.
- A PowerShell script task runs your script on your computer, as you. It can change anything you can, so read it first.
  It is off until you allow it, and needs a code from a file that only your account can read.
- The setup script gives whoever holds the lab key root access to that VM. Read it before you run it.
