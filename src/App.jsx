import React, { useState, useEffect } from 'react';
import './App.css';
const API_URL = import.meta.env.VITE_API_URL || '';

// Display-only helper: one labelled bar per fuzzy set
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

// Browser geolocation -> Open-Meteo (temperature) + BigDataCloud (place name)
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

async function fetchLocalConditions() {
  const { latitude, longitude } = await getCoords();

  const weatherRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m`
  );
  if (!weatherRes.ok) throw new Error('Weather request failed');
  const weather = await weatherRes.json();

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

  return { place, temperature: weather.current.temperature_2m };
}

function App() {
  const [area, setArea] = useState('Farm A');
  const [temperature, setTemperature] = useState(38);
  const [moisture, setMoisture] = useState(25);
  const [result, setResult] = useState(null);
  const [live, setLive] = useState({ status: 'loading', place: '', temp: null });

  // Live fuzzy values for the information section (computed by the Python backend)
  const [fuzzy, setFuzzy] = useState({
    tempFuzzy: { low: 0, medium: 0, high: 0 },
    moistureFuzzy: { dry: 0, medium: 0, wet: 0 },
  });
  const [apiError, setApiError] = useState(false);
  const { tempFuzzy, moistureFuzzy } = fuzzy;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/api/membership?temperature=${temperature}&moisture=${moisture}`, {
      signal: controller.signal,
    })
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
  }, [temperature, moisture]);

  const applyLive = () => {
    fetchLocalConditions()
      .then(({ place, temperature: t }) => {
        const rounded = Math.round(t);
        setTemperature(Math.min(50, Math.max(0, rounded)));
        setLive({ status: 'done', place, temp: rounded });
      })
      .catch(() => setLive({ status: 'error', place: '', temp: null }));
  };

  const refreshLive = () => {
    setLive({ status: 'loading', place: '', temp: null });
    applyLive();
  };

  // First load: state already starts as 'loading'
  useEffect(() => {
    applyLive();
  }, []);

  const handleCalculate = async () => {
    try {
      const res = await fetch(`${API_URL}/api/irrigation?temperature=${temperature}&moisture=${moisture}`);
      if (!res.ok) throw new Error('bad response');
      setResult(await res.json());
      setApiError(false);
    } catch {
      setApiError(true);
    }
  };

  return (
    <div className="container">
      <header className="header">
        <div>
          <h1>Smart Irrigation System</h1>
          <p className="subtitle">Fuzzy Logic Based Irrigation Duration</p>
        </div>
        <div className="status-strip">
          <div className="status-item">
            <span className="status-key">Area</span>
            <span className="status-val">{area}</span>
          </div>
          <div className="status-item">
            <span className="status-key">Temp</span>
            <span className="status-val">{temperature}°C</span>
          </div>
          <div className="status-item">
            <span className="status-key">Moisture</span>
            <span className="status-val">{moisture}%</span>
          </div>
        </div>
      </header>

      <main className="main-content">
        <section className="card input-section">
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
                {live.status === 'done' && `Current air temperature ${live.temp} °C`}
                {live.status === 'error' && 'Allow location access, or set the temperature manually.'}
                {live.status === 'loading' && 'Waiting for location and weather data'}
              </span>
            </div>
            <button type="button" className="btn-live" onClick={refreshLive}>
              Refresh
            </button>
          </div>

          <div className="form-group">
            <label htmlFor="area-select">Selected Area</label>
            <select
              id="area-select"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="select-input"
            >
              <option value="Farm A">Farm A</option>
              <option value="Farm B">Farm B</option>
              <option value="Farm C">Farm C</option>
            </select>
          </div>

          <div className="form-group">
            <div className="label-row">
              <label htmlFor="temp-slider">Temperature</label>
              <span className="value-badge">{temperature} °C</span>
            </div>
            <input
              id="temp-slider"
              type="range"
              min="0"
              max="50"
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="slider"
            />
            <div className="ticks">
              <span>0</span>
              <span>25</span>
              <span>50</span>
            </div>
          </div>

          <div className="form-group">
            <div className="label-row">
              <label htmlFor="moisture-slider">Soil Moisture</label>
              <span className="value-badge">{moisture} %</span>
            </div>
            <input
              id="moisture-slider"
              type="range"
              min="0"
              max="100"
              value={moisture}
              onChange={(e) => setMoisture(Number(e.target.value))}
              className="slider"
            />
            <div className="ticks">
              <span>0</span>
              <span>50</span>
              <span>100</span>
            </div>
          </div>

          <button onClick={handleCalculate} className="btn-calculate">
            Calculate Irrigation
          </button>
          {apiError && (
            <p style={{ color: '#c0392b', marginTop: '0.75rem' }}>
              Cannot reach the Python backend. Start it with: python backend/app.py
            </p>
          )}
        </section>

        <section className="card info-section">
          <h3 className="panel-title">Fuzzy Values</h3>
          <div className="fuzzy-grid">
            <div className="fuzzy-group">
              <h4>Temperature</h4>
              <FuzzyRow label="Low" value={tempFuzzy.low} />
              <FuzzyRow label="Medium" value={tempFuzzy.medium} />
              <FuzzyRow label="High" value={tempFuzzy.high} />
            </div>
            <div className="fuzzy-group">
              <h4>Soil Moisture</h4>
              <FuzzyRow label="Dry" value={moistureFuzzy.dry} />
              <FuzzyRow label="Medium" value={moistureFuzzy.medium} />
              <FuzzyRow label="Wet" value={moistureFuzzy.wet} />
            </div>
          </div>
        </section>

        <section className="card result-section">
          <h2 className="panel-title">Recommended Irrigation</h2>
          {result ? (
            <>
              <div className="duration-display">
                {result.durationMinutes}
                <span className="duration-unit"> minutes</span>
              </div>
              <div className="meter">
                <div
                  className="meter-fill"
                  style={{ width: `${Math.min(result.durationMinutes / 60, 1) * 100}%` }}
                />
              </div>
              <div className="ticks">
                <span>0</span>
                <span>20</span>
                <span>40</span>
                <span>60 min</span>
              </div>
              <div className="category-tag">{result.category}</div>
              <p className="explanation">{result.explanationText}</p>
            </>
          ) : (
            <p className="placeholder">
              No result yet. Set the inputs and press Calculate Irrigation.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;