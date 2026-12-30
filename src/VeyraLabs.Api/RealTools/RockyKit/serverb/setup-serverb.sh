#!/bin/bash
# Turns the second machine into what the exercises expect. Run by install.sh.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p /exports/{shared,tools} /exports/homes/{amber,bruno,carla}
echo "shared by the team" > /exports/shared/README
echo "tools for everyone" > /exports/tools/README
for u in amber bruno carla; do echo "welcome $u" > "/exports/homes/$u/welcome.txt"; done
chmod -R a+rX /exports
cat > /etc/exports <<'END'
/exports/shared 192.168.50.0/24(rw,sync)
/exports/tools  192.168.50.0/24(ro,sync)
/exports/homes  192.168.50.0/24(rw,sync)
END
systemctl enable --now nfs-server >/dev/null
exportfs -r

for u in ops deploy backup; do
  id $u >/dev/null 2>&1 || useradd $u
  echo "$u:redhat" | chpasswd
done

sed -i '/^allow /d' /etc/chrony.conf
printf 'allow 192.168.50.0/24\nlocal stratum 10\n' >> /etc/chrony.conf
systemctl restart chronyd

# A small package repository of our own, plus one address that resets a practice user.
mkdir -p /srv/practice/repo
dnf -q -y download --destdir /srv/practice/repo tree zsh lsof
createrepo_c -q /srv/practice/repo
bash "$here/build-flatpak.sh"
install -m 755 "$here/practice-web.py" /usr/local/bin/practice-web.py
cat > /etc/systemd/system/practice-web.service <<'END'
[Unit]
Description=Practice package repository
After=network-online.target

[Service]
ExecStart=/usr/bin/python3 /usr/local/bin/practice-web.py
Restart=on-failure

[Install]
WantedBy=multi-user.target
END
restorecon -R /usr/local/bin /etc/systemd/system /srv/practice
systemctl daemon-reload
systemctl enable --now practice-web >/dev/null

firewall-cmd -q --permanent --add-service=nfs --add-service=ntp
firewall-cmd -q --permanent --add-port=8800/tcp
firewall-cmd -q --reload
