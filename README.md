# Rideau Canal Dashboard

Part of the CST8916 Final Project, Real-time Monitoring System for Rideau Canal Skateway. Main documentation: [rideau-canal-monitoring](https://github.com/peng2026-cloud/rideau-canal-monitoring).

Live dashboard: <https://rideau-pw-dashboard.azurewebsites.net>

## 1. Overview

The dashboard shows the skateway's condition at Dow's Lake, Fifth Avenue and NAC from the 5-minute aggregations that Stream Analytics writes to Cosmos DB.

Features:

- One card per location with the newest window: average, minimum and maximum ice thickness and surface temperature, maximum snow, average external temperature and the number of readings
- A Safe, Caution or Unsafe badge on every card
- An overall system status (the worst of the three locations), the count per status and the age of the newest data
- Two trend charts for the last hour: average ice thickness and average surface temperature per location
- Auto-refresh every 30 seconds with a visible countdown

Technologies: Node.js 22, Express 4, `@azure/cosmos` 4, `dotenv`; front end in plain HTML, CSS and JavaScript with Chart.js 4 (time axis through `chartjs-adapter-date-fns`).

## 2. Prerequisites

- Node.js 20 or later
- A Cosmos DB for NoSQL account with database `RideauCanalDB` and container `SensorAggregations` (partition key `/location`) that the Stream Analytics job writes to

## 3. Installation

```bash
git clone https://github.com/peng2026-cloud/rideau-canal-dashboard.git
cd rideau-canal-dashboard
npm install
```

## 4. Configuration

Copy `.env.example` to `.env` and fill in the Cosmos DB values (Cosmos DB account > Settings > Keys):

| Variable | Meaning | Default |
|---|---|---|
| `COSMOS_ENDPOINT` | Account URI, `https://<account>.documents.azure.com:443/` | required |
| `COSMOS_KEY` | Primary key (read-only key is enough) | required |
| `COSMOS_DATABASE` | Database name | `RideauCanalDB` |
| `COSMOS_CONTAINER` | Container name | `SensorAggregations` |
| `PORT` | HTTP port | `3000` |

Start it and open <http://localhost:3000>:

```bash
npm start
```

## 5. API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/health` | Liveness check |
| `GET /api/latest` | Newest aggregation of each location |
| `GET /api/history?minutes=60` | Aggregations of the last hour (ending at the newest window) for the charts |
| `GET /api/status` | Overall status, counts per status and data age |

Example (`GET /api/status`):

```json
{
  "overall": "Unsafe",
  "counts": { "Safe": 1, "Caution": 1, "Unsafe": 1 },
  "newestWindow": "2026-12-08T18:00:00.0000000Z",
  "dataAgeMinutes": 2
}
```

Full requests and responses: [docs/api-documentation.md](docs/api-documentation.md).

## 6. Deployment to Azure App Service

1. Create a Linux App Service plan (Free F1 is enough) and a web app with runtime **Node 22 LTS**:

   ```bash
   az appservice plan create -g rideau-canal-rg -n rideau-pw-plan -l canadacentral --is-linux --sku F1
   az webapp create -g rideau-canal-rg -p rideau-pw-plan -n rideau-pw-dashboard --runtime "NODE:22-lts"
   ```

2. Add the Cosmos DB settings as application settings (web app > Settings > Environment variables); App Service passes them to the app as environment variables, so no `.env` file is deployed:

   ```bash
   az webapp config appsettings set -g rideau-canal-rg -n rideau-pw-dashboard --settings \
     COSMOS_ENDPOINT=<endpoint> COSMOS_KEY=<key> SCM_DO_BUILD_DURING_DEPLOYMENT=true
   ```

   `SCM_DO_BUILD_DURING_DEPLOYMENT=true` makes App Service run `npm install` during deployment, so `node_modules` is not uploaded.

3. Zip the source (without `node_modules` and `.env`) and deploy it:

   ```bash
   zip -r app.zip server.js package.json package-lock.json public docs
   az webapp deploy -g rideau-canal-rg -n rideau-pw-dashboard --src-path app.zip --type zip
   ```

4. App Service starts the app with `npm start` and sets `PORT`; `server.js` listens on `process.env.PORT`. Open `https://<app-name>.azurewebsites.net`.

## 7. Dashboard Features

| Feature | How it works |
|---|---|
| Real-time updates | `public/app.js` calls `/api/latest`, `/api/status` and `/api/history` every 30 seconds; the status bar shows the countdown. Stream Analytics writes a new window every 5 minutes, so the cards change once per window. |
| Charts | Two Chart.js line charts on a time axis, one line per location; they are updated in place instead of being redrawn. |
| Safety status indicators | Green Safe, amber Caution, red Unsafe badges on each card and on the overall status. The rule is printed in the page footer. |

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `COSMOS_ENDPOINT and COSMOS_KEY must be set` at start | Create `.env` locally, or set the application settings on App Service. |
| Cards show "No data" | Stream Analytics has not written a window yet (the first one arrives up to 5 minutes after the job starts) or the simulator is not running. |
| `/api/...` returns 500 | Read `detail` in the response; a wrong key gives 401, a wrong database or container name gives 404. |
| App Service shows "Application Error" | Check Log stream in the portal; usually a missing application setting or `npm install` not run (`SCM_DO_BUILD_DURING_DEPLOYMENT`). |
| Charts are empty but cards show data | Fewer than two windows exist yet; the charts fill as windows arrive. |
