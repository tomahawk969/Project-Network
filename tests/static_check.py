import os
import re
import glob
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
errors = []

# 1. Verify every local <script src> and <link href> in index.html & tests/testEngine.html exists
for html_rel in ["index.html", os.path.join("tests", "testEngine.html")]:
    p = os.path.join(ROOT, html_rel)
    txt = open(p, encoding="utf-8").read()
    base = os.path.dirname(p)
    for m in re.finditer(r'(?:src|href)=["\']([^"\']+)["\']', txt):
        ref = m.group(1)
        if ref.startswith(("http://", "https://", "data:")):
            continue
        target = os.path.normpath(os.path.join(base, ref))
        if not os.path.isfile(target):
            errors.append(f"Missing local asset referenced in {html_rel}: {ref} -> {target}")

# 2. Check duplicate NS.<prop> = assignments across js/
ns_assigns = {}
for jf in sorted(glob.glob(os.path.join(ROOT, "js", "**", "*.js"), recursive=True)):
    rel = os.path.relpath(jf, ROOT)
    txt = open(jf, encoding="utf-8").read()
    for m in re.finditer(r'^\s*NS\.(\w+)\s*=\s*', txt, re.M):
        key = m.group(1)
        ns_assigns.setdefault(key, []).append(rel)
    # Also scan for leftover Unicode emojis / dingbats
    bad_chars = re.findall(r'[\U0001F300-\U0001FAFF\u2600-\u27BF\u26A0\u26A1\u26D3\u2714\u2716]', txt)
    if bad_chars:
        errors.append(f"Emoji/dingbat found in {rel}: {sorted(set(bad_chars))}")

dups = {k: v for k, v in ns_assigns.items() if len(v) > 1}
if dups:
    errors.append(f"Duplicate NS.* global assignments: {dups}")

html_txt = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
html_bad = re.findall(r'[\U0001F300-\U0001FAFF\u2600-\u27BF\u26A0\u26A1\u26D3\u2714\u2716]', html_txt)
if html_bad:
    errors.append(f"Emoji/dingbat found in index.html: {sorted(set(html_bad))}")

# 3. Check i18n EN vs LO parity + all T('key') / stepObj(..., 'key') used in js/
i18n_txt = open(os.path.join(ROOT, "js", "i18n.js"), encoding="utf-8").read()
m_en = re.search(r'en:\s*\{(.*?)\n\s*\},\s*\n\s*lo:\s*\{', i18n_txt, re.S)
m_lo = re.search(r'lo:\s*\{(.*?)\n\s*\}\s*\n\s*\};', i18n_txt, re.S)
en_keys = set(re.findall(r'^\s*(\w+)\s*:', m_en.group(1), re.M)) if m_en else set()
lo_keys = set(re.findall(r'^\s*(\w+)\s*:', m_lo.group(1), re.M)) if m_lo else set()
if en_keys != lo_keys:
    errors.append(f"i18n mismatch: only_en={sorted(en_keys - lo_keys)}, only_lo={sorted(lo_keys - en_keys)}")

used_keys = set()
for jf in sorted(glob.glob(os.path.join(ROOT, "js", "**", "*.js"), recursive=True)):
    txt = open(jf, encoding="utf-8").read()
    for m in re.finditer(r'(?:\bT|\bstepObj\([^,]+,\s*[^,]+,)\s*[\'"](\w+)[\'"]', txt):
        used_keys.add(m.group(1))
    # Catch recipe tuple lists in autoConfigWizard.js: ['id', 'titleKey', 'descKey']
    if jf.endswith("autoConfigWizard.js"):
        for m in re.finditer(r"\[\s*'[^']+'\s*,\s*'(\w+)'\s*,\s*'(\w+)'\s*\]", txt):
            used_keys.add(m.group(1))
            used_keys.add(m.group(2))

missing_en = sorted(used_keys - en_keys)
missing_lo = sorted(used_keys - lo_keys)
if missing_en or missing_lo:
    errors.append(f"Missing i18n keys referenced in code: missing_en={missing_en}, missing_lo={missing_lo}")

print(f"Static Check: en_keys={len(en_keys)}, lo_keys={len(lo_keys)}, used_keys={len(used_keys)}, ns_globals={len(ns_assigns)}")
if errors:
    for e in errors:
        print("FAIL:", e)
    sys.exit(1)
print("STATIC_CHECK_PASS (0 errors)")
