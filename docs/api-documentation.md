# API Documentation

All endpoints are `GET`, return JSON and read from Cosmos DB `RideauCanalDB` / `SensorAggregations` (partition key `/location`). Each location is queried inside its own partition.

| Endpoint | Purpose |
|---|---|
| `/api/health` | Liveness check, no database call |
| `/api/latest` | Newest 5-minute aggregation of each location |
| `/api/history?minutes=60` | Aggregations of the last `minutes` (5 to 1440, default 60), ending at the newest window |
| `/api/status` | Overall system status (worst location), counts per status and data age |

On a database error every endpoint returns HTTP 500 with `{"error": "Cosmos DB query failed", "detail": "..."}`.

## GET /api/health

```json
{ "status": "ok", "time": "2026-12-08T18:02:11.512Z" }
```

## GET /api/latest

```json
{
  "locations": [
    {
      "location": "Dow's Lake",
      "windowEnd": "2026-12-08T18:00:00.0000000Z",
      "safetyStatus": "Safe",
      "readingCount": 30,
      "avgIceThickness": 34.21, "minIceThickness": 33.4, "maxIceThickness": 35.02,
      "avgSurfaceTemperature": -5.9, "minSurfaceTemperature": -6.8, "maxSurfaceTemperature": -5.1,
      "maxSnowAccumulation": 4.6,
      "avgExternalTemperature": -11.8
    }
  ],
  "generatedAt": "2026-12-08T18:02:11.512Z"
}
```

A location with no data yet appears as `{ "location": "NAC", "safetyStatus": "No data" }`.

## GET /api/history?minutes=60

The window ends at the newest aggregation rather than at the current time, so the charts still show the last hour of data after the simulator has stopped.

```json
{
  "minutes": 60,
  "since": "2026-12-08T17:00:00.000Z",
  "until": "2026-12-08T18:00:00.0000000Z",
  "series": {
    "Dow's Lake": [ { "windowEnd": "2026-12-08T17:05:00.0000000Z", "avgIceThickness": 34.0, "...": "..." } ],
    "Fifth Avenue": [ ],
    "NAC": [ ]
  }
}
```

## GET /api/status

`overall` is the worst status among the three latest windows (Unsafe > Caution > Safe), or `No data`.

```json
{
  "overall": "Unsafe",
  "counts": { "Safe": 1, "Caution": 1, "Unsafe": 1 },
  "newestWindow": "2026-12-08T18:00:00.0000000Z",
  "dataAgeMinutes": 2
}
```
