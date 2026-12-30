TITLE="Scheduled work: timer, cron and at, as time passes"
AREA=deploy MINUTES=20

setup() {
  dnf -q -y install cronie at >/dev/null || return 1
  local n
  for n in heartbeat sweep collect; do
    systemctl disable --now "$n.timer" >/dev/null 2>&1
    rm -f "/etc/systemd/system/$n.timer" "/etc/systemd/system/$n.service" "/usr/local/bin/$n.sh" "/var/log/$n.log"
  done
  crontab -r -u student 2>/dev/null
  grep -ls cron.log /etc/cron.d/* | xargs -r rm -f
  atq 2>/dev/null | awk '{print $1}' | xargs -r atrm
  rm -f /home/student/cron.log /home/student/at.txt
  systemctl daemon-reload
  remember NAME "$(pick heartbeat sweep collect)"
  remember EVERY "$(pick 2 3)"
  remember MINE "$(pick 2 3 5)"
  printf '#!/bin/sh\ndate +%%s >> /var/log/%s.log\n' "$NAME" > "/usr/local/bin/$NAME.sh"
  chmod 755 "/usr/local/bin/$NAME.sh"; restorecon "/usr/local/bin/$NAME.sh"
}

task() {
  cat <<END
1. Run /usr/local/bin/$NAME.sh with a systemd timer called $NAME.timer:
   first 1 minute after boot, then every $EVERY minutes.
2. As a cron job of the user student, every $MINE minutes, add the output of
   date +%s to /home/student/cron.log
3. As student, use at to run  date > /home/student/at.txt  5 minutes from now.

After the reboot, wait at least 7 minutes before you check.
END
}

check() {
  local booted now up
  now=$(date +%s); up=$(cut -d. -f1 /proc/uptime); booted=$((now - up))
  if [ "$up" -lt 420 ]; then echo "The server has only been up for $((up / 60)) minutes. Wait until 7, then check."; exit 2; fi
  # Lines written since this boot, and the gap between the last two of them.
  runs() { awk -v b="$booted" '$1 >= b' "$1" 2>/dev/null | wc -l; }
  gap() { tail -2 "$1" 2>/dev/null | awk 'NR==1 {a=$1} NR==2 {print $1-a}'; }
  expect "$NAME.timer starts at boot" systemctl is-enabled "$NAME.timer"
  expect "$NAME.timer first fires 1 minute after boot" sh -c "systemctl show -p TimersMonotonic $NAME.timer | grep -qE 'On(Boot|Startup)USec=1min '"
  expect "$NAME.timer is running" systemctl is-active "$NAME.timer"
  expect "the script has run at least twice since boot" test "$(runs /var/log/$NAME.log)" -ge 2
  expect "about $EVERY minutes apart" near "$(gap /var/log/$NAME.log || echo 0)" $((EVERY * 60)) 65
  expect "crond starts at boot" systemctl is-enabled crond
  expect "the cron job has run since boot" test "$(runs /home/student/cron.log)" -ge 1
  expect "it is scheduled every $MINE minutes" sh -c "{ crontab -l -u student; grep -hs '[[:space:]]student[[:space:]]' /etc/cron.d/* /etc/crontab; } | grep -E '^[[:space:]]*(\*|0-59)/$MINE([[:space:]]+\*){4}[[:space:]]' | grep -q cron.log"
  expect "the at job ran" test -s /home/student/at.txt
}
