"""Daily OpenAlex AI cohorts. Store an immutable compressed release and publish its manifest last."""
import concurrent.futures as cf
import datetime as dt
import gzip
import json
import os
import random
import sys
import time
from collections import Counter
from pathlib import Path

import requests

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else "radar-data")
ROOT.mkdir(exist_ok=True)
today = dt.datetime.now(dt.timezone.utc).date()
filters = "primary_topic.subfield.id:1702,type:article|preprint|review,is_retracted:false"


def fetch(**params):
    if os.getenv("OPENALEX_API_KEY"):
        params["api_key"] = os.environ["OPENALEX_API_KEY"]
    for attempt in range(6):
        try:
            r = requests.get("https://api.openalex.org/works", params=params, timeout=50)
            if r.ok:
                return r.json()
            if r.status_code in (400, 401, 403):
                raise RuntimeError(f"OpenAlex HTTP {r.status_code}")
        except (requests.RequestException, ValueError):
            pass
        time.sleep(2 ** attempt + random.random())
    raise RuntimeError("OpenAlex fetch failed after retries")


def wid(url):
    return int(url.rsplit("W", 1)[1])


def day_file(date):
    return ROOT / (date + ".json.gz")


def dump(path, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(gzip.compress(raw, compresslevel=6, mtime=0) if path.suffix == ".gz" else raw)
    tmp.replace(path)


def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def sync(date):
    rows = {}
    page = 1
    while page <= 50:
        result = fetch(filter=f"{filters},from_publication_date:{date},to_publication_date:{date}",
                       per_page=200, page=page, sort="cited_by_count:desc",
                       select="id,title,primary_topic,keywords,referenced_works,publication_date")
        for p in result["results"]:
            assert p["publication_date"] == date
            key = wid(p["id"])
            rows[key] = [key, p["title"] or p["id"], p["primary_topic"]["display_name"],
                         sorted({x["display_name"].lower() for x in p["keywords"]}),
                         sorted({wid(x) for x in p["referenced_works"]})]
        if not result["results"] or len(rows) >= result["meta"]["count"]:
            break
        page += 1
    if len(rows) < result["meta"]["count"]:
        raise ValueError("Incomplete cohort: " + date)
    dump(day_file(date), list(rows.values()))
    print(date, len(rows), flush=True)


def publish(dates):
    # Each paper contributes at most once per target. Keep all edges for drill-down.
    titles = {}
    counts = Counter()
    wanted = set()
    seen = set()
    weeks = {}
    for date in dates:
        rows = [row for row in read(day_file(date)) if row[0] not in seen]
        seen.update(row[0] for row in rows)
        week = dt.date.fromisoformat(date).strftime("%G-%V")
        weeks.setdefault(week, {})[date] = rows
        local = Counter(ref for row in rows for ref in row[4])
        counts.update(local)
        wanted.update(k for k, _ in local.most_common(40))
        titles.update({row[0]: row[1] for row in rows})
    wanted.update(k for k, _ in counts.most_common(800))
    cache = ROOT / "titles.json"
    if cache.exists():
        titles.update({int(k): v for k, v in json.loads(cache.read_text()).items()})
    missing = sorted(wanted - titles.keys())
    for i in range(0, len(missing), 80):
        ids = "|".join("W" + str(k) for k in missing[i:i + 80])
        result = fetch(filter="openalex_id:" + ids, select="id,title", per_page=100)
        titles.update({wid(p["id"]): p["title"] for p in result["results"] if p["title"]})
    dump(cache, {k: titles[k] for k in sorted(wanted) if k in titles})
    for week, data in weeks.items():
        dump(ROOT / (week + ".week.gz"), data)
    for path in ROOT.glob("*.week.gz"):
        if path.name.split(".")[0] not in weeks:
            path.unlink()
    dump(ROOT / "index.json", dict(updated=str(today), dates=dates, weeks=list(weeks), total=len(seen)))


def main():
    dates = [str(today - dt.timedelta(days=i)) for i in range(1, 61)]
    # Revisit older cohorts weekly to pick up indexing and date corrections.
    jobs = [d for i, d in enumerate(dates) if not day_file(d).exists() or
            (not os.getenv("RESUME") and (i < 7 or dt.date.fromisoformat(d).weekday() == today.weekday()))]
    with cf.ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(sync, jobs))
    publish(dates)


if __name__ == "__main__":
    main()
