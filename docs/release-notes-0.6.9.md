# Veyra Labs 0.6.9: log searches and alert rules, real routers and containers, and a clear view of your own VMs

**Practice for security work**
- **Log search**, under Security: search sign-in records in a part of KQL, the language of Microsoft Sentinel. Six searches to
  work out, then three alert rules to write and tune.
- Two jobs where you attack a practice server first. You get in, read what that left in its logs, write a rule that would have
  warned you, and close the way in.
- Two more jobs in the practice AWS account: one about finding out who did what, one about a password in a script.

**Switches and a firewall**
- Three more router jobs: VLANs over two switches, two links used as one with a spare path, and a firewall between staff, a
  public server and the internet.

**Real tools on your own VM**
- **Real routers:** a small network of FRR routers with IPv4 and IPv6, with something wrong in it.
- **Docker and Podman:** the same containers with both tools, on one server.
- Each runs on a Rocky Linux server in VMware, which the app can make for you. The page shows what is missing and how large it is. It
  installs nothing before you say yes.

**From a job ad to practice**
- Paste a job ad under Progress. You see what it asks for, what you have solved and what to practice next.

**Your VMs**
- Ready choices for a new VM need no AI model: Linux practice, a web server, a database server and containers.
- The list shows whether a VM is on, what its network can reach, its size and its snapshots. You can start it, shut it down and open
  its folder there.
- Where a problem or project can run on your VM, that VM is recommended. The simulator is one click away.
- The app says when it takes a snapshot, and removes its own when the problem is over.
- A warning about memory or disk says what your limit is, what would be left, and lets you change it there.

**What the app stores, sends and uses**
- **Privacy and data**, in Settings: what is saved, every address the app goes to, what an AI receives and what happens on your VMs.
- **Storage** shows what VMs, downloads, backups and your own work take, and what you can remove.
- You choose whether an update keeps the previous version.
- An online AI asks once whether it may see your screen and terminal, and remembers the answer.

**Better and fixed**
- Warnings say what happens and where to change it.
- A problem that uses a whole VM always asks before it changes that VM. On a VM with containers it did not.
- In a scripting task, an older copy of the script can no longer replace what you just typed.
- Tasks on real machines no longer show a time to aim for.
- Starting a real machine no longer waits five minutes and then fails when VMware was closed.
- Six new lessons: log searches, the two attack jobs, the two AWS jobs, and Docker and Podman. The switching and router lessons
  have new parts.

**Updating from 0.6.8**
- Your progress, open tasks and settings are kept. Some skill scores can dip a little, because there is more to learn.
- You can go back to 0.6.8 with the same data. It leaves out what it does not know.
- A progress file exported from 0.6.9 may not open in 0.6.8.

**Known problem**
- **Import progress** can refuse your whole progress file if you finished certain problems in 0.6.6 or 0.6.7, most of them about RHCSA.
  Nothing in your data folder is lost, but do not delete your data and count on the import until 0.7.0, which will read the same file.

**Known limits**
- Log search knows a part of KQL, and its records are made up.
- The switches, the firewall and the AWS account are simulations written from the makers' documentation.
- FRR is not Cisco IOS, though many commands are the same.

**How it was checked**
- The router exercise and the Docker and Podman one were tried on a real Rocky Linux 10.3 server: the check fails before the work and
  passes after it.
- On Windows, the app made its VMs in VMware, and both of these exercises were set up, installed and started there. An update was
  rehearsed too.
- The answers of Log search were compared with Microsoft's own query engine.
- The new network, security, log search and cloud jobs were played by testers who had only read the lessons. What stopped them, and
  wrong answers that passed, were fixed.
- AI did all of this, with official documentation and test machines. No human expert has reviewed it.
- Not checked: "Update now" from 0.6.8 to this version, which can only be tried once it is published. Starting a machine
  while VMware is closed was only tested with a stand-in for VMware, and so were the buttons that open a VM's folder and copy its
  path. An online AI with a real account, Microsoft Sentinel, a real AWS account and a real Cisco device. A real phone,
  Safari, Firefox, a screen reader and a controller. The 3D places on an ordinary laptop.

Your progress stays in the same data folder.

Built with Veyra 6aad211.

**Windows:** download the zip, unzip it and double-click `Start Veyra Labs.cmd`.
**Linux (x64, preview):** download the tar.gz.
