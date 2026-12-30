TITLE="Add a partition and swap without losing data"
AREA=storage MINUTES=10
DISK=$(disk 1)

setup() {
  reset_disks
  local d; d=$(disk 1)
  parted -s "$d" mklabel gpt mkpart keep 1MiB 301MiB
  udevadm settle
  local p; p=$(lsblk -nrpo NAME "$d" | sed -n 2p)
  mkfs.ext4 -qF "$p" && mkdir -p /srv/keep && mount "$p" /srv/keep
  echo "do not lose me $RANDOM" > /srv/keep/important.txt
  remember KEEP_SUM "$(sha256sum /srv/keep/important.txt | cut -d' ' -f1)"
  echo "UUID=$(blkid -s UUID -o value "$p") /srv/keep ext4 defaults 0 0" >> /etc/fstab
  systemctl daemon-reload
  remember DATA_MIB "$(pick 400 500 600 700 800)"
  remember SWAP_MIB "$(pick 256 384 512 640 768)"
  remember MNT "/$(pick archive reports builds ledger)"
  remember FS "$(pick ext4 xfs)"
  remember OLD_SWAP "$(swapon --noheadings --show=NAME | grep -cv "^$d")"
}

task() {
  cat <<END
Work on the disk $DISK. It already holds a partition mounted at /srv/keep.
Do not delete or change that partition or its files.

1. Add a ${DATA_MIB} MiB partition, make a $FS file system on it, and mount it
   at $MNT at every boot, by UUID.
2. Add ${SWAP_MIB} MiB of swap in a new partition that is turned on at every boot.
   Keep any swap the machine already has.
END
}

check() {
  expect "/srv/keep is still mounted with its file" sh -c "echo '$KEEP_SUM  /srv/keep/important.txt' | sha256sum -c"
  local src; src=$(findmnt -rn -o SOURCE --mountpoint "$MNT")
  expect "something on $DISK is mounted at $MNT" test "${src#$DISK}" != "$src"
  expect "$MNT uses $FS" test "$(findmnt -rn -o FSTYPE --mountpoint "$MNT")" = "$FS"
  expect "$MNT is listed by UUID in /etc/fstab" fstab_by UUID "$MNT"
  expect "the partition at $MNT is ${DATA_MIB} MiB" near "$(size_mib "$src" 2>/dev/null || echo 0)" "$DATA_MIB"
  local s total=0
  for s in $(swapon --noheadings --show=NAME | grep "^$DISK"); do total=$((total + $(size_mib "$s"))); done
  local listed; listed=$(findmnt --fstab --evaluate -rn -t swap -o SOURCE | while read -r s; do readlink -f "$s"; done)
  for s in $(swapon --noheadings --show=NAME | grep "^$DISK"); do
    expect "the new swap $s is listed in /etc/fstab" grep -qx "$s" <<<"$listed"
  done
  expect "${SWAP_MIB} MiB of swap from $DISK is on" near "$total" "$SWAP_MIB"
  expect "the swap the machine had before is still on" test "$(swapon --noheadings --show=NAME | grep -cv "^$DISK")" -ge "$OLD_SWAP"
}
