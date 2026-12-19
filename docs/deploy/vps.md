# Deploying Ribby on a VPS

One Linux server runs everything with Docker Compose. Caddy gets HTTPS certificates automatically. About 30 minutes, most of it waiting for the first build.

## What you need

- **A server:** Ubuntu 24.04, 4 GB RAM or more (2 vCPU), 40 GB disk, a public IPv4 address. Any provider works (Hetzner, DigitalOcean, OVH, Contabo…).
- **A domain** where you can add DNS records.
- **An OpenAI API key** and the model settings from your working local `.env`.
- **A Resend account** with your domain verified, for sign-up, password and invitation emails. The judge account works without email, but production refuses to start without an email provider.

## 1. DNS

Point two records at the server's IP address (replace `ribby.example.com` with your domain):

| Type | Name                      | Value     |
| ---- | ------------------------- | --------- |
| A    | `ribby.example.com`       | server IP |
| A    | `files.ribby.example.com` | server IP |

`files.` serves the signed upload and download links for recordings and CVs. Wait until both names resolve (`ping ribby.example.com`) before step 4, or the certificates fail.

## 2. Prepare the server

SSH in as root (or a sudo user) and run:

```bash
apt update && apt upgrade -y
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
git clone https://github.com/<your-account>/<your-repo>.git /opt/ribby
cd /opt/ribby
```

If the repository is private, use a deploy key or a personal access token for the clone.

## 3. Settings and secrets

```bash
bash infra/deploy/setup.sh ribby.example.com you@example.com
nano infra/deploy/.env.production
```

The script writes `infra/deploy/.env.production` with fresh random passwords and keys, and `infra/deploy/s3.json` for the file store. Both files are private and git-ignored. In the editor, fill in:

- Email stays off (`EMAIL_PROVIDER=none`): a Jira-only server sends none. Only for the standalone web app (`RIBBY_JIRA_ONLY=false`), set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `EMAIL_FROM` with a sender on your verified domain.
- `OPENAI_API_KEY` and every `LLM_*`, `STT_*` and `TTS_*` value, copied from your local `.env`.
- If this server handles Ribby's Forge Remote requests, set `ATLASSIAN_FORGE_APP_ID` to the full `app.id` from `forge/manifest.yml`. The web container uses it to verify the Forge Invocation Token.
- `JIRA_INSTALL_URL`: the Forge installation link (developer console → Distribution), used by every **Install in Jira** button on the public site.
- **Sign in with Atlassian** for Ribby desktop: in the [developer console](https://developer.atlassian.com/console/myapps/), create an OAuth 2.0 integration, add the **User identity API** (`read:me`), and set its callback URL to `https://<your domain>/desktop/atlassian/callback`. Put its client ID and secret in `ATLASSIAN_OAUTH_CLIENT_ID` and `ATLASSIAN_OAUTH_CLIENT_SECRET`. Without them, Run it live in Jira still signs the desktop app in; its own sign-in button then explains that.
- `RIBBY_JIRA_ONLY` defaults to `true`: the web app and its account pages redirect to `/jira`, because Ribby is used in Jira. Set it to `false` only to use the standalone web app.
- `SEED_DEMO=1` keeps the demo workspace and the judge account. `DEMO_PASSWORD` is their password; the script generated one, so change it to whatever you'll give the judges (12 characters or more).
- `DEMO_EVALUATORS` (optional) gives named people their own login and demo workspace: `DEMO_EVALUATORS="First Last,First Last"`. Each signs in as `<first name>@ribby.demo` with `DEMO_PASSWORD`. Keep the names on the server, not in the repository.

## 4. Start

```bash
docker compose -f infra/docker/compose.prod.yml --env-file infra/deploy/.env.production up -d --build
```

The first build takes 5 to 15 minutes. Then, in order:

1. the database and the file store start;
2. `init` sets the database passwords, runs the migrations and (with `SEED_DEMO=1`) creates the demo data;
3. the web app, the realtime service and the worker start;
4. Caddy gets the certificates.

Check it:

```bash
docker compose -f infra/docker/compose.prod.yml --env-file infra/deploy/.env.production ps
docker compose -f infra/docker/compose.prod.yml --env-file infra/deploy/.env.production logs init
curl -s https://ribby.example.com/api/health
```

`init` should show "exited (0)", the other services "running". Open `https://ribby.example.com/sign-in` and sign in as `judge@ribby.demo` with your `DEMO_PASSWORD`.

## 5. Updates

```bash
cd /opt/ribby && git pull
docker compose -f infra/docker/compose.prod.yml --env-file infra/deploy/.env.production up -d --build
```

Migrations run on every start. The demo seed is safe to re-run.

## 6. The desktop app

The installers must know the server's address, which is set when they are built:

1. On GitHub, open the repository → **Settings → Secrets and variables → Actions → Variables** and add:
   - `DESKTOP_API_URL` = `https://ribby.example.com`
   - `DESKTOP_REALTIME_URL` = `wss://ribby.example.com/ws`
2. **Actions → Desktop release → Run workflow**, with a tag such as `desktop-v0.1.0`. It builds the Windows installer and the macOS disk images and attaches them to a GitHub release.
3. Share the installer from the GitHub release with your team yourself. The web app has no download link (D40), so only people you give it to can install the desktop app and use the AI allowance.

## 7. Backups

```bash
crontab -e
# add:
15 3 * * * bash /opt/ribby/infra/deploy/backup.sh >> /var/log/ribby-backup.log 2>&1
```

Every night this saves a database dump and the file store in `infra/deploy/backups`, keeping 7 days. Copy that folder somewhere else too. It holds candidate data, so keep it private.

## Sharing a server

When another app's Caddy already holds ports 80 and 443 on the server, Ribby runs without its own Caddy and the other Caddy hands Ribby's two names to it. `infra/deploy/shared-server/compose.shared.yml` does this:

- Ribby's Caddy is switched off, and each Ribby container gets a memory cap.
- One small proxy, `ribby-edge`, joins the other app's Docker network (`SHARED_PROXY_NETWORK` in `.env.production`, default `chiro_default`). Its name is unique there. It forwards to Ribby's containers by their full names (`ribby-web-1` and so on), because the other app probably uses the same service names (`web`, `postgres`).

Start Ribby with both files:

```bash
docker compose -f infra/docker/compose.prod.yml -f infra/deploy/shared-server/compose.shared.yml \
  --env-file infra/deploy/.env.production up -d
```

Then add two blocks to the other app's Caddyfile, check it, and reload that Caddy:

```caddyfile
ribby.example.com {
	encode zstd gzip
	request_header -Cf-Connecting-Ip
	reverse_proxy ribby-edge:80
}

files.ribby.example.com {
	request_body {
		max_size 2GB
	}
	reverse_proxy ribby-edge:80
}
```

`caddy validate` refuses a broken file before `caddy reload` applies it, so the other app keeps running either way. If the image is too big to build next to a running app, build it on another machine and load it on the server (`docker save ribby-app:latest | gzip | ssh <server> 'gunzip | docker load'`), then start with `--no-build`.

## Troubleshooting

| Symptom                                     | Check                                                                              |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| The browser says the certificate is invalid | DNS for both names points at this server; ports 80 and 443 are open; `logs caddy`. |
| `init` failed                               | `logs init`. Usually a missing value in `.env.production`.                         |
| The web app restarts                        | `logs web`. A missing required setting is named in the log.                        |
| The practice mic says AI isn't configured   | `STT_MODEL_REALTIME` and `OPENAI_API_KEY` are set; restart.                        |
| The live copilot never connects             | `logs realtime`; the page must be opened over `https://` on the same domain.       |
| The desktop app can't upload a recording    | `files.<domain>` resolves and has a certificate (`logs caddy`).                    |

Don't change `POSTGRES_PASSWORD` after the first start: the database keeps the first one. The app passwords (`APP_USER_PASSWORD`, `APP_MIGRATOR_PASSWORD`) are set again on every start, so changing them is fine. To start over completely, run `down -v` with the same `-f` and `--env-file` options. That deletes all data.
