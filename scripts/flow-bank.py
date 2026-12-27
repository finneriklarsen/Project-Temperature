"""Bring the flowcharts in line with the question bank: use the bank's names and add the bank deliverables the slides lack.

Run after scripts/pptx-flow.py and before scripts/flow-check.py. Safe to run again. Usage: python3 scripts/flow-bank.py
Names come from "_bank" in scripts/flow-names.json, added boxes from scripts/flow-additions.json.
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'src', 'data')
norm = lambda t: re.sub(r'[^a-z0-9]+', ' ', t.lower().replace('&', 'and')).strip()
load = lambda *p: json.load(open(os.path.join(*p), encoding='utf-8'))

names, extra = load(HERE, 'flow-names.json'), load(HERE, 'flow-additions.json')
bank = {x['d'] for x in load(DATA, 'questions.json')}
RENAME = {norm(d): d for d in sorted(bank)} | {norm(k): v for k, v in names['_bank'].items()}  # same name, other capitals -> as in the bank

for f in ('scoping', 'hld', 'dd', 'build', 'sit', 'uat', 'impl', 'support'):
    path = os.path.join(DATA, 'flows', f + '.json')
    d = load(path)
    out_x = max(s['x'] for s in d['shapes'] if s['kind'] == 'head') - 5
    out_rename = RENAME | {norm(k): v for k, v in names['_bank_outputs'].get(f, {}).items()}
    boxes = [s for s in d['shapes'] if s['kind'] == 'box']
    for s in boxes:
        table = out_rename if s['x'] >= out_x else RENAME
        s['text'] = [('• ' if t.startswith('• ') else '') + table.get(norm(t), t.removeprefix('• ')) for t in s['text']]
    have = lambda t, out: any(('• ' + t in s['text'] or t in s['text']) and (s['x'] >= out_x) == out for s in boxes)

    def add_box(x, y, w, h, text):
        d['shapes'].append({'x': x, 'y': y, 'w': w, 'h': h, 'prst': 'rect', 'text': text, 'sz': 5.4, 'kind': 'box'})

    for a in extra['outputs']:
        if a['flow'] == f and not have(a['text'], True): add_box(a['x'], a['y'], a['w'], a['h'], [a['text']])
    for a in extra['inputs']:
        if a['flow'] != f: continue
        new = ['• ' + t for t in a['add'] if not have(t, False)]
        if not new: continue
        if 'box' in a: add_box(*a['box'], new)
        else:
            s = next(s for s in boxes if s['x'] < out_x and '• ' + a['after'] in s['text'])
            i = s['text'].index('• ' + a['after']) + 1
            s['text'][i:i] = new
    for a in extra['widths']:
        for s in boxes:
            if a['flow'] == f and s['x'] >= out_x and s['text'] == [a['text']]: s['w'] = a['w']
    for a in extra['lines']:
        i = next((i for i, l in enumerate(d['lines']) if a['flow'] == f and all(l[k] == v for k, v in a['replace'].items())), None)
        if i is not None: d['lines'][i:i + 1] = a['with']
    json.dump(d, open(path, 'w'), separators=(',', ':'))
