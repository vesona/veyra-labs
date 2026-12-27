using VeyraLabs.Api;

namespace VeyraLabs.Tests;

public sealed class ProgramsTests : IDisposable
{
    // Under the current folder, so that there is a relative way to name it on any computer.
    private readonly string _folder = Directory.CreateDirectory(Path.Combine(Environment.CurrentDirectory, "programs-" + Guid.NewGuid().ToString("n"))).FullName;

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
