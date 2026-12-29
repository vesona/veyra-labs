using VeyraLabs.Api.Exercises;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>
/// Faults that grading once had, kept so they cannot come back: a good way of doing a task that was refused,
/// or a wrong or temporary result that passed. HOLDS ANSWERS. To add one, add a line to the lists below.
/// The names start with the fault's number in the grading review.
/// </summary>
public sealed class RhcsaGradingTests
{
    private static readonly ExerciseLibrary Library = new();

    /// <summary>One way of doing a task. "{solution}" stands for the task's own solution, one command per line.</summary>
    private sealed record Way(string Task, string[] Run, params string[] MustFail);

    private const string Solution = "{solution}";

    private const string SystemSwapLine = "sudo sed -i '/^UUID=5b9e/d' /etc/fstab";

    /// <summary>Good ways. Every check must pass.</summary>
    private static readonly Dictionary<string, Way> Good = new()
    {
        ["S3 fstab names a label by its /dev/disk link"] = new("files-vfat-label", [Solution,
            "sudo sed -i 's#^LABEL={label}#/dev/disk/by-label/{label}#' /etc/fstab"]),
        ["S3 swap by PARTUUID"] = new("storage-swap", [
            "sudo parted -s /dev/vdb mklabel gpt mkpart swap linux-swap 1MiB {end}MiB", "sudo mkswap /dev/vdb1",
            "echo \"PARTUUID=$(sudo blkid -s PARTUUID -o value /dev/vdb1) none swap defaults 0 0\" | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["S3 swap by PARTLABEL"] = new("storage-swap", [
            "sudo parted -s /dev/vdb mklabel gpt mkpart swap linux-swap 1MiB {end}MiB", "sudo mkswap /dev/vdb1",
            "echo 'PARTLABEL=swap none swap defaults 0 0' | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["S5 msftdata flag on a VFAT partition"] = new("files-vfat-label", [
            "sudo parted -s /dev/vdb mklabel gpt mkpart files 1MiB 513MiB set 1 msftdata on", "sudo mkfs.vfat -n {label} /dev/vdb1",
            "sudo mkdir /mnt/{folder}", "echo 'LABEL={label} /mnt/{folder} vfat defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["S5 label set with fatlabel"] = new("files-vfat-label", [
            "sudo parted -s /dev/vdb mklabel gpt mkpart files 1MiB 513MiB", "sudo mkfs.vfat /dev/vdb1", "sudo fatlabel /dev/vdb1 {label}",
            "sudo mkdir /mnt/{folder}", "echo 'LABEL={label} /mnt/{folder} vfat defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["S2 several real fstab options"] = new("files-vfat-label", [Solution,
            "sudo sed -i 's# vfat defaults # vfat defaults,nofail,noatime #' /etc/fstab"]),
        ["N2 short nmcli property names"] = new("network-static-address", [
            "sudo nmcli con add con-name {name} ifname enp2s0 type ethernet ipv4.meth manual ipv4.address 192.168.50.{host}/24 ipv4.gate 192.168.50.1 ipv4.dns 192.168.50.1",
            "sudo nmcli con up {name}"]),
        ["N3 device connected before the profile was made"] = new("network-static-address", ["sudo nmcli device connect enp2s0", Solution]),
        ["N4 NFS by a systemd mount unit"] = new("network-nfs-mount", [
            "sudo mkdir /mnt/{share}",
            "printf '[Mount]\\nWhat=serverb:/export/{team}/{share}\\nWhere=/mnt/{share}\\nType=nfs\\nOptions=ro\\n\\n[Install]\\nWantedBy=multi-user.target\\n' | sudo tee /etc/systemd/system/mnt-{share}.mount",
            "sudo systemctl daemon-reload", "sudo systemctl enable --now mnt-{share}.mount"]),
        ["N5 grub2-mkconfig through the link in /etc"] = new("systems-bootloader", [
            "sudo sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT={seconds}/' /etc/default/grub",
            "sudo grub2-mkconfig -o /etc/grub2.cfg", "sudo grubby --update-kernel=ALL --args=audit=1"]),
        ["N6 relabel file made from inside the root folder"] = new("systems-root-password", [
            "reboot", "e", "init=/bin/bash", "boot", "mount -o remount,rw /",
            "passwd", "{password}", "{password}", "cd /", "touch .autorelabel", "exec /usr/sbin/init"]),
        ["A1 at with -f"] = new("deploy-at", ["sudo systemctl enable --now atd", "sudo at -f /usr/local/bin/{name} 23:00"]),
        ["A1 at reading the script"] = new("deploy-at", ["sudo systemctl enable --now atd", "sudo at 23:00 < /usr/local/bin/{name}"]),
        ["A5 login stopped by the shell"] = new("users-leavers", ["sudo usermod -s /sbin/nologin julia", "sudo userdel -r marco"]),
        ["A6 report without the command column"] = new("systems-renice", [
            "sudo renice -n {nice} -p $(pgrep -f /usr/local/bin/{name})",
            "ps -o pid,ni -p $(pgrep -f /usr/local/bin/{name}) | sudo tee /root/priority.txt"]),
        ["A7 root kept out with AllowUsers"] = new("security-ssh-root", [
            "ssh student@serverb", "yes", "student", "echo 'AllowUsers student' | sudo tee /etc/ssh/sshd_config.d/01-no-root.conf",
            "sudo sshd -t", "sudo systemctl reload sshd", "exit"]),
        ["M1 the other path of nologin"] = new("docs-account", ["sudo useradd -c {comment} -s /usr/sbin/nologin -e {expires} {user}"]),
        ["SE2 semanage letters written together"] = new("security-selinux-web-broken", [
            "sudo sed -i 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config", "sudo setenforce 1",
            "sudo semanage port -at http_port_t -p tcp {port}", "sudo semanage fcontext -at httpd_sys_content_t '/srv/{site}(/.*)?'",
            "sudo restorecon -Rv /srv/{site}", "sudo systemctl enable --now httpd",
            "sudo firewall-cmd --permanent --add-port={port}/tcp", "sudo firewall-cmd --reload"]),
        // Guided first tasks.
        ["first-cron: a file in /etc/cron.d"] = new("deploy-first-cron", ["echo '30 22 * * * {user} /usr/local/bin/{name}' | sudo tee /etc/cron.d/report"]),
        ["first-link: a relative soft link"] = new("files-first-link", ["ln -s ../../srv/data /home/student/shop-data", "sudo ln /srv/data/prices.csv /root/prices-keep.csv"]),
        ["first-folder: made with install and symbolic modes"] = new("files-first-shared-folder", [
            "sudo groupadd webteam", "sudo gpasswd -a student webteam", "sudo install -d -g webteam /srv/webteam", "sudo chmod u=rwx,g=rwxs,o= /srv/webteam"]),
        ["first-script: the other path of bash"] = new("scripts-first-script", [
            "printf '#!/usr/bin/bash\\necho Hello, \"$1\"\\n' | sudo tee /usr/local/bin/greet", "sudo chmod 755 /usr/local/bin/greet"]),
        ["first-key: an RSA key"] = new("security-ssh-first-key", ["ssh-keygen -t rsa -N \"\" -f ~/.ssh/id_rsa", "ssh-copy-id student@serverb", "yes", "student"]),
        ["first-repo: key imported by hand"] = new("software-first-repo", [
            "sudo rpm --import /etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10",
            "printf '[disc]\\nname=Disc\\nbaseurl=file:///mnt/disc/BaseOS/\\ngpgcheck=1\\n' | sudo tee /etc/yum.repos.d/disc.repo", "sudo dnf install -y tree"]),
        ["first-archive: stored with short paths"] = new("tools-first-archive", ["sudo mkdir -p /root/backup", "sudo tar -C /srv -czf /root/backup/first.tar.gz webapp"]),
        ["first-find: size in bytes"] = new("tools-first-find", ["sudo sh -c 'find /srv/projects -type f -size +10240c > /root/large-files.txt'"]),
        ["first-find: searched as the learner, saved with sudo"] = new("tools-first-find", ["find /srv/projects -type f -size +10k | sudo tee /root/large-files.txt"]),
        ["first-autofs: a direct map"] = new("network-autofs-first", [
            "echo '/- /etc/auto.direct' | sudo tee /etc/auto.master.d/direct.autofs", "echo '/remote/{share} -rw serverb:/shares/{share}' | sudo tee /etc/auto.direct",
            "sudo systemctl enable --now autofs"]),
        ["first-autofs: a wildcard map"] = new("network-autofs-first", [
            "echo '/remote /etc/auto.remote' | sudo tee /etc/auto.master.d/remote.autofs", "echo '* -rw serverb:/shares/&' | sudo tee /etc/auto.remote",
            "sudo systemctl enable --now autofs"]),
        ["first-firewall: in force first, then saved"] = new("network-firewall-first", ["sudo firewall-cmd --add-service=http", "sudo firewall-cmd --runtime-to-permanent"]),
        // Near misses (12-29): these were refused.
        ["a timer counted from the start"] = new("deploy-timer", [Solution,
            "sudo sed -i 's#^OnCalendar=.*#OnBootSec=1min\\nOnUnitActiveSec={every}min#' /etc/systemd/system/{name}.timer", "sudo systemctl daemon-reload", "sudo systemctl restart {name}.timer"]),
        ["one time server given with pool"] = new("docs-time-source", ["sudo sed -i 's/^pool .*/pool {server} iburst/' /etc/chrony.conf", "sudo systemctl restart chronyd"]),
        ["swap on a logical volume"] = new("storage-swap", ["sudo vgcreate vgswap /dev/{disk}", "sudo lvcreate -n more -L {mib}M vgswap", "sudo mkswap /dev/vgswap/more",
            "echo '/dev/vgswap/more none swap defaults 0 0' | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["autofs map with -fstype=nfs"] = new("network-autofs-direct", ["echo '/- /etc/auto.data' | sudo tee -a /etc/auto.master",
            "echo '/data/{share} -fstype=nfs,rw serverb:/shares/{share}' | sudo tee /etc/auto.data", "sudo systemctl enable --now autofs"]),
        ["a script that uses HOSTNAME and ls"] = new("scripts-sysreport", [
            "printf '#!/bin/bash\\necho \"host: $HOSTNAME\" > /root/sysreport.txt\\necho \"shells: $(grep -c bash$ /etc/passwd)\" >> /root/sysreport.txt\\necho \"confs: $(ls -d /etc/*.conf | wc -l)\" >> /root/sysreport.txt\\n' | sudo tee /usr/local/bin/sysreport",
            "sudo chmod +x /usr/local/bin/sysreport"]),
        ["a key named by its full path, and no user in the ssh settings"] = new("security-ssh-keys", ["ssh-keygen -q -t ed25519 -N \"\" -f ~/.ssh/{job}", "ssh-copy-id -i ~/.ssh/{job}.pub serverb", "yes", "student",
            "printf 'Host {alias}\\n  Hostname serverb\\n  IdentityFile /home/student/.ssh/{job}\\n  IdentitiesOnly yes\\n' > ~/.ssh/config", "chmod 600 ~/.ssh/config"]),
        ["a signal sent with systemctl kill"] = new("systems-signal", ["sudo systemctl kill -s USR1 {name}"]),
        ["copies made with cp -t"] = new("tools-find-files", ["sudo mkdir /root/mlopez-files", "sudo find /srv/projects -user mlopez -type f -exec cp -a -t /root/mlopez-files {} +",
            "sudo find /srv/projects -type f -size +10k | sudo tee /root/large-files.txt", "sudo find /srv/projects -name '*.tmp' -type f -mtime +30 -delete"]),
        ["umask in /etc/bashrc"] = new("users-shared-umask", ["echo 'umask {mask}' | sudo tee -a /etc/bashrc"]),
        ["a sudo rule file with mode 0644"] = new("users-sudo-group", ["sudo groupadd {group}", "sudo gpasswd -a {who} {group}", "echo '%{group} ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/{group}"]),
    };

    /// <summary>Wrong, incomplete or temporary results. Something must fail, and every check named here.</summary>
    private static readonly Dictionary<string, Way> Bad = new()
    {
        ["S2 misspelt defaults"] = new("files-vfat-label", [Solution, "sudo sed -i 's# vfat defaults # vfat defualts #' /etc/fstab"]),
        ["S2 an option NFS does not have"] = new("network-nfs-mount", [Solution, "sudo sed -i 's# nfs ro # nfs readonly #' /etc/fstab"]),
        ["S4 the server's own swap dropped from fstab"] = new("storage-swap", [Solution, SystemSwapLine], "old"),
        ["S4 swap on the wrong disk"] = new("storage-swap", [
            "sudo parted -s /dev/vdc mklabel gpt mkpart swap linux-swap 1MiB {end}MiB", "sudo mkswap /dev/vdc1",
            "echo \"UUID=$(sudo blkid -s UUID -o value /dev/vdc1) none swap defaults 0 0\" | sudo tee -a /etc/fstab", "sudo swapon -a"], "swap"),
        ["N1 SELinux left permissive"] = new("network-new-server", [Solution,
            "sudo sed -i 's/^SELINUX=.*/SELINUX=permissive/' /etc/selinux/config", "sudo setenforce 0"]),
        ["A2 one command still asks for a password"] = new("users-sudo-commands", [
            "echo 'theo ALL=(root) NOPASSWD: /usr/sbin/useradd, PASSWD: /usr/bin/passwd' | sudo tee /etc/sudoers.d/theo",
            "sudo chmod 0440 /etc/sudoers.d/theo"], "passwd"),
        ["A3 the rule added to sudoers itself"] = new("users-sudo-group", [
            "sudo groupadd sysops", "sudo usermod -aG sysops rafael", "echo '%sysops ALL=(ALL) NOPASSWD: ALL' | sudo tee -a /etc/sudoers"], "sudoers"),
        ["A3 a rule for one member instead of the group"] = new("users-sudo-group", [
            "sudo groupadd sysops", "sudo usermod -aG sysops rafael", "echo 'rafael ALL=(ALL) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/sysops",
            "sudo chmod 0440 /etc/sudoers.d/sysops"], "everyone"),
        ["A4 every package updated"] = new("software-update", ["sudo dnf update -y"]),
        ["SE1 the site served from a copy elsewhere"] = new("security-selinux-docroot", [
            "sudo cp /srv/{site}/index.html /var/www/html/index.html", "sudo rm /etc/httpd/conf.d/veyra-site.conf",
            "sudo restorecon -R /var/www/html", "sudo systemctl restart httpd"], "page"),
        // Guided first tasks.
        ["first-cron: the whole table replaced"] = new("deploy-first-cron", ["echo '30 22 * * * /usr/local/bin/{name}' | sudo crontab -u {user} -"], "kept"),
        ["first-link: a soft link where a hard one was asked"] = new("files-first-link", ["ln -s /srv/data ~/shop-data", "sudo ln -s /srv/data/prices.csv /root/prices-keep.csv"], "hard"),
        ["first-folder: new files keep their own group"] = new("files-first-shared-folder", [
            "sudo groupadd webteam", "sudo usermod -aG webteam student", "sudo mkdir /srv/webteam", "sudo chgrp webteam /srv/webteam", "sudo chmod 770 /srv/webteam"], "folder"),
        ["first-folder: others can look in"] = new("files-first-shared-folder", [
            "sudo groupadd webteam", "sudo usermod -aG webteam student", "sudo mkdir /srv/webteam", "sudo chgrp webteam /srv/webteam", "sudo chmod 2775 /srv/webteam"], "folder"),
        ["first-script: one name written in"] = new("scripts-first-script", [
            "printf '#!/bin/bash\\necho Hello, student\\n' | sudo tee /usr/local/bin/greet", "sudo chmod +x /usr/local/bin/greet"], "team"),
        ["first-flatpak: added for one user only"] = new("software-first-flatpak", [
            "sudo dnf install -y flatpak", "flatpak remote-add --user --no-gpg-verify lab http://repo.lab.example.com/flatpak", "flatpak install --user -y lab org.example.Calculator"], "remote", "app"),
        ["first-repo: signature checking off"] = new("software-first-repo", [
            "printf '[disc]\\nname=Disc\\nbaseurl=file:///mnt/disc/BaseOS\\ngpgcheck=0\\n' | sudo tee /etc/yum.repos.d/disc.repo", "sudo dnf install -y tree"], "baseos"),
        ["first-archive: compressed the other way"] = new("tools-first-archive", ["sudo mkdir -p /root/backup", "sudo tar -cjf /root/backup/first.tar.gz /srv/webapp"], "web"),
        ["first-autofs: mounted through fstab instead"] = new("network-autofs-first", [
            "sudo mkdir -p /remote/{share}", "echo 'serverb:/shares/{share} /remote/{share} nfs defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"], "auto"),
        ["first-firewall: the other zone"] = new("network-firewall-first", ["sudo firewall-cmd --permanent --zone=dmz --add-service=http", "sudo firewall-cmd --reload"], "web"),
        // Near misses (12-29): these passed.
        ["the timer runs the script as another user"] = new("deploy-timer", [Solution, "sudo sed -i 's/^Type=oneshot/&\\nUser=student/' /etc/systemd/system/{name}.service", "sudo systemctl daemon-reload"], "timer"),
        ["OnCalendar outside [Timer]"] = new("deploy-timer", [Solution, "sudo sed -i '/^.Timer.$/d' /etc/systemd/system/{name}.timer", "sudo systemctl daemon-reload", "sudo systemctl restart {name}.timer"], "timer"),
        ["the journal limit in KiB"] = new("docs-journal-size", ["sudo mkdir -p /etc/systemd/journald.conf.d", "printf '[Journal]\\nSystemMaxUse={mib}K\\n' | sudo tee /etc/systemd/journald.conf.d/size.conf"], "limit"),
        ["an existing account changed as well"] = new("docs-password-policy", [Solution, "sudo chage -M {days} student"], "kept"),
        ["ext4 volume on the wrong disk"] = new("files-ext4", ["sudo vgcreate {group} /dev/vdb", "sudo lvcreate -n {volume} -L {mib}M {group}", "sudo mkfs.ext4 /dev/{group}/{volume}",
            "sudo mkdir -p /srv/{folder}", "echo '/dev/{group}/{volume} /srv/{folder} ext4 defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"], "size"),
        ["first volume on the wrong disk"] = new("storage-first-volume", ["sudo vgcreate {group} /dev/vdb", "sudo lvcreate -n {volume} -L {mib}M {group}"], "group"),
        ["extents right, disk wrong"] = new("storage-lvm", ["sudo vgcreate -s {pe}M {group} /dev/vdc"], "group"),
        ["usermod -G without -a"] = new("files-first-shared-folder", ["sudo groupadd {team}", "sudo usermod -G {team} student"], "groups"),
        ["the whole free space instead of 2 GiB"] = new("storage-grow-group", ["sudo vgextend vg0 /dev/vdc", "sudo lvextend -r -l +100%FREE /dev/vg0/data"], "volume"),
        ["2 GiB added instead of reached"] = new("storage-grow-group", ["sudo vgextend vg0 /dev/vdc", "sudo lvextend -r -L +{size} /dev/vg0/data"], "volume"),
        ["the other disk partitioned too"] = new("storage-partitions", [Solution, "printf 'g\\nn\\n\\n\\n+100M\\nw\\n' | sudo fdisk /dev/{other}"], "other"),
        ["a third partition"] = new("storage-partitions", [Solution, "printf 'n\\n\\n\\n+100M\\nw\\n' | sudo fdisk /dev/{disk}"], "two"),
        ["home folders that cannot be written to"] = new("network-autofs-home", ["echo '/rhome /etc/auto.rhome' | sudo tee /etc/auto.master.d/rhome.autofs",
            "echo '* -ro serverb:/export/home/&' | sudo tee /etc/auto.rhome", "sudo systemctl enable --now autofs"], "one", "two", "later"),
        ["no search domain on the new card"] = new("network-dual-stack", [Solution, "sudo nmcli con mod dual ipv4.dns-search \"\"", "sudo nmcli con up dual"], "search"),
        ["the right address beside the wrong one"] = new("network-fix-profile", ["sudo nmcli con mod {name} +ipv4.addresses 192.168.50.{host}/24 ipv4.dns-search lab.example connection.autoconnect yes",
            "sudo nmcli con up {name}"], "only"),
        ["no search domain on the repaired card"] = new("network-fix-profile", ["sudo nmcli con mod {name} ipv4.addresses 192.168.50.{host}/24 connection.autoconnect yes", "sudo nmcli con up {name}"], "search"),
        ["a second profile instead of the repaired one"] = new("network-fix-profile", [
            "sudo nmcli con add con-name new ifname enp2s0 type ethernet ipv4.method manual ipv4.addresses 192.168.50.{host}/24 ipv4.dns-search lab.example", "sudo nmcli con up new"], "profile"),
        ["a profile file that others may read"] = new("network-static-address", [
            "printf '[connection]\\nid={name}\\ntype=ethernet\\ninterface-name=enp2s0\\n\\n[ipv4]\\nmethod=manual\\naddress1=192.168.50.{host}/24,192.168.50.1\\ndns=192.168.50.1;\\n' | sudo tee /etc/NetworkManager/system-connections/{name}.nmconnection",
            "sudo chmod 644 /etc/NetworkManager/system-connections/{name}.nmconnection", "sudo nmcli con reload"], "address"),
        ["/etc/hosts replaced instead of added to"] = new("network-hostname", ["sudo hostnamectl set-hostname {name}.lab.example", "echo '172.25.250.11 files.lab.example' | sudo tee /etc/hosts"], "hosts"),
        ["everything let in"] = new("network-firewall-ports", ["sudo firewall-cmd --set-default-zone=trusted"], "narrow"),
        ["everything let in, first task"] = new("network-firewall-first", ["sudo firewall-cmd --set-default-zone=trusted"], "narrow"),
        ["a name found inside another name"] = new("scripts-check-users", [
            "printf '#!/bin/bash\\nfor n in $(cat \"$1\"); do\\n  if grep -q \"$n\" /etc/passwd; then echo \"$n: present\"; else echo \"$n: missing\"; fi\\ndone\\n' | sudo tee /usr/local/bin/check-users",
            "sudo chmod +x /usr/local/bin/check-users"], "users"),
        ["the whole context instead of the type"] = new("security-selinux-contexts", [Solution, "ls -dZ /var/www/html > /home/student/folder-type.txt"], "folder"),
        ["one command more than asked"] = new("users-sudo-commands", ["echo '{who} ALL=(root) NOPASSWD: /usr/sbin/useradd, /usr/bin/passwd, /usr/bin/vim' | sudo tee /etc/sudoers.d/{who}"], "only"),
        ["the new developer may edit files as root"] = new("software-new-developer", [Solution, "echo '{who} ALL=(ALL) NOPASSWD: /usr/sbin/tuned-adm, /usr/bin/vi' | sudo tee /etc/sudoers.d/{who}"], "only"),
        ["the contractor's password locked, a key still works"] = new("systems-contractor-cleanup", ["sudo usermod -L {user}"], "closed"),
        ["the old owner's password locked, a key still works"] = new("users-handover", ["sudo usermod -L {old}"], "closed"),
        ["the whole process list as the answer"] = new("systems-cpu-hog", ["ps aux | sudo tee /root/hog.txt", "sudo systemctl disable --now {name}"], "named"),
        ["ordinary messages left in"] = new("systems-journal-errors", ["sudo journalctl -u {name} | grep -v finished | sudo tee /root/errors.txt"], "only"),
        ["Nice= without [Service]"] = new("systems-priority", ["sudo mkdir -p /etc/systemd/system/{name}.service.d", "echo 'Nice={nice}' | sudo tee /etc/systemd/system/{name}.service.d/nice.conf",
            "sudo systemctl daemon-reload", "sudo systemctl restart {name}"], "nice"),
        ["umask in each home that exists today"] = new("users-shared-umask", ["for u in omar student; do echo 'umask {mask}' | sudo tee -a /home/$u/.bashrc; done", "echo 'umask {mask}' | sudo tee -a /root/.bashrc"], "later"),
        ["a mask that lasts until the restart"] = new("deploy-service-states", ["sudo systemctl enable --now {keep}", "sudo systemctl disable --now {old}", "sudo systemctl mask --runtime {risky}"], "risky"),
        ["a wider network let in"] = new("network-firewall-subnet", [
            "sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.0.0/16 port port={port} protocol=tcp accept'", "sudo firewall-cmd --reload"], "near"),
        ["the old address left below the new one"] = new("network-stale-name", ["sudo sed -i '1i 192.168.50.{new} {name}' /etc/hosts"], "name"),
        ["two new partitions beside the old one"] = new("storage-add-partition", [Solution, "printf 'n\\n\\n\\n+100M\\nw\\n' | sudo fdisk /dev/vdb"], "two"),
        ["two partitions on the first disk"] = new("storage-first-partition", [Solution, "sudo parted -s /dev/{disk} mkpart more xfs 700MiB 800MiB"], "one"),
        ["the old volume grown as well"] = new("storage-all-free", ["sudo lvextend -r -L +100M vg0/data", Solution], "data"),
        ["the whole process list, memory"] = new("systems-memory-hog", ["sudo systemctl disable --now {name}", "ps aux | sudo tee /root/memory.txt", "echo {name} | sudo tee -a /root/memory.txt"], "named"),
        ["a file made as root"] = new("users-switch", [Solution, "sudo chown root /home/{user}/inbox/id.txt"], "id"),
        ["1024 bytes called large"] = new("scripts-size-report", [Solution, "sudo sed -i 's/-gt 1024/-ge 1024/' /usr/local/bin/sizecheck"], "script"),
        ["the name server set on the first card"] = new("network-static-address", [
            "sudo nmcli con add con-name {name} ifname enp2s0 type ethernet ipv4.method manual ipv4.addresses 192.168.50.{host}/24 ipv4.gateway 192.168.50.1",
            "sudo nmcli con up {name}", "sudo nmcli con mod enp1s0 ipv4.dns 192.168.50.1", "sudo nmcli con up enp1s0"], "dns"),
    };

    /// <summary>A mock exam with one task done this way and every other task done by its own solution.</summary>
    private sealed record ExamWay(int Exam, string Task, bool Passes, string[] Run);

    private static readonly Dictionary<string, ExamWay> Exams = new()
    {
        ["E2 VFAT twice the size asked"] = new(1, "vfat", false, [
            "sudo parted -s /dev/vdb mkpart transfer fat32 2817MiB 3841MiB", "sudo mkfs.vfat -n TRANSFER /dev/vdb3", "sudo mkdir -p /mnt/transfer",
            "echo 'LABEL=TRANSFER /mnt/transfer vfat defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["E2 swap on the wrong disk"] = new(1, "swap", false, [
            "sudo parted -s /dev/vdc mklabel gpt mkpart swap linux-swap 1MiB 769MiB", "sudo mkswap /dev/vdc1",
            "echo \"UUID=$(sudo blkid -s UUID -o value /dev/vdc1) none swap defaults 0 0\" | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["disk: an empty partition here, the group on the other disk"] = new(2, "appvol", false, [
            "sudo parted -s /dev/vdb mkpart lvm 1MiB 1537MiB set 1 lvm on", "sudo parted -s /dev/vdc mkpart more 2049MiB 3585MiB set 2 lvm on",
            "sudo vgcreate -s 16M vgapp /dev/vdc2", "sudo lvcreate -n apps -l 64 vgapp", "sudo mkfs.xfs -L APPS /dev/vgapp/apps", "sudo mkdir -p /srv/apps",
            "echo 'LABEL=APPS /srv/apps xfs defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["disk: an empty swap partition here, the swap on the other disk"] = new(3, "swap", false, [
            "sudo parted -s /dev/vdc mklabel gpt mkpart swap linux-swap 1MiB 1025MiB",
            "sudo parted -s /dev/vdb mkpart swap linux-swap 2753MiB 3778MiB", "sudo mkswap /dev/vdb3",
            "echo \"UUID=$(sudo blkid -s UUID -o value /dev/vdb3) none swap defaults 0 0\" | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["root: the password reset but sudo not given back"] = new(3, "root", false, [
            "reboot", "e", "init=/bin/bash", "boot", "mount -o remount,rw /", "passwd", "Copper-Lantern-27", "Copper-Lantern-27",
            "touch /.autorelabel", "exec /usr/sbin/init"]),
        ["E3 only some of the lines asked for"] = new(1, "grep", false, [
            "grep -E '^(chrony|polkitd|systemd-oom):' /etc/passwd | sudo tee /root/nologin.txt"]),
        ["E4 the whole archive restored"] = new(1, "archive", false, [
            "sudo mkdir -p /root/backup /root/restore", "sudo tar -cjf /root/backup/webapp.tar.bz2 /srv/webapp",
            "sudo tar -xf /root/old-release.tar.xz -C /root/restore"]),
        ["E5 a second command as root"] = new(1, "sudo", false, [
            "echo '%research ALL=(root) NOPASSWD: /usr/bin/systemctl, /usr/sbin/useradd' | sudo tee /etc/sudoers.d/research",
            "sudo chmod 0440 /etc/sudoers.d/research"]),
        ["E5 rules for the members instead of the group"] = new(1, "sudo", false, [
            "printf 'dana ALL=(root) NOPASSWD: /usr/bin/systemctl\\neli ALL=(root) NOPASSWD: /usr/bin/systemctl\\n' | sudo tee /etc/sudoers.d/research",
            "sudo chmod 0440 /etc/sudoers.d/research"]),
        ["N2 short nmcli property names in an exam"] = new(1, "link2", true, [
            "sudo nmcli con add con-name lab-net ifname enp2s0 type ethernet ipv4.meth manual ipv4.address 192.168.50.31/24 ipv4.dns 192.168.50.1",
            "sudo nmcli con up lab-net"]),
        ["A1 at with -f in an exam"] = new(2, "at", true, ["sudo systemctl enable --now atd", "sudo at -f /usr/local/bin/once-cleanup 22:30"]),
        ["A5 login stopped by the shell in an exam"] = new(2, "temp", true, ["sudo chage -E 2030-06-30 kofi", "sudo usermod -s /sbin/nologin tomas"]),
        ["new: a port for one machine through the internal zone"] = new(2, "restrict", true, [
            "sudo firewall-cmd --permanent --zone=internal --add-source=172.25.250.11",
            "sudo firewall-cmd --permanent --zone=internal --add-port=5432/tcp", "sudo firewall-cmd --reload"]),
        ["new: a port for one machine through a zone"] = new(2, "restrict", true, [
            "sudo firewall-cmd --permanent --new-zone=database", "sudo firewall-cmd --permanent --zone=database --add-source=172.25.250.11",
            "sudo firewall-cmd --permanent --zone=database --add-port=5432/tcp", "sudo firewall-cmd --reload"]),
        ["new: a port opened to everyone"] = new(2, "restrict", false, ["sudo firewall-cmd --permanent --add-port=5432/tcp", "sudo firewall-cmd --reload"]),
        ["new: a port opened to the whole network"] = new(2, "restrict", false, [
            "sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=172.25.250.0/24 port port=5432 protocol=tcp accept'", "sudo firewall-cmd --reload"]),
        ["new: a rule that is only in force until a restart"] = new(2, "restrict", false, [
            "sudo firewall-cmd --add-rich-rule='rule family=ipv4 source address=172.25.250.11 port port=5432 protocol=tcp accept'"]),
        ["new: a Flatpak app removed with remove"] = new(2, "oldapp", true, ["sudo flatpak remove -y org.example.Timer"]),
        ["new: a package upgraded"] = new(2, "update", true, ["sudo dnf upgrade -y expat"]),
        ["new: files copied with rsync"] = new(3, "transfer", true, [
            "rsync -a /srv/reports student@serverb:/home/student/", "yes", "student", "rsync student@serverb:/srv/stock/inventory.txt ~/incoming/", "student"]),
        ["new: files copied without their times"] = new(3, "transfer", false, [
            "scp -r /srv/reports student@serverb:/home/student/", "yes", "student", "scp student@serverb:/srv/stock/inventory.txt ~/incoming/", "student"]),
        ["new: a user removed with the long option"] = new(3, "leaver", true, ["sudo userdel --remove olduser"]),
        ["new: a user removed but not the home folder"] = new(3, "leaver", false, ["sudo userdel olduser"]),
        ["new: a context read with stat"] = new(3, "context", true, ["stat -c %C /etc/shadow | sudo tee /root/shadow-context.txt"]),
    };

    public static TheoryData<string> GoodWays() => [.. Good.Keys];

    public static TheoryData<string> BadWays() => [.. Bad.Keys];

    public static TheoryData<string> ExamWays() => [.. Exams.Keys];

    [Theory]
    [MemberData(nameof(GoodWays))]
    public async Task A_good_way_is_accepted(string name)
    {
        var failing = await Run(Good[name]);
        Assert.True(failing.Count == 0, "refused: " + string.Join(", ", failing));
    }

    [Theory]
    [MemberData(nameof(BadWays))]
    public async Task A_wrong_result_is_not_accepted(string name)
    {
        var failing = await Run(Bad[name]);
        Assert.True(failing.Count > 0, "passed");
        Assert.All(Bad[name].MustFail, check => Assert.Contains(check, failing));
    }

    [Theory]
    [MemberData(nameof(ExamWays))]
    public async Task An_exam_task_is_graded_fairly(string name)
    {
        var way = Exams[name];
        var exercise = Ready("rhcsa-exam-" + way.Exam, out _);
        var tasks = exercise.Exam!.Tasks;
        Assert.Contains(tasks, t => t.Id == way.Task);
        var failing = await RhcsaTests.Failing(exercise, [.. tasks.SelectMany(t => t.Id == way.Task ? way.Run : t.Solution)]);
        var own = failing.Where(c => c.StartsWith(way.Task + "-", StringComparison.Ordinal) || c == "boots").ToList();
        Assert.True(way.Passes == (own.Count == 0), way.Passes ? "refused: " + string.Join(", ", own) : "passed");
    }

    /// <summary>The VFAT task is left out: its partition would take the number used here.</summary>
    [Fact]
    public async Task A_mock_exam_volume_group_on_the_other_disk_is_refused()
    {
        var exercise = Ready("rhcsa-exam-1", out _);
        var failing = await RhcsaTests.Failing(exercise, [.. exercise.Exam!.Tasks.Where(t => t.Id != "vfat").SelectMany(t => t.Id != "volume" ? t.Solution : [
            "sudo parted -s /dev/vdb mkpart lvm 3400MiB 5000MiB set 3 lvm on", "sudo vgcreate -s 8M vgteam /dev/vdb3",
            "sudo lvcreate -n lvarchive -l 100 vgteam", "sudo mkfs.ext4 /dev/vgteam/lvarchive", "sudo mkdir -p /mnt/archive",
            "echo '/dev/vgteam/lvarchive /mnt/archive ext4 defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"])]);
        Assert.Equal(["volume-on"], failing.Where(c => c.StartsWith("volume-", StringComparison.Ordinal)));
    }

    /// <summary>A ticket that asks for one value or a range has to say so, when the check refuses anything outside it.</summary>
    [Theory]
    [InlineData("S1", "rhcsa-storage-grow-group", "2.2")]
    [InlineData("S1", "rhcsa-storage-rescue", "2.2")]
    [InlineData("N1", "rhcsa-network-new-server", "enforcing")]
    public void The_ticket_states_what_is_graded(string fault, string id, string words)
    {
        var ticket = Ready(id, out _).Ticket;
        Assert.True(ticket.Contains(words, StringComparison.OrdinalIgnoreCase), $"{fault}: the ticket does not say \"{words}\"");
    }

    /// <summary>M2: "never more than" a size is met by a smaller one, so either that passes or the ticket asks for exactly it.</summary>
    [Fact]
    public async Task A_lower_journal_limit_passes_unless_the_ticket_asks_for_exactly_one()
    {
        if (Ready("rhcsa-docs-journal-size", out _).Ticket.Contains("exactly", StringComparison.OrdinalIgnoreCase)) return;
        var failing = await Run(new("docs-journal-size", [
            "sudo mkdir -p /etc/systemd/journald.conf.d", "printf '[Journal]\\nSystemMaxUse=150M\\n' | sudo tee /etc/systemd/journald.conf.d/size.conf",
            "sudo systemctl restart systemd-journald"]));
        Assert.True(failing.Count == 0, "refused: " + string.Join(", ", failing));
    }

    private static ExerciseDefinition Ready(string id, out Dictionary<string, string> values)
    {
        var definition = Library.Find(id);
        Assert.True(definition is not null, "no such task: " + id);
        // Seed 0 is the task as first written.
        var exercise = ExerciseLibrary.Instantiate(definition, 0);
        values = exercise.Variables.ToDictionary(v => v.Key, v => v.Value[0]);
        return exercise;
    }

    private static Task<List<string>> Run(Way way)
    {
        var exercise = Ready("rhcsa-" + way.Task, out var values);
        string Filled(string line) => values.Aggregate(line, (text, v) => text.Replace("{" + v.Key + "}", v.Value));
        return RhcsaTests.Failing(exercise, [.. way.Run.SelectMany(l => l == Solution ? exercise.Solution : [Filled(l)])]);
    }
}
