TITLE="NFS mounts and autofs from another server"
AREA=storage MINUTES=15 SERVERB=yes

setup() {
  lab_net || return 1
  need_serverb
  dnf -q -y install nfs-utils autofs >/dev/null || return 1
  systemctl disable --now autofs >/dev/null 2>&1
  umount -l /mnt/shared /mnt/tools /data/shared /data/tools 2>/dev/null
  reset_fstab
  rm -f /etc/auto.master.d/*.autofs /etc/auto.direct /etc/auto.rhome /etc/auto.home /etc/auto.users
  [ -f "$STATE/auto.master.pristine" ] && cp "$STATE/auto.master.pristine" /etc/auto.master
  remember MNT "$(pick /mnt/shared /data/shared)"
  remember DIRECT "$(pick /mnt/tools /data/tools)"
  remember BASE "$(pick /rhome /netdir /users)"
}

task() {
  cat <<END
serverb exports these NFS shares:  /exports/shared  /exports/tools  /exports/homes
(/exports/homes holds one folder per user: amber, bruno, carla.)

1. Mount serverb:/exports/shared at $MNT at every boot.
2. With autofs, mount serverb:/exports/tools at $DIRECT when someone uses it
   (a direct map).
3. With autofs, make $BASE/<name> mount serverb:/exports/homes/<name> for any
   name, without listing the names (an indirect wildcard map).
END
}

check() {
  expect "$MNT is mounted from serverb over NFS" sh -c "findmnt -rn -t nfs,nfs4 --mountpoint $MNT -o SOURCE | grep -q ':/exports/shared'"
  expect "$MNT is in /etc/fstab" findmnt --fstab --mountpoint "$MNT"
  expect "autofs starts at boot" systemctl is-enabled autofs
  expect "using $DIRECT mounts the tools share" sh -c "test -f $DIRECT/README && findmnt -rn -t nfs,nfs4 -o SOURCE $DIRECT | grep -q ':/exports/tools'"
  local u
  for u in amber carla; do
    expect "$BASE/$u appears when used" test -f "$BASE/$u/welcome.txt"
  done
  # A folder that did not exist until now: only a wildcard map can find it.
  local new="guest$((RANDOM % 9000 + 1000))"
  curl -s --max-time 10 "http://serverb:8800/newhome/$new" >/dev/null
  expect "a user added just now ($BASE/$new) appears too" test -f "$BASE/$new/welcome.txt"
  expect "$BASE is managed by autofs" findmnt -rn -t autofs --mountpoint "$BASE"
  expect "$DIRECT is managed by autofs (direct map)" findmnt -rn -t autofs --mountpoint "$DIRECT"
  expect "$DIRECT is not an ordinary fstab mount" sh -c "! findmnt --fstab --mountpoint $DIRECT"
}
