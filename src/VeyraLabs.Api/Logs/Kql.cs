using System.Globalization;
using System.Text;

namespace VeyraLabs.Api.Logs;

/// <summary>What is wrong with a query, in words for the person who wrote it.</summary>
public sealed class KqlException(string message) : Exception(message);

// This file reads a query into a tree. KqlRun.cs runs the tree. Only the part of the Kusto Query Language listed in
// docs/behaviour/log-search.md is read; everything else says that it is not run here, so that nothing a learner types
// means something else here than in the real tool.

internal abstract record Expr;
internal sealed record Literal(object? Value) : Expr;
internal sealed record Column(string Name) : Expr;
internal sealed record Call(string Name, Expr[] Args) : Expr;
internal sealed record Unary(Expr Of) : Expr;
internal sealed record Binary(string Op, Expr Left, Expr Right) : Expr;
internal sealed record InList(Expr Of, Expr[] List, bool Negated, bool IgnoreCase) : Expr;
internal sealed record Between(Expr Of, Expr Low, Expr High, bool Negated) : Expr;

/// <summary>An expression with the name its column gets. The name is null when the query gives none.</summary>
internal sealed record Named(string? Name, Expr Expr);
internal sealed record SortKey(Expr Expr, bool Ascending);

internal abstract record Step;
internal sealed record Where(Expr Condition) : Step;
internal sealed record Project(Named[] Columns) : Step;
internal sealed record ProjectAway(string[] Columns) : Step;
internal sealed record Extend(Named[] Columns) : Step;
internal sealed record Summarize(Named[] Aggregates, Named[] By) : Step;
internal sealed record Sort(SortKey[] Keys) : Step;
internal sealed record Top(int Rows, SortKey Key) : Step;
internal sealed record Take(int Rows) : Step;
internal sealed record CountRows : Step;
internal sealed record Distinct(string[] Columns) : Step;

internal sealed record Query(string Table, Step[] Steps);

internal enum TokenKind { Name, Text, Number, Span, Symbol, End }

internal sealed record Token(TokenKind Kind, string Text, object? Value, int Start, int End);

internal sealed class KqlParser
{
    private const int LongestQuery = 4000;
    private const int DeepestNesting = 40;

    private readonly List<Token> _tokens;
    private int _next;
    private int _depth;

    // Real KQL that this app does not run. Naming them lets the message say so, and not "that is wrong".
    private static readonly HashSet<string> OtherOperators = new(StringComparer.Ordinal)
    {
        "join", "union", "render", "parse", "search", "find", "mv-expand", "make-series", "let", "lookup", "evaluate",
        "project-rename", "project-reorder", "project-keep", "getschema", "sample", "serialize", "as", "invoke", "fork",
        "facet", "partition", "top-nested", "reduce", "scan", "externaldata", "print", "range", "datatable",
    };

    private KqlParser(string source)
    {
        _tokens = Read(source);
    }

    public static Query Parse(string source)
    {
        if (string.IsNullOrWhiteSpace(source)) throw new KqlException("Write a query first. It starts with the name of a table, such as SecurityEvent.");
        if (source.Length > LongestQuery) throw new KqlException($"This query is longer than {LongestQuery} characters.");
        return new KqlParser(source).Query();
    }

    private static List<Token> Read(string s)
    {
        var tokens = new List<Token>();
        var i = 0;
        while (i < s.Length)
        {
            var c = s[i];
            var start = i;
            if (char.IsWhiteSpace(c)) { i++; continue; }
            // datetime(2027-01-02 08:00) is not made of ordinary words and signs, so its inside is taken as written.
            if (tokens is [.., { Text: "datetime" }, { Text: "(" }])
            {
                var close = s.IndexOf(')', i);
                if (close < 0) throw new KqlException("A bracket after datetime is not closed.");
                tokens.Add(new Token(TokenKind.Text, s[i..close].Trim(), null, i, close));
                i = close;
                continue;
            }
            if (c == '/' && i + 1 < s.Length && s[i + 1] == '/')
            {
                while (i < s.Length && s[i] != '\n') i++;
                continue;
            }
            if (c is '"' or '\'' || (c == '@' && i + 1 < s.Length && s[i + 1] is '"' or '\''))
            {
                tokens.Add(Quoted(s, ref i));
                continue;
            }
            if (char.IsAsciiDigit(c))
            {
                while (i < s.Length && char.IsAsciiDigit(s[i])) i++;
                // A point is part of the number only with a digit after it, so that "1..5" stays three tokens.
                if (i + 1 < s.Length && s[i] == '.' && char.IsAsciiDigit(s[i + 1]))
                {
                    i++;
                    while (i < s.Length && char.IsAsciiDigit(s[i])) i++;
                }
                var number = s[start..i];
                var unit = i;
                while (unit < s.Length && char.IsAsciiLetter(s[unit])) unit++;
                if (unit > i)
                {
                    tokens.Add(new Token(TokenKind.Span, s[start..unit], Span(number, s[i..unit]), start, unit));
                    i = unit;
                }
                else
                {
                    object value = long.TryParse(number, NumberStyles.None, CultureInfo.InvariantCulture, out var whole)
                        ? (object)whole : double.Parse(number, CultureInfo.InvariantCulture);
                    tokens.Add(new Token(TokenKind.Number, number, value, start, i));
                }
                continue;
            }
            if (char.IsAsciiLetter(c) || c == '_')
            {
                while (i < s.Length && (char.IsAsciiLetterOrDigit(s[i]) || s[i] == '_')) i++;
                var word = s[start..i];
                // A few operators have a hyphen in their name, and "in~" has a tilde.
                if (word is "project" or "mv" or "make" or "top" && i < s.Length && s[i] == '-')
                {
                    i++;
                    while (i < s.Length && char.IsAsciiLetter(s[i])) i++;
                }
                if (word == "in" && i < s.Length && s[i] == '~') i++;
                tokens.Add(new Token(TokenKind.Name, s[start..i], null, start, i));
                continue;
            }
            if (c == '!' && i + 1 < s.Length && char.IsAsciiLetter(s[i + 1]))
            {
                i++;
                while (i < s.Length && (char.IsAsciiLetter(s[i]) || s[i] is '_' or '~')) i++;
                tokens.Add(new Token(TokenKind.Name, s[start..i], null, start, i));
                continue;
            }
            var two = i + 1 < s.Length ? s.Substring(i, 2) : "";
            if (two is "==" or "!=" or "=~" or "!~" or "<=" or ">=" or "..")
            {
                i += 2;
                tokens.Add(new Token(TokenKind.Symbol, two, null, start, i));
                continue;
            }
            if ("|,()=<>+-*/%;".Contains(c))
            {
                i++;
                tokens.Add(new Token(TokenKind.Symbol, c.ToString(), null, start, i));
                continue;
            }
            if (c == '.') throw new KqlException("A point cannot stand here. Text goes in quotes, such as \"10.\". Without quotes, two points are only used in between (low .. high).");
            if (c == '&') throw new KqlException("& is not used here. To ask for two things at once, write and.");
            throw new KqlException($"\"{c}\" is not something a query can hold here.");
        }
        tokens.Add(new Token(TokenKind.End, "", null, s.Length, s.Length));
        return tokens;
    }

    private static Token Quoted(string s, ref int i)
    {
        var start = i;
        // @"..." takes every character as it is, which suits Windows names such as @"CONTOSO\sam".
        var verbatim = s[i] == '@';
        if (verbatim) i++;
        var quote = s[i++];
        var text = new StringBuilder();
        while (i < s.Length && s[i] != quote && s[i] != '\n')
        {
            if (s[i] == '\\' && !verbatim)
            {
                var after = i + 1 < s.Length ? s[i + 1] : ' ';
                text.Append(after switch
                {
                    '\\' => '\\', '"' => '"', '\'' => '\'', 'n' => '\n', 't' => '\t',
                    _ => throw new KqlException(@"A single \ inside text starts a special character. For a real backslash write \\, or put @ before the text: @""DOMAIN\user""."),
                });
                i += 2;
            }
            else text.Append(s[i++]);
        }
        if (i >= s.Length || s[i] != quote) throw new KqlException($"This text has no closing {quote}.");
        i++;
        return new Token(TokenKind.Text, s[start..i], text.ToString(), start, i);
    }

    private static TimeSpan Span(string number, string unit)
    {
        var amount = double.Parse(number, CultureInfo.InvariantCulture);
        return unit switch
        {
            "d" => TimeSpan.FromDays(amount),
            "h" => TimeSpan.FromHours(amount),
            "m" => TimeSpan.FromMinutes(amount),
            "s" => TimeSpan.FromSeconds(amount),
            "ms" => TimeSpan.FromMilliseconds(amount),
            _ => throw new KqlException($"\"{number}{unit}\" is not a length of time. Use d, h, m or s, such as 10m."),
        };
    }

    private Token Peek => _tokens[_next];
    private Token Advance() => _tokens[_next < _tokens.Count - 1 ? _next++ : _next];

    private bool Accept(string text)
    {
        if (Peek.Kind is not (TokenKind.Symbol or TokenKind.Name) || Peek.Text != text) return false;
        Advance();
        return true;
    }

    private void Expect(string text, string message)
    {
        if (!Accept(text)) throw new KqlException(message);
    }

    private string Name(string what)
    {
        if (Peek.Kind != TokenKind.Name) throw new KqlException($"Expected {what}{Found()}.");
        return Advance().Text;
    }

    private string Found() => Peek.Kind == TokenKind.End ? ", and the query ends there" : $", not \"{Peek.Text}\"";

    private Query Query()
    {
        if (Peek.Text == "let") throw new KqlException("let is real KQL, but this practice search does not run it yet.");
        var table = Name("the name of a table, such as SecurityEvent");
        var steps = new List<Step>();
        while (Accept("|")) steps.Add(Step());
        if (Peek.Kind != TokenKind.End)
        {
            var after = _tokens[Math.Min(_next + 1, _tokens.Count - 1)].Text;
            throw new KqlException(Peek.Text switch
            {
                "=" when after is ">" or "<" => $"Write {after}=, with the = second.",
                "=" => "To compare two values use ==. A single = only names a column.",
                "AND" or "And" or "OR" or "Or" => $"Words in KQL are lower case: write {Peek.Text.ToLowerInvariant()}.",
                "(" when _tokens[_next - 1].Text == "count" => "count is a step of its own here, written without brackets: | count",
                ";" => "This practice search runs one query at a time, without ;.",
                _ => $"Expected | and the next step{Found()}.",
            });
        }
        return new(table, [.. steps]);
    }

    private Step Step()
    {
        var name = Name("a step after |, such as where");
        switch (name)
        {
            case "where":
            case "filter":
                return new Where(Expression());
            case "project":
                return new Project(NamedList());
            case "project-away":
                return new ProjectAway(ColumnList());
            case "extend":
                return new Extend(NamedList());
            case "summarize":
            {
                var aggregates = Peek.Text == "by" ? [] : NamedList();
                var by = Accept("by") ? NamedList() : [];
                if (aggregates.Length == 0 && by.Length == 0) throw new KqlException("summarize needs what to work out, such as count().");
                return new Summarize(aggregates, by);
            }
            case "sort":
            case "order":
            {
                Expect("by", $"Write {name} by, then the column.");
                var keys = new List<SortKey>();
                do keys.Add(Key()); while (Accept(","));
                return new Sort([.. keys]);
            }
            case "top":
            {
                var rows = Rows("top");
                Expect("by", "Write top, a number, by, then the column.");
                return new Top(rows, Key());
            }
            case "take":
            case "limit":
                return new Take(Rows(name));
            case "count":
                return new CountRows();
            case "distinct":
                return new Distinct(Accept("*") ? [] : ColumnList());
            default:
                throw new KqlException(OtherOperators.Contains(name)
                    ? $"{name} is real KQL, but this practice search does not run it yet."
                    : $"\"{name}\" is not a KQL step. Steps here: where, project, project-away, extend, summarize, sort by, top, take, count, distinct.");
        }
    }

    private int Rows(string step)
    {
        if (Peek.Value is not long rows || rows > int.MaxValue) throw new KqlException($"{step} needs a whole number of rows, such as {step} 10.");
        Advance();
        return (int)rows;
    }

    // KQL sorts from high to low unless asc is written.
    private SortKey Key()
    {
        var expression = Expression();
        var ascending = Accept("asc");
        if (!ascending) Accept("desc");
        return new SortKey(expression, ascending);
    }

    private string[] ColumnList()
    {
        var names = new List<string>();
        do names.Add(Name("a column name")); while (Accept(","));
        return [.. names];
    }

    private Named[] NamedList()
    {
        var list = new List<Named>();
        do
        {
            string? name = null;
            if (Peek.Kind == TokenKind.Name && _tokens[_next + 1].Text == "=")
            {
                name = Advance().Text;
                Advance();
            }
            list.Add(new Named(name, Expression()));
        }
        while (Accept(","));
        return [.. list];
    }

    private Expr Expression()
    {
        if (++_depth > DeepestNesting) throw new KqlException("This query has too many brackets inside brackets.");
        var left = And();
        while (Accept("or")) left = new Binary("or", left, And());
        _depth--;
        return left;
    }

    private Expr And()
    {
        var left = Comparison();
        while (Accept("and")) left = new Binary("and", left, Comparison());
        return left;
    }

    private static readonly HashSet<string> Comparisons = new(StringComparer.Ordinal)
    {
        "==", "!=", "=~", "!~", "<", "<=", ">", ">=",
        "has", "!has", "has_cs", "!has_cs", "contains", "!contains", "contains_cs", "!contains_cs",
        "startswith", "!startswith", "startswith_cs", "!startswith_cs", "endswith", "!endswith", "endswith_cs", "!endswith_cs",
    };

    private Expr Comparison()
    {
        var left = Sum();
        var op = Peek.Kind is TokenKind.Symbol or TokenKind.Name ? Peek.Text : "";
        if (Comparisons.Contains(op))
        {
            Advance();
            return new Binary(op, left, Sum());
        }
        if (op is "in" or "in~" or "!in" or "!in~")
        {
            Advance();
            Expect("(", $"Put the values after {op} in brackets, such as {op} (\"a\", \"b\").");
            var values = new List<Expr>();
            do values.Add(Expression()); while (Accept(","));
            Expect(")", "A bracket is not closed.");
            return new InList(left, [.. values], op.StartsWith('!'), op.EndsWith('~'));
        }
        if (op is "between" or "!between")
        {
            Advance();
            const string shape = "Write between (low .. high).";
            Expect("(", shape);
            var low = Sum();
            Expect("..", shape);
            var high = Sum();
            Expect(")", shape);
            return new Between(left, low, high, op == "!between");
        }
        if (op is "matches" or "has_any" or "has_all" or "hasprefix" or "hassuffix")
            throw new KqlException($"{op} is real KQL, but this practice search does not run it yet.");
        return left;
    }

    private Expr Sum()
    {
        var left = Product();
        while (Peek.Text is "+" or "-" && Peek.Kind == TokenKind.Symbol) left = new Binary(Advance().Text, left, Product());
        return left;
    }

    private Expr Product()
    {
        var left = Value();
        while (Peek.Text is "*" or "/" or "%" && Peek.Kind == TokenKind.Symbol) left = new Binary(Advance().Text, left, Value());
        return left;
    }

    private Expr Value()
    {
        var token = Peek;
        switch (token.Kind)
        {
            case TokenKind.Text:
            case TokenKind.Number:
            case TokenKind.Span:
                Advance();
                return new Literal(token.Value);
            case TokenKind.Symbol when token.Text == "-":
                if (++_depth > DeepestNesting) throw new KqlException("This query has too many signs in a row.");
                Advance();
                var of = Value();
                _depth--;
                return new Unary(of);
            case TokenKind.Symbol when token.Text == "(":
                Advance();
                var inner = Expression();
                Expect(")", "A bracket is not closed.");
                return inner;
            case TokenKind.Name:
                Advance();
                if (token.Text is "true" or "false") return new Literal(token.Text == "true");
                if (!Accept("(")) return new Column(token.Text);
                if (token.Text == "datetime") return Date();
                var args = new List<Expr>();
                if (!Accept(")"))
                {
                    do args.Add(Expression()); while (Accept(","));
                    Expect(")", $"A bracket after {token.Text} is not closed.");
                }
                return new Call(token.Text, [.. args]);
            default:
                throw new KqlException($"Expected a column or a value{Found()}.");
        }
    }

    private Expr Date()
    {
        var inside = Peek.Text == ")" ? "" : Advance().Text;
        Expect(")", "A bracket after datetime is not closed.");
        if (!DateTime.TryParse(inside, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var date))
            throw new KqlException($"datetime({inside}) is not a date. Write it as datetime(2027-01-31 14:00).");
        return new Literal(date);
    }
}
