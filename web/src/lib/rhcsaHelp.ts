/**
 * What to read for an RHCSA task: its lesson, and the manual pages that hold what it needs, as in the exam, where the
 * manual is all there is. The first row that fits a task's id (without "rhcsa-") counts, so a narrow one stands above a wide one.
 * Every lesson a task needs is named (the lessons that list the task under "practice" are added by themselves).
 * A row names the subject only. Where finding the page is the task itself, or the fault is unknown, there are no pages.
 */
const HELP: [task: RegExp, lessons: string[], pages: string[]][] = [
  [/^exam-/, [], []],
  // Days 1 to 3 of the plan: tasks that need more than their subject's row below says.
  [/^files-first-folder/, ['files'], ['cp(1)', 'mv(1)', 'mkdir(1)']],
  [/^files-first-edit/, ['editing'], ['vim(1)']],
  [/^docs-account/, ['documentation', 'users'], []],
  [/^docs-info-page/, ['documentation', 'redirection', 'grep'], []],
  [/^docs-password-policy/, ['documentation', 'users', 'editing'], []],
  [/^tools-redirect/, ['redirection', 'files'], ['bash(1)']],
  [/^tools-(grep-logs|failed-logins)/, ['redirection', 'grep'], ['grep(1)', 'regex(7)']],
  [/^tools-(first-archive|archives|restore)/, ['files', 'archives'], ['tar(1)', 'gzip(1)']],
  [/^users-(password-aging|leavers)/, ['users'], ['useradd(8)', 'usermod(8)', 'chage(1)', 'groupadd(8)']],
  [/^users-defaults/, ['users', 'editing'], ['useradd(8)', 'usermod(8)', 'chage(1)', 'groupadd(8)']],
  [/^users-group-changes/, ['groups'], ['useradd(8)', 'usermod(8)', 'chage(1)', 'groupadd(8)']],
  [/^users-sudo-commands/, ['sudo'], ['sudoers(5)', 'visudo(8)']],
  [/^docs-|^tools-docs/, ['documentation'], []],
  [/^software-first-repo|-repo$/, ['repositories'], ['dnf.conf(5)', 'dnf(8)']],
  [/^software-new-developer/, ['repositories', 'users', 'special-permissions', 'sudo'], ['dnf.conf(5)', 'useradd(8)', 'sudoers(5)']],
  [/^software-(first-)?flatpak/, ['flatpak'], ['flatpak(1)', 'flatpak-remote-add(1)', 'flatpak-install(1)']],
  [/^software-(queries|local-rpm)/, ['rocky-rpm'], ['rpm(8)', 'dnf(8)']],
  [/^software-/, ['repositories'], ['dnf(8)']],
  [/^scripts-(first-script|sysreport|path-type)/, ['script-basics'], ['bash(1)', 'test(1)']],
  [/^scripts-/, ['script-basics', 'script-loops'], ['bash(1)', 'test(1)']],
  [/^storage-.*swap|^storage-failing-disk/, ['swap', 'volumes'], ['mkswap(8)', 'swapon(8)', 'fstab(5)']],
  [/^storage-(first-partition|partitions|add-partition|relabel)/, ['partitions', 'filesystems'], ['parted(8)', 'fdisk(8)', 'mkfs.xfs(8)', 'fstab(5)']],
  [/^storage-(emergency|will-not-start|rescue)/, ['boot-recovery', 'filesystems'], ['fstab(5)']],
  [/^storage-/, ['volumes', 'filesystems'], ['lvm(8)', 'lvcreate(8)', 'lvextend(8)', 'fstab(5)']],
  [/^files-.*link/, ['links'], ['ln(1)']],
  [/^files-vfat/, ['partitions', 'filesystems'], ['parted(8)', 'mkfs.vfat(8)', 'fstab(5)']],
  [/^files-(ext4|grow-ext4)/, ['filesystems', 'volumes'], ['fstab(5)', 'mkfs.ext4(8)', 'lvextend(8)']],
  [/^files-(team|first-shared)/, ['special-permissions', 'groups'], ['chmod(1)', 'chown(1)']],
  [/^files-/, ['permissions'], ['chmod(1)', 'chown(1)', 'find(1)']],
  [/^deploy-at/, ['scheduling'], ['at(1)']],
  [/^deploy-collect-report/, ['scheduling', 'ssh-keys'], ['crontab(5)', 'ssh-keygen(1)']],
  [/^deploy-.*(cron|report)/, ['scheduling'], ['crontab(5)', 'crontab(1)']],
  [/^deploy-.*timer|^deploy-broken-backup/, ['timers', 'services'], ['systemd.timer(5)', 'systemd.time(7)']],
  [/^deploy-.*service/, ['services'], ['systemctl(1)']],
  [/^deploy-time/, ['time'], ['timedatectl(1)', 'chrony.conf(5)']],
  [/^network-autofs/, ['autofs', 'nfs'], ['auto.master(5)', 'autofs(5)']],
  [/^network-nfs/, ['nfs'], ['nfs(5)', 'fstab(5)']],
  [/^network-firewall/, ['rocky-firewalld'], ['firewall-cmd(1)', 'firewalld.richlanguage(5)']],
  [/^network-(hostname|stale-name)/, ['hostnames'], ['hostnamectl(1)', 'hosts(5)']],
  [/^network-(intranet-down|reports-link|ssh-broken)/, [], []],
  [/^network-/, ['addresses'], ['nmcli(1)', 'nm-settings-nmcli(5)']],
  [/^security-site-new-disk/, ['volumes', 'rocky-selinux', 'rocky-firewalld'], ['fstab(5)', 'semanage-fcontext(8)', 'firewall-cmd(1)']],
  [/^security-selinux-mode/, ['selinux-modes'], ['selinux(8)', 'setenforce(8)']],
  [/^security-selinux-.*port/, ['rocky-selinux-ports', 'selinux-modes'], ['semanage-port(8)']],
  [/^security-selinux/, ['rocky-selinux', 'selinux-modes'], ['semanage(8)', 'restorecon(8)', 'getsebool(8)']],
  [/^security-ssh-copy/, ['ssh'], ['scp(1)', 'sftp(1)']],
  [/^security-ssh/, ['ssh-keys', 'ssh'], ['ssh-keygen(1)', 'ssh-copy-id(1)', 'sshd_config(5)']],
  [/^systems-(root-password|locked-out)/, ['boot-recovery'], []],
  [/^systems-(boot-target|planned|rescue)/, ['boot-targets'], ['systemctl(1)', 'systemd.special(7)']],
  [/^systems-bootloader/, ['bootloader'], ['grubby(8)']],
  [/^systems-(journal|earlier|log)/, ['logs'], ['journalctl(1)', 'journald.conf(5)']],
  [/^systems-tuned/, ['tuned'], ['tuned-adm(8)']],
  [/^systems-(contractor-cleanup|only-until-restart|settings-undone)/, ['services'], ['systemctl(1)']],
  [/^systems-/, ['processes'], ['ps(1)', 'kill(1)', 'renice(1)', 'systemctl(1)']],
  [/^tools-(nightly|archives|compress|restore|first-archive)/, ['archives'], ['tar(1)', 'gzip(1)']],
  [/^tools-(both|redirect)/, ['redirection'], ['bash(1)']],
  [/^tools-(failed|grep)/, ['grep'], ['grep(1)', 'regex(7)']],
  [/^tools-.*find/, ['files'], ['find(1)']],
  [/^tools-edit-config/, ['editing'], ['vim(1)']],
  [/^tools-/, ['files'], ['cp(1)', 'mv(1)', 'mkdir(1)']],
  [/^users-sudo/, ['sudo', 'groups'], ['sudoers(5)', 'visudo(8)']],
  [/^users-(private-files|shared-umask)/, ['default-permissions'], ['umask(2)', 'login.defs(5)']],
  [/^users-(cannot-log-in|switch)/, ['users', 'switching-users'], []],
  [/^users-/, ['users', 'groups'], ['useradd(8)', 'usermod(8)', 'chage(1)', 'groupadd(8)']],
]

/** Pages of programs a new Rocky server does not have. They are there once the program is. */
export const comesLater = (page: string) => /^(auto|flatpak)/.test(page)

/** Null for a task that is not from the RHCSA track. */
export function rhcsaHelp(id: string) {
  if (!id.startsWith('rhcsa-')) return null
  const row = HELP.find(([task]) => task.test(id.slice(6)))
  return { lessons: (row?.[1] ?? []).map((l) => l.startsWith('rocky-') ? l : `rhcsa-${l}`), pages: row?.[2] ?? [] }
}
