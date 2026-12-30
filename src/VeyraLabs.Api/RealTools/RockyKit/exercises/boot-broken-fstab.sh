TITLE="Rescue a server that no longer boots"
AREA=boot MINUTES=10

setup() {
  reset_disks
  local d p; d=$(disk 1)
  parted -s "$d" mklabel gpt mkpart data 1MiB 501MiB
  udevadm settle
  p=$(lsblk -nrpo NAME "$d" | sed -n 2p)
  mkfs.xfs -qf -L REPORTS "$p" && mkdir -p /srv/reports && mount "$p" /srv/reports || return 1
  echo "quarterly figures $RANDOM" > /srv/reports/report.txt
  remember SUM "$(sha256sum /srv/reports/report.txt | cut -d' ' -f1)"
  umount /srv/reports
  local uuid; uuid=$(blkid -s UUID -o value "$p")
  case $(pick uuid type option) in
    uuid)   echo "UUID=${uuid:0:30}000000 /srv/reports xfs defaults 0 0" ;;
    type)   echo "UUID=$uuid /srv/reports ext4 defaults 0 0" ;;
    option) echo "UUID=$uuid /srv/reports xfs defualts 0 0" ;;
  esac >> /etc/fstab
  systemctl daemon-reload
}

task() {
  cat <<END
Someone edited /etc/fstab and did not test it. Reboot now and watch the console.

Get the server to boot normally again, with the reports volume mounted at
/srv/reports at every boot. Do not delete its data.

The root password is the one you set when the machine was installed.
END
}

check() {
  expect "/srv/reports is mounted" findmnt -rn --mountpoint /srv/reports
  expect "the report is still there" sh -c "echo '$SUM  /srv/reports/report.txt' | sha256sum -c"
  expect "/srv/reports is in /etc/fstab" findmnt --fstab --mountpoint /srv/reports
}
