# Azure demo deployment

```sh
az login
RG=lf-local-demo LOCATION=eastus2 infra/deploy.sh
```

Re-run the same command to publish the current checkout. Images are tagged with the git commit
(`-dirty` if there are uncommitted changes).

## What it creates

| Piece         | Azure resource                     | Notes                                                                 |
| ------------- | ---------------------------------- | --------------------------------------------------------------------- |
| `apps/web`    | Static Web App (Free)              | Vite build with `VITE_SYNC_URL` / `VITE_IMPORTER_URL` baked in        |
| `sync-server` | Container App, 1 replica, always on | Azure Files share `sync-data` mounted at `/app/data`                  |
| `importer`    | Container App, 0–3 replicas         | Scales to zero; the first import after idle waits for a cold start    |
| shared        | ACR (Basic), user-assigned identity with AcrPull, Log Analytics, Container Apps environment | |

[`main.bicep`](main.bicep) is deployed twice by [`deploy.sh`](deploy.sh): first with
`deployApps=false` (registry and everything else), then the images are built in ACR with
`az acr build` (no local Docker needed for them), then with `deployApps=true` (the two apps).

## Requirements

- `az`, logged in, with **Owner** or **User Access Administrator** on the resource group (the
  template assigns AcrPull to the apps' identity). Contributor alone fails at that step.
- Node 24 + corepack. `packages/model-wasm/build/` must exist, or Docker to run `pnpm build:wasm`.
- Network access to fetch the Pyodide assets on the first web build.

## Things to know

- **No authentication.** Anyone with a Project link can open and edit it; the importer and sync
  endpoints are public. Fine for a demo with unguessable links, not for real data.
- **Sync data** lives in the `sync-data` file share. Deleting the resource group deletes it.
- **One sync-server replica, by design.** During a redeploy the old and new revisions overlap
  briefly; clients reconnect on their own.
- Static Web Apps are only offered in a few regions (`staticWebAppLocation`, default
  `eastus2`); everything else uses `LOCATION`.
- `apps/web/public/staticwebapp.config.json` adds the MIME types Static Web Apps does not know
  (`.whl`, `.py`, …); without it the offline import tools 404.
- Tear down: `az group delete -n "$RG"`.
