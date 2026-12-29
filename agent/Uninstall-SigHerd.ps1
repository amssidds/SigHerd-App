<#
.SYNOPSIS
  Removes the SigHerd agent from this PC. Run it as administrator.

.DESCRIPTION
  Signatures already in Outlook stay there and can be edited or deleted like any other.
#>
$ErrorActionPreference = 'Stop'
$programFiles = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }
Unregister-ScheduledTask -TaskName 'SigHerd' -Confirm:$false -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $programFiles 'SigHerd')
Write-Output 'SigHerd is removed.'
