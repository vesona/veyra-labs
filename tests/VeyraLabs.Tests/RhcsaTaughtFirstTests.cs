using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>A learner who follows the study plan meets the lesson before the task that needs it.</summary>
public class RhcsaTaughtFirstTests
{
    // What a solution contains, and the lessons that teach it. One of them must come on the task's day or earlier.
    // To cover a new tool, add a line.
    private static readonly (string Used, string[] TaughtIn)[] Tools =
    [
        ("tar -", ["rhcsa-archives"]),
        ("gunzip", ["rhcsa-archives"]),
        ("useradd ", ["rhcsa-users", "rhcsa-documentation"]),
        ("usermod -aG", ["rhcsa-groups"]),
        ("groupmod", ["rhcsa-groups"]),
        ("gpasswd", ["rhcsa-groups"]),
        ("sudo -u ", ["rhcsa-switching-users"]),
        ("/etc/sudoers.d", ["rhcsa-sudo"]),
        ("chmod ", ["rhcsa-permissions", "rhcsa-sudo"]),
        ("chmod 2", ["rhcsa-special-permissions"]),
        ("umask", ["rhcsa-default-permissions"]),
        ("#!/bin/bash", ["rhcsa-script-basics"]),
        ("\\ndone", ["rhcsa-script-loops"]),
        ("systemctl enable", ["rhcsa-services"]),
        ("pkill", ["rhcsa-processes"]),
        ("tuned-adm profile", ["rhcsa-tuned"]),
        ("journalctl", ["rhcsa-logs"]),
        ("grubby", ["rhcsa-bootloader"]),
        ("init=/bin/bash", ["rhcsa-boot-recovery"]),
        ("mkpart", ["rhcsa-partitions"]),
        ("mkfs.", ["rhcsa-filesystems"]),
        ("xfs_admin", ["rhcsa-filesystems"]),
        ("/etc/fstab", ["rocky-mounts"]),
        ("crontab", ["rhcsa-scheduling", "rhcsa-processes"]),
        ("atq", ["rhcsa-scheduling"]),
        ("atrm", ["rhcsa-scheduling"]),
        (".timer", ["rhcsa-timers"]),
        ("vgcreate", ["rhcsa-volumes"]),
        ("vgextend", ["rhcsa-volumes"]),
        ("lvremove", ["rhcsa-volumes"]),
        ("pvmove", ["rhcsa-volumes"]),
        ("vgreduce", ["rhcsa-volumes"]),
        ("lvextend", ["rocky-lvm"]),
        ("mkswap", ["rhcsa-swap"]),
        ("chrony.conf", ["rhcsa-time"]),
        ("setenforce", ["rhcsa-selinux-modes"]),
        ("semanage fcontext", ["rocky-selinux"]),
        ("semanage port", ["rocky-selinux-ports"]),
        ("setsebool", ["rocky-selinux-ports"]),
        ("nmcli", ["rhcsa-addresses"]),
        ("hostnamectl", ["rhcsa-hostnames"]),
        ("firewall-cmd", ["rocky-firewalld", "rocky-selinux-ports"]),
        ("--add-rich-rule", ["rocky-firewalld"]),
        ("--remove-service", ["rocky-firewalld"]),
        ("sshd_config", ["rhcsa-ssh"]),
        ("ssh-copy-id", ["rhcsa-ssh-keys"]),
        ("/etc/httpd/conf", ["rocky-web-server"]),
        ("dnf ", ["rocky-dnf"]),
        ("dnf config-manager", ["rhcsa-repositories"]),
        ("rpm -q", ["rocky-rpm"]),
        ("/etc/yum.repos.d", ["rhcsa-repositories"]),
        ("flatpak", ["rhcsa-flatpak"]),
        (" nfs ", ["rhcsa-nfs"]),
        ("/etc/auto.", ["rhcsa-autofs"]),
    ];

    [Fact]
    public void Every_task_comes_after_the_lessons_it_needs()
    {
        var library = new ExerciseLibrary();
        var read = new HashSet<string>();
        var early = new List<string>();
        var day = 0;
        foreach (var each in RhcsaStudy.Plan.Days)
        {
            day++;
            read.UnionWith(each.Lessons ?? []);
            foreach (var id in each.Tasks ?? [])
            {
                var solution = string.Join('\n', library.Find(id)!.Solution ?? []);
                early.AddRange(Tools.Where(t => solution.Contains(t.Used) && !t.TaughtIn.Any(read.Contains))
                    .Select(t => $"day {day}, {id}: \"{t.Used.Trim()}\" is taught later, in {t.TaughtIn[0]}"));
            }
        }
        Assert.True(early.Count == 0, string.Join('\n', early));
    }
}
