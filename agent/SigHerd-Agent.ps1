# SigHerd agent. Runs as the signed-in user at sign-in and once an hour.
# For each mail account in this user's Outlook Classic profiles it:
#   1. gets that person's signature from your SigHerd server,
#   2. saves it in the Outlook signatures folder,
#   3. makes it the default for new messages and replies,
#   4. reports the result to your server.
# It never reads email or passwords.

$ErrorActionPreference = 'Stop'

$stateFolder = Join-Path $env:LOCALAPPDATA 'SigHerd'
$stateFile = Join-Path $stateFolder 'state.json'
$logFile = Join-Path $stateFolder 'agent.log'
$signatureFolder = Join-Path $env:APPDATA 'Microsoft\Signatures'
$profileRoot = 'HKCU:\Software\Microsoft\Office\16.0\Outlook\Profiles'   # Outlook 2016 and newer
$accountList = '9375CFF0413111d3B88A00104B2A6676'                        # where every profile keeps its accounts
$defaults = 'New Signature', 'Reply-Forward Signature'
$utf8 = New-Object System.Text.UTF8Encoding($true)

New-Item -ItemType Directory -Force -Path $stateFolder, $signatureFolder | Out-Null

function Write-Log($message) {
  if ((Test-Path $logFile) -and (Get-Item $logFile).Length -gt 200KB) { Remove-Item $logFile -Force }
  "$(Get-Date -Format s)  $message" | Add-Content -Path $logFile -Encoding UTF8
}

# Outlook saves text as UTF-16 bytes with an empty character at the end.
function ConvertTo-OutlookValue($text) { , [Text.Encoding]::Unicode.GetBytes("$text`0") }

function ConvertFrom-OutlookValue($value) {
  if ($value -is [byte[]]) { return [Text.Encoding]::Unicode.GetString($value).Trim([char]0).Trim() }
  return "$value".Trim()
}

function Get-OutlookAccount {
  if (-not (Test-Path $profileRoot)) { return }
  Get-ChildItem $profileRoot -Recurse -ErrorAction SilentlyContinue |
    Where-Object { $_.PSParentPath -like "*$accountList" } |
    ForEach-Object {
      $values = Get-ItemProperty $_.PSPath
      $address = ConvertFrom-OutlookValue $values.'Email'
      if (-not $address) { $address = ConvertFrom-OutlookValue $values.'Account Name' }
      if ($address -like '*@*') {
        [pscustomobject]@{ Email = $address.ToLower(); Path = $_.PSPath; Values = $values }
      }
    }
}

function Save-Signature($name, $signature) {
  $html = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head><body>' + $signature.html + '</body></html>'
  $htmlFile = Join-Path $signatureFolder "$name.htm"
  if ((Test-Path $htmlFile) -and [IO.File]::ReadAllText($htmlFile) -ceq $html) { return }
  [IO.File]::WriteAllText($htmlFile, $html, $utf8)
  [IO.File]::WriteAllText((Join-Path $signatureFolder "$name.txt"), $signature.text, $utf8)
  Write-Log "Signature saved: $name"
}

# Returns true when a default had to be changed.
function Set-DefaultSignature($account, $name) {
  $changed = $false
  foreach ($setting in $defaults) {
    if ((ConvertFrom-OutlookValue $account.Values.$setting) -ne $name) {
      Set-ItemProperty -Path $account.Path -Name $setting -Value (ConvertTo-OutlookValue $name) -Type Binary
      $changed = $true
    }
  }
  if ($changed) { Write-Log "Default signature set for $($account.Email)" }
  return $changed
}

try {
  $config = Get-Content (Join-Path $PSScriptRoot 'config.json') -Raw | ConvertFrom-Json
  $headers = @{ Authorization = "Bearer $($config.key)" }
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  # Outlook reads the default signature when it starts. "waiting" remembers, for each account,
  # when the default was changed while Outlook was open.
  $waiting = @{}
  if (Test-Path $stateFile) {
    (Get-Content $stateFile -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $waiting[$_.Name] = $_.Value }
  }
  $session = (Get-Process -Id $PID).SessionId   # ignore other people signed in to the same PC
  $outlook = Get-Process OUTLOOK -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $session } | Select-Object -First 1

  $report = @()
  foreach ($account in @(Get-OutlookAccount)) {
    $email = $account.Email
    try {
      $address = "$($config.server)/agent/signature?email=$([uri]::EscapeDataString($email))"
      $signature = Invoke-RestMethod -Uri $address -Headers $headers -UseBasicParsing -TimeoutSec 30

      $name = "SigHerd ($email)"
      Save-Signature $name $signature
      if ((Set-DefaultSignature $account $name) -and $outlook) { $waiting[$email] = (Get-Date).ToString('o') }
      if ($waiting[$email] -and (-not $outlook -or $outlook.StartTime -gt [datetime]$waiting[$email])) { $waiting.Remove($email) }

      $report += @{ email = $email; status = 'ok'; hash = $signature.hash; restart_needed = $waiting.ContainsKey($email) }
    } catch {
      $code = 0
      if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
      if ($code -eq 404) {
        # Not on the staff list: leave whatever signature they have.
        $report += @{ email = $email; status = 'not_listed'; hash = ''; restart_needed = $false }
      } else {
        Write-Log "$email failed: $($_.Exception.Message)"
        $report += @{ email = $email; status = 'error'; hash = ''; restart_needed = $false }
      }
    }
  }
  $waiting | ConvertTo-Json | Set-Content -Path $stateFile -Encoding UTF8

  if ($report.Count) {
    $body = @{ computer = $env:COMPUTERNAME; user = $env:USERNAME; accounts = @($report) } | ConvertTo-Json -Depth 4
    Invoke-RestMethod -Method Post -Uri "$($config.server)/agent/checkin" -Headers $headers -ContentType 'application/json; charset=utf-8' `
      -Body ([Text.Encoding]::UTF8.GetBytes($body)) -UseBasicParsing -TimeoutSec 30 | Out-Null
  }
} catch {
  Write-Log "Stopped: $($_.Exception.Message)"
}
