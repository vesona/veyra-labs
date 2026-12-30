#!/bin/bash
# Installs the practice kit on a THROWAWAY virtual machine. It wipes the two spare disks and changes the system.
#   sudo ./install.sh servera     the machine you practise on
#   sudo ./install.sh serverb     the second machine (NFS, ssh, time and package server)
set -euo pipefail
role=${1:-}; yes=${2:-}
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
[[ $role = servera || $role = serverb ]] || { echo "Usage: sudo ./install.sh servera|serverb"; exit 1; }
[ "$(systemd-detect-virt)" != none ] || { echo "This is not a virtual machine. Stopping."; exit 1; }
if [ "$yes" != --yes ]; then
  read -rp "This changes the machine and is only for a practice VM. Type yes to go on: " a
  [ "$a" = yes ] || exit 1
fi
here=$(cd "$(dirname "$0")" && pwd)

# The practice network card is the one that does not carry the default route.
main=$(ip -o route show default | awk '{print $5; exit}')
lab=$(nmcli -t -f DEVICE,TYPE dev | awk -F: -v m="$main" '$2=="ethernet" && $1!=m {print $1; exit}')
[ -n "$lab" ] || { echo "A second network card is needed (LAN segment). Add it and run again."; exit 1; }
[ $role = servera ] && addr=192.168.50.10/24 || addr=192.168.50.20/24

disks=()
if [ $role = servera ]; then
  while read -r name size type ro; do
    [ "$type" = disk ] && [ "$ro" = 0 ] && [ "$size" -le $((11 * 1024 * 1024 * 1024)) ] && [ "$size" -ge $((4 * 1024 * 1024 * 1024)) ] || continue
    [ "$(lsblk -nro NAME "/dev/$name" | wc -l)" = 1 ] && [ -z "$(blkid -p "/dev/$name" || true)" ] || continue
    path=$(find /dev/disk/by-path -lname "*/$name" ! -name '*-part*' -printf '%f\n' | sort | head -1)
    disks+=("$path")
  done < <(lsblk -bdno NAME,SIZE,TYPE,RO)
  [ ${#disks[@]} -ge 2 ] || { echo "Two empty 5 GB disks are needed. Add them and run again."; exit 1; }
fi

echo "Installing packages..."
common="man-db man-pages info bash-completion tar gzip bzip2 xz file psmisc vim-enhanced firewalld chrony nfs-utils policycoreutils-python-utils openssh-server openssh-clients"
if [ $role = servera ]; then
  dnf -y -q install $common tuned httpd cronie at autofs flatpak parted lvm2 xfsprogs e2fsprogs dosfstools
else
  dnf -y -q install $common createrepo_c dnf-plugins-core python3 flatpak
fi

mkdir -p /opt/rhcsa-kit /var/lib/rhcsa-kit
cp -r "$here/lib.sh" "$here/rhcsa" "$here/exercises" /opt/rhcsa-kit/
chmod 755 /opt/rhcsa-kit/rhcsa
# /usr/sbin, because sudo on Rocky 10 does not look in /usr/local/bin.
ln -sf /opt/rhcsa-kit/rhcsa /usr/sbin/rhcsa
restorecon -R /opt/rhcsa-kit

hostnamectl set-hostname "$role.lab.example.com"
sed -i '/# practice$/d' /etc/hosts
echo "192.168.50.10 servera servera.lab.example.com # practice" >> /etc/hosts
echo "192.168.50.20 serverb serverb.lab.example.com # practice" >> /etc/hosts
. /opt/rhcsa-kit/lib.sh
LAB_NIC=$lab LAB_ADDR=$addr
lab_net
systemctl enable --now firewalld chronyd sshd >/dev/null

id student >/dev/null 2>&1 || { useradd -G wheel student; echo student:student | chpasswd; }

if [ $role = servera ]; then
  [ -f /var/lib/rhcsa-kit/fstab.pristine ] || cp /etc/fstab /var/lib/rhcsa-kit/fstab.pristine
  [ -f /var/lib/rhcsa-kit/auto.master.pristine ] || cp /etc/auto.master /var/lib/rhcsa-kit/auto.master.pristine
  # A boot menu that is always there, long enough to catch.
  grub2-editenv - unset menu_auto_hide || true
  sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=5/' /etc/default/grub
  grub2-mkconfig -o /boot/grub2/grub.cfg >/dev/null 2>&1
else
  bash "$here/serverb/setup-serverb.sh"
fi

# Written last: it marks a finished install.
{
  echo "ROLE=$role"; echo "LAB_NIC=$lab"; echo "LAB_ADDR=$addr"
  if [ $role = servera ]; then echo "DISK1=${disks[0]}"; echo "DISK2=${disks[1]}"; fi
} > /etc/rhcsa-kit.conf
if [ $role = servera ]; then
  echo "Done. Shut down, take a VMware snapshot, then: sudo rhcsa list"
else
  echo "Done. Shut down and take a VMware snapshot. Leave it running while servera practises."
fi
