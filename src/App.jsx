import React, { useState, useEffect } from 'react';
import './App.css';
const API_URL = import.meta.env.VITE_API_URL || '';

// ---------- small display helpers ----------

// One labelled bar per fuzzy set
function FuzzyRow({ label, value }) {
  return (
    <div className="fuzzy-row">
      <span className="fuzzy-label">{label}</span>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${value * 100}%` }} />
      </div>
      <span className="fuzzy-value">{value.toFixed(1)}</span>
    </div>
  );
}

function SliderField({ id, label, unit, min, max, step = 1, value, onChange, ticks }) {
  return (
    <div className="form-group">
      <div className="label-row">
        <label htmlFor={id}>{label}</label>
        <span className="value-badge">{value} {unit}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider"
      />
      <div className="ticks">
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

function formatMinutes(m) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

// ---------- weather (Open-Meteo, called from the browser) ----------

// Open-Meteo gives wind at 10 m; FAO-56 uses wind at 2 m. Factor from FAO-56 Eq. 47 (z = 10 m).
const toWind2m = (ms10) => Math.round(ms10 * 0.748 * 10) / 10;

function getCoords() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos.coords),
      (err) => reject(err),
      { timeout: 10000 }
    );
  });
}

// Open-Meteo soil moisture is the share of the soil volume that is water (m3/m3), given for
// five layers. Depths (cm) are the layer limits in the Open-Meteo documentation.
const SOIL_LAYERS = [
  { to: 'soil_moisture_0_to_1cm', plain: 'soil_moisture_0_1cm', from: 0, until: 1 },
  { to: 'soil_moisture_1_to_3cm', plain: 'soil_moisture_1_3cm', from: 1, until: 3 },
  { to: 'soil_moisture_3_to_9cm', plain: 'soil_moisture_3_9cm', from: 3, until: 9 },
  { to: 'soil_moisture_9_to_27cm', plain: 'soil_moisture_9_27cm', from: 9, until: 27 },
  { to: 'soil_moisture_27_to_81cm', plain: 'soil_moisture_27_81cm', from: 27, until: 81 },
];

// Asks Open-Meteo for the weather. If the service rejects a variable name, it tries the
// next option, and finally runs without soil moisture so the app still works.
async function fetchWeather({ latitude, longitude }, days, wantSoil) {
  let lastError = new Error('Weather request failed');
  for (const naming of wantSoil ? ['to', 'plain', null] : [null]) {
    const daily = ['temperature_2m_max', 'temperature_2m_min', 'et0_fao_evapotranspiration'];
    const hourly = [
      'relative_humidity_2m', 'wind_speed_10m',
      ...(naming ? SOIL_LAYERS.map((l) => l[naming]) : []),
    ];
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      `&current=temperature_2m&daily=${daily.join(',')}&hourly=${hourly.join(',')}` +
      `&wind_speed_unit=ms&timezone=auto&forecast_days=${days}`;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastError = new Error('Weather request failed');
        continue;
      }
      const data = await res.json();
      return { ...data, soilNaming: naming };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

const dayValues = (values, i) => (values || []).slice(i * 24, i * 24 + 24).filter((v) => v != null);
const mean = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);

// Average soil moisture (m3/m3) of each layer for day i. Returns null if unavailable.
function layerMeans(hourly, naming, i) {
  if (!naming) return null;
  const layers = SOIL_LAYERS.map((l) => ({
    from: l.from,
    until: l.until,
    theta: mean(dayValues(hourly[l[naming]], i)),
  })).filter((l) => l.theta != null);
  return layers.length ? layers : null;
}

// Plant-available water (%) in the crop's root zone: 0 = wilting point, 100 = field capacity.
// Layers are averaged down to the root depth Zr (FAO-56 Table 22); FC and WP come from
// FAO-56 Table 19 for the chosen soil type.
function availableWater(layers, zrM, soilInfo) {
  if (!layers || !soilInfo) return null;
  const depth = zrM * 100;
  let sum = 0;
  let weight = 0;
  for (const l of layers) {
    const overlap = Math.max(0, Math.min(l.until, depth) - l.from);
    sum += l.theta * overlap;
    weight += overlap;
  }
  if (!weight) return null;
  const aw = ((sum / weight - soilInfo.wp) / (soilInfo.fc - soilInfo.wp)) * 100;
  return Math.min(100, Math.max(0, Math.round(aw)));
}

async function fetchLocalConditions() {
  const { latitude, longitude } = await getCoords();
  const w = await fetchWeather({ latitude, longitude }, 1, true);

  let place = `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
  try {
    const geoRes = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
    );
    if (geoRes.ok) {
      const geo = await geoRes.json();
      const name = [geo.city || geo.locality, geo.principalSubdivision].filter(Boolean).join(', ');
      if (name) place = name;
    }
  } catch {
    // keep coordinates as the place name
  }

  const hum = dayValues(w.hourly.relative_humidity_2m, 0);
  const wind = mean(dayValues(w.hourly.wind_speed_10m, 0));
  return {
    place,
    latitude,
    longitude,
    temperature: w.current.temperature_2m,
    humidity: hum.length ? Math.min(...hum) : null, // lowest humidity of today
    wind: wind != null ? toWind2m(wind) : null,
    soilLayers: layerMeans(w.hourly, w.soilNaming, 0),
    et0: w.daily.et0_fao_evapotranspiration ? w.daily.et0_fao_evapotranspiration[0] : null,
  };
}

// Maharashtra fallback (Nashik) when the browser location is unavailable
const DEFAULT_COORDS = { latitude: 20.0, longitude: 73.79 };

// 7-day forecast, shaped for the Python /api/schedule endpoint
async function fetchForecastDays(coords) {
  const w = await fetchWeather(coords, 7, false);
  const { daily, hourly } = w;
  return daily.time.map((date, i) => ({
    date,
    temp: (daily.temperature_2m_max[i] + daily.temperature_2m_min[i]) / 2,
    humidity: Math.min(...dayValues(hourly.relative_humidity_2m, i), 100), // FAO-56 uses the daily minimum
    wind: toWind2m(mean(dayValues(hourly.wind_speed_10m, i)) ?? 2.7),      // 2 m height, m/s
    et0: daily.et0_fao_evapotranspiration[i] ?? 0,
  }));
}

const FALLBACK_CROPS = ['General', 'Cotton', 'Soybean', 'Onion'];
const FALLBACK_STAGES = {
  initial: { title: 'Just planted / early growth' },
  development: { title: 'Growing (leaves and stems)' },
  mid: { title: 'Flowering / peak growth' },
  late: { title: 'Ripening / near harvest' },
};

// ---------- app ----------

function App() {
  const [crop, setCrop] = useState('General');
  const [stage, setStage] = useState('development');
  const [temperature, setTemperature] = useState(32);
  const [humidity, setHumidity] = useState(45);
  const [wind, setWind] = useState(2);
  const [moisture, setMoisture] = useState(35);
  const [flow, setFlow] = useState('20');
  const [area, setArea] = useState('100');
  const [soil, setSoil] = useState('Clay');
  const [soilLayers, setSoilLayers] = useState(null);
  const [et0, setEt0] = useState(null);
  const [manual, setManual] = useState(false);   // true = the person adjusts the values by hand

  const [live, setLive] = useState({ status: 'loading', place: '', temp: null });
  const [coords, setCoords] = useState(null);
  const [crops, setCrops] = useState({ list: FALLBACK_CROPS, notes: {}, stages: FALLBACK_STAGES, zr: {}, soils: {} });
  const [fuzzy, setFuzzy] = useState(null);
  const [apiError, setApiError] = useState(false);
  const [schedule, setSchedule] = useState({ status: 'idle', data: null, error: '' });

  // Crop and growth-stage lists come from the Python backend
  useEffect(() => {
    fetch(`${API_URL}/api/crops`)
      .then((r) => r.json())
      .then((data) => {
        const notes = {};
        const zr = {};
        Object.entries(data.crops).forEach(([name, p]) => {
          notes[name] = p.note;
          zr[name] = p.zr;
        });
        setCrops({ list: Object.keys(data.crops), notes, stages: data.stages, zr, soils: data.soils });
        if (data.defaultSoil) setSoil(data.defaultSoil);
      })
      .catch(() => {});
  }, []);

  // Live fuzzy values (all inputs) come from the Python backend
  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({
      temperature, moisture, humidity, wind, crop, stage,
    });
    if (et0 != null) qs.set('et0', et0);
    fetch(`${API_URL}/api/irrigation?${qs}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error('bad response');
        return r.json();
      })
      .then((data) => {
        setFuzzy(data);
        setApiError(false);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setApiError(true);
      });
    return () => controller.abort();
  }, [temperature, moisture, humidity, wind, crop, stage, et0]);

  // Live soil moisture -> plant-available water for the chosen crop and soil
  useEffect(() => {
    if (manual || !soilLayers) return;
    const aw = availableWater(soilLayers, crops.zr[crop], crops.soils[soil]);
    if (aw != null) setMoisture(aw);
  }, [soilLayers, crop, soil, crops, manual]);

  const applyLive = () => {
    fetchLocalConditions()
      .then((c) => {
        setCoords({ latitude: c.latitude, longitude: c.longitude });
        setTemperature(Math.min(50, Math.max(0, Math.round(c.temperature))));
        if (c.humidity != null) setHumidity(Math.min(100, Math.max(0, Math.round(c.humidity))));
        if (c.wind != null) setWind(Math.min(10, Math.max(0, c.wind)));
        setSoilLayers(c.soilLayers);
        setEt0(c.et0 != null ? Math.round(c.et0 * 100) / 100 : null);
        setLive({ status: 'done', place: c.place, temp: Math.round(c.temperature) });
      })
      .catch(() => setLive({ status: 'error', place: '', temp: null }));
  };

  const refreshLive = () => {
    setManual(false);
    setLive({ status: 'loading', place: '', temp: null });
    applyLive();
  };

  useEffect(() => {
    applyLive();
  }, []);

  const handleSchedule = async () => {
    setSchedule({ status: 'loading', data: null, error: '' });
    try {
      const days = await fetchForecastDays(coords || DEFAULT_COORDS);
      const res = await fetch(`${API_URL}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          crop,
          stage,
          soil,
          moisture,
          days,
          areaM2: area ? Number(area) : null,
          flowLpm: flow ? Number(flow) : null,
        }),
      });
      if (!res.ok) throw new Error('Schedule request failed');
      setSchedule({ status: 'done', data: await res.json(), error: '' });
    } catch (e) {
      setSchedule({ status: 'error', data: null, error: e.message });
    }
  };

  const M = fuzzy ? fuzzy.memberships : null;
  // Sliders only show when the live data is missing or the person chooses to adjust by hand
  const soilMissing = live.status === 'done' && !soilLayers;
  const showSliders = manual || live.status === 'error' || soilMissing;
  const plan = schedule.data;
  const stageTitle = (crops.stages[stage] || {}).title || stage;
  const placeName = live.status === 'done' ? live.place : 'Nashik (default location)';

  return (
    <div className="container">
      <header className="header no-print">
        <div>
          <h1>Smart Irrigation System</h1>
          <p className="subtitle">Fuzzy logic irrigation planner</p>
        </div>
        <div className="status-strip">
          <div className="status-item">
            <span className="status-key">Crop</span>
            <span className="status-val">{crop}</span>
          </div>
          <div className="status-item">
            <span className="status-key">Temp</span>
            <span className="status-val">{temperature}°C</span>
          </div>
          <div className="status-item">
            <span className="status-key">Soil water</span>
            <span className="status-val">{moisture}%</span>
          </div>
        </div>
      </header>

      <main className="main-content">
        <section className="card input-section no-print">
          <h2 className="panel-title">Inputs</h2>

          <div className="live-box">
            <div className="live-info">
              <span className="status-key">Location</span>
              <span className="live-place">
                {live.status === 'loading' && 'Fetching location...'}
                {live.status === 'done' && live.place}
                {live.status === 'error' && 'Unavailable'}
              </span>
              <span className="live-note">
                {live.status === 'done' && 'Live weather loaded'}
                {live.status === 'error' && 'Allow location access, or set the values manually.'}
                {live.status === 'loading' && 'Waiting for location and weather data'}
              </span>
            </div>
            <button type="button" className="btn-live" onClick={refreshLive}>
              Refresh
            </button>
          </div>

          <div className="form-group">
            <label htmlFor="crop-select">Crop</label>
            <select id="crop-select" value={crop} onChange={(e) => setCrop(e.target.value)} className="select-input">
              {crops.list.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            {crops.notes[crop] && <p className="live-note">{crops.notes[crop]}</p>}
          </div>

          <div className="form-group">
            <label htmlFor="stage-select">Growth stage</label>
            <select id="stage-select" value={stage} onChange={(e) => setStage(e.target.value)} className="select-input">
              {Object.entries(crops.stages).map(([key, s]) => (
                <option key={key} value={key}>{s.title}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="soil-select">Soil type</label>
            <select id="soil-select" value={soil} onChange={(e) => setSoil(e.target.value)} className="select-input">
              {Object.keys(crops.soils).length
                ? Object.keys(crops.soils).map((n) => <option key={n} value={n}>{n}</option>)
                : <option value={soil}>{soil}</option>}
            </select>
            <p className="live-note">
              Sets how much water the soil can hold (FAO-56 Table 19). Black cotton soil is a clay.
            </p>
          </div>

          {!showSliders && (
            <div className="readings">
              <div className="reading">
                <span className="reading-label">Temperature</span>
                <span className="reading-value">{temperature} °C</span>
              </div>
              <div className="reading">
                <span className="reading-label">Lowest humidity today</span>
                <span className="reading-value">{humidity} %</span>
              </div>
              <div className="reading">
                <span className="reading-label">Wind (at 2 m)</span>
                <span className="reading-value">{wind} m/s</span>
              </div>
              <div className="reading">
                <span className="reading-label">Plant-available soil water</span>
                <span className="reading-value">{moisture} %</span>
              </div>
            </div>
          )}
          {!showSliders && (
            <p className="live-note">
              All four readings are fetched live from the Open-Meteo weather service for your
              location. Soil water is a weather-model estimate over the crop's root depth, not a
              field sensor: 0 % is the wilting point and 100 % is field capacity.
            </p>
          )}

          {showSliders && (
            <>
              {soilMissing && (
                <p className="live-note">
                  Soil moisture could not be fetched for this location, so please set it by hand.
                </p>
              )}
              <SliderField id="temp" label="Temperature" unit="°C" min={0} max={50}
                value={temperature} onChange={setTemperature} ticks={[0, 25, 50]} />
              <SliderField id="humidity" label="Lowest air humidity of the day" unit="%" min={0} max={100}
                value={humidity} onChange={setHumidity} ticks={[0, 50, 100]} />
              <SliderField id="wind" label="Wind speed (at 2 m height)" unit="m/s" min={0} max={10} step={0.5}
                value={wind} onChange={setWind} ticks={[0, 5, 10]} />
              <SliderField id="moisture" label="Plant-available soil water" unit="%" min={0} max={100}
                value={moisture} onChange={setMoisture} ticks={[0, 50, 100]} />
            </>
          )}

          {live.status === 'done' && !soilMissing && (
            <button
              type="button"
              className="btn-live"
              onClick={() => (manual ? refreshLive() : setManual(true))}
            >
              {manual ? 'Use live values' : 'Adjust values by hand'}
            </button>
          )}

          <div className="form-group">
            <label htmlFor="area">Plot area (square metres)</label>
            <input id="area" type="number" min="0" placeholder="e.g. 100" value={area}
              onChange={(e) => setArea(e.target.value)} className="select-input" />
          </div>
          <div className="form-group">
            <label htmlFor="flow">Pump flow (litres per minute)</label>
            <input id="flow" type="number" min="0" placeholder="e.g. 20" value={flow}
              onChange={(e) => setFlow(e.target.value)} className="select-input" />
            <p className="live-note">
              Your own plot details. The plan is worked out in millimetres of water; area and pump
              flow turn that into litres and minutes.
            </p>
          </div>
        </section>

        <section className="card schedule-section">
          <h2 className="panel-title">Your 7-Day Irrigation Plan</h2>
          <p className="live-note">
            {crop}, {stageTitle.toLowerCase()}. Weather forecast for {placeName}.
          </p>
          <div className="plan-actions no-print">
            <button
              onClick={handleSchedule}
              className="btn-calculate"
              disabled={schedule.status === 'loading'}
            >
              {schedule.status === 'loading' ? 'Preparing your plan...' : 'Make my irrigation plan'}
            </button>
            {plan && (
              <button type="button" className="btn-live" onClick={() => window.print()}>
                Print plan
              </button>
            )}
          </div>
          {schedule.status === 'error' && (
            <p className="error-note">
              Could not make the plan ({schedule.error}). Check that the backend is running and that
              you are online.
            </p>
          )}

          {!plan && schedule.status !== 'loading' && (
            <p className="empty-plan">
              Press the button to get a day-by-day watering plan for the next 7 days.
            </p>
          )}

          {plan && (
            <>
              <div className="stat-row">
                <div className="stat">
                  <span className="stat-num">{plan.wateringDays} of {plan.days.length}</span>
                  <span className="stat-label">days to water</span>
                </div>
                <div className="stat">
                  <span className="stat-num">{plan.totalDepthMm} mm</span>
                  <span className="stat-label">total water this week</span>
                </div>
                {plan.totalMinutes > 0 ? (
                  <div className="stat">
                    <span className="stat-num">{formatMinutes(plan.totalMinutes)}</span>
                    <span className="stat-label">total watering time</span>
                  </div>
                ) : plan.totalLitres > 0 && (
                  <div className="stat">
                    <span className="stat-num">{plan.totalLitres.toLocaleString()} L</span>
                    <span className="stat-label">total water</span>
                  </div>
                )}
              </div>

              <div className="week-list">
                {plan.days.map((d) => (
                  <a key={d.date} href={`#day-${d.date}`} className={`week-row level-${d.level}`}>
                    <span className="wr-day">
                      <strong>{d.dayTag || d.weekdayShort}</strong>
                      <small>{d.dayTag ? `${d.weekdayShort} ` : ''}{d.dateLabel}</small>
                    </span>
                    <span className="wr-bar">
                      <span
                        className="wr-fill"
                        style={{ width: `${plan.busiestDepth ? (d.depthMm / plan.busiestDepth) * 100 : 0}%` }}
                      />
                    </span>
                    <span className="wr-min">{d.depthMm > 0 ? `${d.depthMm.toFixed(1)} mm` : 'Rest'}</span>
                  </a>
                ))}
              </div>
              <p className="legend">
                <span><span className="dot level-light" />light</span>
                <span><span className="dot level-moderate" />medium</span>
                <span><span className="dot level-heavy" />heavy</span>
                <span><span className="dot level-none" />no watering needed</span>
              </p>
              <p className="hint no-print">Tap a day to jump to its instructions below.</p>

              {plan.cropTip && (
                <p className="crop-tip"><strong>Tip for {crop}:</strong> {plan.cropTip}</p>
              )}
            </>
          )}
        </section>

        {plan && (
          <section className="card details-section">
            <h2 className="panel-title">Day-by-Day Instructions</h2>
            <div className="day-list">
              {plan.days.map((d) => (
                <article key={d.date} id={`day-${d.date}`} className={`day-card level-${d.level}`}>
                  <div className="day-date">
                    <span className="day-name">{d.dayTag || d.weekday}</span>
                    <span className="day-num">{d.dayTag ? `${d.weekday}, ` : ''}{d.dateLabel}</span>
                  </div>
                  <div className="day-body">
                    <div className="day-top">
                      <span className={`pill level-${d.level}`}>{d.status}</span>
                      <h3 className="day-headline">{d.headline}</h3>
                    </div>
                    <p className="day-why">{d.why}</p>
                    <div className="day-steps-title">What to do</div>
                    <ul className="day-steps">
                      {d.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="day-badge">
                    {d.depthMm > 0 ? (
                      <>
                        <span className="badge-num">{d.depthMm.toFixed(1)}</span>
                        <span className="badge-unit">mm</span>
                        {d.minutes > 0 && <span className="badge-litres">{d.minutes} min</span>}
                        {d.litres > 0 && <span className="badge-litres">{d.litres.toLocaleString()} L</span>}
                      </>
                    ) : (
                      <span className="badge-rest">Rest</span>
                    )}
                  </div>
                </article>
              ))}
            </div>

              <details className="how-works no-print">
                <summary>How was this plan worked out?</summary>
                <p>
                  Each day the fuzzy system works in two steps. First it combines temperature, humidity
                  and wind into how quickly the field loses water. Then it combines that with how much
                  water the soil still holds to decide what share of the crop's daily water use to put back.
                  The crop's daily water use is its crop coefficient (Kc) times the reference
                  evapotranspiration (ET0) forecast by Open-Meteo.
                </p>
                <p>
                  The soil water for the next day is worked out from the water balance: what you apply minus
                  the crop's use, divided by the water the root zone can hold ({plan.basis.tawMm} mm for{' '}
                  {crop.toLowerCase()} on {plan.basis.soil.toLowerCase()} soil). Rain is not included, so if rain falls,
                  skip watering and check the soil by hand.
                </p>
                <p><strong>Where the numbers come from</strong></p>
                <ul>
                  <li>
                    Crop coefficients Kc, depletion fraction p and root depth Zr: FAO Irrigation and Drainage
                    Paper 56 (Allen et al., 1998), Tables 12 and 22. Field capacity and wilting point of each
                    soil type: Table 19 of the same paper.
                  </li>
                  <li>
                    Humidity and wind ranges: the standard and valid ranges in the same paper (lowest daily
                    humidity 20 to 80 %, wind at 2 m 1 to 6 m/s). Wind is converted from 10 m to 2 m height.
                  </li>
                  <li>
                    Crop temperature ranges: the FAO crop information pages for cotton, soybean and onion.
                  </li>
                  <li>
                    ET0 and the weather readings: Open-Meteo. The shapes of the fuzzy sets and the rules are
                    our own expert design, built around the sourced points above.
                  </li>
                </ul>
              </details>
          </section>
        )}

        <section className="card info-section no-print">
          <h3 className="panel-title">How the fuzzy system sees today</h3>
          {M ? (
            <>
              <div className="fuzzy-grid">
                <div className="fuzzy-group">
                  <h4>Temperature</h4>
                  <FuzzyRow label="Low" value={M.temp.low} />
                  <FuzzyRow label="Medium" value={M.temp.medium} />
                  <FuzzyRow label="High" value={M.temp.high} />
                </div>
                <div className="fuzzy-group">
                  <h4>Humidity</h4>
                  <FuzzyRow label="Low" value={M.humidity.low} />
                  <FuzzyRow label="Medium" value={M.humidity.medium} />
                  <FuzzyRow label="High" value={M.humidity.high} />
                </div>
                <div className="fuzzy-group">
                  <h4>Wind</h4>
                  <FuzzyRow label="Low" value={M.wind.low} />
                  <FuzzyRow label="Medium" value={M.wind.medium} />
                  <FuzzyRow label="High" value={M.wind.high} />
                </div>
                <div className="fuzzy-group">
                  <h4>Soil moisture</h4>
                  <FuzzyRow label="Dry" value={M.moisture.dry} />
                  <FuzzyRow label="Medium" value={M.moisture.medium} />
                  <FuzzyRow label="Wet" value={M.moisture.wet} />
                </div>
                <div className="fuzzy-group">
                  <h4>Evaporation demand</h4>
                  <FuzzyRow label="Low" value={M.demand.low} />
                  <FuzzyRow label="Medium" value={M.demand.medium} />
                  <FuzzyRow label="High" value={M.demand.high} />
                </div>
              </div>
              <p className="live-note">
                Step 1 combines temperature, humidity and wind into an evaporation demand of{' '}
                {fuzzy.demandIndex} out of 100 ({fuzzy.demandLabel}). Step 2 combines that with soil
                moisture.
              </p>
            </>
          ) : (
            <p className="placeholder">Waiting for the Python backend...</p>
          )}
          {apiError && (
            <p className="error-note">Cannot reach the Python backend. Start it with: python backend/app.py</p>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;