using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Investigations;

/// <summary>
/// Cases from a company's cloud email: its sign-in log, audit log and mail flow. A case is one cloud.json beside its
/// lab.json. This builds the company and its ordinary week, and adds what the file says happened. The same seed gives
/// the same case. docs/agents/cloud-case.md describes the file.
/// </summary>
public static partial class CloudCases
{
    /// <summary>The "computer" every cloud record is written by. It is not one anybody can cut off.</summary>
    public const string Tenant = "Microsoft 365";
    public const string SignIn = "cloud.signin";
    public const string Audit = "cloud.audit";
    public const string Mail = "cloud.mail";

    private const string Prefix = "cloud/";

    private static readonly string[] Companies = ["Alder Row", "Brightwater", "Copperfield", "Dunmore", "Elmstead", "Foxglove", "Greyfield", "Hollin Bank"];
    private static readonly string[] Trades = ["Supplies", "Design", "Lettings", "Catering", "Joinery", "Print"];
    private static readonly string[] First = ["Amara", "Bruno", "Celia", "Dario", "Elin", "Farid", "Greta", "Hamid", "Ines", "Jonas", "Kaia", "Luca", "Mira", "Nils", "Oona", "Pavel", "Rosa", "Sami", "Tova", "Uri"];
    private static readonly string[] Last = ["Ashby", "Bellamy", "Corrin", "Delacroix", "Ekholm", "Fairweather", "Gallo", "Hartnell", "Ibarra", "Jessop", "Kestner", "Lowry", "Marchetti", "Norcott", "Okafor", "Penrose"];
    private static readonly string[] Apps = ["Teams", "Outlook", "SharePoint Online", "OneDrive"];
    private static readonly string[] Subjects = ["Monday's rota", "Order update", "Delivery times", "Site visit", "Holiday request", "Price list", "Minutes", "Parking", "Stock count", "New starter"];

    private static string? Resource(string id) => typeof(CloudCases).Assembly.GetManifestResourceNames()
        .FirstOrDefault(n => n.StartsWith(Prefix + id, StringComparison.Ordinal) && n.Length > Prefix.Length + id.Length && n[Prefix.Length + id.Length] is '/' or '\\');

    public static bool Has(string id) => Resource(id) is not null;

    private sealed record Person(string Sam, string Upn, string Home, string HomeCity, string Device, string Session);

    private sealed record Made(DateTimeOffset At, string Source, string Summary, LogField[] Fields, string? Step, bool Bad);

    public static GeneratedCase Generate(InvestigationKind kind, int seed)
    {
        using var stream = typeof(CloudCases).Assembly.GetManifestResourceStream(Resource(kind.Id)!)!;
        using var json = JsonDocument.Parse(stream);
        var root = json.RootElement;
        var random = new Random(seed);
        T Pick<T>(T[] from) => from[random.Next(from.Length)];

        var organization = $"{Pick(Companies)} {Pick(Trades)}";
        var domain = organization.Replace(" ", "-").ToLowerInvariant() + ".example";
        var days = root.GetProperty("days").GetInt32();
        // A Monday, so every day of the window is a working day.
        var start = new DateTimeOffset(2026, 3, 2, 0, 0, 0, TimeSpan.Zero).AddDays(7 * random.Next(0, 30));
        var office = $"203.0.113.{random.Next(10, 250)}";
        const string officeCity = "Port Ellery";

        var names = new HashSet<string>(StringComparer.Ordinal);
        while (names.Count < 14) names.Add($"{Pick(First)} {Pick(Last)}".ToLowerInvariant().Replace(' ', '.'));
        var homes = Enumerable.Range(10, 200).ToArray();
        random.Shuffle(homes);
        var people = names.Select((sam, i) => new Person(sam, $"{sam}@{domain}", $"192.0.2.{homes[i]}",
            random.Next(3) == 0 ? "Marlow Cross" : officeCity, $"LT-{random.Next(1000, 9999)}", Session(random))).ToArray();
        var target = people[0];

        var abroad = Enumerable.Range(10, 200).ToArray();
        random.Shuffle(abroad);
        var values = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["target"] = target.Sam,
            ["target.upn"] = target.Upn,
            ["domain"] = domain,
            ["company"] = organization,
            ["office"] = office,
            ["home"] = target.Home,
            ["attacker"] = $"198.51.100.{abroad[0]}",
            ["attacker2"] = $"198.51.100.{abroad[1]}",
            ["outside"] = $"{target.Sam.Replace(".", "")}{random.Next(10, 99)}@postbox-free.example",
            ["supplier"] = "accounts@quarrymill-timber.example",
            ["bookkeeper"] = "invoices@ledgerline-books.example",
        };
        string Fill(string text) => Placeholder().Replace(text, m => values.TryGetValue(m.Groups[1].Value, out var v) ? v : throw new InvalidDataException($"{kind.Id}: unknown {m.Value}"));

        var made = new List<Made>();
        void SignedIn(DateTimeOffset at, string upn, string ip, string city, string device, int result, string session, string? step = null, bool bad = false,
            string app = "Office 365")
        {
            var (text, mfa) = result switch
            {
                0 => ("Signed in", "Satisfied"),
                50126 => ("Wrong user name or password", "Not asked"),
                50074 => ("Password accepted, second step not passed", "Required, not passed"),
                500121 => ("Password accepted, approval request not approved", "Denied"),
                _ => ("Sign-in failed", "Not asked"),
            };
            var fields = new List<LogField>
            {
                new("UserPrincipalName", upn), new("IpAddress", ip), new("Location", city), new("AppDisplayName", app),
                new("DeviceName", device.StartsWith("LT-", StringComparison.Ordinal) ? device : ""),
                new("Client", device.StartsWith("LT-", StringComparison.Ordinal) ? "Outlook, Windows, company laptop" : device),
                new("ResultType", result.ToString(CultureInfo.InvariantCulture)), new("ResultDescription", text), new("MfaResult", mfa),
            };
            if (result == 0) fields.Add(new("SessionId", session));
            made.Add(new(at, SignIn, $"{text}: {Short(upn)}, from {ip} ({city})", [.. fields], step, bad));
        }
        // A line in the list has little room, and every colleague's address ends the same. The record has it in full.
        string Short(string address) => address.EndsWith("@" + domain, StringComparison.OrdinalIgnoreCase) ? address[..^(domain.Length + 1)] : address;
        void Mailed(DateTimeOffset at, Person mailbox, string from, string to, string subject, string direction, string? rule = null, string? step = null, bool bad = false)
        {
            var fields = new List<LogField>
            {
                new("UserPrincipalName", mailbox.Upn), new("Direction", direction), new("SenderAddress", from),
                new("RecipientAddress", to), new("Subject", subject), new("Status", "Delivered"),
            };
            if (rule is not null) fields.Add(new("RuleId", $"{mailbox.Sam}/{rule}"));
            made.Add(new(at, Mail, $"{direction}: {Short(from)} to {Short(to)}, \"{subject}\"", [.. fields], step, bad));
        }

        // The ordinary week: everyone signs in and gets on with their mail.
        for (var day = 0; day < days; day++)
        {
            foreach (var p in people)
            {
                var morning = start.AddDays(day).AddMinutes(random.Next(7 * 60 + 30, 9 * 60 + 15));
                // Now and then somebody types their password wrong first.
                if (random.Next(12) == 0) SignedIn(morning.AddSeconds(-random.Next(20, 90)), p.Upn, office, officeCity, p.Device, 50126, p.Session);
                SignedIn(morning, p.Upn, office, officeCity, p.Device, 0, p.Session);
                // The other apps ask again through the day, in the same session.
                for (var i = random.Next(5, 11); i > 0; i--)
                    SignedIn(start.AddDays(day).AddSeconds(random.Next(9 * 3600, 18 * 3600)), p.Upn, office, officeCity, p.Device, 0, p.Session, app: Pick(Apps));
                if (random.Next(3) == 0) SignedIn(start.AddDays(day).AddMinutes(random.Next(18 * 60, 22 * 60)), p.Upn, p.Home, p.HomeCity, p.Device, 0, p.Session + "h");
                for (var i = random.Next(32, 52); i > 0; i--)
                {
                    var at = start.AddDays(day).AddSeconds(random.Next(8 * 3600, 18 * 3600));
                    var other = Pick(people);
                    if (random.Next(2) == 0) Mailed(at, p, other.Upn, p.Upn, Pick(Subjects), "Received");
                    else Mailed(at, p, p.Upn, other.Upn, Pick(Subjects), "Sent");
                }
            }
        }

        // What the case file says happened.
        var sessions = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var e in root.GetProperty("events").EnumerateArray())
        {
            string Text(string name, string otherwise = "") => e.TryGetProperty(name, out var v) ? Fill(v.GetString()!) : otherwise;
            int Number(string name, int otherwise) => e.TryGetProperty(name, out var v) ? v.GetInt32() : otherwise;
            var bad = e.TryGetProperty("bad", out var b) && b.GetBoolean();
            var step = e.TryGetProperty("step", out var s) ? s.GetString() : null;
            var type = Text("type");
            var times = Number("times", 1);
            var every = Number("every", 1);
            var at = start.AddDays(Number("day", 0)) + TimeSpan.ParseExact(Text("at"), @"hh\:mm", CultureInfo.InvariantCulture)
                + TimeSpan.FromSeconds(random.Next(0, 240));
            var from = Text("from", "office");
            var (ip, city, device) = from switch
            {
                "office" => (office, officeCity, target.Device),
                "home" => (target.Home, target.HomeCity, target.Device),
                "attacker" => (values["attacker"], "Kessby, abroad", "Browser, Linux, unknown device"),
                "attacker2" => (values["attacker2"], "Orvan, abroad", "Browser, Windows, unknown device"),
                _ => throw new InvalidDataException($"{kind.Id}: unknown place {from}"),
            };
            var key = Text("session", from);
            if (!sessions.TryGetValue(key, out var session)) sessions[key] = session = from == "office" ? target.Session : Session(random);

            for (var i = 0; i < times; i++, at = at.AddMinutes(every).AddSeconds(random.Next(0, 40)))
            {
                switch (type)
                {
                    case "signin":
                        SignedIn(at, target.Upn, ip, city, device, Number("result", 0), session, step, bad);
                        break;
                    case "spray":
                        // One address working down the staff list, the target among them.
                        var order = people.ToArray();
                        random.Shuffle(order);
                        var when = at;
                        foreach (var p in order)
                        {
                            when = when.AddSeconds(random.Next(8, 25));
                            var result = p == target ? Number("result", 50126) : 50126;
                            SignedIn(when, p.Upn, ip, city, device, result, session, step, bad);
                        }
                        break;
                    case "rule":
                        var rule = Text("name");
                        var to = Text("to");
                        var words = Text("subject");
                        var deletes = e.TryGetProperty("delete", out var d) && d.GetBoolean();
                        made.Add(new(at, Audit, $"New inbox rule \"{rule}\": {Short(target.Upn)} forwards to {to}",
                        [
                            new("Operation", "New-InboxRule"), new("UserPrincipalName", target.Upn), new("IpAddress", ip), new("SessionId", session),
                            new("Name", rule), new("RuleId", $"{target.Sam}/{rule}"), new("ForwardTo", to), new("SubjectContainsWords", words),
                            new("DeleteMessage", deletes ? "True" : "False"),
                        ], step, bad));
                        break;
                    case "forwarded":
                        // Mail that arrives and, because of the rule, goes straight on.
                        var sender = Text("sender");
                        var subject = $"{Text("subject")} {random.Next(1000, 9999)}";
                        Mailed(at, target, sender, target.Upn, subject, "Received", step: null, bad: false);
                        Mailed(at.AddSeconds(2), target, target.Upn, Text("to"), "FW: " + subject, "Forwarded", Text("name"), step, bad);
                        break;
                    case "mail":
                        var direction = Text("direction", "Received");
                        var peer = Text("peer");
                        Mailed(at, target, direction == "Sent" ? target.Upn : peer, direction == "Sent" ? peer : target.Upn,
                            $"{Text("subject")} {random.Next(1000, 9999)}", direction, step: step, bad: bad);
                        break;
                    default:
                        throw new InvalidDataException($"{kind.Id}: unknown event {type}");
                }
            }
        }

        var ordered = made.OrderBy(m => m.At).ToArray();
        var events = ordered.Select((m, i) => new LogEvent($"c{seed}-{i + 1}", m.At.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
            m.Source, Tenant, 0, m.Summary, m.Fields)).ToArray();
        var steps = events.Zip(ordered).Where(x => x.Second.Step is not null).ToDictionary(x => x.First.Id, x => x.Second.Step!);
        var marked = events.Zip(ordered).Where(x => x.Second.Bad).Select(x => x.First.Id).ToArray();

        string[] Strings(JsonElement of, string name) => of.TryGetProperty(name, out var v) ? [.. v.EnumerateArray().Select(x => Fill(x.GetString()!))] : [];
        var questions = root.GetProperty("questions").EnumerateArray().Select(q =>
        {
            var step = q.GetProperty("evidence").GetString()!;
            var evidence = events.Where(x => steps.GetValueOrDefault(x.Id) == step).Take(3).Select(x => x.Id).ToArray();
            if (evidence.Length == 0) throw new InvalidDataException($"{kind.Id}: no records for step {step}");
            CaseOption[] options = q.TryGetProperty("options", out var o)
                ? [.. o.EnumerateObject().Select(x => new CaseOption(x.Name, Fill(x.Value.GetString()!)))] : [];
            return new CaseQuestion(q.GetProperty("id").GetString()!, Fill(q.GetProperty("prompt").GetString()!),
                q.GetProperty("type").GetString()!, options, Strings(q, "hints"), Fill(q.GetProperty("answer").GetString()!),
                q.TryGetProperty("explanation", out var x) ? Fill(x.GetString()!) : "", evidence);
        }).ToArray();

        var file = new CaseFile(Fill(root.GetProperty("briefing").GetString()!), organization, domain, "UTC",
            start.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture), days,
            Fill(root.GetProperty("whatHappened").GetString()!), Strings(root, "objectives"), questions,
            marked.Length == 0 ? null : marked)
        {
            Steps = [.. root.GetProperty("steps").EnumerateArray().Select(s => new CaseStep(s.GetProperty("id").GetString()!,
                s.TryGetProperty("after", out var a) ? a.GetString() : null, s.TryGetProperty("within", out var w) ? w.GetString() : null))],
            RecordSteps = steps,
        };
        return new GeneratedCase(file, events);
    }

    private static string Session(Random random) => $"{random.Next(0x1000, 0xffff):x4}-{random.Next(0x1000, 0xffff):x4}";

    [GeneratedRegex(@"\{([a-z0-9.]+)\}")]
    private static partial Regex Placeholder();
}
