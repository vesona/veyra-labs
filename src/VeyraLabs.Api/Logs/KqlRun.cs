using System.Globalization;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Logs;

/// <summary>A table of records. Each column holds one type: string, long, double, bool, datetime, timespan or a list.</summary>
public sealed record LogTable(string Name, string[] Columns, object?[][] Rows);

/// <summary>One row of a result, with the records of the table it was made from. Rules are judged by those.</summary>
public sealed record KqlRow(object?[] Values, int[] Records);

public sealed record KqlResult(string[] Columns, KqlRow[] Rows);

/// <summary>Runs a query over one table. Times are UTC.</summary>
public static class Kql
{
    private const int MostColumns = 60;

    /// <summary>The table a query starts from.</summary>
    public static string TableOf(string query) => KqlParser.Parse(query).Table;

    public static KqlResult Run(string query, LogTable table)
    {
        var parsed = KqlParser.Parse(query);
        if (parsed.Table != table.Name)
        {
            throw new KqlException(parsed.Table.Equals(table.Name, StringComparison.OrdinalIgnoreCase)
                ? $"Names are case-sensitive in KQL: write {table.Name}."
                : $"There is no table called {parsed.Table} here. The table is {table.Name}.");
        }
        var columns = table.Columns;
        var rows = table.Rows.Select((object?[] values, int i) => new KqlRow(values, [i])).ToArray();
        // "Now" is the end of the logs, so that ago() means something on records with old dates.
        var now = table.Rows.Select(r => r[0]).OfType<DateTime>().DefaultIfEmpty(DateTime.UnixEpoch).Max();
        foreach (var step in parsed.Steps)
        {
            (columns, rows) = Apply(step, columns, rows, now);
            if (columns.Length > MostColumns) throw new KqlException($"More than {MostColumns} columns.");
        }
        return new(columns, rows);
    }

    private static (string[], KqlRow[]) Apply(Step step, string[] columns, KqlRow[] rows, DateTime now)
    {
        var scope = new Scope(columns, now);
        switch (step)
        {
            case Where where:
                scope.Check(where.Condition);
                return (columns, [.. rows.Where(r => scope.Eval(where.Condition, r.Values) switch
                {
                    bool yes => yes,
                    null => false,
                    _ => throw new KqlException("where needs something that is true or false, such as EventID == 4625."),
                })]);
            case Project project:
            {
                var names = Names(project.Columns);
                foreach (var column in project.Columns) scope.Check(column.Expr);
                return (names, [.. rows.Select(r => r with { Values = [.. project.Columns.Select(c => scope.Eval(c.Expr, r.Values))] })]);
            }
            case ProjectAway away:
            {
                var gone = away.Columns.Select(scope.Index).ToHashSet();
                var kept = Enumerable.Range(0, columns.Length).Where(i => !gone.Contains(i)).ToArray();
                return ([.. kept.Select(i => columns[i])], [.. rows.Select(r => r with { Values = [.. kept.Select(i => r.Values[i])] })]);
            }
            case Extend extend:
            {
                var names = columns.ToList();
                var given = Names(extend.Columns);
                foreach (var column in extend.Columns) scope.Check(column.Expr);
                foreach (var name in given.Where(n => !names.Contains(n))) names.Add(name);
                var at = given.Select(n => names.IndexOf(n)).ToArray();
                return ([.. names], [.. rows.Select(r =>
                {
                    var values = new object?[names.Count];
                    r.Values.CopyTo(values, 0);
                    for (var i = 0; i < at.Length; i++) values[at[i]] = scope.Eval(extend.Columns[i].Expr, r.Values);
                    return r with { Values = values };
                })]);
            }
            case Summarize summarize:
                return Group(summarize, scope, rows);
            case Sort sort:
                return (columns, Ordered(sort.Keys, scope, rows));
            case Top top:
                return (columns, [.. Ordered([top.Key], scope, rows).Take(top.Rows)]);
            case Take take:
                return (columns, [.. rows.Take(take.Rows)]);
            case CountRows:
                return (["Count"], [new KqlRow([(long)rows.Length], Union(rows))]);
            case Distinct distinct:
            {
                if (distinct.Columns.Distinct(StringComparer.Ordinal).Count() != distinct.Columns.Length)
                    throw new KqlException("distinct names a column twice.");
                var at = distinct.Columns.Length == 0 ? [.. Enumerable.Range(0, columns.Length)] : distinct.Columns.Select(scope.Index).ToArray();
                return ([.. at.Select(i => columns[i])], [.. rows.GroupBy(r => Key(at.Select(i => r.Values[i])), StringComparer.Ordinal)
                    .Select(g => new KqlRow([.. at.Select(i => g.First().Values[i])], Union(g)))]);
            }
            default:
                throw new KqlException("This step is not run here.");
        }
    }

    private static int[] Union(IEnumerable<KqlRow> rows) => [.. rows.SelectMany(r => r.Records).Distinct().Order()];

    private static string Key(IEnumerable<object?> values) => string.Join('\u001f', values.Select(Text));

    // What KQL calls each column of project, extend and "by". A column keeps its name, and so does one that is only
    // rounded down or made text. Anything else worked out is Column1, Column2 and so on.
    private static string[] Names(Named[] columns)
    {
        var taken = new HashSet<string>(StringComparer.Ordinal);
        foreach (var given in columns.Select(c => c.Name ?? (c.Expr as Column)?.Name).OfType<string>())
        {
            if (!taken.Add(given)) throw new KqlException($"Two columns are called {given}. Give one another name.");
        }
        var unnamed = 0;
        return [.. columns.Select(c => c.Name ?? c.Expr switch
        {
            Column column => column.Name,
            Call { Name: "bin" or "tostring" or "startofday", Args: [Column column, ..] } => Free(taken, column.Name),
            _ => Free(taken, $"Column{++unnamed}"),
        })];
    }

    // A name KQL made up itself gets a number after it when another column has it.
    private static string Free(HashSet<string> taken, string name)
    {
        var free = name;
        for (var i = 1; !taken.Add(free); i++) free = name + i.ToString(CultureInfo.InvariantCulture);
        return free;
    }

    private static KqlRow[] Ordered(SortKey[] keys, Scope scope, KqlRow[] rows)
    {
        foreach (var key in keys) scope.Check(key.Expr);
        var values = rows.Select(r => keys.Select(k => scope.Eval(k.Expr, r.Values)).ToArray()).ToArray();
        var places = Enumerable.Range(0, rows.Length).ToList();
        places.Sort((a, b) =>
        {
            for (var i = 0; i < keys.Length; i++)
            {
                var (x, y) = (values[a][i], values[b][i]);
                // Empty values come first going up and last going down, as KQL does.
                var order = x is null || y is null ? (x is null ? y is null ? 0 : -1 : 1) : Order(x, y);
                if (order != 0) return keys[i].Ascending ? order : -order;
            }
            return a.CompareTo(b);
        });
        return [.. places.Select(i => rows[i])];
    }

    private static int Order(object x, object y) => (x, y) switch
    {
        (string a, string b) => string.CompareOrdinal(a, b),
        (DateTime a, DateTime b) => a.CompareTo(b),
        (TimeSpan a, TimeSpan b) => a.CompareTo(b),
        (bool a, bool b) => a.CompareTo(b),
        _ when IsNumber(x) && IsNumber(y) => Real(x).CompareTo(Real(y)),
        _ => throw new KqlException($"{TypeName(x)} and {TypeName(y)} cannot be compared."),
    };

    private static readonly string[] Aggregates = ["count", "countif", "dcount", "dcountif", "sum", "avg", "min", "max", "make_set"];

    private static (string[], KqlRow[]) Group(Summarize step, Scope scope, KqlRow[] rows)
    {
        var calls = step.Aggregates.Select(a => a.Expr is Call call && Aggregates.Contains(call.Name)
            ? call
            : a.Expr is Column column && Aggregates.Contains(column.Name)
                ? throw new KqlException($"Write {column.Name}() with its brackets.")
                : throw new KqlException($"This practice search takes only {string.Join(", ", Aggregates.Select(n => n + "()"))} before \"by\", each on its own. To work something out from them, use extend after it.")).ToArray();
        foreach (var call in calls)
        {
            var wanted = call.Name switch { "count" => 0, "dcountif" => 2, _ => 1 };
            if (call.Args.Length != wanted)
                throw new KqlException(wanted == 0 ? "count() takes nothing inside the brackets. To count some rows use countif()." : $"{call.Name}() takes {wanted} {(wanted == 1 ? "value" : "values")}.");
            foreach (var arg in call.Args) scope.Check(arg);
        }
        foreach (var by in step.By) scope.Check(by.Expr);

        var byNames = Names(step.By);
        var taken = new HashSet<string>(byNames, StringComparer.Ordinal);
        foreach (var given in step.Aggregates.Select(a => a.Name).OfType<string>())
        {
            if (!taken.Add(given)) throw new KqlException($"Two columns are called {given}. Give one another name.");
        }
        var names = byNames.Concat(step.Aggregates.Select((a, i) => a.Name ?? Free(taken, calls[i] switch
        {
            { Name: "count" } => "count_",
            { Name: "countif" } => "countif_",
            { Args: [Column column, ..] } call => $"{(call.Name == "make_set" ? "set" : call.Name)}_{column.Name}",
            var call => $"{(call.Name == "make_set" ? "set" : call.Name)}_",
        }))).ToArray();

        var groups = rows.Select(r => (Row: r, By: step.By.Select(b => scope.Eval(b.Expr, r.Values)).ToArray()))
            .GroupBy(p => Key(p.By), StringComparer.Ordinal).ToList();
        KqlRow Make(object?[] by, KqlRow[] members) =>
            new([.. by, .. calls.Select(c => Aggregate(c, scope, members))], Union(members));

        // With no "by", an empty table still gives one row, such as a count of 0.
        if (step.By.Length == 0) return (names, [Make([], rows)]);
        return (names, [.. groups.Select(g => Make(g.First().By, [.. g.Select(p => p.Row)]))]);
    }

    private static object? Aggregate(Call call, Scope scope, KqlRow[] rows)
    {
        IEnumerable<object?> Of(int arg, IEnumerable<KqlRow> from) => from.Select(r => scope.Eval(call.Args[arg], r.Values));
        bool Yes(KqlRow row, int arg) => scope.Eval(call.Args[arg], row.Values) switch
        {
            bool yes => yes,
            null => false,
            _ => throw new KqlException($"{call.Name}() needs a condition, such as EventID == 4625."),
        };
        static long Different(IEnumerable<object?> values) => values.Where(v => v is not null).Select(Text).Distinct(StringComparer.Ordinal).Count();

        switch (call.Name)
        {
            case "count": return (long)rows.Length;
            case "countif": return (long)rows.Count(r => Yes(r, 0));
            case "dcount": return Different(Of(0, rows));
            case "dcountif": return Different(Of(0, rows.Where(r => Yes(r, 1))));
            case "make_set": return Of(0, rows).Where(v => v is not null).DistinctBy(Text).ToArray();
        }
        var values = Of(0, rows).OfType<object>().ToArray();
        // Nothing to add up is 0, and nothing to average is "not a number", as in KQL.
        if (values.Length == 0) return call.Name switch { "sum" => 0L, "avg" => double.NaN, _ => null };
        switch (call.Name)
        {
            case "min": return values.Aggregate((a, b) => Order(b, a) < 0 ? b : a);
            case "max": return values.Aggregate((a, b) => Order(b, a) > 0 ? b : a);
            default:
                if (values.All(v => v is TimeSpan) && call.Name == "sum") return new TimeSpan(values.Sum(v => ((TimeSpan)v).Ticks));
                if (!values.All(IsNumber)) throw new KqlException($"{call.Name}() needs numbers.");
                if (call.Name == "avg") return values.Average(Real);
                return values.All(v => v is long) ? values.Sum(v => (long)v) : values.Sum(Real);
        }
    }

    private static bool IsNumber(object? v) => v is long or double;
    private static double Real(object v) => v is long l ? l : (double)v;

    private static string TypeName(object? v) => v switch
    {
        string => "text",
        long or double => "a number",
        bool => "true or false",
        DateTime => "a date and time",
        TimeSpan => "a length of time",
        object?[] => "a list",
        _ => "an empty value",
    };

    /// <summary>A value as the result table shows it.</summary>
    public static string Text(object? value) => value switch
    {
        null => "",
        string s => s,
        bool b => b ? "true" : "false",
        long l => l.ToString(CultureInfo.InvariantCulture),
        double d => d.ToString("0.######", CultureInfo.InvariantCulture),
        DateTime t => t.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        TimeSpan t => (t < TimeSpan.Zero ? "-" : "") + t.ToString(t.Duration().Days > 0 ? @"d\.hh\:mm\:ss" : @"hh\:mm\:ss", CultureInfo.InvariantCulture),
        object?[] list => "[" + string.Join(",", list.Select(v => v is string s ? $"\"{s.Replace("\\", "\\\\").Replace("\"", "\\\"")}\"" : Text(v))) + "]",
        _ => value.ToString() ?? "",
    };

    // tostring() and strcat() write some values differently from how a result table shows them.
    private static string Written(object? value) => value switch
    {
        bool b => b ? "True" : "False",
        DateTime t => t.ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", CultureInfo.InvariantCulture),
        TimeSpan t when t.Ticks % TimeSpan.TicksPerSecond != 0 => Text(t) + "." + (Math.Abs(t.Ticks) % TimeSpan.TicksPerSecond).ToString("0000000", CultureInfo.InvariantCulture),
        double d when double.IsNaN(d) => "nan",
        double d when double.IsInfinity(d) => d > 0 ? "inf" : "-inf",
        double d when d == Math.Floor(d) => d.ToString("0.0", CultureInfo.InvariantCulture),
        double d => d.ToString("R", CultureInfo.InvariantCulture),
        _ => Text(value),
    };

    private sealed class Scope(string[] columns, DateTime now)
    {
        public int Index(string name)
        {
            var at = Array.IndexOf(columns, name);
            if (at >= 0) return at;
            var near = columns.FirstOrDefault(c => c.Equals(name, StringComparison.OrdinalIgnoreCase));
            throw new KqlException(near is null
                ? $"There is no column called {name} at this step. Columns here: {string.Join(", ", columns)}. If you mean the text itself, put it in quotes."
                : $"Names are case-sensitive in KQL: write {near}.");
        }

        /// <summary>Finds a wrong column or function even when no row would reach it.</summary>
        public void Check(Expr expression)
        {
            switch (expression)
            {
                case Column c: Index(c.Name); break;
                case Call c:
                    Known(c);
                    foreach (var a in c.Args) Check(a);
                    break;
                case Unary u: Check(u.Of); break;
                case Binary b: Check(b.Left); Check(b.Right); break;
                case InList i: Check(i.Of); foreach (var v in i.List) Check(v); break;
                case Between b: Check(b.Of); Check(b.Low); Check(b.High); break;
            }
        }

        private static void Known(Call call)
        {
            var wanted = call.Name switch
            {
                "now" => 0,
                "ago" or "not" or "isempty" or "isnotempty" or "tolower" or "toupper" or "tostring" or "hourofday" or "startofday" or "ipv4_is_private" => 1,
                "bin" => 2,
                "extract" => 3,
                "strcat" => -1,
                _ when Aggregates.Contains(call.Name) => throw new KqlException($"{call.Name}() works inside summarize."),
                _ => throw new KqlException($"{call.Name}() is not run here. Functions here: ago, bin, extract, hourofday, startofday, ipv4_is_private, isempty, isnotempty, not, strcat, tolower, toupper, tostring."),
            };
            if (wanted >= 0 && call.Args.Length != wanted) throw new KqlException($"{call.Name}() takes {wanted} {(wanted == 1 ? "value" : "values")}.");
        }

        public object? Eval(Expr expression, object?[] row)
        {
            switch (expression)
            {
                case Literal l: return l.Value;
                case Column c: return row[Index(c.Name)];
                case Unary u:
                    return Eval(u.Of, row) switch
                    {
                        long l => -l,
                        double d => -d,
                        TimeSpan t => -t,
                        var v => throw new KqlException($"A minus sign cannot go before {TypeName(v)}."),
                    };
                case Call c: return Function(c, row);
                case InList i:
                {
                    var value = Eval(i.Of, row);
                    var found = i.List.Any(v =>
                    {
                        var (left, right) = Alike(value, Eval(v, row));
                        return Same(left, right, i.IgnoreCase);
                    });
                    return found != i.Negated;
                }
                case Between b:
                {
                    var value = Eval(b.Of, row);
                    var (low, high) = (Eval(b.Low, row), Eval(b.High, row));
                    if (value is null || low is null || high is null) return false;
                    // A length of time as the upper end of a date range counts from its lower end, as KQL does.
                    if (low is DateTime from && high is TimeSpan length) high = from + length;
                    return (Order(value, low) >= 0 && Order(value, high) <= 0) != b.Negated;
                }
                case Binary b: return Operate(b, row);
                default: throw new KqlException("This is not run here.");
            }
        }

        private static bool Same(object? a, object? b, bool ignoreCase)
        {
            if (a is null || b is null) return false;
            if (a is string x && b is string y) return string.Equals(x, y, ignoreCase ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);
            return Order(a, b) == 0;
        }

        // == , != and in read text as the other side's type, so EventID == "4625" works. Text that is not one is empty.
        private static (object?, object?) Alike(object? a, object? b) => (a, b) switch
        {
            (string s, not (string or null)) => (Read(s, b), b),
            (not (string or null), string s) => (a, Read(s, a)),
            _ => (a, b),
        };

        private static object? Read(string text, object like) => like switch
        {
            long or double => long.TryParse(text, CultureInfo.InvariantCulture, out var l) ? l : null,
            bool => bool.TryParse(text, out var b) ? b : null,
            DateTime => DateTime.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var t) ? t : null,
            _ => null,
        };

        private object? Operate(Binary b, object?[] row)
        {
            if (b.Op is "and" or "or")
            {
                bool Side(Expr e) => Eval(e, row) switch
                {
                    bool yes => yes,
                    null => false,
                    _ => throw new KqlException($"Both sides of \"{b.Op}\" must be true or false. Write the comparison in full on each side."),
                };
                return b.Op == "and" ? Side(b.Left) && Side(b.Right) : Side(b.Left) || Side(b.Right);
            }
            var (x, y) = (Eval(b.Left, row), Eval(b.Right, row));
            switch (b.Op)
            {
                case "==" or "!=" or "<" or "<=" or ">" or ">=":
                    if (b.Op is "==" or "!=") (x, y) = Alike(x, y);
                    // An empty value is different from any value, and is neither equal to nor different from another empty one.
                    if (x is null || y is null) return b.Op == "!=" && (x is null) != (y is null);
                    if (b.Op is not ("==" or "!=") && x is string) throw new KqlException($"KQL does not compare text with {b.Op}.");
                    var order = Order(x, y);
                    return b.Op switch { "==" => order == 0, "!=" => order != 0, "<" => order < 0, "<=" => order <= 0, ">" => order > 0, _ => order >= 0 };
                case "+" or "-" or "*" or "/" or "%":
                    return Arithmetic(b.Op, x, y);
            }
            // What is left compares text.
            if (x is null || y is null) return false;
            if (x is not string text || y is not string part) throw new KqlException($"\"{b.Op}\" works on text, not on {TypeName(x is string ? y : x)}.");
            if (b.Op is "=~" or "!~") return text.Equals(part, StringComparison.OrdinalIgnoreCase) == (b.Op == "=~");
            var negated = b.Op.StartsWith('!');
            var word = negated ? b.Op[1..] : b.Op;
            var how = word.EndsWith("_cs", StringComparison.Ordinal) ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase;
            var found = word.Replace("_cs", "", StringComparison.Ordinal) switch
            {
                "has" => HasTerm(text, part, how),
                "contains" => text.Contains(part, how),
                "startswith" => text.StartsWith(part, how),
                _ => text.EndsWith(part, how),
            };
            return found != negated;
        }

        // "has" matches whole terms. A term is a run of letters and digits.
        private static bool HasTerm(string text, string part, StringComparison how)
        {
            if (part.Length == 0) return true;
            for (var at = text.IndexOf(part, how); at >= 0; at = text.IndexOf(part, at + 1, how))
            {
                var end = at + part.Length;
                var before = at == 0 || !char.IsLetterOrDigit(text[at - 1]) || !char.IsLetterOrDigit(part[0]);
                var after = end == text.Length || !char.IsLetterOrDigit(text[end]) || !char.IsLetterOrDigit(part[^1]);
                if (before && after) return true;
                if (end >= text.Length) break;
            }
            return false;
        }

        private static object? Arithmetic(string op, object? x, object? y)
        {
            if (x is null || y is null) return null;
            if (op == "+" && x is DateTime a && y is TimeSpan b) return a + b;
            if (op == "-" && x is DateTime c && y is TimeSpan d) return c - d;
            if (op == "-" && x is DateTime e && y is DateTime f) return e - f;
            if (x is TimeSpan g && y is TimeSpan h)
                return op switch
                {
                    "+" => g + h,
                    "-" => g - h,
                    "/" when h != TimeSpan.Zero => g / h,
                    "%" when h != TimeSpan.Zero => new TimeSpan(Remainder(g.Ticks, h.Ticks)),
                    "*" => throw new KqlException("Two lengths of time cannot be multiplied."),
                    _ => null,
                };
            if (op == "*" && x is TimeSpan i && IsNumber(y)) return i * Real(y);
            if (op == "*" && y is TimeSpan j && IsNumber(x)) return j * Real(x);
            if (op == "/" && x is TimeSpan k && IsNumber(y)) return Real(y) == 0 ? null : k / Real(y);
            if (!IsNumber(x) || !IsNumber(y)) throw new KqlException($"\"{op}\" does not work between {TypeName(x)} and {TypeName(y)}.");
            if (x is long m && y is long n)
            {
                // Two whole numbers give a whole number, so 7 / 2 is 3.
                return op switch { "+" => m + n, "-" => m - n, "*" => m * n, "/" => n == 0 ? null : m / n, _ => n == 0 ? null : Remainder(m, n) };
            }
            var (p, q) = (Real(x), Real(y));
            return op switch { "+" => p + q, "-" => p - q, "*" => p * q, "/" => p / q, _ => ((p % q) + Math.Abs(q)) % Math.Abs(q) };
        }

        // KQL's remainder is never below zero: -7 % 3 is 2.
        private static long Remainder(long a, long b) => b == -1 ? 0 : ((a % b) + Math.Abs(b)) % Math.Abs(b);

        private readonly Dictionary<string, Regex> _patterns = new(StringComparer.Ordinal);

        // What one group of the pattern matched, or empty text. NonBacktracking reads a pattern much as the real engine
        // (RE2) does, and no pattern can make it run for long.
        private string Extract(string pattern, long group, string text)
        {
            if (!_patterns.TryGetValue(pattern, out var regex))
            {
                try { _patterns[pattern] = regex = new Regex(pattern, RegexOptions.NonBacktracking | RegexOptions.CultureInvariant); }
                catch (Exception e) when (e is ArgumentException or NotSupportedException)
                {
                    throw new KqlException("extract() cannot read this pattern: it is not a regular expression without lookarounds or backreferences. The real tool would give empty text, which this practice search does not run.");
                }
            }
            var match = regex.Match(text);
            return match.Success && group < match.Groups.Count ? match.Groups[(int)group].Value : "";
        }

        private object? Function(Call call, object?[] row)
        {
            Known(call);
            var args = call.Args.Select(a => Eval(a, row)).ToArray();
            object Wrong(string need) => throw new KqlException($"{call.Name}() needs {need}.");
            switch (call.Name)
            {
                case "now": return now;
                case "ago": return args[0] is TimeSpan back ? now - back : Wrong("a length of time, such as ago(1d)");
                case "not": return args[0] is bool yes ? !yes : args[0] is null ? null : Wrong("something that is true or false");
                case "isempty": return args[0] is null or "";
                case "isnotempty": return args[0] is not (null or "");
                case "tolower": return Kql.Text(args[0]).ToLowerInvariant();
                case "toupper": return Kql.Text(args[0]).ToUpperInvariant();
                case "tostring": return Written(args[0]);
                case "strcat": return string.Concat(args.Select(Written));
                case "hourofday": return args[0] is DateTime h ? (long)h.Hour : Wrong("a date and time");
                case "startofday": return args[0] is DateTime s ? s.Date : Wrong("a date and time");
                case "ipv4_is_private": return Private(Kql.Text(args[0]));
                case "extract": return args[0] is string pattern && args[1] is long group and >= 0 && args[2] is string or null ? Extract(pattern, group, args[2] as string ?? "") : Wrong("a pattern, a group number from 0 up and a text");
                default:
                    return (args[0], args[1]) switch
                    {
                        (null, _) => null,
                        (long, 0L) => null,
                        (DateTime t, TimeSpan size) when size > TimeSpan.Zero => new DateTime(t.Ticks - (t.Ticks % size.Ticks), DateTimeKind.Utc),
                        (TimeSpan t, TimeSpan size) when size > TimeSpan.Zero => TimeSpan.FromTicks(t.Ticks - Remainder(t.Ticks, size.Ticks)),
                        (long v, long size) when size > 0 => (long)Math.Floor((double)v / size) * size,
                        (long or double, long or double) when Real(args[1]!) > 0 => Math.Floor(Real(args[0]!) / Real(args[1]!)) * Real(args[1]!),
                        _ => Wrong("a column and a size above zero, such as bin(TimeGenerated, 1h)"),
                    };
            }
        }

        // The three private ranges of RFC 1918. Anything that is not an IPv4 address gives an empty value.
        private static bool? Private(string address)
        {
            var plain = address.Split('/')[0];
            if (!System.Net.IPAddress.TryParse(plain, out var ip) || plain.Split('.').Length != 4) return null;
            var b = ip.GetAddressBytes();
            return b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168);
        }
    }
}
