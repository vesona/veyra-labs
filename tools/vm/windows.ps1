# Lesson claims that need a real Windows Server 2025 VM. It CHANGES the machine (a scheduled task, a folder, a share,
# a certificate and, if IIS is installed, a site), so restore a snapshot afterwards. It removes what it adds.
# Run it in one go, in an administrator PowerShell, and keep the output:
#   powershell -ExecutionPolicy Bypass -File windows.ps1 -ThrowawayVm *>&1 | Tee-Object vm-windows.txt
param([switch]$ThrowawayVm)
if (-not $ThrowawayVm) { 'This changes the machine. Run it only on a VM you will restore, with -ThrowawayVm.'; exit 2 }
$script:pass = 0; $script:fail = 0; $script:cannot = 0
function t([string]$name, [scriptblock]$test) {
    try { $ErrorActionPreference = 'Stop'; if (& $test) { $script:pass++; "pass  $name" } else { $script:fail++; "FAIL  $name" } }
    catch { $script:fail++; "FAIL  $name"; "        $($_.Exception.Message)" }
}
function na([string]$name, [string]$why) { $script:cannot++; "n/a   $name  ($why)" }
"== $((Get-CimInstance Win32_OperatingSystem).Caption), $(Get-Date)"

# Scheduled tasks
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 3'
Register-ScheduledTask -TaskName 'Claim Test' -Action $action -Trigger (New-ScheduledTaskTrigger -Daily -At 3am) -User 'SYSTEM' | Out-Null
t 'tasks: Get-ScheduledTask lists it' { Get-ScheduledTask -TaskName 'Claim Test' }
t 'tasks: .Actions, .Triggers and .Principal show each piece' { $x = Get-ScheduledTask 'Claim Test'; $x.Actions.Execute -eq 'cmd.exe' -and $x.Triggers.Count -eq 1 -and $x.Principal.UserId -eq 'SYSTEM' }
t 'tasks: Start-ScheduledTask runs it now, Get-ScheduledTaskInfo shows result and next run' { Start-ScheduledTask 'Claim Test'; Start-Sleep 5; $i = Get-ScheduledTaskInfo 'Claim Test'; $i.LastTaskResult -eq 3 -and $i.LastRunTime -gt (Get-Date).AddMinutes(-2) -and $i.NextRunTime }
t 'tasks: Set-ScheduledTask with New-ScheduledTaskAction changes the action' { Set-ScheduledTask -TaskName 'Claim Test' -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit 0') | Out-Null; (Get-ScheduledTask 'Claim Test').Actions.Arguments -eq '/c exit 0' }
Unregister-ScheduledTask 'Claim Test' -Confirm:$false

# Shares
New-Item -ItemType Directory C:\ClaimShare -Force | Out-Null
New-SmbShare -Name ClaimShare -Path C:\ClaimShare -ReadAccess 'Everyone' | Out-Null
t 'shares: Get-SmbShare shows the folder behind a share' { (Get-SmbShare ClaimShare).Path -eq 'C:\ClaimShare' }
t 'shares: Grant-SmbShareAccess adds to the list' { Grant-SmbShareAccess ClaimShare -AccountName 'BUILTIN\Users' -AccessRight Change -Force | Out-Null; Get-SmbShareAccess ClaimShare | Where-Object AccountName -eq 'BUILTIN\Users' }
t 'shares: Revoke-SmbShareAccess removes from it' { Revoke-SmbShareAccess ClaimShare -AccountName 'BUILTIN\Users' -Force | Out-Null; -not (Get-SmbShareAccess ClaimShare | Where-Object AccountName -eq 'BUILTIN\Users') }
t 'shares: icacls shows the folder list, which is separate' { (icacls C:\ClaimShare) -match 'BUILTIN\\Users' }
Remove-SmbShare ClaimShare -Force; Remove-Item C:\ClaimShare -Recurse -Force

# Certificates and IIS
$cert = New-SelfSignedCertificate -DnsName 'claim.test' -CertStoreLocation Cert:\LocalMachine\My
t 'web: Cert:\LocalMachine\My lists names and end dates' { Get-ChildItem Cert:\LocalMachine\My | Where-Object { $_.Thumbprint -eq $cert.Thumbprint -and $_.NotAfter -gt (Get-Date) } }
if (Get-Service W3SVC -ErrorAction SilentlyContinue) {
    Import-Module WebAdministration
    New-Item -ItemType Directory C:\ClaimSite -Force | Out-Null; 'hello' | Set-Content C:\ClaimSite\index.html
    New-Website -Name Claim -PhysicalPath C:\ClaimSite -Port 8443 -Ssl -HostHeader 'claim.test' -SslFlags 1 | Out-Null
    (Get-WebBinding -Name Claim -Protocol https).AddSslCertificate($cert.Thumbprint, 'My')
    t 'web: the binding answers to its host name' { (curl.exe -sk --resolve claim.test:8443:127.0.0.1 https://claim.test:8443/) -eq 'hello' }
    t 'web: a binding with a host name does not answer to the address alone' { (curl.exe -sk https://127.0.0.1:8443/) -ne 'hello' }
    $new = New-SelfSignedCertificate -DnsName 'claim.test' -CertStoreLocation Cert:\LocalMachine\My
    t 'web: a new certificate in the store changes nothing until the binding uses it' { (netsh http show sslcert hostnameport=claim.test:8443) -match $cert.Thumbprint }
    Remove-Website Claim; netsh http delete sslcert hostnameport=claim.test:8443 | Out-Null
    Remove-Item C:\ClaimSite -Recurse -Force; Remove-Item "Cert:\LocalMachine\My\$($new.Thumbprint)"
} else { na 'web: IIS bindings' 'IIS is not installed; Install-WindowsFeature Web-Server adds it, then run again' }
Remove-Item "Cert:\LocalMachine\My\$($cert.Thumbprint)"
if (Get-Service WlanSvc -ErrorAction SilentlyContinue) { t 'wifi: netsh wlan show interfaces' { (netsh wlan show interfaces) -match 'interface' } }
else { na 'wifi: netsh wlan commands' 'no Wi-Fi on this machine' }
"== $script:pass pass, $script:fail FAIL, $script:cannot cannot test. Now restore the snapshot."
