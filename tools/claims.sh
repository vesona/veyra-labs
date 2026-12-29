#!/bin/bash
# Runs what the lessons and questions say about Linux and checks the result: pass, FAIL or cannot test.
# Run it only in a throwaway container, as root: it adds accounts, services and firewall rules.
#
#   Ubuntu (needs a real systemd, so build an image once from ubuntu:26.04):
#     apt-get install systemd systemd-sysv systemd-resolved dbus openssh-server openssh-client nftables
#       firewalld xfsprogs lvm2 python3 curl bind9-dnsutils iproute2 sudo cron rsyslog openssl man-db psmisc procps
#       file less nano logrotate at lsof iputils-ping jq sqlite3
#     docker run -d --privileged --cgroupns private --network none --name lab IMAGE /sbin/init
#       (on a cgroup v1 host, start it with: sh -c 'umount -R /sys/fs/cgroup; mount -t cgroup2 none /sys/fs/cgroup; exec /sbin/init')
#     docker cp tools/claims.sh lab:/claims.sh && docker exec lab bash /claims.sh
#   Rocky:  docker run --rm --network none -v "$PWD/tools:/t:ro" rockylinux/rockylinux:10 bash /t/claims.sh
#
# To add a claim: t "lesson or question id: what is claimed" 'command' 'pattern the output must match'
[ -f /.dockerenv ] || { echo "Run this in a throwaway container."; exit 2; }
. /etc/os-release
export LC_ALL=C.UTF-8 SYSTEMD_PAGER= PAGER=cat
pass=0 fail=0 cannot=0
work=$(mktemp -d); chmod 755 "$work"; cd "$work" || exit 2

t() { # name, command, expected pattern, programs it needs (optional)
    local need out
    for need in $4; do command -v "$need" >/dev/null || { na "$1" "no $need here"; return; }; done
    out=$(timeout 90 bash -c "$2" 2>&1)
    if grep -qzE -- "$3" <<<"$out"; then pass=$((pass + 1)); echo "pass  $1"
    else fail=$((fail + 1)); echo "FAIL  $1"; sed 's/^/        /' <<<"$out" | head -8; fi
}
na() { cannot=$((cannot + 1)); echo "n/a   $1  ($2)"; }

echo "== $PRETTY_NAME"

# Shell: status codes, redirection, pipes, quoting. The same on both systems.
t "process-birth: not found is 127" 'nosuchcmd; echo $?' '127'
t "process-birth: not executable is 126" 'echo x > n.txt; ./n.txt; echo $?' '126'
t "process-birth: child knows its parent" 'sh -c "echo parent=\$\$; sh -c \"echo of=\\\$PPID\"; true" | tr "\n" " " | grep -E "parent=([0-9]+) of=\1\b"' 'parent'
t "process-birth: exec replaces the shell" 'bash -c "exec echo replaced; echo never"' '^replaced\s*$'
t "process-birth: a child cannot change x" 'x=1; (x=2); echo $x' '^1\s*$'
t "signals: TERM gives 143" 'sleep 30 & kill $!; wait $!; echo $?' '143'
t "signals: KILL gives 137" 'sleep 30 & kill -9 $!; wait $!; echo $?' '137'
t "signals: a trap catches TERM" 'bash -c "trap \"echo caught\" TERM; kill -TERM \$\$; echo still here"' 'caught.still here'
t "signals: KILL and STOP cannot be trapped" 'bash -c "trap \"echo no\" KILL; kill -KILL \$\$; echo survived" 2>/dev/null; echo "status $?"' 'status 137'
t "signals: numbers" 'for s in HUP INT KILL PIPE TERM STOP TSTP; do printf "%s=%s " $s $(kill -l $s); done' 'HUP=1 INT=2 KILL=9 PIPE=13 TERM=15 STOP=19 TSTP=20'
t "descriptors: yes | head gives SIGPIPE" 'yes | head -1 >/dev/null; echo ${PIPESTATUS[*]}' '141 0'
t "descriptors: descriptors 0 1 2" 'ls /proc/self/fd </dev/null | cat' '0.1.2.3'
t "redirection: > keeps errors on screen" 'echo > names.txt; ls names.txt nope.txt > out.txt 2>err; grep -c nope out.txt; grep -c nope err' '^0.1'
t "redirection: > file 2>&1 saves both" 'ls names.txt nope.txt > all.txt 2>&1; cat all.txt' 'nope.txt.*names.txt'
t "redirection: 2>&1 >file leaves errors out" 'ls nope.txt 2>&1 >o.log | cat; wc -c < o.log' 'No such file.*0'
t "redirection: >> appends" 'echo a > f; echo b >> f; cat f' 'a.b'
t "redirection: pipe leaves errors out" 'ls nope.txt | grep -c zzz' 'No such file'
t "script-failures: false is 1" 'false; echo $?' '^1'
t "script-failures: pipeline takes the last status" 'false | true; echo $?' '^0'
t "script-failures: pipefail" 'set -o pipefail; false | true; echo $?' '^1'
t "script-failures: last command decides" 'bash -c "cp nope b 2>/dev/null; echo finished" >/dev/null; echo $?' '^0'
t "script-failures: set -e stops" 'bash -c "set -e; false; echo after"; echo $?' '^1'
t "script-failures: set -e ignores a test in if, && and !" 'bash -c "set -e; if false; then :; fi; false && true; ! true; false | true; echo after"' 'after'
t "script-failures: && and ||" 'false && echo a; false || echo b' '^b'
t "script-failures: single quotes" "echo '\$HOME'" '^\$HOME'
t "environment: not exported" 'greeting=hi; bash -c "echo [\$greeting]"' '^\[\]'
t "environment: exported" 'export greeting=hi; bash -c "echo [\$greeting]"' '\[hi\]'
t "environment: type shows builtins" 'type cd' 'builtin'
t "environment: current folder is not in PATH" 'printf "#!/bin/sh\necho ran\n" > report.sh; chmod +x report.sh; report.sh; ./report.sh' 'command not found.*ran'
t "environment: first folder in PATH wins" 'mkdir -p a b; printf "#!/bin/sh\necho first\n" > a/bk; printf "#!/bin/sh\necho second\n" > b/bk; chmod +x a/bk b/bk; PATH=$PWD/a:$PWD/b:$PATH; bk' '^first'
t "glob: unmatched pattern is passed on" 'printf "<%s>" *.nomatch' '<\*\.nomatch>'
t "files: cp replaces without asking" 'echo old > p; echo new > d; cp d p; cat p' '^new'
t "files: cp -i asks" 'echo old > p; echo new > d; echo n | cp -i d p; cat p' 'overwrite.*old'
t "files: mv replaces without asking" 'echo old > p; echo new > d; mv d p; cat p' '^new'
t "files: rm refuses a folder" 'mkdir -p nd; rm nd' 'Is a directory'
t "files: ls -F marks folders" 'mkdir -p fdir; touch ffile; ls -F' 'fdir/'
t "first-commands: names are case sensitive" 'echo x > todo.txt; cat Todo.txt' 'No such file or directory'
t "text: grep -n and -i" 'printf "a\nTimeout 5\n" > c; grep -in timeout c' '2:Timeout 5'
t "text: diff silent when same" 'echo a > d1; cp d1 d2; diff d1 d2; echo "end$?"' '^end0' diff
t "text: diff marks < and >" 'echo a > d1; echo b > d2; diff d1 d2' '< a.*> b' diff
t "text: uniq needs sorted input" 'printf "b\na\nb\n" | uniq -c | wc -l' '^3'
t "text: sort | uniq -c | sort -rn" 'printf "b\na\nb\n" | sort | uniq -c | sort -rn | head -1' '2 b'
t "text: cut and awk" 'printf "u:x:1001\nr:x:0\n" | awk -F: "\$3 >= 1000 {print \$1}"; echo a:b | cut -d: -f2' 'u.b'
t "text: xargs -I" 'printf "a\nb\n" | xargs -I _ echo got _' 'got a.got b'
t "text: find -print0 keeps spaces" 'mkdir -p sp; touch "sp/a b"; find sp -type f -print0 | xargs -0 ls' 'sp/a b'
t "users-and-groups: the owner's rights are used before the group's" 'useradd -m own1; echo x > p1; chown own1:own1 p1; chmod 040 p1; su own1 -c "cat $PWD/p1"' 'Permission denied' useradd
t "disk-space: out of inodes with bytes free" 'mkdir -p in1; mount -t tmpfs -o size=4m,nr_inodes=8 none in1 || exit; for i in 1 2 3 4 5 6 7 8 9 10; do : > in1/$i; done; df --output=avail in1 | tail -1; umount in1' 'No space left.*[1-9][0-9]*'
t "rocky-mounts: a mount hides files and unmounting shows them" 'mkdir -p mh; echo keep > mh/f; mount -t tmpfs none mh || exit; ls mh | wc -l; umount mh; cat mh/f' '^0.keep'
t "json-trailing-comma: jq points at the closing bracket" 'printf "{\n  \"a\": 1,\n}\n" | jq .' 'Expected another key-value pair at line 3' jq
t "jq-raw: -r takes the quotes off" 'echo "{\"name\":\"store\"}" | jq -r .name' '^store' jq
t "sql-where: an update without WHERE changes every row" 'sqlite3 :memory: "create table u(a); insert into u values(1),(2),(3); update u set a=0; select changes()"' '^3' sqlite3
t "sql-rollback: ROLLBACK puts rows back" 'sqlite3 :memory: "create table u(a); insert into u values(1),(2); begin; update u set a=9; rollback; select sum(a) from u"' '^3' sqlite3
t "data-and-automation: a removed secret stays in git history" 'git init -q g1; cd g1; git config user.email a@example.com; git config user.name a; echo KEY=abc123 > s; git add s; git commit -qm one; echo > s; git commit -qam two; git log -p' 'KEY=abc123' git
t "ports: a second listener is refused" 'python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 & p=$!; sleep 1; timeout 5 python3 -m http.server 8765 --bind 127.0.0.1; kill $p' 'Address already in use' python3
t "environment: a child cannot change its parent" 'unset REGION; bash -c "export REGION=north"; echo "[$REGION]"' '^\[\]'
t "text-pipelines: redirecting onto the input empties it" 'printf "b\na\n" > nm; sort nm > nm; wc -c < nm' '^0'
t "inodes: hard and symbolic link" 'mkdir l; cd l; echo a > o; ln o hard; ln -s o soft; stat -c %h o; rm o; cat hard; cat soft' '^2.a.*No such file'
t "inodes: no hard link to a folder" 'mkdir hd; ln hd hd2' 'hard link not allowed'
t "memory: free shows available" 'free -h' 'available' free
t "memory: Dirty and Writeback" 'grep -E "Dirty|Writeback:" /proc/meminfo' 'Dirty.*Writeback'
t "password-storage: same input, same hash" '[ "$(echo -n hello | sha256sum)" = "$(echo -n hello | sha256sum)" ] && [ "$(echo -n hello | sha256sum)" != "$(echo -n Hello | sha256sum)" ] && echo yes' 'yes'
t "password-storage: \$6\$ with a salt" 'openssl passwd -6 -salt ab12cd34 secret' '^\$6\$ab12cd34\$' openssl
t "password-storage: shadow is not for everyone" 'stat -c %A /etc/shadow' '^-[-r][-w]-[-r]-----'
t "tar: list, and c writes over the archive" 'echo 1 > m; echo 2 > k; tar cf u.tar m; tar tvf u.tar; tar cvf u.tar k >/dev/null; tar tf u.tar' 'm.*^k|m\s.*k' tar
t "tar: z for gzip" 'echo 1 > m; tar czf b.tar.gz m; tar -tzf b.tar.gz' '^m' tar

# Accounts and permissions.
getent group editors >/dev/null || groupadd editors
for u in maria sam guest priya svc; do id $u >/dev/null 2>&1 || useradd -m $u; done
usermod -aG editors sam; mkdir -p /srv/demo /srv/team
as="setpriv --init-groups --reuid"
t "file-permissions: group may read 640" 'echo hi > /srv/demo/notes.txt; chown maria:editors /srv/demo/notes.txt; chmod 640 /srv/demo/notes.txt; runuser -u sam -- cat /srv/demo/notes.txt; runuser -u guest -- cat /srv/demo/notes.txt' '^hi.*Permission denied'
t "file-permissions: only the owner set counts for the owner" 'chown sam:editors /srv/demo/notes.txt; chmod 044 /srv/demo/notes.txt; runuser -u sam -- cat /srv/demo/notes.txt' 'Permission denied'
t "file-permissions: stat shows number, owner, group" 'chown maria:editors /srv/demo/notes.txt; chmod 640 /srv/demo/notes.txt; stat -c "%a %U %G %n" /srv/demo/notes.txt' '640 maria editors'
t "shared-folders: no x, no way in" 'rm -rf /srv/team/*; echo p > /srv/team/plan.txt; chmod 644 /srv/team/plan.txt; chown root:editors /srv/team; chmod 660 /srv/team; runuser -u sam -- cat /srv/team/plan.txt' 'Permission denied'
t "shared-folders: deleting needs the folder, not the file" 'chmod 770 /srv/team; touch /srv/team/x; chmod 400 /srv/team/x; runuser -u sam -- rm -f /srv/team/x; ls /srv/team/x' 'No such file'
t "shared-folders: setgid gives the folder group" 'chmod 2770 /srv/team; runuser -u sam -- touch /srv/team/new; stat -c %G /srv/team/new' '^editors'
t "shared-folders: namei shows every step" 'namei -l /srv/team/plan.txt' 'srv.*team.*plan.txt' namei
t "users: id and getent group" 'getent group editors; id sam' 'editors:x:[0-9]+:sam'
t "users: -G without -a replaces" 'groupadd -f ga; groupadd -f gb; usermod -aG ga priya; usermod -G gb priya; id -nG priya' '^priya gb\s*$'
t "users: a running shell keeps its groups" 'runuser -u priya -- bash -c "sleep 1; id -nG" & sleep .3; usermod -aG editors priya; wait; id -nG priya' '^priya gb[[:space:]]+priya (gb editors|editors gb)'
t "question umask: 027 gives 640 and 750" '(umask 027; rm -rf um um.d; touch um; mkdir um.d; stat -c %a um um.d)' '640.750'
t "question useradd -r: no home folder" 'useradd -r appsvc 2>/dev/null; ls -d /home/appsvc' 'No such file'
t "question usermod -L: locked shows L" 'echo "guest:Longpass-4411" | chpasswd; usermod -L guest; passwd -S guest; usermod -U guest; passwd -S guest' 'guest L.*guest P' passwd
t "sign-in-gates: chage -E and nologin" 'chage -E 2020-01-01 guest; chage -l guest; chage -E -1 guest; chage -l guest' 'expires.*2020.*expires.*never' chage
t "ubuntu and rocky: nologin refuses" 'usermod -s /usr/sbin/nologin svc; getent passwd svc; runuser -u svc -- /usr/sbin/nologin' 'nologin.*not available'
t "question pgrep and pgrep -f" 'sleep 77 & s=$!; sleep .3; pgrep sleep; pgrep -f "sleep 77"; kill $s; echo want=$s' '([0-9]+).*want=\1' pgrep
t "question nice: highest is 19" 'nice -n 40 nice' '^19'
t "question ps -o ppid" 'ps -o ppid= -p $$' '[0-9]+' ps

if [ "$ID" = ubuntu ]; then
    # systemd, the journal and timers.
    printf '[Service]\nExecStart=/usr/bin/sleep 600\n[Install]\nWantedBy=multi-user.target\n' > /etc/systemd/system/web.service
    systemctl daemon-reload
    t "services: start does not enable" 'systemctl start web; systemctl is-active web; systemctl is-enabled web' 'active.disabled'
    t "services: enable does not start" 'systemctl stop web; systemctl enable -q web; systemctl is-enabled web; systemctl is-active web' 'enabled.inactive'
    t "services: enable --now does both" 'systemctl disable -q web; systemctl enable -q --now web; systemctl is-active web; systemctl is-enabled web' 'active.enabled'
    t "services: an edit needs daemon-reload" 'sed -i s/600/601/ /etc/systemd/system/web.service; systemctl show web -p NeedDaemonReload; systemctl daemon-reload' 'NeedDaemonReload=yes'
    t "services: drop-in shown by systemctl cat, later wins" 'mkdir -p /etc/systemd/system/web.service.d; printf "[Service]\nUser=nobody\nExecStart=\nExecStart=/usr/bin/sleep 700\n" > /etc/systemd/system/web.service.d/o.conf; systemctl daemon-reload; systemctl restart web; systemctl cat web; systemctl show web -p User; pgrep -af "sleep 700"' 'o\.conf.*User=nobody.*sleep 700'
    t "services: ExecStart must be emptied first" 'printf "[Service]\nExecStart=/usr/bin/sleep 702\n" > /etc/systemd/system/web.service.d/p.conf; systemctl daemon-reload; systemctl restart web; systemctl status web; rm /etc/systemd/system/web.service.d/p.conf; systemctl daemon-reload' 'more than one ExecStart|bad.setting|bad unit'
    printf '[Service]\nExecStart=/bin/false\n' > /etc/systemd/system/db.service
    printf '[Unit]\nWants=db.service\n[Service]\nExecStart=/usr/bin/sleep 600\n' > /etc/systemd/system/wants.service
    printf '[Unit]\nRequires=db.service\nAfter=db.service\n[Service]\nExecStart=/usr/bin/sleep 600\n' > /etc/systemd/system/needs.service
    sed -i 's#ExecStart=/bin/false#Type=oneshot\nExecStart=/bin/false#' /etc/systemd/system/db.service
    systemctl daemon-reload
    t "unit-dependencies: Wants carries on" 'systemctl start wants; systemctl is-active wants' '^active'
    t "unit-dependencies: Requires with After does not" 'systemctl reset-failed; systemctl start needs; systemctl is-active needs' 'inactive|failed'
    t "unit-dependencies: After alone does not start it" 'printf "[Service]\nExecStart=/usr/bin/sleep 600\n" > /etc/systemd/system/other.service; printf "[Unit]\nAfter=other.service\n[Service]\nExecStart=/usr/bin/sleep 600\n" > /etc/systemd/system/after.service; systemctl daemon-reload; systemctl start after; systemctl is-active other' '^inactive'
    t "unit-dependencies: stopping a required unit stops this one" 'sed -i s/Wants=db/Requires=other/ /etc/systemd/system/wants.service; sed -i s/db.service/other.service/ /etc/systemd/system/wants.service; systemctl daemon-reload; systemctl restart wants; systemctl stop other; systemctl is-active wants' '^inactive'
    t "unit-dependencies: no [Install], cannot enable" 'systemctl enable after' 'no installation config|not meant to be enabled|transient or generated'
    t "services: failed units are listed" 'systemctl start db; systemctl --failed --no-legend' 'db.service'
    printf '[Service]\nType=oneshot\nExecStart=/bin/sh -c "echo why it broke; exit 3"\n' > /etc/systemd/system/noisy.service; systemctl daemon-reload; systemctl start noisy 2>/dev/null; sleep 2
    t "logs: -u picks one unit" 'journalctl -u noisy -o cat --no-pager' 'why it broke'
    t "logs: -p err hides ordinary output" 'journalctl -u noisy -p err -b --no-pager -o cat | grep -c "why it broke"' '^0'
    t "logs: -n, --since and -b" 'journalctl -u noisy -n 2 --no-pager; journalctl --since "15 min ago" -u noisy -o cat --no-pager; journalctl -b -n1 --no-pager; journalctl -k -n1 --no-pager; echo ok' 'why it broke.*ok'
    t "question journalctl --list-boots" 'journalctl --list-boots' 'BOOT ID|FIRST ENTRY'
    t "cleared-logs: verify without sealing" 'journalctl --verify' 'PASS'
    t "starting-up: set-default prints single quotes" 'old=$(systemctl get-default); systemctl set-default rescue.target >/dev/null 2>&1; systemctl set-default multi-user.target; systemctl set-default "$old" >/dev/null 2>&1' "Created symlink '/etc/systemd/system/default.target' → '.*multi-user.target'"
    t "cleared-logs: --setup-keys and --verify-key exist" 'journalctl --help' 'setup-keys.*verify-key|verify-key.*setup-keys'
    printf '[Service]\nType=oneshot\nStandardError=append:/var/log/r.log\nExecStart=/bin/sh -c "echo cannot write >&2; exit 1"\n' > /etc/systemd/system/report.service; systemctl daemon-reload; systemctl start report 2>/dev/null
    t "quiet-failures: StandardError= sends errors to a file" 'cat /var/log/r.log; journalctl -u report -o cat --no-pager' '^cannot write'
    printf '[Service]\nType=oneshot\nExecStart=/bin/true\n' > /etc/systemd/system/backup.service; printf '[Timer]\nOnCalendar=daily\nPersistent=true\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/backup.timer; systemctl daemon-reload; systemctl enable -q --now backup.timer
    t "timers: list-timers shows the next run" 'systemctl list-timers backup.timer --no-pager' 'NEXT.*backup.timer'
    t "timers: LEFT is only a length of time" 'systemctl list-timers backup.timer --no-pager | head -1; systemctl list-timers backup.timer --no-pager | grep -c " left "' 'NEXT +LEFT +LAST +PASSED +UNIT +ACTIVATES.0'
    t "timers: the service is idle between runs" 'systemctl is-active backup.service; systemctl is-active backup.timer' 'inactive.active'
    t "timers: daily is midnight" 'systemd-analyze calendar daily' '\*-\*-\* 00:00:00'
    t "timers: monthly is the first" 'systemd-analyze calendar monthly' '\*-\*-01 00:00:00'
    t "question systemd-analyze blame and security" 'systemd-analyze blame >/dev/null && systemd-analyze security --no-pager' 'UNIT +EXPOSURE'
    t "question systemctl status PID" 'systemctl start web; systemctl status $(systemctl show web -p MainPID --value) --no-pager' 'web.service'
    t "question systemd-run runs once later" 'systemd-run --on-active=1h --unit=once /bin/true; systemctl list-timers --all --no-pager' 'once.timer'
    t "environment: a unit has its own variables" 'systemctl show ssh -p Environment -p EnvironmentFiles' 'Environment'
    if [ "$(cat /sys/fs/cgroup/cgroup.controllers)" ]; then
        t "busy-processes: CPUQuota=20%" 'systemctl set-property web CPUQuota=20%; systemctl show web -p CPUQuotaPerSecUSec' '200ms'
    else
        t "busy-processes: set-property keeps CPUQuota, --runtime does not" 'systemctl set-property web CPUQuota=20%; ls /etc/systemd/system.control/web.service.d/; systemctl set-property --runtime web CPUQuota=30%; ls /run/systemd/system.control/web.service.d/' 'CPUQuota.*CPUQuota'
        na "busy-processes: the quota really limits the processor" "no processor controller in this container"
    fi

    # Network and names, on a made-up card with a private address.
    ip link add enp0s3 type veth peer name peer0; ip addr add 10.0.2.15/24 dev enp0s3; ip link set enp0s3 up; ip link set peer0 up
    t "ip-basics: ip -br address" 'ip -br address' 'lo.*127.0.0.1/8.*enp0s3.*10.0.2.15/24'
    t "ip-basics: localhost is loopback" 'getent hosts localhost' '127\.0\.0\.1|::1'
    t "subnets: connected route" 'ip route' '10.0.2.0/24 dev enp0s3'
    t "routes: no default, unreachable at once" 'ip route get 8.8.8.8; ping -c1 -W1 8.8.8.8' 'Network is unreachable'
    t "routes: ip route get picks the card" 'ip route get 10.0.2.2; ip route get 127.0.0.1' 'enp0s3.*dev lo'
    t "routes: longest prefix wins" 'ip route add 10.0.0.0/8 dev lo; ip route get 10.0.2.9; ip route del 10.0.0.0/8 dev lo' 'dev enp0s3'
    python3 -m http.server 8080 --bind 127.0.0.1 >/dev/null 2>&1 & web=$!
    python3 -m http.server 8081 --bind 0.0.0.0 >/dev/null 2>&1 & all=$!; sleep 1
    t "ports: ss -ltnp shows address and program" 'ss -ltnp' '127.0.0.1:8080.*python3'
    t "ports: 200 locally" 'curl -si http://127.0.0.1:8080/ | head -1' '200'
    t "ports: nothing on 80 is refused" 'curl -sS http://127.0.0.1:80/' "Could(n't| not) connect|refused"
    t "addresses, question bind-one: a service on one address is not reachable on another" 'curl -sS --max-time 5 http://10.0.2.15:8080/' "Could(n't| not) connect|refused"
    t "addresses: 0.0.0.0 answers on every address" 'curl -so /dev/null -w "%{http_code}" http://10.0.2.15:8081/' '200'
    t "question curl -f fails on 404" 'curl -so /dev/null http://127.0.0.1:8080/no; echo $?; curl -sfo /dev/null http://127.0.0.1:8080/no; echo $?' '^0.22'
    t "firewalls: a drop rule times out" 'nft add table inet f; nft add chain inet f input "{ type filter hook input priority 0; }"; nft add rule inet f input tcp dport 8081 drop; curl -sS --max-time 3 http://127.0.0.1:8081/; nft list ruleset' 'timed out.*dport 8081 drop'
    nft delete table inet f
    t "firewalls: policy drop drops what no rule names" 'nft add table inet g; nft add chain inet g input "{ type filter hook input priority 0; policy drop; }"; curl -sS --max-time 3 http://127.0.0.1:8081/; nft delete table inet g' 'timed out'
    t "firewalls: nftables loads /etc/nftables.conf" 'systemctl cat nftables' '/etc/nftables.conf'
    kill $web $all
    t "name-resolution: files before DNS" 'grep ^hosts /etc/nsswitch.conf' 'files.*dns'
    t "name-resolution: the hosts file answers getent" 'echo "10.0.2.99 db.example.internal" >> /etc/hosts; getent hosts db.example.internal' '^10\.0\.2\.99'
    systemctl start systemd-resolved; sleep 1
    t "name-resolution: the local resolver is 127.0.0.53" 'resolvectl status; ss -lun' '127\.0\.0\.53'
    t "name-resolution: dig through the local resolver reads hosts" 'dig +short db.example.internal @127.0.0.53' '10\.0\.2\.99' dig
    t "question /etc/hosts ignored without files in nsswitch" 'cp /etc/nsswitch.conf n.bak; sed -i "s/^hosts:.*/hosts: dns/" /etc/nsswitch.conf; getent hosts db.example.internal || echo none; cp n.bak /etc/nsswitch.conf' 'none'

    # SSH.
    install -d -m 755 /run/sshd; mkdir -p /root/.ssh; ssh-keygen -A >/dev/null
    t "ssh-keys: StrictModes is on by default" 'sshd -T' 'strictmodes yes'
    t "ssh-keys: keyboard-interactive is its own setting" 'sshd -T' 'kbdinteractiveauthentication no'
    t "ssh-keys: two files, fingerprint" 'rm -f key key.pub; ssh-keygen -q -t ed25519 -N "" -f key; ls key key.pub; ssh-keygen -lf key.pub' 'key.*key.pub.*SHA256'
    t "ssh-keys: a key others can read is refused" 'chmod 644 key; ssh-keygen -y -f key' 'too open|UNPROTECTED'
    t "linux-signins: the service is ssh" 'systemctl cat ssh' 'sshd'
    t "linux-signins: rsyslog writes auth.log" 'systemctl start rsyslog; logger -p authpriv.info claim-mark; sleep 1; cat /var/log/auth.log' 'claim-mark'
    if [ "$VERSION_ID" = 26.04 ]; then
        t "linux-signins: last is not installed on 26.04" 'command -v last || echo absent' 'absent'
        t "linux-signins: no lastb on 26.04" 'command -v lastb || echo absent' 'absent'
    fi
    t "missing-evidence: auditd comes from the package auditd" 'apt-cache show auditd 2>/dev/null || dpkg -s auditd' 'auditd'
    na "missing-evidence: audit rules and ausearch" "auditd cannot run in a container"

    # sudo.
    t "sudo-rules: visudo -c rejects a bad rule" 'echo "nonsense rule (" > bad; visudo -cf bad; echo $?' '[1-9]\s*$' visudo
    t "sudo-rules: one command for one group" 'groupadd -f ops; usermod -aG ops maria; echo "%ops ALL=(root) NOPASSWD: /usr/bin/systemctl restart web" > /etc/sudoers.d/ops; chmod 440 /etc/sudoers.d/ops; runuser -u maria -- sudo -n /usr/bin/systemctl restart web && echo allowed; runuser -u maria -- sudo -n /usr/bin/id' 'allowed.*(password|not allowed|sorry)'
    t "sudo-rules: on Ubuntu a new group counts in a shell that was already open" 'useradd -m latecomer 2>/dev/null; runuser -u latecomer -- bash -c "sleep 2; id -nG; sudo -n -l" & sleep 1; usermod -aG ops latecomer; wait' '^latecomer.*systemctl restart web'
    t "sudo-rules: a bad line in one file does not stop sudo" 'echo "nonsense rule (" > /etc/sudoers.d/zz; chmod 440 /etc/sudoers.d/zz; runuser -u maria -- sudo -n -l; rm /etc/sudoers.d/zz' 'systemctl restart web'
    t "sudo-rules: sudo -l lists rules" 'runuser -u maria -- sudo -n -l' 'systemctl restart web'
    t "users: Ubuntu admin group is sudo" 'grep -h "^%" /etc/sudoers' '%sudo'
    t "redirection: sudo echo > file is refused, tee works" 'echo "maria ALL=(root) NOPASSWD: ALL" > /etc/sudoers.d/m; chmod 440 /etc/sudoers.d/m; runuser -u maria -- bash -c "sudo -n echo x > /etc/claimfile; echo x | sudo -n tee /etc/claimfile"; cat /etc/claimfile' 'Permission denied.*x'

    t "sudo-rules, linux-account-changes: the log names who, the terminal, where, as whom and what" 'script -qc "runuser -u maria -- sudo -n /usr/bin/id" /dev/null >/dev/null; sleep 1; journalctl -t sudo --no-pager | grep "COMMAND=/usr/bin/id"' 'maria : .*TTY=(/dev/)?pts/[0-9]+ ; PWD=.* ; USER=root ; COMMAND=/usr/bin/id' script
    t "linux-account-changes: the line for sudo -i shows only the shell" 'script -qc "runuser -u maria -- sudo -n -i true" /dev/null >/dev/null; sleep 1; journalctl -t sudo --no-pager | grep COMMAND= | tail -1' 'COMMAND=(/usr)?/bin/(ba)?sh' script
    t "password-storage: Ubuntu stores yescrypt hashes" 'echo "guest:Longpass-4411" | chpasswd; getent shadow guest' '^guest:\$y\$'
    t "password-storage: the hashes shown for hello and Hello" 'echo -n hello | sha256sum; echo -n Hello | sha256sum' '^2cf24dba.*185f8db3'
    t "sign-in-gates: what su says for an expired account" 'chage -E 0 guest; su - guest -c true; chage -E -1 guest' 'account has expired.*su: Authentication failure'
    t "timers: a weekday schedule" 'systemd-analyze calendar "Mon..Fri 09:00"' 'Mon\.\.Fri \*-\*-\* 09:00:00'

    # Packages, cron, mounts.
    t "packages: dpkg -S names the owner" 'dpkg -S /usr/bin/grep' '^grep:'
    t "packages: dpkg -L lists files" 'dpkg -L grep' '/usr/bin/grep'
    t "packages: apt-cache policy" 'apt-cache policy bash' 'Installed.*Candidate'
    t "packages: apt purge and full-upgrade exist" 'apt-get -s purge at; apt -s full-upgrade' 'Purg at|Remv at'
    t "cron: runs with /bin/sh and a short PATH" 'systemctl start cron; rm -f /tmp/c.env; echo "* * * * * env > /tmp/c.env" | crontab -; for i in $(seq 38); do [ -s /tmp/c.env ] && break; sleep 1; done; sleep 20; cat /tmp/c.env; crontab -r' 'SHELL=/bin/sh.*|PATH=/usr/bin:/bin'
    na "cron: day of month and day of week join with or" "needs the clock to move"
    t "mounts: findmnt / shows type and options" 'findmnt /' 'FSTYPE +OPTIONS'
    t "mounts: findmnt --verify reads fstab" 'findmnt --verify' 'Success|0 parse errors'
    t "mounts: a mount hides what was there" 'mkdir -p mp; touch mp/old; mount -t tmpfs none mp; ls mp | wc -l; umount mp; ls mp' '^0.old'
    t "mounts: nofail lets a missing device pass" 'mkdir -p nf; echo "/dev/nothing $PWD/nf ext4 defaults,nofail 0 0" > ft; mount -a -T $PWD/ft; echo "with $?"; sed -i s/,nofail// ft; mount -a -T $PWD/ft; echo "without $?"' 'with 0.*without [1-9]'
    na "mounts: errors=remount-ro after a disk error" "needs a failing disk"
    t "disk-space: a deleted open file keeps its space" 'mkdir -p dm; mount -t tmpfs -o size=20m none dm; dd if=/dev/zero of=dm/big bs=1M count=10 status=none; sleep 30 < dm/big & p=$!; sleep .3; rm dm/big; df --output=used dm | tail -1; kill $p; wait; df --output=used dm | tail -1; umount dm' '10240.*\b0\b'
    t "disk-space: df -i counts inodes" 'df -i /' 'Inodes'

    # LVM, XFS and firewalld are Rocky lessons. The same upstream programs, run here.
    t "rocky-lvm (on Ubuntu): lvextend has -r and -L" 'lvextend --help' 'resizefs.*|--size'
    na "rocky-lvm: growing a logical volume" "this kernel has no device-mapper"
    t "rocky-lvm (on Ubuntu): XFS grows while mounted" 'truncate -s 320M x.img; mkfs.xfs -q x.img; mkdir -p xm; mount -o loop x.img xm; truncate -s 400M x.img; losetup -c $(findmnt -no SOURCE xm); xfs_growfs xm; umount xm' 'data blocks changed'
    t "rocky-lvm (on Ubuntu): XFS does not shrink" 'mount -o loop x.img xm; xfs_growfs -D 80000 xm; umount xm' 'shrink|Invalid argument|not supported|too small'
    systemctl start firewalld; sleep 2
    fw='firewall-cmd'
    t "rocky-firewalld (on Ubuntu): default zone is public" "$fw --get-default-zone" '^public'
    t "rocky-firewalld (on Ubuntu): permanent waits for reload" "$fw --permanent --add-port=7080/tcp; $fw --list-ports; echo ---; $fw --reload; $fw --list-ports" 'success[[:space:]]+---[[:space:]]+success[[:space:]]+7080/tcp'
    t "rocky-firewalld (on Ubuntu): runtime rule is lost at reload" "$fw --add-port=7090/tcp; $fw --reload; $fw --list-ports | grep -c 7090" '\b0\s*$'
    t "rocky-firewalld (on Ubuntu): zones and services" "$fw --get-active-zones; $fw --zone=public --list-services" 'ssh'
    systemctl stop firewalld
else
    t "rocky-dnf: repolist shows the three" 'dnf -q repolist' 'appstream.*baseos.*extras'
    t "rocky-dnf: repolist --all exists" 'dnf -q repolist --all' 'disabled'
    t "rocky-dnf: repo files live in /etc/yum.repos.d" 'cat /etc/yum.repos.d/rocky.repo' 'gpgcheck=1'
    t "rocky-dnf: dnf knows how to exclude packages (option only)" 'dnf repoquery --help' 'exclude'
    t "question dnf history, provides, check-update" 'for c in history provides check-update; do dnf $c --help >/dev/null && printf "%s " $c; done' 'history provides check-update'
    t "rocky-rpm: rpm -qf names the owner" 'rpm -qf /usr/bin/bash' '^bash-'
    t "rocky-rpm: rpm -ql lists files" 'rpm -ql bash' '/usr/bin/bash'
    # This image leaves out language and manual files, so those show as missing and are not counted.
    t "rocky-rpm: rpm -V is silent when unchanged" 'rpm -V bash | grep -vc /usr/share/' '^0'
    t "rocky-rpm: c marks a changed settings file" 'echo "# x" >> /etc/bashrc; rpm -V setup' ' c /etc/bashrc'
    useradd -m u1
    t "rocky-rpm: ? is a file that could not be read" 'setpriv --reuid=u1 --regid=u1 --clear-groups rpm -Va 2>/dev/null' '\.\.\?\.' setpriv
    t "rocky-rpm: missing (Permission denied) without the right" 'chmod 700 /usr/libexec/utempter; setpriv --reuid=u1 --regid=u1 --clear-groups rpm -V libutempter' 'missing.*Permission denied' setpriv
    t "cleared-logs: Rocky has no journal sealing" 'journalctl --version' '[-]GCRYPT' journalctl
    t "account-changes: Rocky admin group is wheel" 'getent group wheel; grep -h "^%wheel" /etc/sudoers 2>/dev/null' '^wheel:'
    na "rocky: SELinux labels, booleans and ports" "the host kernel has no SELinux"
    na "rocky: httpd paths and commands" "the package cannot be installed here"
    na "rocky: /var/log/secure and sshd units" "no systemd, rsyslog or sshd in the image"
    na "rocky: firewalld and LVM on Rocky itself" "not in the image; see the Ubuntu run"
fi

# Permissions.
t "files: chmod 600, 755, symbolic, u+x and o=" 'touch pm; chmod 600 pm; stat -c %a pm; chmod 755 pm; stat -c %a pm; chmod 600 pm; chmod g+r pm; stat -c %a pm; chmod u+x pm; stat -c %a pm; chmod 644 pm; chmod o= pm; stat -c "%a %n" pm' '600.755.640.740.640 pm'
t "files: chown user:group and chgrp -R" 'mkdir -p cg/in; chown maria:editors cg/in; stat -c %U:%G cg/in; chgrp -R ops cg 2>/dev/null || { groupadd -f ops; chgrp -R ops cg; }; stat -c %G cg/in' 'maria:editors.ops'
t "file-permissions: execute bit missing is refused" 'printf "#!/bin/sh\n" > ne; chmod 644 ne; ./ne' 'Permission denied'
t "shared-folders: sticky bit protects other people files" 'mkdir -p /srv/st; chmod 1777 /srv/st; touch /srv/st/m; chown maria /srv/st/m; runuser -u sam -- rm -f /srv/st/m' 'not permitted'
t "file-permissions: setuid shows as s" 'cp /bin/true su1; chmod 4755 su1; stat -c %A su1' 'rws'
t "users: root is uid 0; passwd -l shows L" 'id -u root; echo "sam:Longpass-4411" | chpasswd; passwd -l sam >/dev/null; passwd -S sam' '^0.sam L' passwd
# Shell and processes.
t "environment: a child cannot move the parent" 'printf "cd /tmp\n" > cd.sh; here=$PWD; bash cd.sh; [ $PWD = $here ] && echo stayed; . ./cd.sh; pwd' 'stayed./tmp'
t "environment: a script variable does not flow back" 'printf "export V=1\n" > v.sh; bash v.sh; echo [$V]; source ./v.sh; echo [$V]' '\[\].\[1\]'
t "processes: an orphan keeps running and is adopted" 'bash -c "sleep 30 & echo \$! > o.pid"; sleep .3; p=$(cat o.pid); kill -0 $p && grep PPid /proc/$p/status; kill $p' 'PPid:[[:space:]]+[0-9]+'
t "processes: a zombie has state Z" 'sh -c "sleep .2 & exec sleep 2" & p=$!; sleep .8; grep -h State /proc/[0-9]*/status; wait' 'Z \(zombie\)'
t "signals: TERM can be ignored, STOP and CONT pause" 'bash -c "trap \"\" TERM; sleep 2; echo alive" & p=$!; sleep .3; kill $p; wait $p; sleep 5 & s=$!; kill -STOP $s; sleep .2; grep State /proc/$s/status; kill -CONT $s; sleep .2; grep State /proc/$s/status; kill $s' 'alive.*T \(stopped\).*S \(sleeping\)'
t "descriptors: a child inherits open files" 'exec 7>held; bash -c "ls /proc/self/fd"' '7'
t "descriptors: the shell empties the file before sort reads it" 'echo b > so; sort so > so; wc -c < so' '^0'
t "inodes: mv in one filesystem keeps the inode" 'echo a > i1; a=$(stat -c %i i1); mv i1 i2; [ $a = $(stat -c %i i2) ] && echo same' 'same'
t "inodes: a reader keeps a deleted file" 'echo data > un; exec 6<un; rm un; cat <&6' '^data'
t "disk-space: a sparse file uses no blocks" 'truncate -s 10M sp1; stat -c "%s %b" sp1' '10485760 0'
t "text: tail -n, tail -n +N, uniq -d, grep -o, grep -C" 'printf "1\n2\n3\n3\nip 10.0.1.2 x\n" > tx; tail -n 1 tx; tail -n +3 tx | head -1; sort tx | uniq -d; grep -o "10\.0\.[0-9.]*" tx; grep -C 1 "^2" tx | wc -l' 'x.3.3.10\.0\.1\.2.3'
t "text: sed -i edits the file, tee -a appends" 'echo http:x > s; sed -i "s/http:/https:/g" s; cat s; echo done | tee -a s >/dev/null; wc -l < s' 'https:x.2'
t "text: find -size and -mtime" 'mkdir -p fd; truncate -s 2M fd/big; touch -d "3 days ago" fd/old; find fd -type f -size +1M; find fd -type f -mtime -1' 'fd/big.fd/big'
t "text: zgrep reads a .gz" 'echo error here | gzip > z.gz; zgrep error z.gz' 'error here' zgrep
t "password-storage: base64 decodes back" 'echo secret | base64 | base64 -d' '^secret'
t "question command -v" 'command -v ls' '/ls'

if [ "$ID" = ubuntu ]; then
    t "question iana port numbers" 'for n in "domain 53" "http 80" "smtp 25" "submission 587" "ftp 21" "telnet 23" "ntp 123" "imaps 993" "microsoft-ds 445" "mysql 3306" "postgresql 5432" "bootps 67" "tftp 69" "snmp-trap 162" "kerberos 88" "ldaps 636" "syslog 514" "syslog-tls 6514" "ssh 22" "https 443"; do set -- $n; grep -qE "^$1[[:space:]]+$2/" /etc/services || echo "missing $n"; done; grep -E "[[:space:]]3389/" /etc/services || echo "rdp not listed"; echo checked' '^(rdp not listed|ms-wbt-server.*)[[:space:]]+checked'
    t "services: a masked unit cannot start" 'systemctl stop web; rm -f /etc/systemd/system/m.service; printf "[Service]\nExecStart=/bin/true\n" > /usr/lib/systemd/system/m.service; systemctl daemon-reload; systemctl mask m; systemctl start m' 'masked'
    t "services: a missing program gives 203/EXEC" 'printf "[Service]\nExecStart=/no/such\n" > /etc/systemd/system/x.service; systemctl daemon-reload; systemctl start x; sleep 1; systemctl status x' '203/EXEC'
    t "services: show -p User --value" 'systemctl show -p User --value web' '^nobody'
    t "services: Restart=on-failure starts it again" 'printf "[Service]\nExecStart=/bin/sh -c \"sleep 1; exit 1\"\nRestart=on-failure\n" > /etc/systemd/system/rs.service; systemctl daemon-reload; systemctl start rs; sleep 4; systemctl show rs -p NRestarts; systemctl stop rs' 'NRestarts=[1-9]'
    t "services: list running, is-enabled, is-active --quiet" 'systemctl start web; systemctl list-units --type service --state running --no-pager; systemctl is-active --quiet web && echo quiet-ok; systemctl is-enabled web' 'web.service.*quiet-ok.enabled'
    t "logs: _PID=, -f, --since and --boot -1 are accepted" 'journalctl _PID=1 -n 1 --no-pager >/dev/null && journalctl --since "1 hour ago" -n1 --no-pager >/dev/null && journalctl --since today -n1 --no-pager >/dev/null || echo broken; timeout 2 journalctl -n 1 -f >/dev/null; echo "follow $?"; journalctl -b -1 -n1 --no-pager' '^follow 124[[:space:]].*(no persistent journal|specified boot|Data from the specified boot|boot offset)'
    t "question PID 1 is systemd; ps forest" 'cat /proc/1/comm; ps -ef --forest | head -3' '^systemd.*PID'
    t "question top, lsof, du, swapon, df -i" 'top -b -n1 | head -1; du -h -d 1 /var >/dev/null && du -h --max-depth=1 /var >/dev/null && du -sh /var/log; swapon --show; df -i /' 'top.*/var/log.*Inodes' top
    python3 -m http.server 8090 --bind 127.0.0.1 >/dev/null 2>&1 & w=$!; sleep 1
    t "question lsof -i and ss filter show the listener" 'lsof -i :8090; ss -lt src :8090' 'python3.*LISTEN.*8090|LISTEN.*python3' lsof
    t "question ss -lt src filter" 'ss -lt src :8090' 'LISTEN.*8090'
    t "question curl --resolve and -L" 'curl -s -o /dev/null -w "%{http_code}" --resolve shop.test:8090:127.0.0.1 http://shop.test:8090/; mkdir -p wd; curl -sL -o /dev/null -w " %{http_code}" http://127.0.0.1:8090/etc; echo' '^200'
    t "question port already in use" 'python3 -m http.server 8090 --bind 127.0.0.1' 'Address already in use'
    kill $w
    t "question ip addr; dig -x and +short exist" 'ip addr | grep -c inet; dig -h | grep -cE "\+\[no\]short|-x "' '^[1-9].*[1-9]' dig
    t "tls-certificates: verify needs the CA and the right name" 'openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 2 -subj /CN=LabCA 2>/dev/null; openssl req -newkey rsa:2048 -nodes -keyout s.key -out s.csr -subj /CN=shop.lab 2>/dev/null; echo "subjectAltName=DNS:shop.lab" > ext; openssl x509 -req -in s.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 -extfile ext -out server.crt 2>/dev/null; openssl verify server.crt; openssl verify -CAfile ca.crt -verify_hostname shop.lab server.crt; openssl verify -CAfile ca.crt -verify_hostname other.lab server.crt' 'unable to get local issuer.*server.crt: OK.*(hostname mismatch|verification failed)'
    t "tls-certificates: x509 shows subject, dates and names" 'openssl x509 -in server.crt -noout -subject -issuer -dates -ext subjectAltName' 'subject=.*issuer=.*notBefore.*DNS:shop.lab'
    # A real sign-in with a key, then with a home folder anyone can write to.
    mkdir -p /run/sshd; useradd -m -s /bin/bash keyed; usermod -p '*' keyed
    ssh-keygen -q -t ed25519 -N "" -f id; install -d -m 700 -o keyed -g keyed /home/keyed/.ssh; install -m 600 -o keyed -g keyed id.pub /home/keyed/.ssh/authorized_keys
    /usr/sbin/sshd -p 2222 -o ListenAddress=127.0.0.1
    in="ssh -i $PWD/id -p 2222 -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=$PWD/kh keyed@127.0.0.1"
    t "ssh-keys: the public key in authorized_keys signs in" "$in whoami" 'keyed'
    t "ssh-keys: StrictModes ignores keys if home is writable by others" "chmod 777 /home/keyed; $in whoami; chmod 750 /home/keyed" 'Permission denied'
    t "question ssh-keygen -R forgets a host" 'ssh-keygen -R "[127.0.0.1]:2222" -f kh' 'updated|found'
    t "question sshd -t checks the settings" 'sshd -t && echo ok' '^ok'
    t "question ssh-copy-id exists" 'command -v ssh-copy-id' 'ssh-copy-id'
    t "question apt search, autoremove, apt-mark hold" 'apt-mark hold less; apt-mark unhold less; apt-get -s autoremove >/dev/null && apt search "^less$" 2>/dev/null; echo ok' 'set on hold.*ok'
    t "cron: a bare % ends the command" 'systemctl start cron; rm -f /tmp/p1 /tmp/p2; printf "* * * * * date +%%F > /tmp/p1\n* * * * * date +\\\\%%F > /tmp/p2\n" | crontab -; for i in $(seq 70); do [ -s /tmp/p2 ] && break; sleep 1; done; sleep 1; crontab -r; echo "bare=[$(cat /tmp/p1 2>/dev/null)] escaped=[$(cat /tmp/p2)]"' 'bare=\[\] escaped=\[20[0-9-]+\]'
    systemctl start firewalld; sleep 2
    fw='firewall-cmd'
    t "rocky-firewalld (on Ubuntu): state, list-all, services" "$fw --state; $fw --list-all; $fw --get-services" 'running.*services:.*https'
    t "rocky-firewalld (on Ubuntu): add-service, remove-port, source, rich rule" "$fw --permanent --add-service=http; $fw --permanent --add-port=7081/tcp; $fw --permanent --remove-port=7081/tcp; $fw --permanent --zone=internal --add-source=10.0.5.0/24; $fw --permanent --add-rich-rule='rule family=ipv4 source address=10.0.6.0/24 accept'; $fw --reload" '^(success[[:space:]]*)+$'
    t "rocky-firewalld (on Ubuntu): runtime-to-permanent keeps a rule" "$fw --add-port=7091/tcp; $fw --runtime-to-permanent; $fw --reload; $fw --list-ports" '7091/tcp'
    t "rocky-firewalld (on Ubuntu): --timeout removes a rule" "$fw --add-port=7092/tcp --timeout=2; sleep 4; $fw --list-ports | grep -c 7092" '[[:space:]]0[[:space:]]*$'
    t "rocky-firewalld (on Ubuntu): set-default-zone" "$fw --set-default-zone=work; $fw --get-default-zone; $fw --set-default-zone=public" 'work'
    t "rocky-firewalld (on Ubuntu): panic drops all traffic" "$fw --panic-on; ping -c1 -W1 127.0.0.1; $fw --panic-off" 'not permitted|100% packet loss|unreachable'
    systemctl stop firewalld
    t "rocky-lvm (on Ubuntu): pvcreate, vgcreate, vgextend, pvs, vgs, lvs" 'truncate -s 100M p1.img p2.img; a=$(losetup -f --show p1.img); b=$(losetup -f --show p2.img); pvcreate -ff -y $a $b; vgcreate tv $a; vgextend tv $b; pvs; vgs; lvs; vgremove -y tv; pvremove -ff -y $a $b; losetup -d $a $b' 'successfully extended.*PV.*VG'
    na "question ufw, sealert, sestatus" "not installed here"
    echo "through the tunnel" > page.txt; python3 -m http.server 8095 --bind 127.0.0.1 >/dev/null 2>&1 & w=$!; sleep 1
    t "question ssh -N -L forwards a port, -i picks the key" "chmod 750 /home/keyed; ssh -f -L 9999:127.0.0.1:8095 -i $PWD/id -p 2222 -o BatchMode=yes -o UserKnownHostsFile=$PWD/kh2 -o StrictHostKeyChecking=accept-new keyed@127.0.0.1 sleep 5 >/dev/null 2>&1; curl -s http://127.0.0.1:9999/page.txt" 'through the tunnel'
    kill $w
    t "cleared-logs: rotated files are .1 then .2.gz" 'echo a > app.log; printf "%s {\n rotate 3\n compress\n delaycompress\n}\n" $PWD/app.log > lr; chmod 644 lr; for i in 1 2 3; do echo $i >> app.log; logrotate -f -s $PWD/st lr; touch app.log; done; ls app.log*' 'app\.log\.1.*app\.log\.2\.gz' logrotate
    na "changing-files: nano and less keys" "needs a person at a terminal"
    na "ip-basics: DHCP and 169.254 addresses" "no DHCP server or network here"
    na "memory: the kernel kills a process when memory runs out; state D" "would need to exhaust the machine or stall a disk"
    na "calling-home: Zeek DNS records" "Zeek is not installed"
else
    t "question dnf install, search, info, clean, autoremove, downgrade, group" 'for c in install search info clean autoremove downgrade "group install"; do dnf $c --help >/dev/null || echo "no $c"; done; echo checked' '^checked'
    t "question dnf history undo exists" 'dnf history --help' 'undo'
fi

echo "== $PRETTY_NAME: $pass pass, $fail fail, $cannot cannot test"
