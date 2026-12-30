using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Microsoft.Win32.SafeHandles;

namespace VeyraLabs.Api.Services;

/// <summary>
/// A Windows job object around a script's process: it limits memory and the number of processes, and closing it stops
/// everything the script started. It does not protect files.
/// </summary>
[SupportedOSPlatform("windows")]
public static class JobLimits
{
    private const uint ActiveProcess = 0x8, JobMemory = 0x200, DieOnException = 0x400, KillOnClose = 0x2000;
    private const int ExtendedLimits = 9;

    /// <summary>Puts the process in a job. If Windows will not, the script is stopped rather than run without limits.</summary>
    public static IDisposable Hold(Process process)
    {
        var job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
        var limits = new Extended
        {
            Basic = new Basic { LimitFlags = ActiveProcess | JobMemory | DieOnException | KillOnClose, ActiveProcessLimit = 16 },
            JobMemoryLimit = 512 * 1024 * 1024,
        };
        if (!job.IsInvalid && SetInformationJobObject(job, ExtendedLimits, ref limits, (uint)Marshal.SizeOf<Extended>())
            && AssignProcessToJobObject(job, process.SafeHandle)) return job;
        var error = new Win32Exception(Marshal.GetLastWin32Error()).Message;
        job.Dispose();
        process.Kill(entireProcessTree: true);
        throw new LabException($"The script was stopped, because Windows could not limit it: {error}", 500);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Basic
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public nuint MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public nuint Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Extended
    {
        public Basic Basic;
        public ulong ReadOperations, WriteOperations, OtherOperations, ReadTransfers, WriteTransfers, OtherTransfers;
        public nuint ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern SafeFileHandle CreateJobObjectW(IntPtr attributes, IntPtr name);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetInformationJobObject(SafeFileHandle job, int kind, ref Extended information, uint length);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AssignProcessToJobObject(SafeFileHandle job, SafeProcessHandle process);
}
