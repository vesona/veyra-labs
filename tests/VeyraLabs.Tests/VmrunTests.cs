using Microsoft.Extensions.Configuration;
using VeyraLabs.Api;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Tests;

/// <summary>The real caller of vmrun, with a small script in the place of vmrun.</summary>
public sealed class VmrunTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("veyralabs-vmrun-").FullName;

    public void Dispose() => TestFolder.Remove(_folder);

    private Vmrun StandIn(string windows, string linux)
    {
        var path = Path.Combine(_folder, OperatingSystem.IsWindows() ? "vmrun.cmd" : "vmrun");
        File.WriteAllText(path, OperatingSystem.IsWindows() ? $"@echo off\r\n{windows}\r\n" : $"#!/bin/sh\n{linux}\n");
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        return new(new ConfigurationBuilder().AddInMemoryCollection([new("VmrunPath", path)]).Build());
    }

    [Fact]
    public async Task A_window_that_stays_open_does_not_hold_up_the_start()
    {
        // VMware Workstation, opened by vmrun, keeps vmrun's output open until it is closed. Here that is 30 seconds.
        var vmrun = StandIn("echo started\r\nstart \"\" /b ping -n 30 127.0.0.1", "echo started\nsleep 30 &");
        var said = await vmrun.RunAsync(CancellationToken.None, "start", "netlab.vmx", "gui").WaitAsync(TimeSpan.FromSeconds(20));
        Assert.StartsWith("started", said);
    }

    [Fact]
    public async Task What_vmrun_says_when_it_fails_is_passed_on()
    {
        var vmrun = StandIn("echo Error: The file is already in use\r\nexit /b 1", "echo 'Error: The file is already in use'\nexit 1");
        var error = await Assert.ThrowsAsync<LabException>(() => vmrun.RunAsync(CancellationToken.None, "start", "netlab.vmx", "gui"));
        Assert.Contains("It said: The file is already in use.", error.Message);
    }
}
