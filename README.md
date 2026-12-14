# Smart Irrigation System Using Fuzzy Logic

A web-based smart irrigation application that uses fuzzy logic and weather data to generate irrigation recommendations and a 7-day irrigation schedule.

**Live Demo:** https://smart-irrigation-frontend-qnwo.onrender.com  
**Backend API:** https://smart-irrigation-gzqv.onrender.com

## Overview

The Smart Irrigation System helps users make informed irrigation decisions based on environmental and agricultural conditions. It uses a fuzzy logic-based approach to evaluate inputs and generate irrigation recommendations.

The application also retrieves weather forecast data to create a 7-day irrigation plan, helping users plan water usage more efficiently.

## Features

- **Fuzzy Logic-Based Irrigation:** Generates irrigation recommendations using fuzzy logic.
- **Crop Selection:** Supports different crop profiles.
- **Soil Selection:** Takes soil type into consideration.
- **Growth Stage Selection:** Adapts recommendations to the selected crop growth stage.
- **Weather Integration:** Retrieves weather information using the Open-Meteo API.
- **7-Day Irrigation Planner:** Generates a weekly irrigation schedule based on forecast conditions.
- **Location Detection:** Uses location information to retrieve relevant weather data.
- **Interactive Interface:** Displays irrigation recommendations and relevant information through a React-based interface.

## Tech Stack

| Component | Technology |
|---|---|
| Frontend | React.js, Vite, CSS |
| Backend | Python |
| Irrigation Model | Fuzzy Logic |
| Weather API | Open-Meteo |
| Reverse Geocoding | BigDataCloud |
| Deployment | Render |

## System Architecture

The application follows a frontend-backend architecture.

1. The React frontend collects user inputs and retrieves relevant weather information.
2. The frontend sends requests to the Python backend.
3. The backend processes the inputs using fuzzy logic.
4. The irrigation engine generates recommendations.
5. The schedule module generates a 7-day irrigation plan.
6. The results are returned to the frontend and displayed to the user.

## Project Structure

```text
smart_irrigation_mini-project/
│
├── backend/
│   ├── app.py
│   ├── crops.py
│   ├── fuzzy_logic.py
│   └── schedule.py
│
├── public/
│
├── src/
│   ├── App.jsx
│   ├── App.css
│   └── ...
│
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## Running the Project Locally

### Prerequisites

- Node.js and npm
- Python 3

### 1. Clone the repository

```bash
git clone https://github.com/Purva1206/smart_irrigation_mini-project.git
cd smart_irrigation_mini-project
```

### 2. Start the backend

```bash
python backend/app.py
```

The backend runs on port 5000 by default.

### 3. Start the frontend

Open another terminal in the project directory.

```bash
npm install
npm run dev
```

Open the local URL displayed by Vite, usually:

```text
http://localhost:5173
```

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/crops` | Retrieves crop, soil and growth-stage options |
| GET | `/api/irrigation` | Generates an irrigation recommendation |
| POST | `/api/schedule` | Generates a 7-day irrigation schedule |

## Deployment

The application is deployed using Render.

- **Frontend:** https://smart-irrigation-frontend-qnwo.onrender.com
- **Backend:** https://smart-irrigation-gzqv.onrender.com

The frontend communicates with the deployed backend through the `VITE_API_URL` environment variable.

## External Services

- [Open-Meteo](https://open-meteo.com/) – Weather forecast data.
- [BigDataCloud](https://www.bigdatacloud.com/) – Reverse geocoding and location information.

## Limitations

- Irrigation recommendations depend on the accuracy of the provided inputs and available weather data.
- Weather forecasts may differ from actual field conditions.
- The application provides recommendations and does not directly control physical irrigation equipment.

## Future Improvements

- Integration with real-time soil moisture sensors.
- IoT-based automated irrigation control.
- Improved crop-specific fuzzy membership functions.
- Historical irrigation data analysis.
- More advanced water consumption optimisation.

## Author

**Purva Renge**

[GitHub Repository](https://github.com/Purva1206/smart_irrigation_mini-project) · [Live Application](https://smart-irrigation-frontend-qnwo.onrender.com)
