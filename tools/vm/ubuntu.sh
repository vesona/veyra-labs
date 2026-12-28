#!/bin/bash
# Lesson claims that a container cannot test, on a real Ubuntu VM. It CHANGES the machine (installs auditd and lvm2,
# adds units, crontab lines and loop disks), so restore the VM's baseline snapshot afterwards.
# Run it in one go and keep the output:  sudo bash ubuntu.sh --throwaway-vm | tee vm-ubuntu.txt
[ "$1" = --throwaway-vm ] || { echo "This changes the machine. Run it only on a VM you will restore: sudo bash $0 --throwaway-vm"; exit 2; }
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 2; }
export LC_ALL=C.UTF-8 SYSTEMD_PAGER= PAGER=cat
. /etc/os-release
pass=0 fail=0 cannot=0
ok() { pass=$((pass + 1)); echo "pass  $1"; }
no() { fail=$((fail + 1)); echo "FAIL  $1"; [ -n "$2" ] && sed 's/^/        /' <<<"$2" | head -8; }
na() { cannot=$((cannot + 1)); echo "n/a   $1  ($2)"; }
t() { local out; out=$(timeout 90 bash -c "$2" 2>&1); grep -qzE -- "$3" <<<"$out" && ok "$1" || no "$1" "$out"; }
echo "== $PRETTY_NAME, $(uname -r), $(date)"
work=$(mktemp -d); cd "$work" || exit 2
command -v auditctl >/dev/null && command -v lvextend >/dev/null || { apt-get update -qq; apt-get install -y -qq auditd lvm2 >/dev/null; }

# Audit
if command -v auditctl >/dev/null && systemctl start auditd; then
    t "audit: systemctl status shows auditd running" 'systemctl status auditd' 'active \(running\)'
    auditctl -a always,exit -F arch=b64 -S execve -k claim_exec >/dev/null
    printf 'x\n' > watched; auditctl -w "$work/watched" -p wa -k claim_watch >/dev/null
    /usr/bin/id >/dev/null; echo y >> watched; sleep 3
    t "audit: ausearch finds execve by syscall, decoded" 'ausearch -i -sc execve -ts recent' 'comm=id'
    t "audit: ausearch finds a watched file by key" 'ausearch -i -k claim_watch -ts recent' 'watched'
    auditctl -d always,exit -F arch=b64 -S execve -k claim_exec >/dev/null; auditctl -W "$work/watched" -p wa -k claim_watch >/dev/null
else na "audit: rules and ausearch" "auditd did not install or start"; fi

# CPU quota
printf '[Service]\nExecStart=/bin/sh -c "while :; do :; done"\n' > /etc/systemd/system/claim-busy.service
systemctl daemon-reload; systemctl start claim-busy; systemctl set-property claim-busy CPUQuota=20%
used() { systemctl show -P CPUUsageNSec claim-busy; }
a=$(used); sleep 10; b=$(used); share=$(((b - a) / 100000000))
[ "$share" -ge 15 ] && [ "$share" -le 25 ] && ok "busy-processes: CPUQuota=20% holds a busy loop near 20% (measured $share%)" || no "busy-processes: CPUQuota=20% limits the processor" "measured $share%"
t "busy-processes: the limit is kept for after a restart" 'ls /etc/systemd/system.control/claim-busy.service.d/; cat /etc/systemd/system.control/claim-busy.service.d/*' 'CPUQuota=20'
systemctl stop claim-busy; systemctl revert claim-busy >/dev/null 2>&1; rm -f /etc/systemd/system/claim-busy.service; systemctl daemon-reload

# A filesystem that meets an error. The kernel is asked to report one, on a disk made from a file.
truncate -s 100M err.img; mkfs.ext4 -qF err.img; mkdir -p err; mount -o loop,errors=remount-ro err.img err
dev=$(basename "$(findmnt -no SOURCE err)")
if [ -w /sys/fs/ext4/$dev/trigger_fs_error ]; then
    echo "claim test" > /sys/fs/ext4/$dev/trigger_fs_error; sleep 2
    t "mounts: errors=remount-ro makes it read only after an error" "touch $work/err/new; findmnt -no OPTIONS $work/err" 'Read-only file system.*(^|,)ro(,|$)|Read-only file system.*ro,'
else na "mounts: errors=remount-ro" "no trigger_fs_error on this kernel"; fi
umount err

# Growing a logical volume with its filesystem, while mounted.
truncate -s 1200M lv.img; loop=$(losetup --show -f lv.img)
if pvcreate -q "$loop" && vgcreate -q claimvg "$loop" && lvcreate -q -y -L 500M -n reports claimvg; then
    mkfs.ext4 -qF /dev/claimvg/reports; mkdir -p lv; mount /dev/claimvg/reports lv
    t "lvm: lvextend -r -L 900M grows volume and filesystem while mounted" "lvextend -r -L 900M /dev/claimvg/reports && df -m --output=size $work/lv | tail -1" '\b(8[0-9][0-9])\b'
    umount lv; vgremove -q -y claimvg >/dev/null
else na "lvm: growing a volume" "no volume group could be made"; fi
pvremove -q -y "$loop" >/dev/null 2>&1; losetup -d "$loop"

# cron: with both day fields restricted, either is enough. No need to move the clock.
day=$(date +%-d) week=$(date +%w); other_day=$((day % 28 + 1)) other_week=$(((week + 1) % 7))
old=$(crontab -l 2>/dev/null); rm -f /tmp/claim-{dom,dow,none}
{ echo "* * $day * $other_week touch /tmp/claim-dom"; echo "* * $other_day * $week touch /tmp/claim-dow"; echo "* * $other_day * $other_week touch /tmp/claim-none"; } | crontab -
echo "waiting 75 seconds for cron"; sleep 75
[ -e /tmp/claim-dom ] && ok "cron: runs when only the day of month matches" || no "cron: runs when only the day of month matches"
[ -e /tmp/claim-dow ] && ok "cron: runs when only the weekday matches" || no "cron: runs when only the weekday matches"
[ ! -e /tmp/claim-none ] && ok "cron: does not run when neither matches" || no "cron: does not run when neither matches"
if [ -n "$old" ]; then echo "$old" | crontab -; else crontab -r; fi
rm -f /tmp/claim-{dom,dow,none}
echo "== $pass pass, $fail FAIL, $cannot cannot test. Now restore the baseline snapshot."
