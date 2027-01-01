#!/bin/bash
# Makes a fresh Rocky Linux 10 machine look like the one the RHCSA lessons describe.
# Run it once, as root, on a THROWAWAY virtual machine: it wipes /dev/vdb and /dev/vdc
# and changes the network. rocky-lessons.py says how the machine must be started.
set -e

swapoff /dev/vdb* /dev/vdc* 2>/dev/null || true
for d in /dev/vdb /dev/vdc; do
    for p in $d?; do [ -b "$p" ] && wipefs -qa "$p"; done
    wipefs -qa $d
done

grep -q '^keepcache' /etc/dnf/dnf.conf || echo keepcache=True >> /etc/dnf/dnf.conf
dnf -q -y install at cronie lvm2 parted chrony psmisc lsof bind-utils vim-enhanced \
    policycoreutils-python-utils setools-console firewalld nfs-utils man-db man-pages tuned \
    tar bzip2 xz zip unzip rsync nano less info openssh-clients dnf-plugins-core python3 dnsmasq
# Lessons install these themselves. Keeping the packages makes each run fast.
dnf -q -y install --downloadonly httpd tree createrepo_c flatpak autofs wget zsh tmux

id student >/dev/null 2>&1 || useradd student
echo 'student:student' | chpasswd
usermod -aG wheel student
echo 'student ALL=(ALL) NOPASSWD: ALL' > /etc/sudoers.d/zz-student
chmod 440 /etc/sudoers.d/zz-student
timedatectl set-timezone UTC

# The clock jumps when a snapshot is loaded. Without this the watchdog kills the journal.
for unit in systemd-journald systemd-logind systemd-udevd; do
    mkdir -p /etc/systemd/system/$unit.service.d
    printf '[Service]\nWatchdogSec=0\n' > /etc/systemd/system/$unit.service.d/no-watchdog.conf
done

# The lessons' names and addresses. serverb is a second address of this same machine.
hostnamectl set-hostname servera.lab.example
cat > /etc/hosts <<'HOSTS'
127.0.0.1   localhost localhost.localdomain localhost4 localhost4.localdomain4
::1         localhost localhost.localdomain localhost6 localhost6.localdomain6
172.25.250.10 servera.lab.example.com servera
172.25.250.11 serverb.lab.example.com serverb
172.25.250.254 ntp1.example.com
HOSTS
cat > /etc/lab-dns.nft <<'NFT'
table ip lab {
    chain output {
        type nat hook output priority -100;
        ip daddr 172.25.250.254 udp dport 53 dnat to 172.25.250.11
        ip daddr 172.25.250.254 tcp dport 53 dnat to 172.25.250.11
    }
}
NFT
cat > /etc/systemd/system/lab-serverb.service <<'UNIT'
[Unit]
Description=Address of serverb
Before=dnsmasq.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/ip address replace 172.25.250.11/32 dev lo
ExecStart=/usr/sbin/nft -f /etc/lab-dns.nft
[Install]
WantedBy=multi-user.target
UNIT
# A small name server for the lab's names; everything else goes on to the host.
cat > /etc/dnsmasq.d/lab.conf <<'DNS'
listen-address=172.25.250.11
bind-interfaces
no-resolv
server=172.25.250.220
DNS
sed -i 's/^interface=lo$/#interface=lo/' /etc/dnsmasq.conf
systemctl daemon-reload
systemctl enable lab-serverb dnsmasq atd crond chronyd firewalld tuned

# The lessons call the two network cards enp1s0 and enp2s0.
touch /etc/cloud/cloud-init.disabled
printf '[Match]\nMACAddress=52:54:00:12:34:56\n[Link]\nName=enp1s0\n' > /etc/systemd/network/10-enp1s0.link
printf '[Match]\nMACAddress=52:54:00:12:34:57\n[Link]\nName=enp2s0\n' > /etc/systemd/network/10-enp2s0.link
printf '[main]\nno-auto-default=*\n' > /etc/NetworkManager/conf.d/lab.conf
rm -f /etc/NetworkManager/system-connections/*
nmcli --offline connection add type ethernet con-name enp1s0 ifname enp1s0 \
    ipv4.method manual ipv4.addresses 172.25.250.10/24 ipv4.gateway 172.25.250.254 \
    ipv4.dns 172.25.250.254 ipv4.dns-search 'lab.example,example.com' \
    > /etc/NetworkManager/system-connections/enp1s0.nmconnection
chmod 600 /etc/NetworkManager/system-connections/enp1s0.nmconnection
restorecon -R /etc/NetworkManager /etc/systemd/network
dracut -f
echo 'DONE: power the machine off and start it again.'
