// AI disclosure: drafted with Claude (Anthropic) and reviewed, run and tested by Peng Wang.
// Rideau Canal Skateway dashboard: a small Express API over Cosmos DB plus the static page in public/.

require("dotenv").config();
const path = require("path");
const express = require("express");
const { CosmosClient } = require("@azure/cosmos");

const PORT = process.env.PORT || 3000; // App Service sets PORT
const LOCATIONS = ["Dow's Lake", "Fifth Avenue", "NAC"];
const STATUS_RANK = { Safe: 0, Caution: 1, Unsafe: 2 }; // higher = worse

const { COSMOS_ENDPOINT, COSMOS_KEY } = process.env;
const DATABASE = process.env.COSMOS_DATABASE || "RideauCanalDB";
const CONTAINER = process.env.COSMOS_CONTAINER || "SensorAggregations";

if (!COSMOS_ENDPOINT || !COSMOS_KEY) {
  console.error("COSMOS_ENDPOINT and COSMOS_KEY must be set (see .env.example)");
  process.exit(1);
}

const container = new CosmosClient({ endpoint: COSMOS_ENDPOINT, key: COSMOS_KEY })
  .database(DATABASE)
  .container(CONTAINER);

// Fields the page needs; Cosmos system fields (_rid, _etag, ...) are left out.
const FIELDS = `c.location, c.windowEnd, c.safetyStatus, c.readingCount,
  c.avgIceThickness, c.minIceThickness, c.maxIceThickness,
  c.avgSurfaceTemperature, c.minSurfaceTemperature, c.maxSurfaceTemperature,
  c.maxSnowAccumulation, c.avgExternalTemperature`;

/** Newest 5-minute aggregation of one location (a single-partition query). */
async function latestFor(location) {
  const { resources } = await container.items
    .query(
      {
        query: `SELECT TOP 1 ${FIELDS} FROM c WHERE c.location = @location ORDER BY c.windowEnd DESC`,
        parameters: [{ name: "@location", value: location }],
      },
      { partitionKey: location }
    )
    .fetchAll();
  return resources[0] || null;
}

/** Aggregations of one location from `since` onwards, oldest first. */
async function historyFor(location, since) {
  const { resources } = await container.items
    .query(
      {
        query: `SELECT ${FIELDS} FROM c WHERE c.location = @location AND c.windowEnd >= @since ORDER BY c.windowEnd ASC`,
        parameters: [
          { name: "@location", value: location },
          { name: "@since", value: since },
        ],
      },
      { partitionKey: location }
    )
    .fetchAll();
  return resources;
}

/** Worst status across locations; "No data" when nothing has arrived yet. */
function overallStatus(latest) {
  const statuses = latest.filter(Boolean).map((doc) => doc.safetyStatus);
  if (statuses.length === 0) return "No data";
  return statuses.reduce((worst, s) => (STATUS_RANK[s] > STATUS_RANK[worst] ? s : worst));
}

const app = express();
app.use(express.static(path.join(__dirname, "public")));

// Liveness probe for App Service and a quick manual check.
app.get("/api/health", (req, res) => res.json({ status: "ok", time: new Date().toISOString() }));

// Latest aggregation for each of the three locations.
app.get("/api/latest", async (req, res, next) => {
  try {
    const latest = await Promise.all(LOCATIONS.map(latestFor));
    res.json({
      locations: LOCATIONS.map((location, i) => latest[i] || { location, safetyStatus: "No data" }),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// Trend data for the charts: the last `minutes` (default 60) ending at the newest window,
// so the charts still show the last hour of data after the simulator has stopped.
app.get("/api/history", async (req, res, next) => {
  try {
    const minutes = Math.min(Math.max(parseInt(req.query.minutes, 10) || 60, 5), 1440);
    const latest = await Promise.all(LOCATIONS.map(latestFor));
    const newest = latest.filter(Boolean).map((d) => d.windowEnd).sort().pop();
    if (!newest) return res.json({ minutes, since: null, series: {} });

    const since = new Date(new Date(newest).getTime() - minutes * 60 * 1000).toISOString();
    const rows = await Promise.all(LOCATIONS.map((location) => historyFor(location, since)));
    const series = Object.fromEntries(LOCATIONS.map((location, i) => [location, rows[i]]));
    res.json({ minutes, since, until: newest, series });
  } catch (err) {
    next(err);
  }
});

// Overall system status: worst location status, status counts and data freshness.
app.get("/api/status", async (req, res, next) => {
  try {
    const latest = await Promise.all(LOCATIONS.map(latestFor));
    const counts = { Safe: 0, Caution: 0, Unsafe: 0 };
    latest.filter(Boolean).forEach((doc) => (counts[doc.safetyStatus] += 1));
    const newest = latest.filter(Boolean).map((d) => d.windowEnd).sort().pop() || null;
    res.json({
      overall: overallStatus(latest),
      counts,
      newestWindow: newest,
      dataAgeMinutes: newest ? Math.round((Date.now() - new Date(newest).getTime()) / 60000) : null,
    });
  } catch (err) {
    next(err);
  }
});

// One JSON error shape for every endpoint.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Cosmos DB query failed", detail: err.message });
});

app.listen(PORT, () => console.log(`Dashboard listening on http://localhost:${PORT}`));
