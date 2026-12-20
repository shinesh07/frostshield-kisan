"""Local read-only preview with the actual Lambda handler and an isolated Moto table."""

import os
import subprocess
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qsl, urlsplit

import boto3
from api.handler import handler
from moto import mock_aws

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
HOST = "127.0.0.1"
PORT = 5195
ORIGIN = f"http://{HOST}:{PORT}"


# Browsers open idle connections speculatively. Serve each socket independently,
# but serialize use of the Lambda's cached boto3 resource and in-memory table.
api_lock = Lock()


class Preview(SimpleHTTPRequestHandler):
    timeout = 20

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FRONTEND / "build/connected"), **kwargs)

    def do_GET(self):
        if self.headers.get("Host") not in (f"{HOST}:{PORT}", f"localhost:{PORT}"):
            self.send_error(400)
            return
        url = urlsplit(self.path)
        if not url.path.startswith("/api/"):
            return super().do_GET()
        with api_lock:
            result = handler(
                {
                    "requestContext": {"http": {"method": "GET", "path": url.path}},
                    "queryStringParameters": dict(parse_qsl(url.query)),
                },
                None,
            )
        self.send_response(result["statusCode"])
        for name, value in result["headers"].items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(result["body"].encode())


@mock_aws
def serve():
    os.environ.update(AWS_DEFAULT_REGION="ap-south-1", WEATHER_TABLE_NAME="Preview")
    boto3.resource("dynamodb").create_table(
        TableName="Preview",
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    with ThreadingHTTPServer((HOST, PORT), Preview) as http:
        print(f"Connected text preview at {ORIGIN} with emulated DynamoDB", flush=True)
        http.serve_forever()


if __name__ == "__main__":
    subprocess.run(
        ["npm", "run", "build", "--", "--outDir", "build/connected"],
        cwd=FRONTEND,
        env={
            **os.environ,
            "VITE_MODE": "live",
            "VITE_READ_ONLY": "true",
            "VITE_API_BASE_URL": "/",
        },
        check=True,
    )
    try:
        serve()
    except KeyboardInterrupt:
        pass
