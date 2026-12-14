
import os
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from crops import DEFAULT_CROP, DEFAULT_SOIL, DEFAULT_STAGE, PROFILES, SOILS, STAGES
from fuzzy_logic import calculate_fuzzy_irrigation
from schedule import build_schedule

PORT = int(os.environ.get("PORT", 5000))


class Handler(BaseHTTPRequestHandler):

    def _send(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    # Handle browser CORS preflight requests
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        q = parse_qs(url.query)

        if url.path == "/api/crops":
            return self._send(200, {
                "default": DEFAULT_CROP,
                "crops": PROFILES,
                "soils": SOILS,
                "defaultSoil": DEFAULT_SOIL,
                "defaultStage": DEFAULT_STAGE,
                "stages": {k: {"title": v} for k, v in STAGES.items()},
            })

        if url.path != "/api/irrigation":
            return self._send(404, {"error": "not found"})

        crop = q.get("crop", [DEFAULT_CROP])[0]
        stage = q.get("stage", [DEFAULT_STAGE])[0]

        if crop not in PROFILES:
            return self._send(400, {"error": f"unknown crop '{crop}'"})

        if stage not in STAGES:
            return self._send(400, {"error": f"unknown stage '{stage}'"})

        try:
            temp = float(q["temperature"][0])
            moisture = float(q["moisture"][0])
            humidity = float(q.get("humidity", [45])[0])
            wind = float(q.get("wind", [2])[0])
            et0 = float(q["et0"][0]) if "et0" in q and q["et0"][0] != "" else None

        except (KeyError, ValueError, IndexError):
            return self._send(400, {
                "error": "temperature, moisture, humidity and wind must be numbers"
            })

        self._send(
            200,
            calculate_fuzzy_irrigation(
                temp, moisture, crop, humidity, wind, stage, et0
            )
        )

    def do_POST(self):
        if urlparse(self.path).path != "/api/schedule":
            return self._send(404, {"error": "not found"})

        try:
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length) or b"{}")

            crop = body.get("crop", DEFAULT_CROP)
            stage = body.get("stage", DEFAULT_STAGE)

            if crop not in PROFILES:
                return self._send(400, {"error": f"unknown crop '{crop}'"})

            if stage not in STAGES:
                return self._send(400, {"error": f"unknown stage '{stage}'"})

            soil = body.get("soil", DEFAULT_SOIL)

            if soil not in SOILS:
                return self._send(400, {"error": f"unknown soil '{soil}'"})

            days = body["days"]

            if not days or not all("date" in d and "temp" in d for d in days):
                raise ValueError("each day needs date and temp")

            result = build_schedule(
                crop,
                body["moisture"],
                days,
                stage,
                soil,
                body.get("areaM2"),
                body.get("flowLpm")
            )

        except (KeyError, ValueError, TypeError, json.JSONDecodeError) as e:
            return self._send(400, {"error": f"bad request: {e}"})

        self._send(200, result)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    print(f"Fuzzy API running on port {PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
