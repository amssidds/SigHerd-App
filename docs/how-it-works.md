# How it works

## On the server

A small Node.js program with no npm packages, and one SQLite database in the data folder.

| Stored | How |
|---|---|
| Staff details | Name, email, job title, phone and mobile, as you typed them |
| Admin password | Hashed with scrypt |
| Sign-in sessions and the agent key | Only as SHA-256 hashes |
| PC reports | PC name, Windows user name, email address, status and time. Removed after 90 days |

The server does not contact any other service.

## On the PC

| Where | What |
|---|---|
| `C:\Program Files\SigHerd` | The agent, a small launcher, and `config.json` with the server address and key |
| Scheduled task `SigHerd` | Runs at sign-in and every hour, as the signed-in user, with normal rights |
| `%APPDATA%\Microsoft\Signatures` | `SigHerd (name@example.com).htm` and `.txt` |
| `%LOCALAPPDATA%\SigHerd` | A log, and a note of accounts waiting for an Outlook restart |
| `HKCU\Software\Microsoft\Office\16.0\Outlook\Profiles` | Two values per account: `New Signature` and `Reply-Forward Signature` |

Signatures that people made themselves are not deleted. They are just no longer the default.

If someone is not on the staff list, the agent leaves their Outlook alone.

## The agent key

Anyone who can sign in to a PC can read the key in `config.json`. It cannot open the portal or change anything there. It can:

- get the signature of an email address that is on your staff list, and
- send status reports, so a dishonest user could report a false status.

If a PC is lost or someone leaves on bad terms, create a new key and run the installer again.

The installer downloads the agent from your server, so whoever controls the server controls what the agent does on your PCs. Keep the server updated, use https, and use a strong password.

## Designs

A design is HTML with placeholders such as `{{name}}`. Values are escaped, so a name cannot break the layout.

`{{#mobile}}Mobile: {{mobile}}{{/mobile}}` is shown only if the person has a mobile number.

Outlook Classic draws email with Word, so use tables, inline styles, and PNG or JPG images with a set width.
