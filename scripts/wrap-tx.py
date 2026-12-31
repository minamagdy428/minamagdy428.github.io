import re, sys
path = sys.argv[1]
s = open(path).read()
ar = r'\u0600-\u06FF'
BAD = set('(){}[]=;|&<>')

def wrap_jsx_text(m):
    txt = m.group(1)
    if not re.search(f'[{ar}]', txt): return m.group(0)
    lead = txt[:len(txt)-len(txt.lstrip())]
    trail = txt[len(txt.rstrip()):]
    core = txt.strip()
    if any(c in BAD for c in core): return m.group(0)
    if 'return' in core or 'const ' in core: return m.group(0)
    core = core.replace("'", "\\'")
    return '>' + lead + "{tx('" + core + "')}" + trail + '<'

s = re.sub(r'(?<![=\-])>([^<>{}]*?)<', wrap_jsx_text, s)

def wrap_attr(m):
    attr, val = m.group(1), m.group(2)
    if not re.search(f'[{ar}]', val): return m.group(0)
    if val.startswith('{'): return m.group(0)
    return f'{attr}{{tx(\'{val.replace(chr(39), chr(92)+chr(39))}\')}}'

s = re.sub(r'(\b(?:title|label|placeholder|hint|sub|empty|text)=)"([^"]*)"', wrap_attr, s)

def wrap_toast(m):
    inner = m.group(2)
    if not re.search(f'[{ar}]', inner): return m.group(0)
    return m.group(1) + "tx('" + inner.replace("'", "\\'") + "')"
s = re.sub(r"(toast\.push\(|alert\()'([^']*)'", wrap_toast, s)

open(path, 'w').write(s)
print(path, 'tx calls:', s.count('tx('))
