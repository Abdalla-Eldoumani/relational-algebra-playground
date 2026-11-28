"""Assemble index.html, the whole tool in one file, from the parts in src/.

    python build.py

Fonts are embedded as base64 so the page needs no network.
"""
import base64
import pathlib

here = pathlib.Path(__file__).resolve().parent
root = here / 'src'

# family, weight, file, unicode-range (empty means the whole font)
FONTS = [
    ('Atkinson Hyperlegible Next', 400, 'atkinson-400.woff2', ''),
    ('Atkinson Hyperlegible Next', 600, 'atkinson-600.woff2', ''),
    ('STIX Two Text', 400, 'stix-text-latin-400.woff2', 'U+0000-00FF, U+2000-206F, U+2212'),
    ('STIX Two Text', 400, 'stix-text-greek-400.woff2', 'U+0370-03FF'),
    ('STIX Two Math', 400, 'stix-math-symbols.woff2', ''),
]

FONT_NOTE = """<!--
  Fonts, embedded so the page looks the same with no network.
  Atkinson Hyperlegible Next, Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors.
  STIX Two Text and STIX Two Math, Copyright 2001-2021 The STIX Fonts Project Authors.
  Both are under the SIL Open Font License 1.1 (https://openfontlicense.org).
  The math font is cut down to the symbols this page uses.
-->"""

SQLITE_NOTE = (
    '<!--\n'
    '  sql.js 1.15.2 (https://github.com/sql-js/sql.js), which is SQLite 3.54.0 compiled to\n'
    '  WebAssembly. SQLite is in the public domain. The licence of sql.js follows.\n\n'
    + (root / 'vendor' / 'sql.js-LICENSE.txt').read_text(encoding='utf-8').strip()
    + '\n-->'
)


def font_css():
    rules = []
    for family, weight, name, urange in FONTS:
        data = base64.b64encode((root / 'fonts' / name).read_bytes()).decode('ascii')
        rules.append(
            '@font-face {\n'
            f"  font-family: '{family}';\n"
            f'  font-weight: {weight};\n'
            + (f'  unicode-range: {urange};\n' if urange else '')
            + f"  src: url(data:font/woff2;base64,{data}) format('woff2');\n"
            '}'
        )
    return '\n'.join(rules)


parts = {
    '/*CSS*/': (root / 'style.css').read_text(encoding='utf-8'),
    '/*FONTS*/': font_css(),
    '<!--FONTNOTE-->': FONT_NOTE,
    '/*ENGINE*/': (root / 'engine.js').read_text(encoding='utf-8'),
    '/*DBS*/': (root / 'dbs.js').read_text(encoding='utf-8'),
    '/*CONTENT*/': (root / 'content.js').read_text(encoding='utf-8'),
    '/*UI*/': (root / 'ui.js').read_text(encoding='utf-8'),
    '<!--SQLITENOTE-->': SQLITE_NOTE,
    '/*SQLITE*/': (root / 'vendor' / 'sql-wasm-inline.js').read_text(encoding='utf-8'),
}

page = (root / 'template.html').read_text(encoding='utf-8')
for tag, body in parts.items():
    # a closing script tag inside a script block would end the block early
    assert tag.startswith('<!--') or '</script' not in body.lower(), tag
    assert page.count(tag) == 1, tag
    page = page.replace(tag, body.rstrip('\n'))

# written as bytes so the file is the same on Windows, which would otherwise change the line endings
data = page.encode('utf-8')
(here / 'index.html').write_bytes(data)
print('built index.html,', len(data), 'bytes')
