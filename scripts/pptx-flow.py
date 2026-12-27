"""Turn a one-slide PowerPoint flowchart into JSON for the Introduction tab.

Usage: python3 scripts/pptx-flow.py <unzipped>/ppt/slides/slide1.xml src/data/flows/<phase>.json
Then run scripts/flow-bank.py and scripts/flow-check.py. Units are EMU / 10000. Text goes through WORDING so it matches the question bank (US English, current terms).
"""
import re, json, sys
from xml.etree import ElementTree as ET
ns={'a':'http://schemas.openxmlformats.org/drawingml/2006/main','p':'http://schemas.openxmlformats.org/presentationml/2006/main'}
A='{%s}'%ns['a']; P='{%s}'%ns['p']
root=ET.parse(sys.argv[1]).getroot()
tree=root.find('.//p:cSld/p:spTree',ns)
S=10000  # emu -> units
out={'shapes':[],'lines':[]}
def xf(sp, off=(0,0)):
    x=sp.find('.//a:xfrm',ns)
    if x is None: return None
    o=x.find('a:off',ns); e=x.find('a:ext',ns)
    return dict(x=int(o.get('x'))/S, y=int(o.get('y'))/S, w=int(e.get('cx'))/S, h=int(e.get('cy'))/S,
                rot=int(x.get('rot','0'))/60000, fh=x.get('flipH')=='1', fv=x.get('flipV')=='1')
def color(el):
    if el is None: return None
    sf=el.find('a:solidFill',ns)
    if sf is None: return 'none' if el.find('a:noFill',ns) is not None else None
    c=sf[0]; return c.get('val')
for el in tree:
    tag=el.tag.split('}')[1]
    if tag=='grpSp': print('GROUP!', file=sys.stderr)
    if tag=='sp':
        name=el.find('.//p:cNvPr',ns).get('name')
        if 'Placeholder' in name: continue
        g=xf(el); sppr=el.find('p:spPr',ns)
        geom=sppr.find('a:prstGeom',ns); prst=geom.get('prst') if geom is not None else 'rect'
        fill=color(sppr); ln=sppr.find('a:ln',ns); lnc=color(ln) if ln is not None else None
        dash=ln.find('a:prstDash',ns).get('val') if ln is not None and ln.find('a:prstDash',ns) is not None else None
        paras=[]; sz=None
        for p in el.findall('.//a:p',ns):
            t=''.join(r.text or '' for r in p.iter(A+'t'))
            bu=p.find('a:pPr/a:buChar',ns) is not None or p.find('a:pPr/a:buAutoNum',ns) is not None
            for r in p.iter(A+'rPr'):
                if r.get('sz'): sz=int(r.get('sz'))/100
            if t.strip(): paras.append(('• ' if bu else '')+re.sub(r'\s+',' ',t).strip())
        bp=el.find('.//a:bodyPr',ns)
        out['shapes'].append(dict(**g, nowrap=bp is not None and bp.get('wrap')=='none', prst=prst, fill=fill, line=lnc, dash=dash, text=paras, sz=sz, name=name))
    if tag=='cxnSp':
        g=xf(el); sppr=el.find('p:spPr',ns); prst=sppr.find('a:prstGeom',ns).get('prst')
        adj={gd.get('name'):int(gd.get('fmla').split()[1]) for gd in sppr.findall('a:prstGeom/a:avLst/a:gd',ns)}
        ln=sppr.find('a:ln',ns); c=color(ln) if ln is not None else None
        dash=ln.find('a:prstDash',ns).get('val') if ln is not None and ln.find('a:prstDash',ns) is not None else None
        head=ln.find('a:headEnd',ns).get('type') if ln is not None and ln.find('a:headEnd',ns) is not None else None
        tail=ln.find('a:tailEnd',ns).get('type') if ln is not None and ln.find('a:tailEnd',ns) is not None else None
        if c is None:
            st=el.find('p:style/a:lnRef',ns); c=st[0].get('val') if st is not None and len(st) else None
        out['lines'].append(dict(**g, prst=prst, adj=adj, color=c, dash=dash, head=head, tail=tail))
WORDING = [
    ('Requirements traceability matrix', 'Requirements Catalog'), ('Requirements Traceability Matrix', 'Requirements Catalog'),
    (r'\bRTM\b', 'RC'), ('basedlined', 'baselined'), ('architecture principals', 'architecture principles'),
    ('Programme and project sanction', 'Project sanction'), (r'\bTechnical Delivery\b', 'Technology'), (r'\bProgram(me)?\b', 'Project'), (r'\bprogram(me)?\b', 'project'),
    (r'\banalysis\b', 'assessment'), (r'\bAnalysis\b', 'Assessment'),
    (r'\b[Pp]ost[ -][Gg]o[ -][Ll]ive [Ss]upport\b', 'Hypercare'), (r'\bSys Integration\b', 'System Integration Test'),
    (r'\bSMEs\b', 'Subject Matter Experts'), (r'\bSMRs\b', 'Subject Matter Experts'), (r'\btill\b', 'until'),
]
# British -> US spellings, shared with the app (src/lib/spelling.ts).
import os
_sp = open(os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'spelling.ts')).read()
US = dict(re.findall(r"\['(\w+)', '(\w+)'\]", _sp[:_sp.index('const RE')])) | {'customised': 'customized', 'customise': 'customize', 'formalised': 'formalized', 'utilisation': 'utilization', 'optimised': 'optimized', 'standardised': 'standardized', 'finalised': 'finalized', 'stabilisation': 'stabilization', 'stabilised': 'stabilized', 'organisational': 'organizational', 'authorisations': 'authorizations', 'authorisation': 'authorization', 'realisation': 'realization', 'prioritisation': 'prioritization'}
def word(t):
    for a, b in WORDING: t = re.sub(a, b, t)
    def us(m):
        w = m.group(0); u = US[w.lower()]
        return u.upper() if w.isupper() else u[0].upper() + u[1:] if w[0].isupper() else u
    return re.sub(r'\b(' + '|'.join(sorted(US, key=len, reverse=True)) + r')\b', us, t, flags=re.I)
from short_forms import write_out
NAMES = json.load(open(os.path.join(os.path.dirname(__file__), 'flow-names.json')))
NAMES = {**{k: v for k, v in NAMES.items() if not k.startswith('_')}, **NAMES.get('_files', {}).get(os.path.basename(sys.argv[2]), {})}
def name(t):
    bu = t.startswith('• ')
    core = t[2:] if bu else t
    core = write_out(NAMES.get(core, core))
    return ('• ' if bu else '') + core if core else None
for sh in out['shapes']:
    sh['text'] = [t for t in (name(word(t)) for t in sh['text']) if t]
    sh['kind'] = {'accent2': 'head', 'accent3': 'lane'}.get(sh['fill'], 'box')
    for k in ('fill', 'line', 'dash', 'name'): sh.pop(k, None)
for l in out['lines']:
    l['kind'] = 'sep' if l['prst'] == 'line' and l['w'] > 400 else ('dash' if l['dash'] else 'flow')  # swimlane separators span the slide
    for k in ('color', 'dash', 'head'): l.pop(k, None)
    l['tail'] = bool(l['tail'] and l['tail'] != 'none')
r2 = lambda v: round(v, 1) if isinstance(v, float) else v
out = {k: [{kk: r2(vv) for kk, vv in o.items() if vv not in (False, 0.0, {}, None) or kk in ('x', 'y', 'w', 'h')} for o in v] for k, v in out.items()}
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
from collections import Counter
print(len(out['shapes']), 'shapes,', len(out['lines']), 'lines')
