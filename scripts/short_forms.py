"""Writes out shortened words and acronyms in deliverable names. Safe to run on names that are already written out.

Used by pptx-flow.py (flowcharts) and gen-rag-layout.py (RAG status labels), so regenerating them keeps the full names.
"""
import re

SHORT = [
    (r'\bHLD phase\b', 'High Level Design phase'), (r'\bDD phase\b', 'Detailed Design phase'),
    (r'\bMgmt\b', 'Management'), (r'\bComms\b', 'Communications'), (r'\bOrg\. Change\b', 'Organizational Change'), (r'\bOrg\b\.?', 'Organization'), (r'\bDev$', 'Development'),
    (r'\(inc\.? ', '(including '), (r'\bincl\. ', 'including '), (r'\bConfig\b', 'Configuration'), (r'\bReqs\b', 'requirements'),
    (r'\bapp arc design\b', 'application architecture design'), (r'\btech model\b', 'technical model'),
    (r'\bIntegation\b', 'Integration'), (r'\bDecommisioning\b', 'Decommissioning'),
    (r'(?<!\()\bUAT\b', 'User Acceptance Test (UAT)'), (r'^SI Test\b', 'System Integration Test'),
    (r'(?<!\()\bBI\b', 'Business Intelligence (BI)'), (r'(?<!\()\bBW\b', 'Business Warehouse (BW)'),
    (r'(?<!\()\bKPIs\b', 'Key Performance Indicators (KPIs)'), (r'(?<!\()\bKPI\b', 'Key Performance Indicator (KPI)'),
    (r'& Requirements \(BRD\)', '& Business Requirements Document (BRD)'), (r'(?<!\()\bPID\b', 'Project Initiation Document (PID)'),
    (r'\(for RC\)', '(for Requirements Catalog)'), (r"\bCR['’]?s\b", 'Change Requests'),
    (r'(?<!\()\bETL\b', 'Extract, Transform, Load (ETL)'), (r'(?<!\()\bHSE\b', 'Health, Safety and Environment (HSE)'),
    (r'(?<!\()\bBaU\b', 'Business as Usual (BaU)'), (r'(?<!\()\bQA\b', 'Quality Assurance (QA)'),
    (r'\[RAG\]', '[Red, Amber, Green (RAG)]'),
]


def write_out(t: str) -> str:
    for a, b in SHORT:
        t = re.sub(a, b, t)
    return t
