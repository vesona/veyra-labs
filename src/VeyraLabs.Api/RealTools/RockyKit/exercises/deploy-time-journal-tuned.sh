TITLE="Time source, lasting logs and a tuning profile"
AREA=deploy MINUTES=8 SERVERB=yes

setup() {
  lab_net || return 1
  need_serverb
  dnf -q -y install chrony tuned >/dev/null || return 1
  sed -i -E '/^(server|pool) .*(serverb|192\.168\.50\.20)/d' /etc/chrony.conf
  rm -f /etc/chrony.d/* /etc/chrony/sources.d/* 2>/dev/null
  rm -rf /var/log/journal /etc/systemd/journald.conf.d /etc/systemd/journald.conf
  systemctl restart systemd-journald
  systemctl enable --now tuned >/dev/null 2>&1; tuned-adm profile balanced
  timedatectl set-timezone UTC
  remember PROFILE "$(pick throughput-performance powersave virtual-guest latency-performance)"
  remember ZONE "$(pick Europe/Lisbon Asia/Tokyo America/Chicago Australia/Perth Africa/Nairobi)"
}

task() {
  cat <<END
1. Make serverb a time source for this server.
2. Set the time zone to $ZONE.
3. Keep the system journal across reboots.
4. Make $PROFILE the active tuning profile.
Reboot twice before checking, so that there is an older boot to read.
END
}

check() {
  expect "serverb is in chrony's configuration" grep -rEqs '^[[:space:]]*(server|pool)[[:space:]]+(serverb|192\.168\.50\.20)\b' /etc/chrony.conf /etc/chrony.d /etc/chrony/sources.d
  expect "chronyd starts at boot" systemctl is-enabled chronyd
  expect "chrony is talking to serverb" sh -c "chronyc -N sources | grep -qE 'serverb|192.168.50.20'"
  expect "the time zone is $ZONE" test "$(timedatectl show -p Timezone --value)" = "$ZONE"
  expect "the journal is kept on disk" sh -c "ls /var/log/journal/*/system.journal"
  expect "the journal of an earlier boot can be read" journalctl -b -1 -n 1
  expect "tuned starts at boot" systemctl is-enabled tuned
  expect "$PROFILE is the active profile" sh -c "tuned-adm active | grep -qw $PROFILE"
}
