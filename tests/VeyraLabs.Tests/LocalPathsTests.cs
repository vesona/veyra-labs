using VeyraLabs.Api;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Tests;

public sealed class LocalPathsTests
{
    [Theory]
    [InlineData(@"\\server\share\lab.vmx")]
    [InlineData("//server/share/lab.vmx")]
    [InlineData(@"\/server\share")]
    [InlineData(@"\\?\UNC\server\share")]
    [InlineData(@"\??\UNC\server\share\lab.vmx")]
    [InlineData("/??/UNC/server/share")]
    public void A_path_on_another_computer_is_refused_on_Windows(string path)
    {
        if (OperatingSystem.IsWindows()) Assert.Throws<LabException>(() => LocalPaths.Require(path));
        else Assert.Equal(path, LocalPaths.Require(path));
    }

    [Theory]
    [InlineData(@"C:\VMs\lab.vmx")]
    [InlineData("/home/me/lab.vmx")]
    [InlineData("")]
    public void A_path_on_this_computer_is_left_alone(string path) => Assert.Equal(path, LocalPaths.Require(path));
}
