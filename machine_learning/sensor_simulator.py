"""
AquaSentinel External Sensor Telemetry Simulator

Optional standalone Python client that periodically advances the AquaSentinel
HTTP simulator endpoint for external integration testing.
"""

from __future__ import annotations

import os
import time

import requests


def main() -> None:
    base_url = os.environ.get("AQUASENTINEL_API_URL", "http://localhost:3000")
    token = os.environ.get("AQUASENTINEL_BEARER_TOKEN", "")
    interval_sec = float(os.environ.get("SIMULATOR_INTERVAL_SEC", "5"))

    if not token:
        print("Set AQUASENTINEL_BEARER_TOKEN to authenticate against /api/simulator/step.")
        return

    headers = {"Authorization": f"Bearer {token}"}
    print(f"Streaming simulator ticks to {base_url} every {interval_sec}s...")
    while True:
        resp = requests.post(f"{base_url}/api/simulator/step", headers=headers, timeout=10)
        resp.raise_for_status()
        sim = resp.json().get("simulator", {})
        print(f"Tick #{sim.get('tickCount')} recorded at {sim.get('lastTickAt')}")
        time.sleep(interval_sec)


if __name__ == "__main__":
    main()
