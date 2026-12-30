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
            "grep -E '^(chrony|polkitd):' /etc/passwd | sudo tee /root/nologin.txt"]),
        ["E5 a second command as root"] = new(1, "sudo", false, [
            "echo '%research ALL=(root) NOPASSWD: /usr/bin/systemctl, /usr/sbin/useradd' | sudo tee /etc/sudoers.d/research",
            "sudo chmod 0440 /etc/sudoers.d/research"]),
        ["E5 rules for the members instead of the group"] = new(1, "sudo", false, [
            "printf 'dana ALL=(root) NOPASSWD: /usr/bin/systemctl\\neli ALL=(root) NOPASSWD: /usr/bin/systemctl\\n' | sudo tee /etc/sudoers.d/research",
            "sudo chmod 0440 /etc/sudoers.d/research"]),
        ["sudo: a rules file others can read works too"] = new(1, "sudo", true, [
            "echo '%research ALL=(root) NOPASSWD: /usr/bin/systemctl' | sudo tee /etc/sudoers.d/research"]),
        ["sudo: the right rule, but in /etc/sudoers"] = new(1, "sudo", false, [
            "echo '%research ALL=(root) NOPASSWD: /usr/bin/systemctl' | sudo tee -a /etc/sudoers"]),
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
        // Mock exam 1.
        ["grow: to a full size, the file system on its own"] = new(1, "grow", true, ["sudo lvresize -L 1000M vg0/data", "sudo xfs_growfs /data"]),
        ["grow: the volume but not the file system"] = new(1, "grow", false, ["sudo lvextend -L +400M /dev/vg0/data"]),
        ["repo: added and switched off by hand"] = new(1, "repo", true, [
            "printf '[local-base]\\nname=a\\nbaseurl=file:///mnt/disc/BaseOS\\ngpgcheck=1\\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10\\n' | sudo tee /etc/yum.repos.d/a.repo",
            "printf '[local-apps]\\nname=b\\nbaseurl=file:///mnt/disc/AppStream/\\ngpgcheck=1\\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10\\n' | sudo tee /etc/yum.repos.d/b.repo",
            "sudo sed -i 's/^enabled=1/enabled=0/' /etc/yum.repos.d/vendor.repo"]),
        ["repo: the old one deleted"] = new(1, "repo", false, [Solution, "sudo rm /etc/yum.repos.d/vendor.repo"]),
        ["repo: the old one left on"] = new(1, "repo", false, [Solution, "sudo dnf config-manager --set-enabled vendor"]),
        ["repo: signatures not checked"] = new(1, "repo", false, [Solution, "sudo sed -i 's/^gpgcheck=1/gpgcheck=0/' /etc/yum.repos.d/disc.repo"]),
        ["flatpak: with remove, and the remote from its file name"] = new(1, "flatpak", true, [
            "sudo flatpak remove -y org.example.Timer", "sudo flatpak remote-add --if-not-exists --no-gpg-verify campus http://repo.lab.example.com/flatpak", "sudo flatpak install -y campus org.example.Calculator"]),
        ["flatpak: the old remote taken away as well"] = new(1, "flatpak", false, [Solution, "sudo flatpak remote-delete --force oldapps"]),
        ["journal: in the main file, with a smaller limit"] = new(1, "journal", true, [
            "printf '[Journal]\\nStorage=persistent\\nSystemMaxUse=250M\\n' | sudo tee /etc/systemd/journald.conf", "sudo systemctl restart systemd-journald"]),
        ["rescue: gone there with systemctl, every state listed"] = new(1, "rescue", true, [
            "sudo systemctl isolate rescue.target", "Linen-Harbor-46", "systemctl list-units -t service > /root/repair-services.txt", "systemctl default"]),
        ["rescue: the list of a normal start"] = new(1, "rescue", false, ["sudo systemctl list-units --type=service --state=running | sudo tee /root/repair-services.txt"]),
        ["rescue: saved as the default"] = new(1, "rescue", false, [
            "sudo systemctl set-default rescue.target", "sudo systemctl reboot", "boot", "Linen-Harbor-46",
            "systemctl list-units --type=service --state=running > /root/repair-services.txt", "exit"]),
        ["journal: kept, but without a limit"] = new(1, "journal", false, ["echo 'Storage=persistent' | sudo tee -a /etc/systemd/journald.conf", "sudo systemctl restart systemd-journald"]),
        ["boolean: everything allowed"] = new(1, "boolean", false, [Solution, "sudo setsebool -P httpd_can_network_connect on"]),
        ["boolean: only until a restart"] = new(1, "boolean", false, ["sudo setsebool httpd_use_nfs on"]),
        ["link2: never the default route, said outright"] = new(1, "link2", true, [
            "sudo nmcli con add type ethernet ifname enp2s0 con-name lab-net ip4 192.168.50.31/24", "sudo nmcli con mod lab-net ipv4.dns 192.168.50.1 ipv4.never-default yes", "sudo nmcli con up lab-net"]),
        ["link2: a gateway on the storage network"] = new(1, "link2", false, [Solution, "sudo nmcli con mod lab-net ipv4.gateway 192.168.50.1", "sudo nmcli con up lab-net"]),
        ["nfs: mounted when it is used"] = new(1, "nfs", true, [
            "sudo mkdir -p /mnt/projects", "echo 'serverb:/shares/projects /mnt/projects nfs4 ro,noauto,x-systemd.automount 0 0' | sudo tee -a /etc/fstab",
            "sudo systemctl daemon-reload", "sudo systemctl restart remote-fs.target"]),
        ["nfs: a start waits for serverb"] = new(1, "nfs", false, ["sudo mkdir -p /mnt/projects", "echo 'serverb:/shares/projects /mnt/projects nfs ro 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["nfs: files can be changed"] = new(1, "nfs", false, ["sudo mkdir -p /mnt/projects", "echo 'serverb:/shares/projects /mnt/projects nfs nofail 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["keys: an RSA key, copied by hand"] = new(1, "keys", true, [
            "sudo -u dana ssh-keygen -q -t rsa -N '' -f /home/dana/.ssh/id_rsa", "sudo cat /home/dana/.ssh/id_rsa.pub | ssh student@serverb 'mkdir -p -m 700 .ssh; cat >> .ssh/authorized_keys; chmod 600 .ssh/authorized_keys'", "yes", "student"]),
        ["keys: a key of student instead"] = new(1, "keys", false, ["ssh-keygen -N '' -f ~/.ssh/id_ed25519", "ssh-copy-id student@serverb", "yes", "student"]),
        ["keys: a passphrase on the key"] = new(1, "keys", false, ["sudo su - dana", "ssh-keygen -N 'long words' -f ~/.ssh/id_ed25519", "ssh-copy-id student@serverb", "yes", "student", "exit"]),
        ["time: a file of its own, asked more often"] = new(1, "time", true, [
            "sudo timedatectl set-timezone Asia/Tokyo", "sudo sed -i '/^pool/d; /^sourcedir/d' /etc/chrony.conf", "echo 'pool ntp.example.com iburst minpoll 4 maxpoll 5' | sudo tee -a /etc/chrony.conf", "sudo systemctl enable --now chronyd", "sudo systemctl restart chronyd"]),
        ["time: asked less and less often"] = new(1, "time", false, [
            "sudo timedatectl set-timezone Asia/Tokyo", "sudo sed -i 's/^pool .*/server ntp.example.com iburst/' /etc/chrony.conf", "sudo systemctl enable --now chronyd", "sudo systemctl restart chronyd"]),
        ["script: written with awk"] = new(1, "script", true, [
            "printf '#!/bin/bash\\n[ -n \"$1\" ] || { echo \"which group?\" >&2; exit 2; }\\ngrep -q \"^$1:\" /etc/group || { echo \"unknown group\" >&2; exit 3; }\\ngrep \"^$1:\" /etc/group | awk -F: \"{print \\\\$4}\" | tr \",\" \"\\\\n\" | sort | grep .\\nexit 0\\n' | sudo tee /usr/local/bin/grouplist",
            "sudo chmod 755 /usr/local/bin/grouplist"]),
        ["script: not in order"] = new(1, "script", false, [Solution, "sudo sed -i 's/ | sort$//' /usr/local/bin/grouplist"]),
        ["archive: made in the folder, as dana"] = new(1, "archive", true, [
            "cd /srv", "sudo tar --create --bzip2 --file /mnt/archive/webapp.tar.bz2 --exclude static webapp", "sudo chmod 644 /mnt/archive/webapp.tar.bz2",
            "sudo -u dana tar -xjf /mnt/archive/webapp.tar.bz2 -C /home/dana", "sudo chgrp -R research /home/dana/webapp", "cd"]),
        ["archive: static left in"] = new(1, "archive", false, ["sudo tar -cjf /mnt/archive/webapp.tar.bz2 -C /srv webapp", "sudo tar -xf /mnt/archive/webapp.tar.bz2 -C /home/dana", "sudo chown -R dana:research /home/dana/webapp"]),
        ["archive: names with the whole path"] = new(1, "archive", false, ["sudo tar -cjf /mnt/archive/webapp.tar.bz2 --exclude=/srv/webapp/static /srv/webapp", "sudo cp -r /srv/webapp /home/dana/", "sudo rm -r /home/dana/webapp/static", "sudo chown -R dana:research /home/dana/webapp"]),
        ["archive: compressed the wrong way"] = new(1, "archive", false, [Solution, "sudo tar -czf /mnt/archive/webapp.tar.bz2 -C /srv --exclude=static webapp"]),
        // Mock exam 2.
        ["remove: the partition left behind"] = new(2, "remove", false, [
            "sudo cp -a /scratch /srv/reports/old", "sudo umount /scratch", "sudo sed -i '/ \\/scratch /d' /etc/fstab", "sudo vgremove -y vgold", "sudo pvremove /dev/vdb1"]),
        ["remove: the physical volume left behind"] = new(2, "remove", false, [
            "sudo cp -a /scratch /srv/reports/old", "sudo umount /scratch", "sudo sed -i '/ \\/scratch /d' /etc/fstab", "sudo vgremove -y vgold"]),
        ["remove: the label wiped, the partition with fdisk"] = new(2, "remove", true, [
            "sudo cp -a /scratch /srv/reports/old", "sudo umount /scratch", "sudo sed -i '/ \\/scratch /d' /etc/fstab", "sudo vgremove -y vgold", "sudo wipefs -a /dev/vdb1", "printf 'd\\nw\\n' | sudo fdisk /dev/vdb"]),
        ["defaults: the accounts that were there changed too"] = new(2, "defaults", false, [Solution, "sudo chage -M 90 student"]),
        ["swap: by its UUID, in extents"] = new(2, "swap", true, [
            "sudo lvcreate -l 24 -n s1 vgapp", "sudo mkswap -L extra /dev/vgapp/s1", "echo \"UUID=$(sudo blkid -s UUID -o value /dev/vgapp/s1) swap swap defaults 0 0\" | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["swap: on a new partition"] = new(2, "swap", false, [
            "sudo parted -s /dev/vdb mkpart swap linux-swap 1537MiB 1921MiB", "sudo mkswap /dev/vdb2", "echo '/dev/vdb2 none swap defaults 0 0' | sudo tee -a /etc/fstab", "sudo swapon -a"]),
        ["remove: the files not copied"] = new(2, "remove", false, [Solution, "sudo rm -r /srv/reports/old"]),
        ["repo2: the second one left on"] = new(2, "repo", false, [Solution, "sudo dnf config-manager --set-enabled lab-apps"]),
        ["flatpak2: only the remote taken away"] = new(2, "flatpak", false, [
            "sudo flatpak remote-delete --force oldapps", "flatpak remote-add --user --no-gpg-verify own http://repo.lab.example.com/flatpak", "flatpak install --user -y own org.example.Notes"]),
        ["sshport: in the main settings file"] = new(2, "sshport", true, [
            "sudo sed -i 's/^#Port 22$/Port 22\\nPort 2202/' /etc/ssh/sshd_config", "sudo semanage port -a -t ssh_port_t -p tcp 2202", "sudo systemctl restart sshd",
            "sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 port port=2202 protocol=tcp accept'", "sudo firewall-cmd --reload"]),
        ["sshport: port 22 lost"] = new(2, "sshport", false, [Solution, "sudo sed -i '/^Port 22$/d' /etc/ssh/sshd_config.d/20-ports.conf", "sudo systemctl restart sshd"]),
        ["sshport: SELinux not told"] = new(2, "sshport", false, ["printf 'Port 22\\nPort 2202\\n' | sudo tee /etc/ssh/sshd_config.d/20-ports.conf", "sudo firewall-cmd --permanent --add-port=2202/tcp", "sudo firewall-cmd --reload"]),
        ["addresses: one property at a time"] = new(2, "addresses", true, [
            "sudo nmcli con mod storage ipv4.addresses '192.168.50.20/24,192.168.50.144/24'", "sudo nmcli con mod storage ipv6.addresses fd00:50::144/64 ipv6.method manual", "sudo nmcli con mod storage +ipv4.dns-search plant.example", "sudo nmcli con up storage"]),
        ["addresses: the old one replaced"] = new(2, "addresses", false, [
            "sudo nmcli con mod storage ipv4.addresses 192.168.50.144/24 ipv6.addresses fd00:50::144/64 ipv6.method manual ipv4.dns-search plant.example", "sudo nmcli con up storage"]),
        ["shares: in the master file, over NFS 4"] = new(2, "shares", true, [
            "sudo sed -i '1i /projects /etc/auto.shares --timeout=60' /etc/auto.master", "echo '* -fstype=nfs4,rw serverb:/shares/&' | sudo tee /etc/auto.shares", "sudo systemctl enable --now autofs"]),
        ["shares: only the ones there today"] = new(2, "shares", false, [
            "echo '/projects /etc/auto.projects' | sudo tee /etc/auto.master.d/projects.autofs", "printf 'atlas -rw serverb:/shares/atlas\\nborealis -rw serverb:/shares/borealis\\n' | sudo tee /etc/auto.projects", "sudo systemctl enable --now autofs"]),
        ["grub: only the default kernel"] = new(2, "grub", false, [
            "sudo sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=12/' /etc/default/grub", "sudo grub2-mkconfig -o /boot/grub2/grub.cfg", "sudo grubby --update-kernel=DEFAULT --remove-args=mitigations=off"]),
        ["shelve: a loop that counts"] = new(2, "shelve", true, [
            "printf '#!/bin/bash\\ncd \"$1\" || exit 1\\n[ -d old ] || mkdir old\\nn=0\\nwhile IFS= read -r f; do\\n  mv \"$f\" old/\\n  n=$((n+1))\\ndone < <(find . -maxdepth 1 -type f -mtime +\"$2\")\\necho \"$n files moved\"\\n' | sudo tee /usr/local/bin/shelve",
            "sudo chmod 755 /usr/local/bin/shelve", "sudo /usr/local/bin/shelve /srv/queue 30"]),
        ["shelve: files of other folders moved too"] = new(2, "shelve", false, [
            "printf '#!/bin/bash\\nmkdir -p \"$1/old\"\\ncount=$(find \"$1\" -type f -mtime +\"$2\" | wc -l)\\nfind \"$1\" -type f -mtime +\"$2\" -exec mv {} \"$1/old/\" \\\\;\\necho \"$count files moved\"\\n' | sudo tee /usr/local/bin/shelve",
            "sudo chmod 755 /usr/local/bin/shelve", "sudo /usr/local/bin/shelve /srv/queue 30"]),
        ["shelve: never run"] = new(2, "shelve", false, [Solution, "sudo sh -c 'mv /srv/queue/old/* /srv/queue/'"]),
        ["nice: always started again"] = new(2, "nice", true, [
            "sudo sed -i 's/^\\[Service\\]$/[Service]\\nNice=12\\nRestart=always\\nRestartSec=2/' /etc/systemd/system/media-pack.service", "sudo systemctl daemon-reload", "sudo systemctl restart media-pack"]),
        ["nice: not started again"] = new(2, "nice", false, [Solution, "sudo sed -i '/^Restart=/d' /etc/systemd/system/media-pack.service.d/nice.conf", "sudo systemctl daemon-reload", "sudo systemctl restart media-pack"]),
        ["site: owned by a member's group with new files kept in it"] = new(2, "site", true, [Solution, "sudo chmod 2775 /srv/portal"]),
        ["site: open to everybody"] = new(2, "site", false, [Solution, "sudo chmod 777 /srv/portal"]),
        ["depot: files found another way"] = new(2, "depot", true, [
            "sudo find /srv/depot -type f -perm /002 -print0 | sudo xargs -0 chmod o-w", "sudo find /srv/depot -group trainees | while read -r f; do sudo chgrp crew \"$f\"; done", "sudo sh -c 'find /srv/depot -type f -perm /4000 | sort > /root/setuid.txt'"]),
        ["depot: folders changed as well"] = new(2, "depot", false, [Solution, "sudo chmod -R o-w /srv/depot"]),
        ["inbox: with letters"] = new(2, "inbox", true, ["sudo install -d -o root -g crew /srv/inbox", "sudo chmod u=rwx,g=rwxs,o=wx,+t /srv/inbox"]),
        ["inbox: everybody can look"] = new(2, "inbox", false, ["sudo install -d -g crew -m 3777 /srv/inbox"]),
        ["inbox: anybody can delete"] = new(2, "inbox", false, ["sudo install -d -g crew -m 2773 /srv/inbox"]),
        ["runfolder: made once by hand"] = new(2, "runfolder", false, ["sudo install -d -g crew -m 770 /run/crewtool"]),
        ["keysonly: in the main settings file"] = new(2, "keysonly", true, [
            "ssh-keygen -N '' -t rsa -f ~/.ssh/id_rsa", "ssh-copy-id student@serverb", "yes", "student", "ssh student@serverb", "sudo sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config", "sudo systemctl restart sshd", "exit"]),
        ["keysonly: passwords still taken"] = new(2, "keysonly", false, ["ssh-keygen -N '' -f ~/.ssh/id_ed25519", "ssh-copy-id student@serverb", "yes", "student"]),
        ["patch: upgraded, the name without its architecture"] = new(2, "patch", true, ["sudo dnf upgrade -y expat", "rpm -q --qf '%{NAME}-%{VERSION}-%{RELEASE}\\n' expat | sudo tee /root/patched.txt"]),
        ["patch: the old name written down"] = new(2, "patch", false, ["rpm -q expat | sudo tee /root/patched.txt", "sudo dnf update -y expat"]),
        // Mock exam 3.
        ["login: with chsh and chage"] = new(3, "login", true, ["sudo chsh -s /bin/bash gwen", "sudo chage -E -1 gwen", "sudo chown -R gwen:gwen /home/gwen"]),
        ["login: a home folder for everybody"] = new(3, "login", false, ["sudo usermod -s /bin/bash -e '' gwen", "sudo chmod 777 /home/gwen"]),
        ["repo3: a new file instead"] = new(3, "repo", true, [
            "sudo rm /etc/yum.repos.d/media.repo", "printf '[b]\\nname=b\\nbaseurl=file:///mnt/disc/BaseOS\\ngpgcheck=1\\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10\\n[a]\\nname=a\\nbaseurl=file:///mnt/disc/AppStream\\ngpgcheck=1\\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10\\n' | sudo tee /etc/yum.repos.d/disc.repo",
            "sudo sed -i 's/^excludepkgs=/#&/' /etc/dnf/dnf.conf", "sudo dnf install -y unzip lftp"]),
        ["repo3: signatures not checked"] = new(3, "repo", false, [Solution, "sudo sed -i 's/^gpgcheck=1/gpgcheck=0/' /etc/yum.repos.d/media.repo"]),
        ["time3: nobody preferred"] = new(3, "time", false, [Solution, "sudo sed -i 's/ prefer$//' /etc/chrony.conf", "sudo systemctl restart chronyd"]),
        ["time3: the old pool kept"] = new(3, "time", false, [Solution, "echo 'pool 2.rocky.pool.ntp.org iburst' | sudo tee -a /etc/chrony.conf", "sudo systemctl restart chronyd"]),
        ["journal3: a month"] = new(3, "journal", true, [
            "printf '[Journal]\\nStorage=persistent\\nMaxRetentionSec=1month\\n' | sudo tee /etc/systemd/journald.conf", "sudo systemctl restart systemd-journald"]),
        ["lines: the old one still comes up"] = new(3, "lines", false, [
            "sudo nmcli con mod line-b connection.autoconnect yes connection.autoconnect-priority 10 ipv4.dns 192.168.50.1", "sudo nmcli con up line-b"]),
        ["lines: the old one deleted"] = new(3, "lines", false, [Solution, "sudo nmcli con delete line-a"]),
        ["autofiles: written anew"] = new(3, "autofiles", true, [
            "sudo rm /etc/auto.master.d/files.autofs /etc/auto.files", "echo '/- /etc/auto.direct' | sudo tee /etc/auto.master.d/direct.autofs",
            "printf '/files/manuals -fstype=nfs4,ro serverb:/shares/manuals\\n/files/drop -fstype=nfs4,rw serverb:/shares/drop\\n' | sudo tee /etc/auto.direct", "sudo systemctl enable --now autofs"]),
        ["autofiles: both can be changed"] = new(3, "autofiles", false, [Solution, "sudo sed -i 's/ -ro / -rw /' /etc/auto.files", "sudo systemctl restart autofs"]),
        ["nickname: with the address"] = new(3, "nickname", true, [
            "ssh-keygen -q -N '' -f ~/.ssh/depot", "ssh student@serverb", "yes", "student", "sudo rm /etc/ssh/sshd_config.d/10-lab.conf", "sudo systemctl restart sshd", "exit",
            "ssh-copy-id -i ~/.ssh/depot operator1@serverb", "redhat-lab", "printf 'Host depot\\nHostname 172.25.250.11\\nUser operator1\\nIdentityFile /home/student/.ssh/depot\\nIdentitiesOnly yes\\nStrictHostKeyChecking accept-new\\n' > ~/.ssh/config", "chmod 600 ~/.ssh/config"]),
        ["nickname: no key named"] = new(3, "nickname", false, [Solution, "sed -i '/IdentityFile/d' ~/.ssh/config"]),
        ["pulse: counted from the last run"] = new(3, "pulse", true, [
            "sudo useradd --system --shell /usr/sbin/nologin pulse", "sudo mkdir /var/lib/pulse", "sudo touch /var/lib/pulse/pulse.log", "sudo chown -R pulse:oncall /var/lib/pulse", "sudo chmod 750 /var/lib/pulse", "sudo chmod 640 /var/lib/pulse/pulse.log",
            "printf '[Service]\\nUser=pulse\\nType=oneshot\\nExecStart=/usr/local/bin/pulse\\n' | sudo tee /etc/systemd/system/pulse.service",
            "printf '[Timer]\\nOnBootSec=1min\\nOnUnitActiveSec=20min\\n[Install]\\nWantedBy=timers.target\\n' | sudo tee /etc/systemd/system/pulse.timer", "sudo systemctl daemon-reload", "sudo systemctl enable --now pulse.timer"]),
        ["pulse: run by root"] = new(3, "pulse", false, [Solution, "sudo sed -i '/^User=/d' /etc/systemd/system/pulse.service", "sudo systemctl daemon-reload"]),
        ["pulse: everybody can read the log"] = new(3, "pulse", false, [Solution, "sudo chmod 755 /var/lib/pulse", "sudo chmod 644 /var/lib/pulse/pulse.log"]),
        ["hits: with grep over all files"] = new(3, "hits", true, [
            "printf '#!/bin/bash\\n[ $# -eq 2 ] || { echo \"two arguments, please\" >&2; exit 2; }\\n[ -d \"$1\" ] || { echo \"no folder $1\" >&2; exit 3; }\\ncd \"$1\"\\nfor f in *.log; do\\n  [ -f \"$f\" ] || continue\\n  n=$(grep -i \"$2\" \"$f\" | wc -l)\\n  if [ $n -ne 0 ]; then echo \"$f: $n\"; fi\\ndone\\n' | sudo tee /usr/local/bin/hits",
            "sudo chmod +x /usr/local/bin/hits"]),
        ["hits: every word counted instead of the lines"] = new(3, "hits", false, [Solution, "sudo sed -i 's/grep -ic -- \"$2\" \"$file\"/grep -io -- \"$2\" \"$file\" | wc -l/' /usr/local/bin/hits"]),
        ["handbook: open to everybody"] = new(3, "handbook", false, ["sudo chmod -R 777 /srv/handbook"]),
        ["start: atd only stopped"] = new(3, "start", false, ["sudo systemctl set-default multi-user.target", "sudo systemctl disable --now atd"]),
        ["feed: with cat and a pipe"] = new(3, "feed", true, [
            "cat /srv/stock/parts.txt | stockcheck 2>>parts-bad.txt >parts-good.txt", "grep -E '^[A-Z]{2}-(.*[0-9])?$' /srv/stock/parts.txt | grep '[0-9]$' | wc -l > parts-count.txt"]),
        ["feed: the old line lost"] = new(3, "feed", false, [Solution, "stockcheck < /srv/stock/parts.txt 2> ~/parts-bad.txt > ~/parts-good.txt"]),
        ["exchange: with rsync"] = new(3, "exchange", true, [
            "sudo rsync -a student@serverb:/srv/forms/ /srv/shared/forms/", "yes", "student", "rsync -a --mkpath /etc/fstab /etc/hosts student@serverb:/home/student/servera/", "yes", "student"]),
        ["exchange: the times lost"] = new(3, "exchange", false, [Solution, "sudo touch /srv/shared/forms/order.txt"]),
        ["exchange: copied too early"] = new(3, "exchange", false, [Solution, "echo '172.25.250.12 late.lab.example' | sudo tee -a /etc/hosts"]),
        ["leaver: one file at a time"] = new(3, "leaver", true, ["sudo chown gwen: /srv/plans/budget.txt '/opt/tools/old plan.txt'", "sudo userdel --remove olduser"]),
        ["leaver: the home folder left behind"] = new(3, "leaver", false, ["sudo find /srv /opt -user olduser -exec chown gwen {} +", "sudo userdel olduser"]),
        ["leaver: a file forgotten"] = new(3, "leaver", false, ["sudo chown gwen /srv/plans/budget.txt", "sudo userdel -r olduser"]),
        ["sudo: an editor as well"] = new(1, "sudo", false, ["echo '%research ALL=(root) NOPASSWD: /usr/bin/systemctl, /usr/bin/vi' | sudo tee /etc/sudoers.d/research"]),
        ["volume: a small part of the disk"] = new(1, "volume", false, ["sudo parted -s /dev/vdc mklabel gpt mkpart lvm 1MiB 1025MiB set 1 lvm on", "sudo vgcreate -s 8M vgteam /dev/vdc1", "sudo lvcreate -y -n lvarchive -l 100 vgteam", "sudo mkfs.ext4 /dev/vgteam/lvarchive", "sudo mkdir -p /mnt/archive", "echo '/dev/vgteam/lvarchive /mnt/archive ext4 defaults 0 0' | sudo tee -a /etc/fstab", "sudo mount -a"]),
        ["flatpak: the app from the old remote"] = new(1, "flatpak", false, ["sudo flatpak remote-add --no-gpg-verify campus http://repo.lab.example.com/flatpak", "sudo flatpak install -y oldapps org.example.Calculator", "sudo flatpak uninstall -y org.example.Timer"]),
        ["boolean: one more allowed"] = new(1, "boolean", false, [Solution, "sudo setsebool -P httpd_can_network_relay on"]),
        ["archive: static left in, but empty"] = new(1, "archive", false, ["sudo tar -cjf /mnt/archive/webapp.tar.bz2 -C /srv --exclude='webapp/static/*' webapp", "sudo tar -xf /mnt/archive/webapp.tar.bz2 -C /home/dana", "sudo rm -rf /home/dana/webapp/static", "sudo chown -R dana:research /home/dana/webapp"]),
        ["cronaccess: the ones there today kept out"] = new(2, "cronaccess", false, ["printf 'student\\nkofi\\n' | sudo tee /etc/cron.deny"]),
        ["repo2: the second one not checked"] = new(2, "repo", false, [Solution, "sudo sed -i '/lab-apps/,$ s/gpgcheck=1/gpgcheck=0/' /etc/yum.repos.d/lab.repo"]),
        ["runfolder: with the group kept for new files"] = new(2, "runfolder", true, ["echo 'd /run/crewtool 2770 root crew -' | sudo tee /etc/tmpfiles.d/crewtool.conf"]),
        ["temp: only the password locked"] = new(2, "temp", false, ["sudo chage -E 2030-06-30 kofi", "sudo usermod -L tomas"]),
        ["keysonly: for one account only"] = new(2, "keysonly", false, ["ssh-keygen -N \"\" -f ~/.ssh/id_ed25519", "ssh-copy-id student@serverb", "yes", "student", "ssh student@serverb", "printf 'Match User student\\n    PasswordAuthentication no\\n' | sudo tee /etc/ssh/sshd_config.d/99-keys-only.conf", "sudo systemctl reload sshd", "exit"]),
        ["site: others made members"] = new(2, "site", false, [Solution, "sudo usermod -aG crew student"]),
        ["timer: not as root"] = new(2, "timer", false, [Solution, "sudo sed -i 's/^Type=oneshot/&\\nUser=student/' /etc/systemd/system/stock-sync.service", "sudo systemctl daemon-reload"]),
        ["sshport: port 22 shut in the firewall"] = new(2, "sshport", false, [Solution, "sudo firewall-cmd --permanent --remove-service=ssh", "sudo firewall-cmd --reload"]),
        ["restrict: open to the neighbours too"] = new(2, "restrict", false, ["sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=172.25.250.0/28 port port=5432 protocol=tcp accept'", "sudo firewall-cmd --reload"]),
        ["rename: a new account with the old files"] = new(2, "rename", false, ["sudo cp -a /home/rbell /home/rreyes", "sudo userdel -r rbell", "sudo useradd -M -G audit rreyes", "sudo chown -R rreyes:rreyes /home/rreyes"]),
        ["ops: one person made an administrator"] = new(3, "ops", false, ["sudo groupadd -g 4600 oncall", "sudo usermod -aG oncall,wheel gwen"]),
        ["ops: the other group lost"] = new(3, "ops", false, ["sudo groupadd -g 4600 oncall", "sudo usermod -G oncall gwen", "echo '%oncall ALL=(ALL) ALL' | sudo tee /etc/sudoers.d/oncall"]),
        ["repo3: the obstacle gone round once"] = new(3, "repo", false, ["sudo sed -i 's|file://mnt|file:///mnt|; s/^gpgcheck=0/gpgcheck=1/; s/^mirrorlist=/baseurl=/' /etc/yum.repos.d/media.repo", "sudo dnf install -y --disableexcludes=all unzip lftp"]),
        ["time3: DHCP's time servers switched off for every connection"] = new(3, "time", true, ["echo PEERNTP=no | sudo tee -a /etc/sysconfig/network", "sudo sed -i 's/^pool .*/server time.example.com iburst prefer\\nserver ntp.example.com iburst/' /etc/chrony.conf", "sudo systemctl enable --now chronyd", "sudo systemctl restart chronyd"]),
        ["time3: what DHCP offers still taken"] = new(3, "time", false, ["sudo sed -i 's/^pool .*/server time.example.com iburst prefer\\nserver ntp.example.com iburst/' /etc/chrony.conf", "sudo systemctl enable --now chronyd", "sudo systemctl restart chronyd"]),
        ["hits: too many arguments let pass"] = new(3, "hits", false, [Solution, "sudo sed -i 's/ -ne 2 / -lt 2 /' /usr/local/bin/hits"]),
        ["handbook: members can remove chapters"] = new(3, "handbook", false, [Solution, "sudo chmod 770 /srv/handbook/chapters"]),
        ["handbook: new files stay with their maker"] = new(3, "handbook", false, [Solution, "sudo chmod g-s /srv/handbook/drafts"]),
        ["nickname: another key"] = new(3, "nickname", false, ["ssh student@serverb", "yes", "student", "sudo sed -i '/^DenyUsers/d' /etc/ssh/sshd_config.d/10-lab.conf", "sudo systemctl reload sshd", "exit", "ssh-keygen -N \"\" -f ~/.ssh/id_ed25519", "ssh-copy-id operator1@serverb", "redhat-lab", "printf 'Host depot\\n  HostName serverb\\n  User operator1\\n' >> ~/.ssh/config", "chmod 600 ~/.ssh/config"]),
        ["new: a context read with stat"] = new(3, "context", true, ["stat -c %C /etc/shadow | sudo tee /root/shadow-context.txt"]),
        ["second: swap swap found by its label"] = new(1, "swap", true, ["sudo parted -s /dev/vdb mkpart primary linux-swap 2049MiB 2817MiB", "sudo mkswap -L extra /dev/vdb2", "echo 'LABEL=extra swap swap defaults 0 0' | sudo tee -a /etc/fstab", "sudo systemctl daemon-reload", "sudo swapon /dev/vdb2"]),
        ["second: volume the disk marked first, size given in MiB"] = new(1, "volume", true, ["sudo pvcreate /dev/vdc", "sudo vgcreate --physicalextentsize 8M vgteam /dev/vdc", "sudo lvcreate -y --name lvarchive --size 800M vgteam", "sudo mkfs -t ext4 /dev/vgteam/lvarchive", "sudo mkdir /mnt/archive", "echo '/dev/mapper/vgteam-lvarchive /mnt/archive ext4 defaults 1 2' | sudo tee -a /etc/fstab", "sudo systemctl daemon-reload", "sudo mount /mnt/archive"]),
        ["second: vfat the label given afterwards"] = new(1, "vfat", true, ["sudo parted -s /dev/vdb mkpart primary fat32 2817MiB 3329MiB", "sudo mkfs -t vfat /dev/vdb3", "sudo fatlabel /dev/vdb3 TRANSFER", "sudo mkdir /mnt/transfer", "echo '/dev/disk/by-label/TRANSFER /mnt/transfer vfat defaults 0 2' | sudo tee -a /etc/fstab", "sudo systemctl daemon-reload", "sudo mount /mnt/transfer"]),
        ["second: team groups given later, passwords typed"] = new(1, "team", true, ["sudo groupadd --gid 4400 research", "sudo useradd dana", "sudo usermod -u 3201 dana", "sudo useradd eli", "sudo gpasswd -M dana,eli research", "sudo useradd svcbackup", "sudo usermod -s /usr/sbin/nologin svcbackup", "sudo passwd dana", "Quartz-Meadow-58", "Quartz-Meadow-58", "sudo passwd eli", "Quartz-Meadow-58", "Quartz-Meadow-58", "sudo passwd svcbackup", "Quartz-Meadow-58", "Quartz-Meadow-58"]),
        ["second: umask in the file read at login"] = new(1, "umask", true, ["echo 'umask 0027' | sudo tee -a /home/dana/.bash_profile"]),
        ["second: aging set with passwd"] = new(1, "aging", true, ["sudo passwd -x 30 -n 1 -w 7 sam"]),
        ["second: packages one after the other"] = new(1, "packages", true, ["sudo dnf -y install whois", "sudo dnf -y install dos2unix", "sudo dnf -y erase nano"]),
        ["second: cron in the system crontab folder"] = new(1, "cron", true, ["echo '10 22 * * * sam /usr/local/bin/team-report' | sudo tee /etc/cron.d/team-report"]),
        ["second: slow stopped, then masked"] = new(1, "slow", true, ["sudo systemctl stop indexer", "sudo systemctl disable indexer", "sudo systemctl mask indexer", "echo 'indexer' | sudo tee /root/runaway.txt", "sudo systemctl start tuned", "sudo systemctl enable tuned", "sudo tuned-adm profile throughput-performance"]),
        ["second: grep read field by field with awk"] = new(1, "grep", true, ["awk -F: '$7 == \"/sbin/nologin\"' /etc/passwd | sudo tee /root/nologin.txt"]),
        ["second: links made with cp -l and as root"] = new(1, "links", true, ["sudo cp -l /etc/services /root/services.keep", "sudo ln -s /var/log/ /home/student/logs"]),
        ["second: page the whole folder relabelled, port opened now and saved"] = new(1, "page", true, ["sudo restorecon -R /var/www/html", "sudo firewall-cmd --add-port=8008/tcp", "sudo firewall-cmd --runtime-to-permanent"]),
        ["second: boolean set with semanage"] = new(1, "boolean", true, ["sudo semanage boolean -m --on httpd_use_nfs"]),
        ["second: name written into the files"] = new(1, "name", true, ["echo build7.lab.example | sudo tee /etc/hostname", "sudo hostname build7.lab.example", "sudo sed -i '$a 172.25.250.11   files.lab.example files' /etc/hosts"]),
        ["second: appvol label given afterwards, size in MiB"] = new(2, "appvol", true, ["sudo parted -s /dev/vdb mkpart primary 1MiB 1551MiB", "sudo parted -s /dev/vdb set 1 lvm on", "sudo pvcreate /dev/vdb1", "sudo vgcreate -s 16M vgapp /dev/vdb1", "sudo lvcreate -y -n apps -L 1G vgapp", "sudo mkfs.xfs /dev/vgapp/apps", "sudo xfs_admin -L APPS /dev/vgapp/apps", "sudo mkdir /srv/apps", "echo '/dev/disk/by-label/APPS /srv/apps xfs defaults 0 0' | sudo tee -a /etc/fstab", "sudo systemctl daemon-reload", "sudo mount /srv/apps"]),
        ["second: growrep volume first, then the file system"] = new(2, "growrep", true, ["sudo lvextend -L 1500M /dev/vgdata/reports", "sudo resize2fs /dev/vgdata/reports"]),
        ["second: defaults lines rewritten with other spacing, account made with its password typed"] = new(2, "defaults", true, ["sudo sed -i -e 's/^PASS_MAX_DAYS.*/PASS_MAX_DAYS\\t90/' -e 's/^PASS_WARN_AGE.*/PASS_WARN_AGE\\t14/' /etc/login.defs", "sudo useradd -m noor", "sudo passwd noor", "Cedar-Valley-73", "Cedar-Valley-73"]),
        ["second: rename in two steps"] = new(2, "rename", true, ["sudo usermod -l rreyes rbell", "sudo usermod -m -d /home/rreyes rreyes"]),
        ["second: repo two files, the second named by its repo id"] = new(2, "repo", true, ["printf '[os]\\nname=os\\nbaseurl=http://repo.lab.example.com/rocky/BaseOS/\\ngpgcheck=1\\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10\\n' | sudo tee /etc/yum.repos.d/os.repo", "printf '[apps]\\nname=apps\\nbaseurl=http://repo.lab.example.com/rocky/AppStream/\\nenabled=0\\ngpgcheck=1\\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-10\\n' | sudo tee /etc/yum.repos.d/apps.repo", "sudo dnf -y --enablerepo=apps install bc lftp"]),
        ["second: flatpak removed with its settings, the remote added first"] = new(2, "flatpak", true, ["flatpak --user remote-add --no-gpg-verify mine http://repo.lab.example.com/flatpak", "flatpak --user install -y mine org.example.Notes", "sudo flatpak uninstall -y --system org.example.Notes", "sudo flatpak remote-delete --system --force oldapps"]),
        ["second: timer counted from the start of the machine"] = new(2, "timer", true, ["printf '[Service]\\nType=oneshot\\nExecStart=/usr/local/bin/stock-sync\\n' | sudo tee /etc/systemd/system/stock.service", "printf '[Timer]\\nOnBootSec=15min\\nOnUnitActiveSec=15min\\n\\n[Install]\\nWantedBy=timers.target\\n' | sudo tee /etc/systemd/system/stock.timer", "sudo systemctl daemon-reload", "sudo systemctl enable --now stock.timer"]),
        ["second: cronaccess root named as well"] = new(2, "cronaccess", true, ["printf 'root\\nnoor\\n' | sudo tee /etc/cron.allow"]),
        ["second: errors the unit's full name and the priority as a number"] = new(2, "errors", true, ["sudo sh -c 'journalctl --no-pager -u billing-run.service -p 3 > /root/billing-run-errors.txt'"]),
        ["second: links the second name removed, then made again"] = new(2, "links", true, ["sudo rm -f /srv/tools/get-data", "sudo ln /srv/tools/fetch-data /srv/tools/get-data", "rm /home/student/units", "ln -s /etc/systemd/system/ /home/student/units"]),
        ["second: grub both in the defaults file and with grubby"] = new(2, "grub", true, ["sudo sed -i 's/ *mitigations=off//; s/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=\"12\"/' /etc/default/grub", "for k in /boot/vmlinuz-*; do sudo grubby --update-kernel=$k --remove-args=\"mitigations=off\"; done", "sudo grub2-mkconfig -o /boot/grub2/grub.cfg"]),
        ["second: root everything in the first shell"] = new(3, "root", true, ["reboot", "e", "rw init=/bin/bash", "boot", "passwd", "Copper-Lantern-27", "Copper-Lantern-27", "echo 'student ALL=(ALL) NOPASSWD: ALL' > /etc/sudoers.d/student", "chmod 0440 /etc/sudoers.d/student", "touch /.autorelabel", "exec /sbin/init"]),
        ["second: grow volume first, then the file system"] = new(3, "grow", true, ["sudo parted -s /dev/vdb mkpart primary 702MiB 2752MiB", "sudo parted -s /dev/vdb set 2 lvm on", "sudo pvcreate /dev/vdb2", "sudo vgextend vgsrv /dev/vdb2", "sudo lvextend -L 2048M /dev/vgsrv/shared", "sudo xfs_growfs /srv/shared"]),
        ["second: swap swap found by its label"] = new(3, "swap", true, ["sudo parted -s /dev/vdc mklabel gpt", "sudo parted -s /dev/vdc mkpart primary linux-swap 1MiB 1025MiB", "sudo mkswap -L more /dev/vdc1", "echo 'LABEL=more swap swap defaults 0 0' | sudo tee -a /etc/fstab", "sudo systemctl daemon-reload", "sudo swapon LABEL=more"]),
        ["second: ops the group filled with gpasswd, any user and group"] = new(3, "ops", true, ["sudo groupadd oncall -g 4600", "sudo gpasswd -a gwen oncall", "echo '%oncall ALL=(ALL:ALL) ALL' | sudo tee /etc/sudoers.d/10-oncall"]),
        ["second: umask in both files of the system"] = new(3, "umask", true, ["sudo sed -i '$a umask 027' /etc/profile", "sudo sed -i '$a umask 027' /etc/bashrc"]),
        ["second: stubborn edited as sam, ended by its number"] = new(3, "stubborn", true, ["sudo -u sam crontab -l | sed '/log-scraper/d' > /tmp/left", "sudo crontab -u sam /tmp/left", "sudo kill -KILL $(pgrep -f -u sam log-scraper)"]),
        ["second: cron the days by name, in the system crontab folder"] = new(3, "cron", true, ["echo '40 1 * * mon-fri sam /usr/local/bin/backup-check' | sudo tee /etc/cron.d/backup-check"]),
        ["second: time the lines typed at the end"] = new(3, "time", true, ["sudo sed -i -e '/^pool/d' -e '/^sourcedir/d' /etc/chrony.conf", "printf 'server ntp.example.com iburst\\nserver time.example.com prefer iburst\\n' | sudo tee -a /etc/chrony.conf", "sudo systemctl enable chronyd", "sudo systemctl restart chronyd"]),
        ["second: web another web type, port opened now and saved"] = new(3, "web", true, ["sudo semanage fcontext -a -t httpd_sys_rw_content_t '/srv/status(/.*)?'", "sudo restorecon -R /srv/status", "sudo semanage port --add --type http_port_t --proto tcp 84", "sudo systemctl enable httpd", "sudo systemctl start httpd", "sudo firewall-cmd --add-port=84/tcp", "sudo firewall-cmd --runtime-to-permanent"]),
        ["second: lines the name server added, the other one taken down first"] = new(3, "lines", true, ["sudo nmcli con mod line-b +ipv4.dns 192.168.50.1 connection.autoconnect yes connection.autoconnect-priority 10", "sudo nmcli con mod line-a autoconnect no", "sudo nmcli con down line-a", "sudo nmcli con up line-b"]),
        ["second: handbook letters instead of numbers"] = new(3, "handbook", true, ["sudo chgrp -R editors /srv/handbook", "sudo chmod u=rwx,g=rx,o= /srv/handbook", "sudo chmod g+rw,o= /srv/handbook/index.txt", "sudo chmod g=r,o= /srv/handbook/chapters/one.txt", "sudo chmod g+rx,g-w /srv/handbook/chapters", "sudo chmod g+rwxs,o= /srv/handbook/drafts"]),
        ["second: start linked by hand"] = new(3, "start", true, ["sudo ln -sf /usr/lib/systemd/system/multi-user.target /etc/systemd/system/default.target", "sudo systemctl stop atd", "sudo systemctl mask atd"]),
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
        var failing = await RhcsaTests.Failing(exercise, [.. tasks.SelectMany(t => t.Id == way.Task ? way.Run.SelectMany(l => l == Solution ? t.Solution : [l]) : t.Solution)]);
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

    /// <summary>Work that needs no root still counts when the root password was never recovered, as it would on a real server.</summary>
    [Fact]
    public async Task What_student_can_do_counts_while_root_is_locked()
    {
        var exercise = Ready("rhcsa-exam-3", out _);
        var failing = await RhcsaTests.Failing(exercise, exercise.Exam!.Tasks.Single(t => t.Id == "feed").Solution);
        Assert.DoesNotContain(failing, c => c.StartsWith("feed-", StringComparison.Ordinal));
        Assert.Contains("root-1", failing);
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
