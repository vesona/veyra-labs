#!/bin/bash
# Lesson claims that need a real Rocky Linux 10 VM. It CHANGES the machine (installs httpd and tools, changes SELinux,
# the firewall and loop disks), so restore a snapshot afterwards.
# Run it in one go and keep the output:  sudo bash rocky.sh --throwaway-vm | tee vm-rocky.txt
[ "$1" = --throwaway-vm ] || { echo "This changes the machine. Run it only on a VM you will restore: sudo bash $0 --throwaway-vm"; exit 2; }
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 2; }
export LC_ALL=C.UTF-8 SYSTEMD_PAGER= PAGER=cat
. /etc/os-release
pass=0 fail=0 cannot=0
ok() { pass=$((pass + 1)); echo "pass  $1"; }
no() { fail=$((fail + 1)); echo "FAIL  $1"; [ -n "$2" ] && sed 's/^/        /' <<<"$2" | head -8; }
na() { cannot=$((cannot + 1)); echo "n/a   $1  ($2)"; }
t() { local out; out=$(timeout 90 bash -c "$2" 2>&1); grep -qzE -- "$3" <<<"$out" && ok "$1" || no "$1" "$out"; }
echo "== $PRETTY_NAME, $(uname -r), SELinux $(getenforce), $(date)"
need="httpd policycoreutils-python-utils audit lvm2 firewalld e2fsprogs xfsprogs"
rpm -q $need >/dev/null 2>&1 || dnf install -y -q $need || echo "(some packages did not install; checks that need them will fail)"
systemctl enable -q --now httpd firewalld auditd 2>/dev/null

t "rpm: rpm -qf names the package of httpd" 'rpm -qf /usr/sbin/httpd' '^httpd'
t "web: settings are in httpd.conf, and conf.d is read" 'ls /etc/httpd/conf/httpd.conf; grep IncludeOptional /etc/httpd/conf/httpd.conf' 'conf.d/\*\.conf'
t "web: httpd -t checks without touching the server" 'p=$(pidof -s httpd); httpd -t; echo same=$([ "$p" = "$(pidof -s httpd)" ] && echo yes)' 'Syntax OK.*same=yes'
t "web: enable --now starts it and keeps it" 'systemctl is-active httpd; systemctl is-enabled httpd' 'active.*enabled'
t "web: it is listening" 'ss -tlnp | grep httpd' ':80\b'

if [ "$(getenforce)" = Enforcing ]; then
    rm -rf /srv/claimsite; mkdir -p /srv/claimsite; echo hi > /srv/claimsite/index.html
    t "selinux: chcon changes a label, restorecon puts the policy's back" 'chcon -t httpd_sys_content_t /srv/claimsite/index.html; ls -Z /srv/claimsite/index.html; restorecon /srv/claimsite/index.html; ls -Z /srv/claimsite/index.html' 'httpd_sys_content_t.*var_t'
    t "selinux: semanage fcontext, then restorecon, lasts" 'semanage fcontext -a -t httpd_sys_content_t "/srv/claimsite(/.*)?"; restorecon -R /srv/claimsite; ls -Z /srv/claimsite/index.html' 'httpd_sys_content_t'
    t "selinux: httpd_sys_rw_content_t exists" 'semanage fcontext -l | grep -m1 httpd_sys_rw_content_t' 'httpd_sys_rw_content_t'
    t "selinux-ports: port -l shows http_port_t" 'semanage port -l | grep "^http_port_t"' '\b80\b'
    t "selinux-ports: -a adds port 7443" 'semanage port -a -t http_port_t -p tcp 7443; semanage port -l | grep "^http_port_t"' '7443'
    t "selinux-ports: -a on a taken port says it is defined" 'semanage port -a -t http_port_t -p tcp 7443; semanage port -a -t ssh_port_t -p tcp 7443; echo ssh=$(semanage port -l | grep "^ssh_port_t" | grep -c 7443)' 'already defined.*ssh=0'
    t "selinux-ports: getsebool shows the switch" 'getsebool httpd_can_network_connect' '--> (on|off)'
    t "selinux-ports: setsebool -P is stored for after a reboot" 'setsebool -P httpd_can_network_connect on; semanage boolean -l | grep "^httpd_can_network_connect "' '\(on +, +on\)'
    semanage boolean -l | grep -q '^httpd_can_network_relay ' && ok "selinux-ports: httpd_can_network_relay exists" || no "selinux-ports: httpd_can_network_relay exists"
    echo secret > /srv/claimsite/denied.html; chcon -t user_tmp_t /srv/claimsite/denied.html
    printf 'Alias /claim /srv/claimsite\n<Directory /srv/claimsite>\nRequire all granted\n</Directory>\n' > /etc/httpd/conf.d/zz-claim.conf
    systemctl restart httpd; curl -s -o /dev/null http://127.0.0.1/claim/denied.html; sleep 3
    t "denials: ausearch -m avc -ts recent shows program and labels" 'ausearch -m avc -ts recent' 'denied.*comm="httpd".*scontext=.*httpd_t.*tcontext=.*user_tmp_t'
    rm -f /etc/httpd/conf.d/zz-claim.conf; systemctl restart httpd
    semanage port -d -p tcp 7443; semanage fcontext -d "/srv/claimsite(/.*)?"; setsebool -P httpd_can_network_connect off; rm -rf /srv/claimsite
else na "selinux claims" "SELinux is not enforcing here"; fi

t "firewalld: default zone" 'firewall-cmd --get-default-zone' '\w+'
t "firewalld: zones in use" 'firewall-cmd --get-active-zones' '\w+'
t "firewalld: services of a zone" 'firewall-cmd --zone=public --list-services' 'ssh'
t "firewalld: --permanent alone does not open it now" 'firewall-cmd --permanent --add-port=7080/tcp >/dev/null; echo "now=[$(firewall-cmd --list-ports)]"' 'now=\[[^7]*\]'
t "firewalld: reload puts it into use" 'firewall-cmd --reload >/dev/null; firewall-cmd --list-ports' '7080/tcp'
firewall-cmd --permanent --remove-port=7080/tcp >/dev/null; firewall-cmd --reload >/dev/null

marker=claim-$$
logger -p authpriv.info "$marker"; sleep 2
t "who-did-what: sign-in messages go to /var/log/secure" "grep $marker /var/log/secure" "$marker"
t "who-did-what: sudo use is written there" "sudo /usr/bin/true $marker; sleep 2; grep 'sudo.*COMMAND=' /var/log/secure | tail -1" 'COMMAND='

work=$(mktemp -d); cd "$work" || exit 2
truncate -s 1200M lv.img; loop=$(losetup --show -f lv.img)
if pvcreate -q "$loop" && vgcreate -q claimvg "$loop" && lvcreate -q -y -L 500M -n reports claimvg; then
    mkfs.xfs -q /dev/claimvg/reports; mkdir -p lv; mount /dev/claimvg/reports lv
    t "lvm: lvextend -r -L 900M grows volume and XFS while mounted" "lvextend -r -L 900M /dev/claimvg/reports && df -m --output=size $work/lv | tail -1" '\b(8[0-9][0-9])\b'
    umount lv; vgremove -q -y claimvg >/dev/null
else na "lvm: growing a volume" "no volume group could be made"; fi
pvremove -q -y "$loop" >/dev/null 2>&1; losetup -d "$loop"
echo "== $pass pass, $fail FAIL, $cannot cannot test. Not tried: the reboot itself. Now restore the snapshot."
