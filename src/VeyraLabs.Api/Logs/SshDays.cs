using System.Globalization;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Soc;

namespace VeyraLabs.Api.Logs;

/// <summary>
/// A week of an SSH server's records: ordinary sign-ins and mistyped passwords, with attempts at guessing among them. A
/// seed gives the same week every time, and another seed other addresses, names, hours and counts. This file holds answers.
/// </summary>
public static class SshDays
{
    private const string Server = "files-1";
    private const int Days = 7;
    private static readonly DateTime Start = new(2026, 12, 28, 0, 0, 0, DateTimeKind.Utc);
    private static readonly string[] Staff = ["you", "scans", "marta", "devin", "priya"];
    private static readonly string[] Guessed = ["admin", "test", "oracle", "backup", "ubuntu", "git", "ftp", "user", "postgres", "support", "guest", "pi"];

    /// <summary>The whole week, and the lines as the table reads them, in the same order.</summary>
    public static (TuningDays Days, SshLine[] Lines) Make(int seed)
    {
        var random = new Random(seed);
        var lines = new List<(DateTime Time, string Id, string Message)>();
        var episodes = new List<TuningEpisode>();
        var next = 0;

        string Add(DateTime time, string message)
        {
            var id = "s" + (++next).ToString(CultureInfo.InvariantCulture);
            lines.Add((time, id, message));
            return id;
        }
        string Attempt(DateTime time, bool worked, string user, string address, bool unknown = false) =>
            Add(time, $"{(worked ? "Accepted" : "Failed")} password for {(unknown ? "invalid user " : "")}{user} from {address} port {random.Next(32800, 60999)} ssh2");
        // A time of day on a day of the week, early in a ten-minute stretch.
        DateTime At(int day, int fromHour, int toHour) =>
            Start.AddDays(day).AddHours(random.Next(fromHour, toHour)).AddMinutes(10 * random.Next(6)).AddSeconds(random.Next(5, 60));
        string Outside() => $"{random.Next(2) switch { 0 => "192.0.2", _ => "198.51.100" }}.{random.Next(2, 250)}";
        string Office() => "203.0.113.40";

        void Episode(bool attack, string title, List<string> records, DateTime first) =>
            episodes.Add(new($"e{episodes.Count + 1}", (first - Start).Days + 1, attack, title, [.. records]));

        // Ordinary sign-ins.
        for (var day = 0; day < Days; day++)
        {
            for (var n = random.Next(6, 11); n > 0; n--) Attempt(At(day, 7, 19), true, Staff[random.Next(Staff.Length)], Office());
        }

        // People who mistype and then get in. One day the office does it often, so that a whole week counted at once is no rule.
        // No two from one address in the same ten minutes, which would look like guessing.
        var mistyped = new HashSet<(string, long)>();
        for (var n = 0; n < 9; n++)
        {
            var day = n % Days;
            var user = Staff[random.Next(1, Staff.Length)];
            var address = n % 3 == 0 ? Outside() : Office();
            DateTime time;
            do time = At(day, 8, 18);
            while (!mistyped.Add((address, time.Ticks / TimeSpan.FromMinutes(10).Ticks)));
            var first = time;
            var records = new List<string>();
            for (var k = random.Next(1, 4); k > 0; k--) records.Add(Attempt(time = time.AddSeconds(random.Next(4, 20)), false, user, address));
            records.Add(Attempt(time.AddSeconds(random.Next(6, 30)), true, user, address));
            Episode(false, $"{user} mistyped a password and then signed in", records, first);
        }

        // One account, guessed fast.
        for (var n = 0; n < 2; n++)
        {
            var address = Outside();
            var user = Staff[random.Next(1, Staff.Length)];
            var time = At(random.Next(Days), 0, 24);
            var first = time;
            var records = new List<string>();
            for (var k = random.Next(12, 30); k > 0; k--) records.Add(Attempt(time = time.AddSeconds(random.Next(2, 9)), false, user, address));
            Episode(true, $"Many passwords tried for {user}", records, first);
        }
        // Common names that may not exist here.
        for (var n = 0; n < 2; n++)
        {
            var address = Outside();
            var time = At(random.Next(Days), 0, 24);
            var first = time;
            var records = new List<string>();
            foreach (var name in Guessed.OrderBy(_ => random.Next()).Take(random.Next(8, 12)))
                records.Add(Attempt(time = time.AddSeconds(random.Next(3, 25)), false, name, address, unknown: true));
            Episode(true, "Many account names tried", records, first);
        }
        // A guess that worked.
        for (var n = 0; n < 2; n++)
        {
            var address = Outside();
            var time = At(random.Next(Days), 0, 24);
            var first = time;
            var records = new List<string>();
            for (var k = random.Next(6, 10); k > 0; k--) records.Add(Attempt(time = time.AddSeconds(random.Next(5, 40)), false, "scans", address));
            records.Add(Attempt(time.AddSeconds(random.Next(5, 40)), true, "scans", address));
            Episode(true, "Guessed until a password worked", records, first);
        }

        var ordered = lines.OrderBy(l => l.Time).ToArray();
        var events = ordered.Select(l => new LogEvent(l.Id, Stamp(l.Time), "sshd", Server,
            l.Message.StartsWith("Accepted", StringComparison.Ordinal) ? 4624 : 4625, l.Message, [])).ToArray();
        return (new("Ashcombe Surveys", Stamp(Start), Days, events, [.. episodes.OrderBy(e => lines.First(l => l.Id == e.Records[0]).Time)]),
            [.. ordered.Select((l, i) => new SshLine(Stamp(l.Time), Server, 1000 + i, l.Message))]);
    }

    private static string Stamp(DateTime time) => time.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
}
