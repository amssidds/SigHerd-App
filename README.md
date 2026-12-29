<p align="center">
  <img src="docs/images/hero.jpg" alt="SigHerd: one email signature for the whole company, in Outlook Classic on Windows">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-AGPL--3.0-006039?labelColor=04251a" alt="Licence: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/Node.js-22.13%2B-006039?labelColor=04251a" alt="Node.js 22.13 or newer">
  <img src="https://img.shields.io/badge/npm_packages-0-006039?labelColor=04251a" alt="No npm packages">
  <img src="https://img.shields.io/badge/version-0.1-ffc53d?labelColor=04251a" alt="Version 0.1">
</p>

<p align="center">
  <a href="#start-the-server"><b>Start the server</b></a> ·
  <a href="#install-on-a-pc"><b>Install on a PC</b></a> ·
  <a href="docs/how-it-works.md"><b>How it works</b></a> ·
  <a href="https://sigherd.com"><b>Hosted version</b></a>
</p>

# SigHerd

**Company email signatures for Outlook Classic, without Microsoft 365.**

Keep your staff list and one signature design on your own server. A small script on each Windows PC puts the right signature in Outlook, keeps it up to date, and puts it back when someone changes it.

It works with any email host, because it sets the signature inside Outlook. Email is never rerouted, and SigHerd never reads your email or passwords.

![Your server sends the signature to each Windows PC, which sets it in Outlook Classic and reports its status back](docs/images/how-it-works.png)

> **Early version (0.1).** Try it on one PC before you roll it out. Bug reports are very welcome.

## See it

### One design, filled in for each person

Edit the HTML on the left and see the result on the right. Empty fields hide themselves.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/design-dark.png">
  <img src="docs/images/design-light.png" alt="The Design page, with the signature HTML next to a live preview">
</picture>

### Know which PCs are up to date

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/pcs-dark.png">
  <img src="docs/images/pcs-light.png" alt="The PCs page, listing each Outlook account with its status">
</picture>

### Everyone in one list

Add people one by one, or import a CSV file. Shared mailboxes such as info@ and sales@ get their own signature.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/staff-dark.png">
  <img src="docs/images/staff-light.png" alt="The Staff page, listing names, email addresses and job titles">
</picture>

### Banners that remove themselves

Give a banner a first and last day. It appears under every signature, then goes away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banners-dark.png">
  <img src="docs/images/banners-light.png" alt="The Banners page, with one banner showing now">
</picture>

<sub>The company, people and PCs in these pictures are made up.</sub>

## Also good to know

- **It repairs itself.** The agent checks at sign-in and every hour.
- **It is small enough to read.** No npm packages, no tracking, and an agent of two short PowerShell scripts.
- **It covers Outlook Classic on Windows only** (2016, 2019, 2021, 2024 and Microsoft 365 Apps). The New Outlook app, webmail, Mac and phones do not use the same signature settings.

## Why I made it

I look after IT for a small company. We use Outlook with our own email host, and every signature tool I found wanted Microsoft 365, Google Workspace or Exchange. The other choice was fixing signatures by hand, one PC at a time.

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
