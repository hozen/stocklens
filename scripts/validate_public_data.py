#!/usr/bin/env python3
"""Validate public static data; no credentials or network calls."""
from pathlib import Path
import json
import re
import hashlib

root = Path(__file__).resolve().parents[1]
js = (root / 'data.js').read_text(encoding='utf-8')
records = json.loads(js.split('window.STOCK_DATA = ',1)[1].split(';\nwindow.STOCKLENS_ICP = ',1)[0])
icp_index = json.loads((root/'data/index.json').read_text(encoding='utf-8'))
assert len({r['code'] for r in records}) == len(records)
assert len({r['id'] for r in icp_index}) == len(icp_index)
assert 'HOLDINGS_SNAPSHOT' not in js
deny = {'personal_role','account_id','portfolio_weights','position_quantity','holding_cost','password','api_key','access_token','client_secret'}
# Editorially excluded record identifiers/titles are stored as hashes so
# validation does not itself republish excluded material.
excluded_value_hashes = {
    '5810267a46e42b997ae46fd89f06c88f5ef31828ce96657fc8fb94607943b7b1',
    '15e3cdb8d58165b8acac1fc476333b65649cf464e9bd46c9a5aa0ec3332a1a60',
    '7a257b2d0cfa379c32ca85c5601cede43de2010d539c45212b42efbae8b8bdbd',
    'd04b8ff7eb2c306165e2a6195aa5f27e6c54b16faaac6609a4e58cbd070ece80',
}
def inspect(value, path):
    if isinstance(value, str):
        assert hashlib.sha256(value.encode('utf-8')).hexdigest() not in excluded_value_hashes, f'Excluded editorial record: {path}'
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
