// AI disclosure: drafted with Claude (Anthropic) and reviewed, run and tested by Peng Wang.
// Front end: polls the API every 30 seconds and redraws the cards, the status bar and the charts.

const REFRESH_SECONDS = 30;
const COLORS = { "Dow's Lake": "#2563eb", "Fifth Avenue": "#9333ea", NAC: "#ea580c" };
const charts = {};
let secondsLeft = REFRESH_SECONDS;

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

function badgeClass(status) {
  return `badge ${String(status).toLowerCase().replace(/\s+/g, "-")}`;
}

function fmt(value, unit) {
  return value === undefined || value === null ? "–" : `${value} ${unit}`;
}

function range(min, max) {
  return min === undefined || min === null ? "" : `<small>(${min} to ${max})</small>`;
}

function localTime(iso) {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "–";
}

// One card per location with the newest 5-minute window.
function renderCards(locations) {
  document.getElementById("cards").innerHTML = locations
    .map(
      (d) => `
      <article class="card">
        <header>
          <h2>${d.location}</h2>
          <span class="${badgeClass(d.safetyStatus)}">${d.safetyStatus}</span>
        </header>
        <dl>
          <dt>Ice thickness</dt><dd>${fmt(d.avgIceThickness, "cm")} ${range(d.minIceThickness, d.maxIceThickness)}</dd>
          <dt>Surface temp.</dt><dd>${fmt(d.avgSurfaceTemperature, "°C")} ${range(d.minSurfaceTemperature, d.maxSurfaceTemperature)}</dd>
          <dt>Max snow</dt><dd>${fmt(d.maxSnowAccumulation, "cm")}</dd>
          <dt>External temp.</dt><dd>${fmt(d.avgExternalTemperature, "°C")}</dd>
          <dt>Readings</dt><dd>${fmt(d.readingCount, "")}</dd>
        </dl>
        <p class="window">Window ending ${localTime(d.windowEnd)}</p>
      </article>`
    )
    .join("");
}

function renderStatus(status) {
  const el = document.getElementById("overall-status");
  el.textContent = status.overall;
  el.className = badgeClass(status.overall);
  const c = status.counts;
  document.getElementById("counts").textContent = `Safe ${c.Safe}, Caution ${c.Caution}, Unsafe ${c.Unsafe}`;
  document.getElementById("freshness").textContent =
    status.dataAgeMinutes === null ? "No data yet" : `Newest window ${status.dataAgeMinutes} min ago`;
}

// Line chart with one dataset per location; created once, then updated in place.
function drawChart(id, series, field) {
  const datasets = Object.entries(series).map(([location, rows]) => ({
    label: location,
    data: rows.map((r) => ({ x: r.windowEnd, y: r[field] })),
    borderColor: COLORS[location],
    backgroundColor: COLORS[location],
    tension: 0.25,
  }));
  if (charts[id]) {
    charts[id].data.datasets = datasets;
    charts[id].update();
    return;
  }
  charts[id] = new Chart(document.getElementById(id), {
    type: "line",
    data: { datasets },
    options: {
      responsive: true,
      animation: false,
      scales: { x: { type: "time", time: { unit: "minute", displayFormats: { minute: "HH:mm" } } } },
      plugins: { legend: { position: "bottom" } },
    },
  });
}

async function refresh() {
  try {
    const [latest, status, history] = await Promise.all([
      getJson("/api/latest"),
      getJson("/api/status"),
      getJson("/api/history?minutes=60"),
    ]);
    renderCards(latest.locations);
    renderStatus(status);
    drawChart("ice-chart", history.series, "avgIceThickness");
    drawChart("temp-chart", history.series, "avgSurfaceTemperature");
  } catch (err) {
    console.error(err);
    document.getElementById("overall-status").textContent = "API error";
  }
  secondsLeft = REFRESH_SECONDS;
}

// Countdown shown in the status bar; triggers the next refresh at zero.
setInterval(() => {
  secondsLeft -= 1;
  document.getElementById("countdown").textContent = Math.max(secondsLeft, 0);
  if (secondsLeft <= 0) refresh();
}, 1000);

refresh();
