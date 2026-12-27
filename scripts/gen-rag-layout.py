"""Extracts the 'RAG Status' tab layout from the workbook into src/data/ragLayout.json.

Usage: python3 scripts/gen-rag-layout.py "MPT Dataset and Output Reporting.xlsx"
Each tab box is matched to a question-bank deliverable (same phase and area) by name.
"""
import difflib, json, re, sys, pathlib
import openpyxl
from short_forms import write_out

ROOT = pathlib.Path(__file__).resolve().parent.parent
wb = openpyxl.load_workbook(sys.argv[1])
ws = wb['RAG Status']
COLS = {'D': 'Scoping', 'F': 'High Level Design', 'H': 'Detailed Design', 'J': 'Build', 'L': 'Test', 'N': 'Implement', 'P': 'Support'}
BLOCKS = [(4, 10, 'Business Solutions'), (13, 19, 'Technology'), (22, 28, 'Implementation'), (31, 35, 'Project Management')]
MANUAL = {'System Integation Test Plan': 'System Integration Test Plan'}  # typo in the tab

qs = json.loads((ROOT / 'src/data/questions.json').read_text())
norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower().replace('management', 'mgmt').replace(' and ', ' & ').replace('&', ''))
out = {'headers': [ws[f'{c}2'].value for c in COLS], 'areas': []}
for r0, r1, ar in BLOCKS:
    area = {'ar': ar, 'label': [write_out(t) for t in ws[f'B{r0}'].value.split('\n')], 'rows': r1 - r0 + 1, 'cols': {}}
    for col, ph in COLS.items():
        cands = list(dict.fromkeys(q['d'] for q in qs if q['ph'] == ph and q['ar'] == ar))
        cells = []
        for r in range(r0, r1 + 1):
            v = ws[f'{col}{r}'].value
            if not v:
                continue
            label = ' '.join(v.split())
            d = MANUAL.get(label) or max(cands, key=lambda c: difflib.SequenceMatcher(None, norm(c), norm(label)).ratio())
            cells.append({'label': write_out(v.strip()), 'd': d})
        area['cols'][ph] = cells
    out['areas'].append(area)
(ROOT / 'src/data/ragLayout.json').write_text(json.dumps(out, indent=1, ensure_ascii=False))
print('wrote src/data/ragLayout.json')
