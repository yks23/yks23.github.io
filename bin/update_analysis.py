#!/usr/bin/env python3
"""Refresh public research snapshots; credentials never enter the output."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NS = {'a': 'http://www.w3.org/2005/Atom'}
LABS = [
    ('OpenAI', 'https://openai.com/research/'),
    ('Anthropic', 'https://www.anthropic.com/research'),
    ('MiniMax', 'https://www.minimax.io/news'),
    ('DeepSeek', 'https://github.com/deepseek-ai'),
    ('GLM', 'https://github.com/zai-org'),
    ('Kimi', 'https://github.com/MoonshotAI'),
    ('Qwen', 'https://qwenlm.github.io/'),
    ('Seed', 'https://seed.bytedance.com/en/'),
    ('MiMo', 'https://github.com/XiaomiMiMo'),
]


def classify(p):
    categories = set(p['categories'])
    directions = []
    if not categories.intersection({'cs.AI', 'cs.CL', 'cs.CV', 'cs.LG', 'cs.MA', 'cs.RO', 'stat.ML'}):
        return directions
    for category, direction in [('cs.RO','robotics'), ('cs.CL','language'), ('cs.CV','vision'), ('cs.LG','learning'), ('stat.ML','learning'), ('cs.MA','agents')]:
        if category in categories and direction not in directions:
            directions.append(direction)
    for pattern, direction in [(r'robo|manipulat|humanoid|embodied', 'robotics'), (r'\bagents?\b', 'agents'), (r'diffusion|generative|flow matching', 'generative')]:
        if re.search(pattern, p['title'], re.I) and direction not in directions:
            directions.append(direction)
    return directions


def request(url, key=None):
    headers = {'User-Agent': 'KaisenResearchRadar/1.0 (kaiseny.net/analysis)'}
    if key:
        headers['Authorization'] = 'Bearer ' + key
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                return r.read()
        except Exception:
            if attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--key-stdin', action='store_true')
    args = parser.parse_args()
    key = sys.stdin.readline().strip() if args.key_stdin else os.environ.get('OPENALEX_API_KEY')
    if not key:
        raise SystemExit('Set OPENALEX_API_KEY or use --key-stdin.')
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    start = today - dt.timedelta(days=365)
    out = ROOT / 'assets/data/analysis.json'
    old = json.loads(out.read_text()) if out.exists() else {}
    old_papers = {p['id']: p for p in old.get('papers', [])}
    rows = {}
    errors = []

    def collect(label, query, sort, report_lab=None, window=365):
        since = today - dt.timedelta(days=window - 1)
        params = {'search': query, 'filter': f'from_publication_date:{since},to_publication_date:{today},locations.source.id:S4306400194',
                  'sort': sort, 'per_page': 100,
                  'select': 'id,title,publication_date,cited_by_count,doi,locations,authorships'}
        if report_lab:
            params.pop('search')
            term = {'OpenAI': 'GPT', 'Anthropic': 'Claude'}.get(report_lab, report_lab)
            params['filter'] += ',title.search:' + term
        payload = json.loads(request('https://api.openalex.org/works?' + urllib.parse.urlencode(params), key))
        for w in payload['results']:
            urls = [w.get('doi') or ''] + [l.get('landing_page_url') or '' for l in w['locations']]
            aid = next((m.group(1) for u in urls if (m := re.search(r'(?:arxiv[.:/]|abs/|pdf/)(\d{4}\.\d{4,5})', u, re.I))), None)
            if not aid:
                continue
            p = rows.setdefault(aid, {'id': aid, 'openalex': w['id'], 'title': w['title'],
                'date': w['publication_date'], 'date_source': 'OpenAlex', 'citations': w['cited_by_count'],
                'authors': [a['author']['display_name'] for a in w['authorships']],
                'directions': [], 'labs': [], 'categories': [], 'abstract': ''})
            if label and label not in p['directions']:
                p['directions'].append(label)
            if report_lab and report_lab not in p['labs']:
                p['labs'].append(report_lab)
        print(f'{label or report_lab}: {sort} fetched', flush=True)

    # Broad retrieval is narrowed to arXiv categories after metadata verification.
    queries = {'robotics':'robot OR robotics OR manipulation', 'agents':'"language agent" OR "LLM agents"',
               'language':'"language model"', 'vision':'"computer vision" OR "video generation"',
               'generative':'"diffusion model" OR "generative model"', 'learning':'"reinforcement learning"'}
    for label, query in queries.items():
        for window in [30, 90, 180, 365]:
            collect(label, query, 'cited_by_count:desc', window=window)
        collect(label, query, 'publication_date:desc')
    for lab, _ in LABS:
        for sort in ['publication_date:desc', 'cited_by_count:desc']:
            collect(None, lab, sort, lab)

    ids = list(rows)
    for i in range(0, len(ids), 100):
        batch = ids[i:i+100]
        try:
            xml = request('https://export.arxiv.org/api/query?' + urllib.parse.urlencode({'id_list': ','.join(batch), 'max_results': 100}))
            for e in ET.fromstring(xml).findall('a:entry', NS):
                match = re.search(r'(\d{4}\.\d{4,5})', e.findtext('a:id', '', NS))
                if not match or match.group(1) not in rows:
                    continue
                p = rows[match.group(1)]
                p['date'] = e.findtext('a:published', '', NS)[:10]
                p['date_source'] = 'arXiv v1'
                p['title'] = ' '.join(e.findtext('a:title', '', NS).split())
                p['abstract'] = ' '.join(e.findtext('a:summary', '', NS).split())
                p['categories'] = [c.get('term') for c in e.findall('a:category', NS)]
                p['directions'] = classify(p)
            print(f'arXiv dates: {min(i+100, len(ids))}/{len(ids)}', flush=True)
        except Exception as exc:
            errors.append(f'arXiv batch {i // 100 + 1}: {type(exc).__name__}')
        time.sleep(3)

    papers = []
    reports = []
    for p in rows.values():
        if p['date'] < str(start) or p['date'] > str(today):
            continue
        previous = old_papers.get(p['id'])
        p['previous_citations'] = previous['citations'] if previous and old.get('date') != str(today) else previous.get('previous_citations') if previous else None
        p['previous_date'] = old.get('date') if previous and old.get('date') != str(today) else previous.get('previous_date') if previous else None
        if p['labs'] and re.search(r'technical report|system card|model card', p['title'], re.I):
            # A lab mentioned in the abstract is not evidence that it authored a report.
            names = p['title'] + ' ' + ' '.join(p['authors'])
            aliases = {'OpenAI':r'OpenAI|GPT[- ]|o[134][ -]', 'Anthropic':r'Anthropic|Claude', 'GLM':r'GLM|Zhipu',
                       'Kimi':r'Kimi|Moonshot', 'Seed':r'Seed|ByteDance|Doubao', 'MiMo':r'MiMo|Xiaomi'}
            p['labs'] = [lab for lab in p['labs'] if re.search(aliases.get(lab, re.escape(lab)), names, re.I)]
            if p['labs']:
                reports.append(p['id'])
        if p['directions'] or p['id'] in reports:
            papers.append(p)
    if len(papers) < 50:
        raise SystemExit('Too few results; preserving previous snapshot.')
    result = {'date': str(today), 'generated_at': dt.datetime.now(dt.timezone.utc).isoformat(),
              'from': str(start), 'papers': sorted(papers, key=lambda p: -p['citations']),
              'reports': reports, 'labs': [{'name': n, 'url': u} for n, u in LABS],
              'coverage': 'Direction queries: top 100 per 30/90/180/365-day publication window plus latest 100. Lab title searches: top 100 + latest 100. Reclassified using arXiv categories and titles; deduplicated by arXiv ID. Not exhaustive.',
              'warnings': errors}
    from enrich_analysis_reports import enrich
    result = enrich(result)
    out.parent.mkdir(parents=True, exist_ok=True)
    temp = out.with_suffix('.tmp')
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')))
    temp.replace(out)
    print(f'Saved {len(papers)} papers, {len(reports)} reports; {len(errors)} date lookup warnings.', flush=True)


if __name__ == '__main__':
    main()
