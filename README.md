# Smart Irrigation System (Fuzzy Logic)

A web app that recommends how long to water a field. It takes two readings, **air temperature** (0–50 °C) and **soil moisture** (0–100 %), and returns an irrigation time between **0 and 60 minutes** using fuzzy logic.

- **Frontend:** React + Vite
- **Backend:** plain Python (standard library only), no extra packages needed

## How it works

1. **Fuzzify:** each reading is converted into degrees (0 to 1) of membership in three sets.
2. **Apply rules:** 9 IF–THEN rules pair a temperature set with a moisture set. Rule strength = temperature degree × moisture degree (product AND).
3. **Defuzzify:** the rule outputs are blended with a weighted average into one number of minutes (a zero-order Sugeno style system).

### Membership functions

Each set is a trapezoid `[a, b, c, d]` (a triangle when `b == c`). The three sets of each input always add up to 1.

| Input | Set | Points |
|---|---|---|
| Temperature (°C) | Low | 0, 0, 15, 25 |
| | Medium | 15, 25, 35 |
| | High | 25, 35, 50, 50 |
| Soil moisture (%) | Dry | 0, 0, 25, 50 |
| | Medium | 25, 50, 75 |
| | Wet | 50, 75, 100, 100 |

### Rule base

| # | Temperature | Soil | Irrigation | Center (min) |
|---|---|---|---|---|
| 1 | Low | Wet | No Irrigation | 0 |
| 2 | Low | Medium | Short | 20 |
| 3 | Low | Dry | Medium | 40 |
| 4 | Medium | Wet | No Irrigation | 0 |
| 5 | Medium | Medium | Medium | 40 |
| 6 | Medium | Dry | Long | 60 |
| 7 | High | Wet | Short | 20 |
| 8 | High | Medium | Medium | 40 |
| 9 | High | Dry | Long | 60 |

### Categories

Thresholds sit at the midpoints between the output centers, so a result is labelled with the nearest center.

| Duration (min) | Category |
|---|---|
| 0 – 10 | No Irrigation |
| 11 – 30 | Short Irrigation |
| 31 – 50 | Medium Irrigation |
| 51 – 60 | Long Irrigation |

### Example

30 °C and 60 % moisture: temperature is 0.5 Medium + 0.5 High, moisture is 0.6 Medium + 0.4 Wet. Rules 4, 5, 7 and 8 fire with strengths 0.2, 0.3, 0.2 and 0.3, so
`(0.3×40 + 0.2×20 + 0.3×40) / 1.0 = 28 min` → Short Irrigation.

## Project structure

```
backend/
  app.py            HTTP API server (port 5000)
  fuzzy_logic.py    membership functions, rules, calculation
src/
  App.jsx           React UI (sliders, fuzzy bars, membership graphs, result)
  App.css           styles
vite.config.js      proxies /api to the Python server
```

## Running the project

You need Node.js and Python 3. Run the two parts in separate terminals.

```bash
# Terminal 1: backend
python backend/app.py

# Terminal 2: frontend
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). The proxy only works under `npm run dev`; if the backend is not running, the page shows a message asking you to start it.

## API

| Endpoint | Description |
|---|---|
| `GET /api/membership?temperature=&moisture=` | membership degrees for both inputs |
| `GET /api/irrigation?temperature=&moisture=` | degrees, minutes, category, active rule, explanation |
| `GET /api/curves` | sampled membership curves used to draw the graphs |

The browser also calls two external services directly (not through the backend): the **Open-Meteo** weather API for the current temperature, and **BigDataCloud** reverse geocoding for the place name. The browser will ask for location permission.

## Checking the fuzzy system

```bash
python backend/check_rules.py
```

This verifies that the sets of each input sum to 1, that the rule table is monotone (more heat or less moisture never shortens the time), and that the actual output in minutes is monotone as well.

The fuzzy AND is set by `AND_OPERATOR` at the top of the calculation in `backend/fuzzy_logic.py`. It defaults to `"product"`, which keeps the output monotone. Switching to `"min"` gives small dips (up to about 1.3 min), and the check script will report them.

## Limitations

- The output is a weighted average of fixed values, not a true centroid.
- Blending pulls results toward the middle, so 60 min needs a clearly hot and clearly dry reading.
- Only two inputs are used: no rain forecast, soil type or crop type.
- Set boundaries are fixed rather than tuned per crop.
