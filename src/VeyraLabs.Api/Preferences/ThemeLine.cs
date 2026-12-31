using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Preferences;

/// <summary>The shape of a theme the learner made, the same as web/src/lib/customTheme.ts reads.</summary>
public static partial class ThemeLine
{
    public const string Shape = "name=…; background=#rrggbb; panel=#rrggbb; text=#rrggbb; linux=#rrggbb; windows=#rrggbb; "
        + "rocky=#rrggbb; operations=#rrggbb; strength=0 to 100; bar=filled or plain";
    private const int MostSaved = 20;

    private const string Color = "#[0-9a-fA-F]{6}";

    [GeneratedRegex("^name=[^;=\r\n]{1,24}; background=" + Color + "; panel=" + Color + "; text=" + Color + "; linux=" + Color
        + "; windows=" + Color + "; rocky=" + Color + "; operations=" + Color + @"; strength=(100|[1-9]?[0-9]); bar=(filled|plain)\z")]
    private static partial Regex Line();

    public static bool IsValid(string line) => line.Length <= 400 && Line().IsMatch(line);

    public static bool AreValid(string lines) =>
        lines == "" || lines.Split('\n') is { Length: <= MostSaved } each && each.All(IsValid);
}
