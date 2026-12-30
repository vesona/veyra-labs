TITLE="Build a logical volume from a blank disk"
AREA=storage MINUTES=8
DISK=$(disk 1)

setup() {
  reset_disks
  remember VG "$(pick vgdata vgapps vgstore vgproj)"
  remember LV "$(pick lvweb lvdb lvlogs lvmail)"
  remember PE "$(pick 8 16 32)"
  remember EXTENTS "$(pick 40 50 60 70)"
  remember MNT "/mnt/$(pick alpha bravo delta echo)"
  remember FS "$(pick xfs ext4)"
}

task() {
  cat <<END
Use the blank disk $DISK.

Create a volume group called $VG with ${PE} MiB extents. In it, create a logical
volume called $LV with exactly $EXTENTS extents. Put a $FS file system on it and
mount it at $MNT at every boot, by UUID.
END
}

check() {
  expect "volume group $VG exists" vgs "$VG"
  expect "$VG uses ${PE} MiB extents" test "$(vgs --noheadings --units m --nosuffix -o vg_extent_size "$VG" 2>/dev/null | tr -d ' ' | cut -d. -f1)" = "$PE"
  expect "$VG is on $DISK" sh -c "pvs --noheadings -o pv_name -S vg_name=$VG | grep -q '$DISK'"
  local mib; mib=$(lvs --noheadings --units m --nosuffix -o lv_size "$VG/$LV" 2>/dev/null | tr -d ' ' | cut -d. -f1)
  expect "$LV has $EXTENTS extents ($((EXTENTS * PE)) MiB)" test "${mib:-0}" = "$((EXTENTS * PE))"
  expect "$LV is mounted at $MNT" mounted_from "$MNT" "/dev/$VG/$LV"
  expect "$MNT uses $FS" test "$(findmnt -rn -o FSTYPE --mountpoint "$MNT")" = "$FS"
  expect "$MNT is listed by UUID in /etc/fstab" fstab_by UUID "$MNT"
}
