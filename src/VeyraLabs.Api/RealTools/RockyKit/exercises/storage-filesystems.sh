TITLE="VFAT, ext4 and XFS, mounted by label"
AREA=storage MINUTES=10
DISK=$(disk 2)

setup() {
  reset_disks
  remember TAG "$(pick RED BLUE TEAL GOLD)"
  remember SIZE "$(pick 320 350 400 450)"
}

task() {
  cat <<END
On the blank disk $DISK make three partitions of ${SIZE} MiB each:

  VFAT  labelled ${TAG}FAT  mounted at /data/fat
  ext4  labelled ${TAG}EXT  mounted at /data/ext
  XFS   labelled ${TAG}XFS  mounted at /data/xfs

All three must be mounted at boot, by label.
END
}

check() {
  local t fs label mnt src
  for t in vfat:FAT:fat ext4:EXT:ext xfs:XFS:xfs; do
    IFS=: read -r fs label mnt <<<"$t"
    label=$TAG$label mnt=/data/$mnt
    src=$(findmnt -rn -o SOURCE --mountpoint "$mnt")
    expect "$mnt is mounted and is $fs" test "$(findmnt -rn -o FSTYPE --mountpoint "$mnt")" = "$fs"
    expect "$mnt has the label $label" test "$(blkid -s LABEL -o value "${src:-/dev/null}")" = "$label"
    expect "$mnt is listed by label in /etc/fstab" fstab_by LABEL "$mnt"
    expect "$mnt is ${SIZE} MiB, on $DISK" sh -c "[ '${src#$DISK}' != '$src' ] && [ \$((\$(lsblk -bdno SIZE '$src') / 1048576 - $SIZE)) -ge -8 ] && [ \$((\$(lsblk -bdno SIZE '$src') / 1048576 - $SIZE)) -le 8 ]"
  done
}
