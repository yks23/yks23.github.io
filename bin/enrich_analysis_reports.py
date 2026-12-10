#!/usr/bin/env python3
"""Add individually verified model reports that lack 'technical report' in their title."""
import json
from pathlib import Path
import re
import urllib.parse
import xml.etree.ElementTree as ET
from update_analysis import request, NS, classify

CURATED = {'2602.02276': 'Kimi', '2609.19969': 'DeepSeek', '2602.15763': 'GLM',
           '2607.00248': 'Seed', '2606.13392': 'MiniMax'}


def enrich(data):
    rows = {p['id']: p for p in data['papers']}
    xml = request('https://export.arxiv.org/api/query?' + urllib.parse.urlencode({'id_list': ','.join(CURATED), 'max_results': 20}))
    for e in ET.fromstring(xml).findall('a:entry', NS):
        match = re.search(r'(\d{4}\.\d{4,5})', e.findtext('a:id', '', NS))
        if not match or match.group(1) not in CURATED:
            continue
        aid = match.group(1)
        p = rows.setdefault(aid, {'id': aid, 'openalex': None, 'citations': None,
             'directions': [], 'labs': [], 'previous_citations': None, 'previous_date': None, 'report_only': True})
        p.update(title=' '.join(e.findtext('a:title', '', NS).split()), date=e.findtext('a:published','',NS)[:10],
                 date_source='arXiv v1', abstract=' '.join(e.findtext('a:summary','',NS).split()),
                 authors=[a.findtext('a:name','',NS) for a in e.findall('a:author',NS)],
                 categories=[c.get('term') for c in e.findall('a:category',NS)])
        if CURATED[aid] not in p['labs']:
            p['labs'].append(CURATED[aid])
        if aid not in data['reports']:
            data['reports'].append(aid)
    for lab in data['labs']:
        if lab['name'] == 'Anthropic':
            lab['url'] = 'https://www.anthropic.com/system-cards'
        if lab['name'] == 'DeepSeek':
            lab['url'] = 'https://www.deepseek.com/en/transparency/'
    data['papers'] = list(rows.values())
    for p in data['papers']:
        if not p.get('report_only') and p['date_source'] == 'arXiv v1':
            p['directions'] = classify(p)
    return data


if __name__ == '__main__':
    path = Path(__file__).resolve().parents[1] / 'assets/data/analysis.json'
    data = enrich(json.loads(path.read_text()))
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    print(f"Enriched model report directory: {len(data['reports'])} reports")
