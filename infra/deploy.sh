#!/usr/bin/env bash
# Deploys the lf-local demo to Azure: infrastructure (Bicep), the two container images (built in
# ACR, no local Docker needed for them), and the web build (Static Web App). Safe to re-run: each
# run publishes the current checkout. See infra/README.md.
#
#   RG=lf-local-demo LOCATION=eastus2 infra/deploy.sh
#
# Needs: az (logged in, Owner or User Access Administrator on the resource group for the AcrPull
# role assignment), corepack/pnpm, Node, and packages/model-wasm/build (or Docker to build it).
set -euo pipefail

RG="${RG:-lf-local-demo}"
LOCATION="${LOCATION:-eastus2}"
NAME="${NAME:-lfdemo}"
TAG="${TAG:-$(git rev-parse --short HEAD)$(git diff --quiet HEAD || echo "-dirty")}"
DEPLOYMENT=lf-local

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
pnpm() { corepack pnpm "$@"; }

deploy() {
  az deployment group create -g "$RG" -n "$DEPLOYMENT" -f infra/main.bicep \
    -p name="$NAME" deployApps="$1" imageTag="$TAG" -o none
}
output() {
  az deployment group show -g "$RG" -n "$DEPLOYMENT" --query "properties.outputs.$1.value" -o tsv
}

echo "==> Resource group $RG ($LOCATION)"
az group create -n "$RG" -l "$LOCATION" -o none

echo "==> Infrastructure (registry, environment, storage, Static Web App)"
deploy false
ACR="$(output acrName)"

echo "==> Building images in $ACR (tag $TAG)"
az acr build -r "$ACR" -t "lf-sync-server:$TAG" -f apps/sync-server/Dockerfile . -o none
az acr build -r "$ACR" -t "lf-importer:$TAG" services/importer -o none

echo "==> Container Apps"
deploy true
SYNC_URL="$(output syncUrl)"
IMPORTER_URL="$(output importerUrl)"
SWA="$(output staticWebAppName)"
WEB_URL="$(output webUrl)"

echo "==> Web build (VITE_SYNC_URL=$SYNC_URL, VITE_IMPORTER_URL=$IMPORTER_URL)"
[ -f packages/model-wasm/build/lf_goals.wasm ] || pnpm build:wasm
pnpm install --frozen-lockfile
VITE_SYNC_URL="$SYNC_URL" VITE_IMPORTER_URL="$IMPORTER_URL" pnpm --filter @lf-local/web build

echo "==> Uploading to Static Web App $SWA"
TOKEN="$(az staticwebapp secrets list -n "$SWA" -g "$RG" --query properties.apiKey -o tsv)"
npx -y @azure/static-web-apps-cli@2 deploy apps/web/dist \
  --deployment-token "$TOKEN" --env production --no-use-keychain

cat <<EOF

Deployed $TAG
  web       $WEB_URL
  sync      $SYNC_URL      (health: ${SYNC_URL/wss:/https:}/health)
  importer  $IMPORTER_URL  (health: $IMPORTER_URL/health; first request after idle is slow)
EOF
