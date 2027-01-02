using System.Globalization;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Soc;

namespace VeyraLabs.Api.Logs;

/// <summary>
/// A week of what sudo wrote on a server: administrators looking after accounts, others restarting their program, and
/// people who are no administrators using sudo to take more than they were given. A seed gives the same week every time,
/// and another seed other people, hours and commands. This file holds answers.
/// </summary>
public static class AccountDays
{
    private const string Server = "app-1";
    private const int Days = 7;
    private static readonly DateTime Start = new(2026, 12, 28, 0, 0, 0, DateTimeKind.Utc);
    private static readonly string[] Admins = ["you", "marta"];
    private static readonly string[] Others = ["devin", "priya", "jonas", "tfox", "deploy"];
    private static readonly string[] NewNames = ["nils", "amara", "helpdesk", "sysbackup", "monitor", "svc", "reports", "kiosk"];
    private static readonly string[] Harmless =
        ["/usr/bin/systemctl restart tracker", "/usr/bin/systemctl status tracker", "/usr/bin/journalctl -u tracker", "/usr/bin/tail /var/log/tracker.log"];

    /// <summary>The whole week, and the lines as the table reads them, in the same order.</summary>
    public static (TuningDays Days, SshLine[] Lines) Make(int seed)
    {
        var random = new Random(seed);
        var lines = new List<(DateTime Time, string Id, string Message)>();
        var episodes = new List<TuningEpisode>();
        var next = 0;

        string Pick(string[] from) => from[random.Next(from.Length)];
        DateTime At(int day, int fromHour, int toHour) =>
            Start.AddDays(day).AddHours(random.Next(fromHour, toHour)).AddMinutes(random.Next(60)).AddSeconds(random.Next(60));

        // One thing that happened: a few commands by one person, some seconds apart.
        void Episode(bool attack, string title, string user, DateTime time, bool refused, params string[] commands)
        {
            var records = new List<string>();
            foreach (var command in commands)
            {
                var id = "a" + (++next).ToString(CultureInfo.InvariantCulture);
                var no = refused ? "user NOT in sudoers ; " : "";
                lines.Add((time, id, $"{user,8} : {no}TTY=pts/0 ; PWD=/home/{user} ; USER=root ; COMMAND={command}"));
                records.Add(id);
                time = time.AddSeconds(random.Next(8, 90));
            }
            var first = lines.First(l => l.Id == records[0]).Time;
            episodes.Add(new($"e{episodes.Count + 1}", (first - Start).Days + 1, attack, title, [.. records]));
        }

        for (var day = 0; day < Days; day++)
        {
            for (var n = random.Next(3, 7); n > 0; n--)
            {
                var user = Pick(Others);
                Episode(false, $"{user} looked after the program", user, At(day, 7, 19), false, Pick(Harmless));
            }
        }
        // The administrators do everything an attacker does, as part of their work.
        for (var n = 0; n < 3; n++)
        {
            var user = Admins[n % Admins.Length];
            var name = Pick(NewNames);
            Episode(false, $"{user} made an account for a new colleague", user, At(random.Next(Days), 8, 18), false,
                $"/usr/sbin/useradd -m -s /bin/bash {name}", "/usr/sbin/chpasswd", $"/usr/sbin/usermod -aG sudo {name}");
            var other = Admins[(n + 1) % Admins.Length];
            Episode(false, $"{other} worked as root for a while", other, At(random.Next(Days), 8, 22), false, "/bin/bash");
        }
        Episode(false, "marta set a new password for somebody", "marta", At(random.Next(Days), 8, 18), false, $"/usr/bin/passwd {Pick(Others)}");
        // Somebody tries what they may not do and is refused, and it is harmless.
        var curious = Pick(Others);
        Episode(false, $"{curious} tried to read a log and was refused", curious, At(random.Next(Days), 8, 18), true, "/usr/bin/cat /var/log/syslog");

        // Three people out of five take more than they were given.
        var takers = Others.OrderBy(_ => random.Next()).Take(3).ToArray();
        var added = Pick(NewNames);
        Episode(true, $"{takers[0]} added an account with administrator rights", takers[0], At(random.Next(Days), 0, 24), false,
            $"/usr/sbin/useradd -m {added}", $"/usr/sbin/usermod -aG sudo {added}");
        Episode(true, $"{takers[1]} opened a root shell", takers[1], At(random.Next(Days), 0, 24), false, "/bin/bash");
        Episode(true, $"{takers[2]} changed a password", takers[2], At(random.Next(Days), 0, 24), false,
            random.Next(2) == 0 ? "/usr/sbin/chpasswd" : "/usr/bin/passwd root");
        var again = takers[random.Next(takers.Length)];
        Episode(true, $"{again} was refused while adding an account", again, At(random.Next(Days), 0, 24), true, $"/usr/sbin/useradd {Pick(NewNames)}");

        var ordered = lines.OrderBy(l => l.Time).ToArray();
        var events = ordered.Select(l => new LogEvent(l.Id, Stamp(l.Time), "sudo", Server, 4688, l.Message, [])).ToArray();
        return (new("Ashcombe Surveys", Stamp(Start), Days, events, [.. episodes.OrderBy(e => lines.First(l => l.Id == e.Records[0]).Time)]),
            [.. ordered.Select(l => new SshLine(Stamp(l.Time), Server, null, l.Message, "sudo"))]);
    }

    private static string Stamp(DateTime time) => time.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
}
