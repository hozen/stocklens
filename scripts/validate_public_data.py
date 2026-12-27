#!/usr/bin/env python3
"""Validate public static data; no credentials or network calls."""
from pathlib import Path
import json
import re

root = Path(__file__).resolve().parents[1]
js = (root / 'data.js').read_text(encoding='utf-8')
records = json.loads(js.split('window.STOCK_DATA = ',1)[1].split(';\nwindow.STOCKLENS_ICP = ',1)[0])
icp_index = json.loads((root/'data/index.json').read_text(encoding='utf-8'))
assert len({r['code'] for r in records}) == len(records)
assert len({r['id'] for r in icp_index}) == len(icp_index)
assert 'HOLDINGS_SNAPSHOT' not in js
deny = {'personal_role','account_id','portfolio_weights','position_quantity','holding_cost','password','api_key','access_token','client_secret'}
def inspect(value, path):
    if isinstance(value, dict):
        for k,v in value.items():
            assert k.lower() not in deny, f'Private field: {path}.{k}'
            if isinstance(v,str) and re.search(r'(url|href|link)$', k, re.I) and v:
                assert v.startswith(('https://','http://','#')), f'Relative source link: {path}.{k}'
            inspect(v, f'{path}.{k}')
    elif isinstance(value,list):
        for i,v in enumerate(value): inspect(v, f'{path}[{i}]')
inspect(records,'data.js')
inspect(json.loads((root/'report-cash-flows.json').read_text(encoding='utf-8')),'report-cash-flows.json')
for p in icp_index:
    t=p['id']
    doc=json.loads((root/'data'/f'research_{t}.json').read_text(encoding='utf-8'))
    assert doc['security']['ticker']==t and doc['icp']['sections'], t
    assert doc.get('window',{}).get('lastViewedAt') is None, t
    inspect(doc,t)
assert not (root/'holdings.js').exists()
print(f'Public dataset OK: {len(records)} securities and {len(icp_index)} ICP pages.')
