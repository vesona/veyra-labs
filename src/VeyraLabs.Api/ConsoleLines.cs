namespace VeyraLabs.Api;

/// <summary>
/// What the app itself says in its console window. A message opens with the mark of a port, as on the pages: empty while
/// something is under way, filled when it is ready. Colors come from the window's own set, so they suit a light or a
/// dark one. A file, a pipe and NO_COLOR get the same words without them.
/// </summary>
public static class ConsoleLines
{
    private const string Begun = "[ ]", On = "[=]", Wrong = "[!]";
    private const string Indent = "      ";

    /// <summary>The app answers: where to open it, and what keeps it running.</summary>
    public static void Ready(string version, string address)
    {
        Console.WriteLine();
        Mark(Console.Out, On, ConsoleColor.Green, $"Veyra Labs {version} is ready", Colors(Console.IsOutputRedirected));
        Console.Write($"{Indent}Open ");
        Paint(Console.Out, address, ConsoleColor.Cyan, Colors(Console.IsOutputRedirected));
        Console.WriteLine(" in your browser.");
        Console.WriteLine($"{Indent}Keep this window open while you use it. Ctrl+C stops the app.");
        Console.WriteLine();
    }

    /// <summary>Something is under way, or needs a person. Each call is one line.</summary>
    public static void Say(string line) => Mark(Console.Out, Begun, ConsoleColor.Yellow, line, Colors(Console.IsOutputRedirected));

    /// <summary>The app cannot go on. The first line says why, the rest what to do.</summary>
    public static void Trouble(string message)
    {
        var lines = message.ReplaceLineEndings("\n").Split('\n');
        Console.Error.WriteLine();
        Mark(Console.Error, Wrong, ConsoleColor.Red, lines[0], Colors(Console.IsErrorRedirected));
        foreach (var line in lines[1..]) Console.Error.WriteLine(Indent + line);
    }

    /// <summary>Whether to use color, by the usual agreement (no-color.org): any value of NO_COLOR switches it off.</summary>
    public static bool Colors(bool redirected) =>
        !redirected && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("NO_COLOR")) && Environment.GetEnvironmentVariable("TERM") != "dumb";

    private static void Mark(TextWriter to, string mark, ConsoleColor color, string line, bool colors)
    {
        to.Write("  ");
        Paint(to, mark, color, colors);
        to.WriteLine(" " + line);
    }

    private static void Paint(TextWriter to, string text, ConsoleColor color, bool colors)
    {
        if (colors) Console.ForegroundColor = color;
        to.Write(text);
        if (colors) Console.ResetColor();
    }
}
