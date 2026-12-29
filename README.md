# SigHerd

**Company email signatures for Outlook Classic, without Microsoft 365.**

Keep your staff list and one signature design in a small web portal on your own server. A script on each Windows PC puts the right signature in Outlook, keeps it up to date, and puts it back when someone changes it.

It works with any email host, because it sets the signature inside Outlook. Email is never rerouted, and SigHerd never reads your email or passwords.

> **Early version (0.1).** Try it on one PC before you roll it out. Bug reports are very welcome.

## Why I made it

I look after IT for a small company. We use Outlook with our own email host, and every signature tool I found wanted Microsoft 365, Google Workspace or Exchange. The other choice was fixing signatures by hand, one PC at a time.

## What it does

- **One design for everyone**, filled in with each person's name, job title and numbers
- **Staff list** in the portal, with CSV import and export
- **Shared mailboxes** such as info@ and sales@ get their own signature
- **Banners** with a first and last day, so an old campaign removes itself
- **PC status**: which PCs are up to date, waiting, or need Outlook restarted
- **Repairs itself**: checks at sign-in and every hour
- **Small enough to read**: no npm packages, no tracking, and an agent of two short PowerShell scripts

## What it does not do

It only covers **Outlook Classic on Windows** (2016, 2019, 2021, 2024 and Microsoft 365 Apps). The New Outlook app, webmail, Mac and phones do not use the same signature settings.

## Start the server

You need Docker, or Node.js 22.13 or newer.

**With Docker**

```bash
docker compose up -d
docker compose logs sigherd
```

**With Node.js**

```bash
npm start
```

Open `http://your-server:8080` and enter the setup code from the log. Then:

1. **Settings:** add your company name, website and logo.
2. **Staff:** add people, or import a CSV file.
3. **Design:** check the preview, and change the HTML if you like.

## Install on a PC

1. On the **Settings** page, download the installer and create a key.
2. Open PowerShell as administrator in the download folder and run the command shown there:

```powershell
powershell -ExecutionPolicy Bypass -File .\Install-SigHerd.ps1 -Server https://signatures.example.com -Key YOUR_KEY
```

3. Restart Outlook. The PC appears on the **PCs** page.

To install on many PCs with an RMM tool, Intune or Group Policy, see [docs/deploy.md](docs/deploy.md).

## Use https

Staff details and the key travel between the PCs and your server, so use https for anything beyond a quick test. The installer refuses plain http unless you add `-AllowHttp`.

The easiest way is a reverse proxy in front of SigHerd. With [Caddy](https://caddyserver.com), this is the whole config, and it gets the certificate for you:

```
signatures.example.com {
    reverse_proxy localhost:8080
}
```

Then set `PUBLIC_URL` to `https://signatures.example.com` and `TRUST_PROXY` to `1`.

## Settings for the server

| Variable | Default | What it is for |
|---|---|---|
| `PORT` | `8080` | Port to listen on |
| `DATA_DIR` | `./data` (`/data` in Docker) | Where the database is kept |
| `PUBLIC_URL` | empty | The address you open in the browser. Needed for https |
| `TRUST_PROXY` | `0` | Set to `1` only behind your own reverse proxy |
| `TZ` | system | Time zone for banner dates |

**Back up** the data folder while the server is stopped. It is one SQLite database.

**Forgot the password?** Run `npm run reset-password`, or with Docker `docker compose exec sigherd node server/reset-password.js`.

## How it works

Outlook Classic keeps signatures as files in the user's profile, and the default signature for each mail account in the registry. The agent is a scheduled task that runs as the signed-in user, with normal rights. It asks your server for the signature of each account in Outlook, writes the files, sets the default, and reports back.

More detail, including exactly what is stored and who can read it, is in [docs/how-it-works.md](docs/how-it-works.md).

## Don't want to run a server?

A hosted version is planned, with nothing to install except the agent. Join the waitlist at [sigherd.com](https://sigherd.com).

## Contributing

Issues and pull requests are welcome. Run the tests with `npm test`. To report a security problem, please see [SECURITY.md](SECURITY.md).

## Licence

Copyright (C) 2026 Ameen Siddiqui. SigHerd is free software under the [GNU Affero General Public License v3.0](LICENSE). You can use it at work for free. If you change it and offer it to others over a network, you have to share your changes under the same licence.

The Geist font has its own licence in [public/fonts/LICENSE.txt](public/fonts/LICENSE.txt). SigHerd is not connected to Microsoft. Product names belong to their owners.
