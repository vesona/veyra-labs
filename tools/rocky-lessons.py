#!/usr/bin/env python3
"""Runs the examples, predictions and goals of the RHCSA lessons on a real Rocky Linux machine.

Each lesson starts from the same clean snapshot, gets its own setup commands, then runs its lines in the order the
lesson tests use. What the machine prints is compared with what the lesson shows. Times, ids, sizes and versions are
ignored. The result is a report to read by hand: a difference can be the lesson's fault, the practice server's, or just
this machine.

The machine is a throwaway QEMU guest with Rocky Linux 10 that this script reaches with a command such as
/opt/rocky/r (ssh as root). Give it two virtual data disks and two network cards, so that it matches the lessons:

    -netdev user,id=n0,net=172.25.250.0/24,host=172.25.250.254,dns=172.25.250.220,hostfwd=tcp:127.0.0.1:2222-172.25.250.10:22
    -device virtio-net-pci,netdev=n0,mac=52:54:00:12:34:56
    -netdev user,id=n1,restrict=on -device virtio-net-pci,netdev=n1,mac=52:54:00:12:34:57

Prepare it once with tools/rocky-lessons-guest.sh, start it again, then:

    python3 tools/rocky-lessons.py --snapshot          # saves the running guest as `clean`
    python3 tools/rocky-lessons.py                     # days 1 to 12, about half an hour
    python3 tools/rocky-lessons.py --only rhcsa-swap   # some lessons

The guest is changed and reset over and over. Never point this at a machine that matters.
"""
import argparse, json, re, socket, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LESSONS = ROOT / "src/VeyraLabs.Api/Learning/Content"

# Runs inside the guest: one shell for the whole lesson, so that a folder or a variable stays for the next line.
GUEST = r'''
import json, os, re, signal, subprocess, sys, time, select
job = json.load(sys.stdin)
os.makedirs("/tmp/lesson", exist_ok=True); os.chmod("/tmp/lesson", 0o755)

def run_root(line):
    # To a file, not a pipe: a setup line may leave a program running, which would hold a pipe open.
    with open("/tmp/setup.out", "w+", errors="replace") as out:
        try:
            done = subprocess.run(["bash", "-c", line], cwd="/root", stdin=subprocess.DEVNULL, stdout=out,
                                  stderr=subprocess.STDOUT, timeout=600)
        except subprocess.TimeoutExpired:
            return 124, "timed out"
        out.seek(0)
        return done.returncode, out.read()

def shell():
    env = "export PAGER=cat SYSTEMD_PAGER=cat MANPAGER=cat SYSTEMD_COLORS=0 LANG=C.UTF-8 COLUMNS=120; "
    who = ["bash", "--norc"] if job["root"] else ["su", "-", "student", "-c", "bash"]
    p = subprocess.Popen(who, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         start_new_session=True, cwd="/root")
    p.stdin.write((env + "cd ~\n").encode()); p.stdin.flush()
    return p

def run(p, number, line, limit):
    path = f"/tmp/lesson/{number}.sh"
    with open(path, "w") as f: f.write(line + "\n")
    os.chmod(path, 0o644)
    mark = f"@@end{number}@@"
    p.stdin.write(f"{{ . {path}; }} </dev/null 2>&1; echo; echo {mark}\n".encode()); p.stdin.flush()
    got, deadline = b"", time.time() + limit
    while mark.encode() not in got:
        left = deadline - time.time()
        if left <= 0 or not select.select([p.stdout], [], [], left)[0]: return None, got
        piece = os.read(p.stdout.fileno(), 65536)
        if not piece: return None, got
        got += piece
    return p, got.split(mark.encode())[0].rstrip(b"\n")

setup = []
for line in job["setup"]:
    code, said = run_root(line)
    if code: setup.append(f"{line}: {said.strip()[-300:]}")
# The files the practice server has by itself. One that the setup made is left as it is.
for path, text, mode in job["files"]:
    if os.path.exists(path): continue
    folder = os.path.dirname(path)
    run_root(f"mkdir -p '{folder}'")
    with open(path, "w") as f: f.write(text)
    os.chmod(path, mode)
    if path.startswith("/home/student/"):
        run_root(f"chown student:student '{folder}' '{path}'; restorecon -R '{folder}'")
results, p = [], shell()
for number, item in enumerate(job["lines"]):
    alive, said = run(p, number, item["line"], 300 if "dnf" in item["line"] else 60)
    text = said.decode(errors="replace")
    if alive is None:
        try: os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError: pass
        text += "\n[the shell stopped or did not answer]"
        p = shell()
    results.append(re.sub(r"/tmp/lesson/\d+\.sh: line \d+: ", "bash: ", text))
try: os.killpg(p.pid, signal.SIGKILL)
except ProcessLookupError: pass
json.dump({"setup": setup, "results": results}, sys.stdout)
'''

# A line that needs a person at a keyboard, or leaves the shell as someone else, cannot be run here.
BY_HAND = re.compile(r"(?m)(^|[;&|]\s*)(sudo\s+)?(vim?|nano|less|vimtutor|top|passwd|visudo|vipw|reboot|poweroff|"
                     r"su(\s+-\S*)?(\s+\w+)?\s*($|;)|sudo\s+-i(\s+-u\s+\w+)?\s*($|;)|sudo\s+-s\b|exit\b|"
                     r"systemctl\s+(reboot|poweroff|rescue|emergency|isolate))(\s|$|;)|crontab\s+-e|"
                     r"journalctl\s.*-f\b|tail\s+-f\b")


def lines_of(lesson):
    """The lines of a lesson in the order its test runs them: steps, predictions and goals, part by part."""
    for number, part in enumerate(lesson["parts"], 1):
        # The lines of a here document are steps of their own on the page and one command for the shell.
        document, end = [], None
        for step in part.get("steps", []):
            if "type" not in step:
                continue
            line = step["type"]
            if end is None and "<<" in line and "<<<" not in line:
                end = line.split("<<")[1].split()[0].strip("-'\"")
            if end is not None:
                document.append(line)
                if line != end and not line.endswith("\n" + end):
                    continue
                line, document, end = "\n".join(document), [], None
            yield number, "example", line, step.get("output", "")
        for ask in part.get("walk", []):
            if not ask.get("where"):
                yield number, "prediction", ask["command"], ask.get("output", "")
        exercise = [part["exercise"]] if "exercise" in part else []
        for goal in exercise + part.get("goals", []):
            yield number, "goal", goal["command"], goal.get("output", "")


# What a student's home holds on the practice server before anything is done (SimMachine.SettleIn).
HOME = "/home/student"
SETTLED = {
    f"{HOME}/todo.txt": "- Label the spare patch cables\n- Book a time for the next updates\n- Tidy the shared drive\n",
    f"{HOME}/Documents/on-call.txt": "On call this week\n\nMonday to Wednesday: Sam\nThursday and Friday: Priya\n",
    f"{HOME}/Documents/handover.txt":
        "Toner for the front desk printer is ordered.\nThe meeting room screen needs a new cable.\n",
}


def files_of(lesson):
    """The files a lesson only shows with `cat` are put on the practice server by itself (LessonMachines.Shown)."""
    files = [(path, text, 0o644) for path, text in SETTLED.items()]
    said = ""
    typed = [(s["type"], s.get("output", "")) for p in lesson["parts"] for s in p.get("steps", []) if "type" in s]
    walk = [(w["command"], w.get("output", "")) for p in lesson["parts"] for w in p.get("walk", [])]
    for command, output in typed + walk:
        cat = re.fullmatch(r"(?:sudo )?cat ([\w./~-]+)", command)
        if cat and cat[1] not in said:
            path = cat[1]
            full = f"{HOME}/{path[2:]}" if path.startswith("~/") else path if path.startswith("/") else f"{HOME}/{path}"
            runs = any(f"./{path}" in c for c, _ in walk) and not any(f"chmod +x {path}" in c for c, _ in walk)
            files.append((full, output + "\n", 0o755 if runs else 0o644))
        said += command + "\n"
    return files


# The engine's own scripts for these operations (Veyra.Labs/Environments/RhcsaAdminSoftware.cs and RhcsaNetwork.cs),
# with serverb being this same machine. Check them again when the engine's scripts change.
WEB_SERVER = r'''
mkdir -p /srv/veyra-web
grep -q repo.lab.example.com /etc/hosts || echo "127.0.0.1 repo.lab.example.com" >> /etc/hosts
printf "[Unit]\nDescription=Lab package server\nAfter=network.target\n[Service]\nExecStart=/usr/bin/python3 -m http.server 80 --bind 127.0.0.1 --directory /srv/veyra-web\nRestart=always\n[Install]\nWantedBy=multi-user.target\n" > /etc/systemd/system/veyra-web.service
systemctl daemon-reload
systemctl enable --now veyra-web.service
'''
FLATPAK_LAB = r'''set -e
had=$(rpm -q flatpak > /dev/null && echo yes || true)
dnf -y -q install flatpak
work=$(mktemp -d)
web=/srv/veyra-web/flatpak
mkdir -p $web $work/runtime/files $work/runtime/usr
printf "[Runtime]\nname=org.example.Platform\nruntime=org.example.Platform/x86_64/1\nsdk=org.example.Platform/x86_64/1\n" > $work/runtime/metadata
flatpak build-export --disable-sandbox --runtime $web $work/runtime 1 > /dev/null
for app in Calculator Notes Timer; do
  mkdir -p $work/$app/files/bin $work/$app/export
  printf "#!/bin/sh\necho $app\n" > $work/$app/files/bin/$app
  chmod +x $work/$app/files/bin/$app
  printf "[Application]\nname=org.example.$app\nruntime=org.example.Platform/x86_64/1\nsdk=org.example.Platform/x86_64/1\ncommand=$app\n" > $work/$app/metadata
  flatpak build-export --disable-sandbox $web $work/$app stable > /dev/null
done
rm -rf $work
printf "[Flatpak Repo]\nTitle=Lab Apps\nUrl=http://repo.lab.example.com/flatpak\nComment=Apps published by the lab\n" > $web/lab.flatpakrepo
[ -n "$had" ] || dnf -y -q remove flatpak
''' + WEB_SERVER


def operation(op, args):
    if op == "rhcsa_software_flatpak_lab":
        return FLATPAK_LAB
    if op == "rhcsa_software_lab":
        at = args.get("at", "/srv/media")
        names = {repo: args.get(repo.lower(), "").replace(",", " ") for repo in ("BaseOS", "AppStream")}
        script = "set -e\ndnf -y -q install dnf-plugins-core createrepo_c\n"
        for repo, wanted in names.items():
            script += f"mkdir -p {at}/{repo}/Packages\ndnf -q download --resolve --destdir {at}/{repo}/Packages {wanted}\n"
            script += f"createrepo_c -q {at}/{repo}\n"
        return script + "dnf -y -q remove createrepo_c\nrpm -e --allmatches gpg-pubkey || true\n"
    if op == "rhcsa_network_export":
        path, listed = args["path"], " --add-service=mountd --add-service=rpc-bind" if "listed" in args else ""
        return (f"dnf install -y nfs-utils && mkdir -p {path} && chmod {args.get('mode', '777')} {path}"
                f" && echo {args.get('text', 'shared-files')} > {path}/{args.get('file', 'readme')}"
                f" && (grep -q ^{path} /etc/exports || echo \"{path} *({args.get('access', 'rw')},sync)\" >> /etc/exports)"
                f" && systemctl enable --now nfs-server && exportfs -ra"
                f" && firewall-cmd --permanent --add-service=nfs{listed} && firewall-cmd --reload")
    return None


def setup_of(lesson):
    """The machine's operations, then its setup commands (the order of LessonMachines), and what could not be done."""
    machine = lesson.get("machine") or {}
    setup, unknown = [], []
    for op in machine.get("operations", []):
        script = operation(op["op"], op.get("args", {}))
        if script:
            setup.append(script)
        else:
            unknown.append(f"operation not emulated: {op['op']}")
    return setup + machine.get("setup", []), unknown


DAYS = r"\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b"
UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F-]{13,}|\b[0-9A-F]{4}-[0-9A-F]{4}\b|\b[0-9a-f]{32,}\b"


def plain(line):
    """A line without what always differs: days, ids, every number, and how wide the spaces are."""
    line = re.sub(r"From now: .+ left", "From now: later", line)
    line = re.sub(UUID, "id", line)
    line = re.sub(DAYS, "day", line)
    line = re.sub(r"<?\d+([.,]\d+)?", "0", line)
    return " ".join(line.replace("'", "").replace("‘", "").replace("’", "").split())


def compare(shown, printed):
    """The shown lines that the machine did not print: wholly absent, or there but laid out another way."""
    there = [plain(x) for x in printed.split("\n")]
    words = {w for x in there for w in x.split()}
    absent, layout = [], []
    for line in shown.split("\n"):
        want = plain(line)
        # The system disk is cut up differently on every machine.
        if not want or want in there or "/dev/vda" in want or "vda0" in want:
            continue
        (layout if all(w in words for w in want.split()) else absent).append(line)
    return absent, layout


class Guest:
    def __init__(self, ssh, monitor):
        self.ssh, self.monitor = ssh, monitor

    def tell_qemu(self, command):
        with socket.socket(socket.AF_UNIX) as s:
            s.settimeout(900)
            s.connect(self.monitor)
            got = b""
            while b"(qemu)" not in got:
                got += s.recv(4096)
            s.sendall(command.encode() + b"\n")
            got = b""
            while b"(qemu)" not in got:
                got += s.recv(4096)
        if b"Error" in got:
            sys.exit(f"QEMU: {got.decode(errors='replace')}")

    def command(self, line, data=None, limit=1800):
        return subprocess.run([self.ssh, line], input=data, capture_output=True, text=True, errors="replace", timeout=limit)

    def reset(self):
        self.tell_qemu("loadvm clean")
        for _ in range(60):
            # The clock stood still in the snapshot, so it is set from this computer.
            if self.command(f"date -s @{int(time.time())} >/dev/null", limit=60).returncode == 0:
                return
            time.sleep(2)
        sys.exit("The guest does not answer after loading the snapshot.")

    def run(self, job):
        self.command("cat > /root/lesson-runner.py", GUEST)
        done = self.command("python3 /root/lesson-runner.py", json.dumps(job), limit=3600)
        if done.returncode:
            raise RuntimeError(done.stderr[-2000:])
        return json.loads(done.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--lessons", type=Path, default=LESSONS)
    parser.add_argument("--out", type=Path, default=ROOT / ".play/rocky-lessons")
    parser.add_argument("--days", type=int, default=12, help="the plan's days 1 to this one")
    parser.add_argument("--only", nargs="*", help="lesson ids")
    parser.add_argument("--ssh", default="/opt/rocky/r", help="runs its one argument as root on the guest")
    parser.add_argument("--monitor", default="/opt/rocky/monitor.sock", help="the QEMU monitor socket")
    parser.add_argument("--snapshot", action="store_true", help="save the guest as it is now as `clean`, and stop")
    args = parser.parse_args()
    guest = Guest(args.ssh, args.monitor)
    if args.snapshot:
        guest.tell_qemu("savevm clean")
        return
    plan = json.loads((args.lessons / "rhcsa.plan.json").read_text(encoding="utf-8"))
    ids = args.only or list(dict.fromkeys(i for day in plan["days"][:args.days] for i in day["lessons"]))
    args.out.mkdir(parents=True, exist_ok=True)
    for lesson_id in ids:
        started = time.time()
        lesson = json.loads((args.lessons / f"{lesson_id}.lesson.json").read_text(encoding="utf-8"))
        items = [dict(part=p, kind=k, line=line, shown=shown) for p, k, line, shown in lines_of(lesson)]
        skipped = [i for i in items if BY_HAND.search(i["line"])]
        runnable = [i for i in items if i not in skipped]
        guest.reset()
        try:
            setup, unknown = setup_of(lesson)
            done = guest.run({"root": bool((lesson.get("machine") or {}).get("root")), "setup": setup,
                              "files": files_of(lesson), "lines": runnable})
            done["setup"] += unknown
        except (RuntimeError, subprocess.TimeoutExpired) as problem:
            print(f"{lesson_id}: could not run: {problem}", flush=True)
            continue
        for item, printed in zip(runnable, done["results"]):
            item["printed"] = printed
            item["absent"], item["layout"] = compare(item["shown"], printed)
        (args.out / f"{lesson_id}.json").write_text(
            json.dumps({"setup": done["setup"], "lines": runnable, "by_hand": skipped}, indent=1, ensure_ascii=False),
            encoding="utf-8")
        differ = sum(1 for i in runnable if i["absent"])
        print(f"{lesson_id}: {len(runnable)} run, {differ} differ, {len(skipped)} by hand, "
              f"{len(done['setup'])} setup failed, {time.time() - started:.0f} s", flush=True)


if __name__ == "__main__":
    main()
