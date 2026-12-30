TITLE="Grow a full file system that has run out of volume group"
AREA=storage MINUTES=7
SPARE2=$(disk 2)

setup() {
  reset_disks
  local d1; d1=$(disk 1)
  remember VG "$(pick vgsite vgwork vgteam)"
  remember LV "$(pick lvdocs lvcode lvmedia)"
  remember FS "$(pick xfs ext4)"
  remember NEW_MIB "$(pick 900 1000 1200 1400)"
  remember MNT "/srv/$(pick docs code media)"
  parted -s "$d1" mklabel gpt mkpart pv 1MiB 601MiB
  udevadm settle
  local p; p=$(lsblk -nrpo NAME "$d1" | sed -n 2p)
  pvcreate -qff -y "$p" >/dev/null && vgcreate -q "$VG" "$p" >/dev/null && lvcreate -qy -L 400M -n "$LV" "$VG" >/dev/null || return 1
  "mkfs.$FS" -q "/dev/$VG/$LV" && mkdir -p "$MNT" && mount "/dev/$VG/$LV" "$MNT" || return 1
  head -c 50M /dev/urandom > "$MNT/payload.bin"
  remember SUM "$(sha256sum "$MNT/payload.bin" | cut -d' ' -f1)"
  echo "UUID=$(blkid -s UUID -o value "/dev/$VG/$LV") $MNT $FS defaults 0 0" >> /etc/fstab
  systemctl daemon-reload
}

task() {
  cat <<END
The file system at $MNT is too small. Grow it to ${NEW_MIB} MiB without losing data.
Its volume group does not have enough room. The disk $SPARE2 is unused.
END
}

check() {
  expect "the data at $MNT is unchanged" sh -c "echo '$SUM  $MNT/payload.bin' | sha256sum -c"
  local mib; mib=$(lvs --noheadings --units m --nosuffix -o lv_size "$VG/$LV" 2>/dev/null | tr -d ' ' | cut -d. -f1)
  expect "the logical volume is ${NEW_MIB} MiB" near "${mib:-0}" "$NEW_MIB" 16
  local fs; fs=$(( $(df --output=size -B1M "$MNT" | tail -1) ))
  expect "the file system itself grew with it" test "$fs" -ge $((NEW_MIB * 85 / 100))
  expect "$VG now uses the second disk" sh -c "pvs --noheadings -o pv_name -S vg_name=$VG | grep -q '$SPARE2'"
  expect "$MNT is still mounted from $VG/$LV" mounted_from "$MNT" "/dev/$VG/$LV"
}
