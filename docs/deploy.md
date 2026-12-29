# Install on many PCs

Every method runs the same command, once per PC, with administrator or SYSTEM rights. The installer creates a scheduled task that does the rest as each signed-in user. Running it again is safe, and is how you update the agent.

```powershell
powershell -ExecutionPolicy Bypass -File .\Install-SigHerd.ps1 -Server https://signatures.example.com -Key YOUR_KEY
```

Start with one PC, then a few, then everyone.

## RMM tools

1. Add `Install-SigHerd.ps1` as a script that runs as SYSTEM.
2. Pass `-Server` and `-Key` as its parameters. If your tool has a field for secrets, put the key there.

## Microsoft Intune

A platform script cannot take parameters. Make a copy of the installer, and replace the whole `param( ... )` block with:

```powershell
param()
$Server = 'https://signatures.example.com'
$Key = 'YOUR_KEY'
$AllowHttp = $false
```

Upload it under **Devices, Scripts and remediations, Platform scripts**:

| Setting | Choose |
|---|---|
| Run this script using the logged on credentials | **No** (the installer needs SYSTEM) |
| Enforce script signature check | No, unless you sign it |
| Run script in 64-bit PowerShell | Yes |

## Group Policy

Use a computer **startup** script, because it runs as SYSTEM. Logon scripts run as the user and cannot install the agent.

1. Open **Computer Configuration, Policies, Windows Settings, Scripts (Startup/Shutdown), Startup, PowerShell Scripts**.
2. Add `Install-SigHerd.ps1` with these parameters: `-Server https://signatures.example.com -Key YOUR_KEY`

## Remove it

Run `Uninstall-SigHerd.ps1` as administrator. You can download it from `https://your-server/agent/Uninstall-SigHerd.ps1`. Signatures already in Outlook stay until someone deletes them.

## When something is wrong

| What you see | What to check |
|---|---|
| The PC is not on the PCs page | Has someone signed in since the install, and opened Outlook at least once? Read `%LOCALAPPDATA%\SigHerd\agent.log` |
| "Restart Outlook" | Normal after the first install. Outlook reads the default signature when it starts |
| "Not on the staff list" | The address in Outlook differs from the one in the portal |
| The log says 401 | The key was replaced. Run the installer again with the new key |
| The logo is missing for other people | The logo address must open in a private browser window, without signing in |
| Nothing changes, and there are no errors | They may be using the New Outlook app, which is not supported |
