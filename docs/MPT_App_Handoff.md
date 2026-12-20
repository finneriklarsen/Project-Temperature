# MPT Programme Assurance App: Handoff for Claude Code

This file summarises a claude.ai conversation in which a first working version of this app was built. Use it as the spec and context for continuing the build.

## Files to provide alongside this handoff
- `wireframes.xlsx`: the user's wireframes (selection screens, questionnaire step, reporting steps).
- `MPT Dataset and Output Reporting.xlsx`: the question bank (303 questions) plus example outputs (the "RAG Status" tab and an example confidence wheel).
- `mpt_assurance_app.html`: the current working prototype. It is a single self-contained HTML file with all 303 questions embedded as JSON. Start from it or use it as the reference.

## What the app does (three steps)

### Step 1: Input selection (from wireframes, sheet "Step 1 Input selection screens")
**Selection 1: Survey type** (choose one):
1. End to End Project: all phases and all domains; no further selection.
2. Phase or Stage: then choose phases and domains.
3. Focus Area: then choose phases and domains.
4. Results: go straight to reporting. Options are Confidence Wheel, Observations and Intervention Catalogue (no data supplied for the Catalogue yet, so it is shown disabled).

**Selection 2: Phases** (multi-select): Scoping, High Level Design, Detailed Design, Build, Test, Implement, Support.

**Selection 3: Work domains / teams** (multi-select, numbered as in the wireframe; number 4 is skipped there and treated as a typo):
1 Steering Committee, 2 Project Management or PMO, 3 Organisational and People Change, 5 Business Process, 6 Information Management and Reporting, 7 Data Management, 8 IT Infrastructure, 9 IT application and system development, 10 Testing, 11 Security and Access Controls, 12 Training, 13 Support Organisation.

### Step 2: Questionnaire (wireframe sheet "Step 2 create questionaire")
- Filter the question bank by survey type, phases and domains, then present it for input.
- Group the questions by phase, then by area, then by deliverable. Each deliverable has 3 questions.
- **User input per question is 1, 3 or 5: 1 = Red, 3 = Amber, 5 = Green** (confirmed by the user).
- Each deliverable has a free-text Observations / Remarks field.

### Step 3: Reporting
- **RAG Status:** must match the layout of the workbook's "RAG Status" tab and **always include all domains/areas, all 7 phases and every deliverable** (confirmed by the user), whatever the current selection. Scored deliverables are coloured Red, Amber or Green. Unscored or out-of-scope deliverables are grey.
  - Row order: 1. Business Solutions, 2. Technical Delivery, 3. Implementation, 4. Program Management. Each row label lists its workstreams as i., ii., iii., iv.
  - Column headers: A. Planning & Scoping, B. High Level Design, C. Detailed Design, D. Build, E. Test, F. Deploy, G. Support.
- **Confidence Wheel:** one wheel per phase, matching the example image in the workbook (an EMF embedded on the Instructions tab):
  - A yellow outer ring (#FFD100) with the four quadrant titles curved along it.
  - Quadrants: Programme Management top-left, Business Solutions top-right, Technical Delivery bottom-right, Implementation bottom-left.
  - Grey concentric rings, one per deliverable in that area for the phase, with the deliverable name curved along each ring.
  - A Red, Amber or Green dot per ring, positioned near the axis, as in the example.
  - A grey centre circle showing the phase name.
- **Observations:** deliverables with remarks, or with Red or Amber status, sorted Red first, then Amber, then Green.
- **Intervention Catalogue:** not built; no data source yet.

## Scoring rule (deliverable status)
The workbook says per-question RAG is Red = 1, Amber = 3, Green = 5, and the deliverable total is out of 15. The exact rule for turning a total into a deliverable RAG was not in the files, so the prototype uses the **average of the answered questions**:
- Green if the average is ≥ 4.33 (13/15 or more)
- Red if the average is ≤ 2.34 (7/15 or less)
- Amber otherwise (9 or 11 out of 15)
- Deliverables with some questions unanswered are shown as "partial".
**Open item:** confirm this rule with the user.

## Question bank: parsing the workbook
Phase sheets map to app phase labels as follows:
`Planning & Scoping`→Scoping, `High Level Design`, `Detailed Design`, `Build`, `Test`, `Deploy`→Implement, `Support`.

Columns in each phase sheet are: A Description, B Risks, **C No.**, **D Questions to ask**, **E Confidence Wheel Deliverable**, F RAG Status, G Deliverable Status, H Observations Remarks.

Row types, using columns C, D and E:
- **Area header:** C is a single letter A–D and D is the area name (Program Management, Implementation, Business Solutions, Technical Delivery).
- **Workstream header:** C is a number like 1.1 or 2.2 (float noise such as 2.2000000000000002), D is a short name and E is empty.
- **Question:** C is an integer, D is the question and E is the deliverable name. Trim whitespace, since some deliverable names have trailing spaces.
- Skip the header row and the "Not applicable" rows.

Result: **303 questions** (Scoping 66, HLD 63, DD 48, Build 45, Test 45, Implement 24, Support 12).

Normalise these workstream names:
- "People and Organisation Change" → "People and Organisational Change"
- "Project  Management" (double space) → "Project Management"

Workstreams (12): Project Management, Benefits Management, People and Organisational Change, Service Introduction, Process and Design, Solution Architecture, Security and Controls, Reporting and Information Management, Data Management, Test, Configuration and Development, Infrastructure.

Group deliverables by key `phase | area | workstream | deliverable`.

Reference parser, Python with openpyxl:
```python
import openpyxl, re
wb = openpyxl.load_workbook(PATH, read_only=True, data_only=True)
phases = [("Planning & Scoping","Scoping"),("High Level Design","High Level Design"),
          ("Detailed Design","Detailed Design"),("Build","Build"),("Test","Test"),
          ("Deploy","Implement"),("Support","Support")]
out = []
for sheet, label in phases:
    area = sub = None
    for r in wb[sheet].iter_rows(values_only=True):
        r = list(r) + [None]*10
        no, q, d = r[2], r[3], r[4]
        if no is None and q is None: continue
        if isinstance(no, str) and re.fullmatch(r'[A-D]', no.strip()):
            area = str(q).strip(); continue
        if isinstance(no,(int,float)) and isinstance(q,str) and d is None and r[5] is None \
           and len(q) < 60 and not q.strip().endswith('?'):
            sub = q.strip(); continue
        if isinstance(no,(int,float)) and isinstance(q,str) and d:
            out.append(dict(phase=label, area=area, sub=sub, q=q.strip(), d=str(d).strip()))
```

## Domain → workstream mapping (assumption; confirm with the user)
- Steering Committee: Program Management area, deliverables matching /governance|charter|benefit/i
- Project Management or PMO: Project Management
- Organisational and People Change: People and Organisational Change, excluding deliverables matching /train/i
- Business Process: Process and Design + Solution Architecture
- Information Management and Reporting: Reporting and Information Management
- Data Management: Data Management
- IT Infrastructure: Infrastructure
- IT application and system development: Configuration and Development
- Testing: Test
- Security and Access Controls: Security and Controls
- Training: People and Organisational Change, deliverables matching /train/i
- Support Organisation: Service Introduction

## Excel export (built in the prototype)
An "Export to Excel" button produces `MPT_Assurance_Results.xlsx` with three sheets. The prototype uses ExcelJS 4.4.0, loaded from cdnjs.
1. **Questionnaire:** one row per question in the current selection, with these columns: Phase, Area, Workstream, Deliverable, No., Question, Score (1/3/5), RAG (filled colour), Deliverable status (on the first row of each deliverable, filled colour), Remarks.
2. **RAG Status:** the full grid, with all areas, phases and deliverables, in the same layout as the workbook tab. Cells are filled R/A/G, or grey (#D9D9D4) when unscored.
3. **Observations:** one row per deliverable, sorted R, A, G: Phase, Area, Deliverable, Status, Score, Remarks.

Colours: Red #D93025, Amber #F5A300, Green #2E9E4F, header yellow #FFD100.

Note: the prototype runs as a claude.ai artifact and saves the file through the artifact `downloads` capability (`claude.use("downloads")`). Outside claude.ai, replace that with a normal browser download (Blob + `<a download>`), or with server-side generation.

## Known gaps and suggested next steps
1. **Persistence:** answers live only in memory and are lost on reload. Add saving (localStorage, or a backend with multiple named assessments per client/programme).
2. **Confirm with the user:** the deliverable RAG rule and the domain mapping (above).
3. **Intervention Catalogue:** needs a data source from the user.
4. **Confidence wheel in Excel/PowerPoint:** not exported yet. The original workbook pushed the wheels into a PowerPoint ("MPT Programme Assurance.pptx") via macros. A possible next step is exporting the wheel as PNG/SVG or into a .pptx.
5. **Scope of the Questionnaire and Observations sheets:** these currently follow the selection. The user asked only for the RAG Status to always show everything; check whether they want the same for the other sheets.
6. If rebuilding as a proper project, a suggested structure:
   - a data import script (xlsx → `questions.json`)
   - a front end (any framework; the prototype is vanilla JS)
   - separate modules for filtering, scoring, the RAG grid, the wheel SVG and the export.

## Wheel geometry used in the prototype (SVG, 600×600, centre 300,300)
- Angles are in SVG degrees (0° = east, increasing clockwise).
- Quadrant spans: Programme Management 180–270, Business Solutions 270–360, Technical Delivery 0–90, Implementation 90–180.
- Rings run from radius 258 (outer) down to 62 (inner).
- Ring width = 196 / n, where n = the largest deliverable count in any area for that phase.
- Labels:
  - Use `<textPath>` on arcs.
  - Top quadrants run clockwise; bottom quadrants run anticlockwise, so text stays upright.
  - Font size is clamped between 5.5 and 9.5 to fit the arc.
- The dot sits at the start of each label path, offset by about 12px of arc.
- The yellow ring is r=290. Quadrant titles sit at r≈275, bold, 13px.
