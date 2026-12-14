import os
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from fuzzy_logic import (
    calculate_fuzzy_irrigation,
    get_moisture_membership,
    get_temperature_membership,
)

PORT = int(os.environ.get("PORT", 5000))


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        query = parse_qs(url.query)
        try:
            temp = float(query["temperature"][0])
            moisture = float(query["moisture"][0])
        except (KeyError, ValueError, IndexError):
            return self._send(400, {"error": "temperature and moisture must be numbers"})

        if url.path == "/api/membership":
            self._send(200, {
                "tempFuzzy": get_temperature_membership(temp),
                "moistureFuzzy": get_moisture_membership(moisture),
            })
        elif url.path == "/api/irrigation":
            self._send(200, calculate_fuzzy_irrigation(temp, moisture))
        else:
            self._send(404, {"error": "not found"})

    def log_message(self, fmt, *args):
        pass  # keep the console quiet


if __name__ == "__main__":
    print(f"Fuzzy API running on port {PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()