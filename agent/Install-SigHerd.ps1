<#
.SYNOPSIS
  Installs the SigHerd agent on this PC. Run it as administrator, or as SYSTEM from an RMM tool.

.DESCRIPTION
  Copies the agent to Program Files and creates a scheduled task. The task runs as whoever is
  signed in, with normal rights, at sign-in and once an hour. Run this again to update the agent.

.EXAMPLE
  .\Install-SigHerd.ps1 -Server https://signatures.example.com -Key YOUR_AGENT_KEY
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Server,
  [Parameter(Mandatory = $true)][string]$Key,
  [switch]$AllowHttp   # only for testing on your own network
)

$ErrorActionPreference = 'Stop'
$taskName = 'SigHerd'

$identity = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Please run this in PowerShell as administrator.'
}

$Server = $Server.TrimEnd('/')
if ($Server -notlike 'https://*' -and -not ($AllowHttp -and $Server -like 'http://*')) {
  throw 'The server address must start with https://. For a test on your own network, add -AllowHttp.'
}

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# Normal users can read Program Files but not change it, so nobody can swap the agent.
$programFiles = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }   # also right in 32-bit tools
$folder = Join-Path $programFiles 'SigHerd'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$agent = Join-Path $folder 'SigHerd-Agent.ps1'
Invoke-WebRequest -Uri "$Server/agent/SigHerd-Agent.ps1" -OutFile $agent -UseBasicParsing

# Users can read the key. It can only fetch signatures and send status reports.
@{ server = $Server; key = $Key } | ConvertTo-Json | Set-Content -Path (Join-Path $folder 'config.json') -Encoding UTF8

# PowerShell shows a window for a moment even when hidden. Starting it from here avoids that.
$launcher = Join-Path $folder 'run.vbs'
"CreateObject(""WScript.Shell"").Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -File """"$agent"""""", 0, False" |
  Set-Content -Path $launcher -Encoding ASCII

$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$launcher`""
$triggers = @(
  (New-ScheduledTaskTrigger -AtLogOn),
  (New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Hours 1))
)
$users = New-ScheduledTaskPrincipal -GroupId 'S-1-5-32-545' -RunLevel Limited   # the built-in Users group
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Principal $users -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $taskName

Write-Output 'SigHerd is installed. Restart Outlook to see the signature.'
