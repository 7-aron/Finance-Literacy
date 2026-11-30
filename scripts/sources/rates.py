"""Bank Rate from the Bank of England Database (series IUDBEDR).

Bank Rate only changes at MPC meetings, so the daily values are compressed to
the points where it changed (plus the first and last day) for a step chart.
"""
import csv
import io
from datetime import datetime

import requests

URL = "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; finance-learning-app/1.0)"}


def parse_csv(text):
    """BoE CSV ('DATE,IUDBEDR' / '27 Nov 2026,4') -> compressed [[YYYY-MM-DD, rate], ...]."""
    rows = []
    for row in csv.reader(io.StringIO(text.strip())):
        if len(row) < 2:
            continue
        try:
            day = datetime.strptime(row[0].strip(), "%d %b %Y").date()
            rows.append((day, float(row[1])))
        except ValueError:
            continue  # header or a blank value
    if not rows:
        raise ValueError(f"no rates in response: {text[:100]!r}")
    rows.sort()
    points = []
    for i, (day, rate) in enumerate(rows):
        if i == 0 or i == len(rows) - 1 or rate != rows[i - 1][1]:
            points.append([day.isoformat(), rate])
    return points


def fetch_bank_rate(start):
    response = requests.get(URL, headers=HEADERS, timeout=30, params={
        "csv.x": "yes", "Datefrom": start.strftime("%d/%b/%Y"), "Dateto": "now",
        "SeriesCodes": "IUDBEDR", "CSVF": "TN", "UsingCodes": "Y", "VPD": "Y", "VFD": "N",
    })
    response.raise_for_status()
    return parse_csv(response.text)
