namespace VeyraLabs.Api.Drills;

/// <summary>
/// Linux file permissions and umask. A mode is kept as the number chmod takes: 0640 in octal is <c>Oct("640")</c>.
/// Every answer follows from chmod(1) and umask, and was compared with both on a real system.
/// </summary>
public static class PermissionDrills
{
    private const string Topic = "Permissions";

    public static readonly DrillKind[] All =
    [
        Kind("perm-read-mode", "Letters to a number", ReadMode),
        Kind("perm-write-mode", "A number to letters", WriteMode),
        Kind("perm-chmod", "What chmod leaves behind", Chmod),
        Kind("perm-umask-new", "What umask gives new files", UmaskNew),
        Kind("perm-umask-find", "Choose the umask", UmaskFind),
        Kind("perm-special", "setuid, setgid and sticky", Special),
        Kind("perm-who", "Who may read and write", Who),
    ];

    private static DrillKind Kind(string id, string title, Func<Random, Drill> make) => new(id, Topic, title, make) { Skill = "linux-permissions" };

    private static int Oct(string digits) => Convert.ToInt32(digits, 8);

    /// <summary>The permission digits of a mode, such as "640", or four of them when a special bit is set.</summary>
    public static string Digits(int mode) => Convert.ToString(mode, 8).PadLeft(mode > Oct("777") ? 4 : 3, '0');

    /// <summary>The nine characters that ls -l shows after the file type.</summary>
    public static string Letters(int mode)
    {
        var shown = "rwxrwxrwx".Select((letter, i) => (mode & (256 >> i)) != 0 ? letter : '-').ToArray();
        // setuid, setgid and sticky share the place of an x: lower case with the x, upper case without it.
        void Mark(int bit, int at, char letter)
        {
            if ((mode & bit) != 0) shown[at] = shown[at] == 'x' ? letter : char.ToUpperInvariant(letter);
        }
        Mark(Oct("4000"), 2, 's');
        Mark(Oct("2000"), 5, 's');
        Mark(Oct("1000"), 8, 't');
        return new(shown);
    }

    /// <summary>A mode after one change such as "g+w" or "o=r".</summary>
    public static int Change(int mode, string change)
    {
        var at = change.IndexOfAny(['+', '-', '=']);
        var wanted = change[(at + 1)..].Sum(c => c == 'r' ? 4 : c == 'w' ? 2 : 1);
        foreach (var who in change[..at].Replace("a", "ugo"))
        {
            var shift = who == 'u' ? 6 : who == 'g' ? 3 : 0;
            mode = change[at] switch
            {
                '+' => mode | (wanted << shift),
                '-' => mode & ~(wanted << shift),
                _ => (mode & ~(7 << shift)) | (wanted << shift),
            };
        }
        return mode;
    }

    /// <summary>The mode that <c>touch</c> or <c>mkdir</c> gives: they ask for 666 or 777, and umask takes bits away.</summary>
    public static int Created(int umask, bool directory) => Oct(directory ? "777" : "666") & ~umask;

    // Modes an ordinary file or directory could have: the owner can at least read, and others never have more than the owner.
    private static int Mode(Random r)
    {
        var owner = r.Next(4, 8);
        var group = r.Next(8) & owner;
        return (owner << 6) | (group << 3) | (r.Next(8) & group);
    }

    private static string Line(char type, int mode, string name) => $"{type}{Letters(mode)} 1 alice devs 1204 Mar  4 09:12 {name}";

    private static readonly string[] Classes = ["the owner", "the group", "everyone else"];

    private static string Parts(int mode) => string.Join(", ", Classes.Select((name, i) =>
    {
        var digit = (mode >> (6 - 3 * i)) & 7;
        var letters = Letters(mode).Substring(3 * i, 3);
        return $"{letters} for {name} is {digit}";
    }));

    private static Drill ReadMode(Random r)
    {
        var mode = Mode(r);
        return new("Give the permissions of this file as a three-digit number.", Line('-', mode, "report.txt"),
            [new("Mode", Digits(mode), "number")],
            $"Count r as 4, w as 2 and x as 1, three characters at a time, after the first character. {Parts(mode)}.");
    }

    private static Drill WriteMode(Random r)
    {
        var mode = Mode(r);
        return new($"Write mode {Digits(mode)} as the nine characters that ls -l shows, such as rwxr-xr-x.", "",
            [new("Permissions", Letters(mode), "mode")],
            $"Each digit is one group of three: r is 4, w is 2 and x is 1. {Parts(mode)}.");
    }

    private static Drill Chmod(Random r)
    {
        string[] who = ["u", "g", "o", "a", "ug", "go"], what = ["r", "w", "x", "rw", "rx", "wx", "rwx"];
        while (true)
        {
            var start = Mode(r);
            var changes = Enumerable.Range(0, r.Next(1, 3))
                .Select(_ => who[r.Next(who.Length)] + "+-="[r.Next(3)] + what[r.Next(what.Length)]).ToArray();
            var end = changes.Aggregate(start, Change);
            if (end == start) continue;
            var command = $"chmod {string.Join(',', changes)} report.txt";
            var steps = string.Join(" ", changes.Select((c, i) => $"{c} gives {Digits(changes[..(i + 1)].Aggregate(start, Change))}."));
            return new($"The file report.txt has mode {Digits(start)}. You run:\n{command}\nWhat is its mode now?", "",
                [new("Mode", Digits(end), "number")],
                $"+ adds the permissions, - takes them away and = sets exactly those. u is the owner, g the group, o everyone else and a all three. " +
                $"Starting from {Digits(start)}: {steps}");
        }
    }

    private static readonly string[] Umasks = ["022", "002", "027", "077", "007", "033", "037", "026", "013"];

    private static Drill UmaskNew(Random r)
    {
        var umask = Umasks[r.Next(Umasks.Length)];
        var (file, directory) = (Created(Oct(umask), false), Created(Oct(umask), true));
        return new($"Your umask is {umask}. You make a file with touch and a directory with mkdir, in a folder with no default ACL. What mode does each get?", "",
            [new("New file", Digits(file), "number"), new("New directory", Digits(directory), "number")],
            $"umask lists permissions to leave out. touch asks for 666 and mkdir asks for 777. Removing the bits of {umask} " +
            $"leaves {Digits(file)} for the file and {Digits(directory)} for the directory. It removes bits and does not subtract numbers.");
    }

    private static Drill UmaskFind(Random r)
    {
        var umask = Umasks[r.Next(Umasks.Length)];
        var (file, directory) = (Created(Oct(umask), false), Created(Oct(umask), true));
        return new($"New directories must get mode {Digits(directory)} and new files mode {Digits(file)}. Which umask does that?", "",
            [new("umask", umask, "number")],
            $"A new directory starts from 777, so the umask is what {Digits(directory)} lacks: {umask}. " +
            $"A new file starts from 666, and the same umask leaves {Digits(file)}.");
    }

    // Each special bit where it is used: setuid and setgid on programs, setgid and sticky on directories.
    private static readonly (char Type, int Bits, string Name)[] SpecialCases =
        [('-', 4, "backup"), ('-', 2, "post"), ('d', 2, "shared"), ('d', 1, "drop"), ('d', 3, "team")];

    private static Drill Special(Random r)
    {
        var (type, bits, name) = SpecialCases[r.Next(SpecialCases.Length)];
        var mode = Mode(r) | (bits << 9);
        var line = Line(type, mode, name);
        return new("Give the full mode as a four-digit number.", line,
            [new("Mode", Digits(mode), "number")],
            "The first digit holds the special bits: setuid is 4, setgid is 2 and sticky is 1. In ls, s stands where the owner's or " +
            "group's x would be, and t where the others' x would be. A small letter means that x is set too, a capital that it is not. " +
            $"Here the first digit is {bits} and the other three are {Digits(mode & Oct("777"))}.");
    }

    private static Drill Who(Random r)
    {
        // Any digits, so that the owner can have less than the group, which is where people go wrong.
        var mode = (r.Next(8) << 6) | (r.Next(8) << 3) | r.Next(8);
        var (user, groups, which, shift) = r.Next(3) switch
        {
            0 => ("alice", "the groups alice and devs", 0, 6),
            1 => ("bob", "the groups bob and devs", 1, 3),
            _ => ("carol", "the group carol only", 2, 0),
        };
        var digit = (mode >> shift) & 7;
        string Answer(int bit) => (digit & bit) != 0 ? "Yes" : "No";
        return new($"The user {user} belongs to {groups}, is not root, and can open the folder. What can {user} do with this file?",
            Line('-', mode, "notes.txt"),
            [new("Read it", Answer(4), "choice", ["Yes", "No"]), new("Change its contents", Answer(2), "choice", ["Yes", "No"])],
            $"Linux uses one set of three and stops there: the owner's if you own the file, else the group's if you are in its group, else the last one. " +
            $"For {user} that is {Classes[which]}: {Letters(mode).Substring(which * 3, 3)}.");
    }
}
