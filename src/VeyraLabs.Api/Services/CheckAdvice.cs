namespace VeyraLabs.Api.Services;

/// <summary>
/// What a failed check says when its exercise gives no <c>ifNotMet</c> of its own: where to look, never the answer.
/// One entry for each check type. <c>{port}</c>, <c>{path}</c> and the like are filled from the check's own arguments.
/// Exam checks (<c>rhcsa_…</c>) are left silent here.
/// </summary>
public static class CheckAdvice
{
    public static string For(string type, IReadOnlyDictionary<string, string> args)
    {
        if (!Text.TryGetValue(type, out var advice)) return "";
        foreach (var (name, value) in args) advice = advice.Replace($"{{{name}}}", value);
        return advice;
    }

    private static readonly Dictionary<string, string> Text = new()
    {
        // The inventory service and its old rival.
        ["service_active"] = "`systemctl status veyra-inventory` shows whether it runs, and `journalctl -u veyra-inventory` why it stopped.",
        ["service_enabled"] = "`systemctl is-enabled veyra-inventory` says whether it starts with the server.",
        ["service_user"] = "`systemctl show -p User veyra-inventory` names the account it runs as. A drop-in can change it, so read `systemctl cat veyra-inventory`.",
        ["http_health"] = "Try `curl -i http://127.0.0.1:{port}/health` and read the journal of the service right after.",
        ["config_private"] = "Look at the mode and owner of the settings file in `/etc/veyralab`, and of the folder around it.",
        ["config_readable_by_service"] = "Try `sudo -u veyrasvc cat /etc/veyralab/inventory.conf`.",
        ["program_unchanged"] = "The program in `/opt/veyralab/inventory` has to stay as it was installed.",
        ["rival_stopped"] = "`sudo ss -ltnp` shows which program listens on each port.",
        ["rival_not_at_boot"] = "`systemctl is-enabled` says whether a unit starts again at the next boot.",
        ["name_resolves_locally"] = "`getent ahostsv4 db.veyra.internal` shows the address a program gets for the name.",
        ["port_open_at_boot"] = "Only `/etc/nftables.conf` is read at the next start. Compare it with `sudo nft list ruleset`.",
        ["firewall_kept"] = "`systemctl is-enabled nftables`, and read `/etc/nftables.conf`: the firewall still has to refuse what nobody asked for.",

        // Single units.
        ["unit_active"] = "`systemctl status {unit}` shows its state, and `journalctl -u {unit}` why it stopped.",
        ["unit_enabled"] = "`systemctl is-enabled {unit}`. Only a unit with an `[Install]` part can be enabled.",
        ["unit_not_root"] = "`systemctl show -p User {unit}` names the account. Nothing after the `=` means root.",
        ["page_published"] = "Ask for the page with `curl -i http://127.0.0.1:{port}/index.html` and see who listens with `sudo ss -ltnp`.",

        // Accounts.
        ["user_unlocked"] = "`sudo passwd -S labuser` shows the state of the password.",
        ["user_not_expired"] = "`sudo chage -l labuser` lists the dates of the account.",
        ["user_shell_bash"] = "`getent passwd labuser` shows the account line. Its last field is what a sign-in starts.",
        ["lab_user_in_group"] = "`id labuser` lists the groups of the account.",
        ["not_admin"] = "`id labuser` and `sudo -l -U labuser` show what the account may do.",

        // The team's shared folder.
        ["user_can_read"] = "Try it as that account with `sudo -u {user} cat`. Each folder on the way counts, and so does the file.",
        ["user_can_write"] = "Look at the folder itself with `ls -ld /srv/reports`, and at the groups of the account with `id {user}`.",
        ["team_can_write"] = "Adding a file changes the folder. `ls -ld /srv/reports` shows who may do that.",
        ["team_report_editable"] = "`ls -l /srv/reports/summary.txt` shows who may change the file itself.",
        ["folder_setgid"] = "`ls -ld /srv/reports` shows which group a new file there gets, and what that group may do.",
        ["folder_private"] = "In `ls -ld /srv/reports`, the last three letters say what everyone outside the team may do.",
        ["report_not_world_writable"] = "In `ls -l /srv/reports/summary.txt`, the last three letters say what everyone else may do.",
        ["handbook_readable"] = "Permissions count on every folder along the path: `ls -ld` each one.",
        ["handbook_private"] = "Look at what everyone else may do on the file and on each folder above it.",
        ["handbook_unwritable"] = "`ls -l` on the guide shows its owner and who may change it.",

        // sudo.
        ["ops_can_restart"] = "`sudo -l -U labuser` shows which rules reach the account.",
        ["ops_no_root_shell"] = "`sudo -l -U labuser` lists all the account may run as root. It has to be one narrow thing.",
        ["ops_no_other_service"] = "`sudo -l -U labuser`: a rule without the whole command, arguments and all, allows more than one.",
        ["ops_only_restart"] = "`sudo -l -U labuser` should list the one restart and nothing else.",

        // The nightly backup.
        ["backup_runs"] = "Start it with `sudo systemctl start veyra-backup`, then read `journalctl -u veyra-backup`.",
        ["backup_current"] = "Compare the copy in `/var/backups/veyra` with the export in `/srv/data`.",
        ["backup_job_current"] = "A job can succeed and still save the wrong thing. Run it, then compare the copy with the export.",
        ["backup_user"] = "`systemctl show -p User veyra-backup` names the account the job runs as.",
        ["backup_not_writable_by_all"] = "`ls -ld /var/backups/veyra` shows who may write in the folder.",
        ["backup_script_unchanged"] = "The script of the job has to do what it did before. `systemctl cat veyra-backup` says where it is.",
        ["backup_script_guarded"] = "`ls -l` on the script shows who may change it.",
        ["timer_active"] = "`systemctl list-timers` shows the timers that are waiting.",
        ["timer_enabled"] = "`systemctl is-enabled veyra-backup.timer`.",
        ["timer_nightly"] = "`systemctl cat veyra-backup.timer` and `systemctl list-timers` show when it runs next.",

        // Reports, the metrics collector and the shop.
        ["report_written"] = "Start `veyra-report` and read what it says. `systemctl cat veyra-report` shows where its messages go.",
        ["report_account"] = "`systemctl show -p User veyra-report` names the account.",
        ["report_folder_guarded"] = "`ls -ld /var/reports` shows who may write there.",
        ["export_runs"] = "Compare what `df -h` counts as used with what `du` finds in the folder of the collector.",
        ["collector_space_freed"] = "Space stays taken while a program holds a file open. `sudo ls -l /proc/PID/fd` lists what one holds.",
        ["collector_running"] = "`systemctl status metrics-collector`.",
        ["collector_at_boot"] = "`systemctl is-enabled metrics-collector`.",
        ["shop_checkout_runs"] = "Try an order again and read the journal of `shop-checkout`.",
        ["shop_has_inodes"] = "`df` can count more than bytes. Look at how much of each kind is left under `/var/lib/shop`.",
        ["shop_settings_kept"] = "The settings of the shop under `/var/lib/shop` have to stay as they were.",

        // Starting the server.
        ["boot_data_mounted"] = "`findmnt /srv/data` shows what is mounted there.",
        ["boot_fstab_good"] = "`sudo findmnt --verify` checks `/etc/fstab` against the disks that are there.",
        ["boot_default_target"] = "`systemctl get-default` shows what the server starts into.",

        // Routes.
        ["route_reaches"] = "`ip route get {address}` shows the way the server would send it.",
        ["route_persists"] = "What the next start uses is in `/etc/netplan`. Compare it with `ip route`.",

        // Files in the home folder.
        ["home_path_exists"] = "List the folder with `ls -l ~/{path}`, and check the name letter by letter.",
        ["home_path_gone"] = "`ls -R ~` shows where everything is now.",
        ["home_file_has_line"] = "Open `~/{path}` and read the lines this is about.",
        ["home_file_lacks_line"] = "Read `~/{path}` again: something there should no longer be as it is.",
        ["home_json_true"] = "`jq . ~/{path}` shows whether the file is still sound, and what it holds now.",
        ["home_sql_true"] = "Ask the database in `~/{path}` with a `SELECT` and compare the rows with what was asked.",

        // Rocky Linux.
        ["rocky_page"] = "Ask with `curl -i http://localhost:{port}{url}`, then look at the service, its journal and the refusals in `sudo ausearch -m avc -ts recent`.",
        ["rocky_httpd_running"] = "`systemctl status httpd` and `systemctl is-enabled httpd`.",
        ["rocky_selinux_enforcing"] = "`getenforce` should say Enforcing, and the web server's own domain must not be permissive.",
        ["rocky_firewall_guards"] = "`sudo firewall-cmd --list-all` shows what is open. Only what the ticket needs may be added.",
        ["rocky_labels_permanent"] = "`matchpathcon {path}` shows the label a relabel would give. Compare it with `ls -dZ {path}`.",
        ["rocky_not_world_writable"] = "In `ls -ld {path}`, the last three letters say what everyone else may do.",
        ["rocky_proxy_answers"] = "Read what was refused with `sudo ausearch -m avc -ts recent`.",
        ["rocky_boolean_permanent"] = "A setting made only for now is gone after a restart. `sudo semanage boolean -l` shows both values.",
        ["rocky_upload_saves"] = "Send the request again, then read what SELinux refused with `sudo ausearch -m avc -ts recent`.",
        ["rocky_upload_stays_narrow"] = "`ls -dZ` on the website's folders shows which of them may be written to.",
        ["rocky_package_installed"] = "`rpm -q` with the package name says whether it is there.",
        ["rocky_repo_offers"] = "`dnf repolist --all` shows the repositories, and `dnf list --available` what they offer.",
        ["rocky_port_open"] = "Look at the zone your network card is in, with and without `--permanent`.",
        ["rocky_volume_mounted"] = "`findmnt /srv/reports` shows what is mounted there, and `sudo lvs` lists the volumes.",
        ["rocky_volume_at_boot"] = "Look for `/srv/reports` in `/etc/fstab`, and check the file with `sudo findmnt --verify`.",
        ["rocky_reports_intact"] = "The files on the volume have to stay. Never make a new filesystem on a volume that holds data.",
        ["rocky_volume_size"] = "`df -h /srv/reports` shows the filesystem and `sudo lvs` the volume under it. Both have to reach the size.",

        ["dns_kept"] = "The `hosts` line in `/etc/nsswitch.conf` has to keep asking DNS for other names.",
        ["program_guarded"] = "`ls -l` on the program shows who may change it.",
        ["runaway_calm"] = "`top` shows what takes the processor now.",
        ["runaway_calm_at_boot"] = "A change made only for now is gone after a restart. `systemctl is-enabled` and `systemctl cat` show what the next boot uses.",
        ["rocky_signatures_checked"] = "Look for `gpgcheck` in `/etc/dnf/dnf.conf` and in the files in `/etc/yum.repos.d`.",

        // Windows Server.
        ["win_service_running"] = "`Get-Service VeyraInventory` shows its state, and the event logs say why it stopped.",
        ["win_http_health"] = "Try `Invoke-WebRequest http://127.0.0.1:{port}/health`.",
        ["win_service_automatic"] = "`Get-Service VeyraInventory | Format-List *` shows how it starts.",
        ["win_service_account"] = "`Get-CimInstance Win32_Service -Filter \"Name='VeyraInventory'\"` names the account in `StartName`.",
        ["win_service_limited"] = "`Get-CimInstance Win32_Service -Filter \"Name='VeyraInventory'\"` names the account in `StartName`.",
        ["win_service_program"] = "The service has to start the same program as before. `sc.exe qc VeyraInventory` shows its path.",
        ["win_config_private"] = "`icacls` on the settings file lists who may read it.",
        ["win_firewall_on"] = "`Get-NetFirewallProfile` shows whether each profile is on and what it does with incoming traffic.",
        ["win_no_open_rule"] = "Look for a new rule that allows any port. Each rule should name what it lets in.",
        ["win_remoting_answers"] = "`Test-WSMan localhost` says whether remoting answers.",
        ["win_remoting_reachable"] = "`Get-NetFirewallRule -DisplayGroup 'Windows Remote Management'` shows the rules and whether they are on.",
        ["win_remoting_automatic"] = "`Get-Service WinRM | Select-Object Status, StartType`.",
        ["win_remoting_safe"] = "Look at `WSMan:\\localhost\\Service` and `WSMan:\\localhost\\Client\\TrustedHosts`.",
        ["win_user_enabled"] = "`Get-LocalUser jmorgan | Format-List *`.",
        ["win_user_not_expired"] = "`Get-LocalUser jmorgan | Format-List *` shows the dates of the account.",
        ["win_user_in_group"] = "`Get-LocalGroupMember` lists who is in a group.",
        ["win_user_not_admin"] = "`Get-LocalGroupMember Administrators` lists who is an administrator.",
        ["win_audit_failures"] = "`auditpol /get /subcategory:Logon` shows what is recorded.",
        ["win_audit_successes"] = "`auditpol /get /subcategory:Logon` shows what is recorded.",
        ["win_audit_size"] = "`Get-WinEvent -ListLog Security` shows how large the log may grow.",
        ["win_audit_not_cleared"] = "Event 1102 says the Security log was cleared. It cannot be brought back.",
        ["win_share_projects_write"] = "Two lists decide what someone can do through a share: the share's own and the folder's.",
        ["win_share_projects_outsider"] = "Try the share as an account outside the team, and read both lists.",
        ["win_share_projects_narrow"] = "Look for wide groups, such as Everyone or Users, that may change files.",
        ["win_share_payroll_data"] = "The files in the share have to stay as they were.",
        ["win_dns_intranet"] = "`Resolve-DnsName intranet.veyra.internal -Server 127.0.0.1` shows what the server answers.",
        ["win_dns_alias"] = "`Resolve-DnsName wiki.veyra.internal -Server 127.0.0.1` shows where the alias leads.",
        ["win_dns_others"] = "`Get-DnsServerResourceRecord -ZoneName veyra.internal` lists the records. Only one needed changing.",
        ["win_dns_hosts"] = "The fix belongs on the DNS server, not in a hosts file.",
        ["win_dns_no_open_updates"] = "`Get-DnsServerZone veyra.internal | Format-List *` shows who may change the zone.",
        ["win_web_page"] = "Ask for the site and read what comes back.",
        ["win_web_folder_guarded"] = "`icacls` on the site's folder lists who may change it.",
        ["win_task_enabled"] = "`Get-ScheduledTask 'Veyra Daily Report'` shows the state of the task.",
        ["win_report_written"] = "Start the task, then look at `(Get-ScheduledTaskInfo 'Veyra Daily Report').LastTaskResult`.",
        ["win_task_daily"] = "`(Get-ScheduledTask 'Veyra Daily Report').Triggers` shows when it runs.",
        ["win_task_account"] = "`(Get-ScheduledTask 'Veyra Daily Report').Principal` shows the account it runs as.",
        ["win_port_open"] = "`Get-NetFirewallPortFilter | Where-Object LocalPort -eq {port} | Get-NetFirewallRule` lists the rules for the port.",
        ["win_disk_space"] = "`Get-PSDrive V` shows how much is free.",
        ["win_disk_cleanup_on"] = "Something is meant to clear old logs by itself. Look at the scheduled tasks.",
        ["win_disk_orders"] = "The order data has to stay as it was.",
        ["win_disk_audit"] = "The audit folder has to stay as it was.",
        ["win_disk_today"] = "Today's log has to stay. Look at the date of a file before you remove it.",
        ["win_maintenance_kept"] = "`Get-ScheduledTask -TaskPath '\\'` shows the scheduled tasks and their state.",
        ["win_maintenance_trims"] = "The work that keeps the request log short still has to be done. Read what the task runs.",
        ["win_service_survives_jobs"] = "Run the scheduled task yourself, then look at the service.",
        ["win_share_payroll_outsider"] = "`Get-SmbShareAccess Payroll` and `icacls C:\\Shares\\Payroll` show who may read.",
        ["win_share_payroll_narrow"] = "Look for wide groups, such as Everyone or Users, that may change files in Payroll.",
        ["win_share_payroll_write"] = "Try to save a file over the share as someone in payroll, and read both lists.",
        ["win_web_certificate"] = "Compare the certificate the HTTPS binding uses with those in `Cert:\\LocalMachine\\My`.",
        ["win_web_pool_limited"] = "`Get-IISAppPool Intranet` and the pool's identity show which account it runs as.",
    };
}
