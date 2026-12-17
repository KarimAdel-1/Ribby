#!/usr/bin/env bash
# First-time setup on the server: writes infra/deploy/.env.production with fresh random secrets
# and infra/deploy/s3.json for SeaweedFS. Safe to re-run: existing values are kept.
#   bash infra/deploy/setup.sh ribby.example.com you@example.com
set -euo pipefail
cd "$(dirname "$0")"

DOMAIN="${1:-}"
ACME_EMAIL="${2:-}"
ENV_FILE=.env.production

if [ ! -f "$ENV_FILE" ]; then
  if [ -z "$DOMAIN" ] || [ -z "$ACME_EMAIL" ]; then
    echo "Usage: bash infra/deploy/setup.sh <domain> <email for HTTPS certificates>" >&2
    exit 1
  fi
  secret() { openssl rand -hex "${1:-24}"; }
  cat > "$ENV_FILE" <<EOF
# Ribby production settings. Keep this file private (chmod 600); never commit it.
DOMAIN=$DOMAIN
ACME_EMAIL=$ACME_EMAIL
CONTACT_EMAIL=$ACME_EMAIL
# The Forge app's installation link (developer console -> Distribution), for "Install in Jira".
JIRA_INSTALL_URL=
# Sign in with Atlassian for Ribby desktop: an OAuth 2.0 (3LO) app in the developer console with
# the User identity API (read:me) and the callback https://$DOMAIN/desktop/atlassian/callback.
ATLASSIAN_OAUTH_CLIENT_ID=
ATLASSIAN_OAUTH_CLIENT_SECRET=

# Generated secrets (change only before the first start).
POSTGRES_PASSWORD=$(secret)
APP_MIGRATOR_PASSWORD=$(secret)
APP_USER_PASSWORD=$(secret)
BETTER_AUTH_SECRET=$(secret 32)
S3_ACCESS_KEY=ribby$(secret 6)
S3_SECRET_KEY=$(secret)

# Email is off for a Jira-only server (nothing sends it). Only for the standalone web app
# (RIBBY_JIRA_ONLY=false): EMAIL_PROVIDER=resend, a Resend API key and a sender on a verified domain.
EMAIL_PROVIDER=none
RESEND_API_KEY=
EMAIL_FROM="Ribby <no-reply@$DOMAIN>"

# AI (OpenAI). Copy the model settings from your working local .env.
OPENAI_API_KEY=
LLM_MODEL_FAST=
LLM_MODEL_BALANCED=
LLM_MODEL_ADVANCED=
LLM_MODEL_SMALL=
LLM_MODEL_EMBEDDING=
LLM_MODEL_VISION=
LLM_REASONING_FAST=
LLM_REASONING_BALANCED=
LLM_REASONING_ADVANCED=
LLM_REASONING_SMALL=
# ADR-035: "flex" runs the worker's background AI calls on OpenAI's cheaper, slower tier.
LLM_BACKGROUND_SERVICE_TIER=flex
STT_MODEL_REALTIME=
# The final transcript from the recording (ADR-032), e.g. gpt-transcribe; empty = live only.
STT_MODEL_BATCH=
TTS_MODEL=
TTS_VOICE=

# Demo data and the judge account (judge@ribby.demo). 1 = create on start; keep 1 for the
# hackathon. DEMO_PASSWORD must be at least 12 characters.
SEED_DEMO=1
DEMO_PASSWORD=$(secret 9)
# Optional: extra evaluator logins, each with their own demo workspace. Comma-separated full
# names in quotes; each signs in as <first name>@ribby.demo with DEMO_PASSWORD.
DEMO_EVALUATORS=
EOF
  chmod 600 "$ENV_FILE"
  echo "Wrote infra/deploy/$ENV_FILE. Fill in OPENAI_API_KEY, the model settings and the Atlassian values."
else
  echo "infra/deploy/$ENV_FILE exists; keeping it."
fi

# SeaweedFS credentials file, from the same keys.
value() { grep -E "^$1=" "$ENV_FILE" | head -n1 | cut -d= -f2-; }
S3_ACCESS_KEY=$(value S3_ACCESS_KEY)
S3_SECRET_KEY=$(value S3_SECRET_KEY)
cat > s3.json <<EOF
{
  "identities": [
    {
      "name": "app",
      "credentials": [{ "accessKey": "$S3_ACCESS_KEY", "secretKey": "$S3_SECRET_KEY" }],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    }
  ]
}
EOF
# The file store runs as a non-root user in its container and must read this file (the server has
# no other users; .env.production above stays 600).
chmod 644 s3.json
echo "Wrote infra/deploy/s3.json."
