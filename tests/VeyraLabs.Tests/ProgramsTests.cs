using VeyraLabs.Api;

namespace VeyraLabs.Tests;

public sealed class ProgramsTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory().FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public void A_program_is_only_taken_from_a_full_folder_in_PATH()
    {
        var file = Path.Combine(_folder, OperatingSystem.IsWindows() ? "tool.exe" : "tool");
        File.WriteAllText(file, "");

        Assert.Equal(file, Programs.Find("tool", _folder));
        Assert.Null(Programs.Find("tool", "."));
        Assert.Null(Programs.Find("tool", Path.GetRelativePath(Environment.CurrentDirectory, _folder)));
    }
}
