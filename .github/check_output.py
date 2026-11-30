"""Print and sanity-check the files fetch.py wrote (used by the Dev run workflow)."""
import json
from datetime import date, timedelta

latest = json.load(open("site/data/latest.json"))
series = json.load(open("site/data/markets.json"))["series"]
print(f"latest.json: {latest['date']}, {len(latest['headlines'])} headlines")
for name, status in latest["status"]["markets"].items():
    print(f"  {name:<10} {status}")
year_ago = (date.today() - timedelta(days=365)).isoformat()
for key, s in series.items():
    pts = s["points"]
    print(f"  {key:<10} {len(pts):>4} pts {pts[0][0]} -> {pts[-1]}  [{s['source']}, updated {s['updated']}]")
    assert pts[0][0] <= year_ago, f"{key} does not cover a full year"
for key, snap in latest["markets"].items():
    print(f"  tile {key:<10} {snap}")
assert set(series) == {"ftse100", "sp500", "gbpusd", "brent", "bank_rate"}, set(series)
assert 15 <= len(latest["headlines"]) <= 20
print("OK")
