import re, sys, json
AR = r'\u0600-\u06FF'
ar_re = re.compile(f'[{AR}]')
run_re = re.compile(f'([{AR}][{AR}\\s،؛؟!٪]*)')

def esc(x): return x.replace('\\','\\\\').replace("'","\\'")

def chunk_expr(text):
    out = []
    for part in re.split(r'(\$\{[^}]*\})', text):
        if not part: continue
        if part.startswith('${'):
            out.append('(' + part[2:-1].strip() + ')')
            continue
        for piece in re.split(f'([{AR}][{AR}\\s،؛؟!٪]*)', part):
            if not piece: continue
            if ar_re.search(piece):
                out.append("tx('" + esc(piece.strip()) + "')")
            else:
                out.append("'" + esc(piece) + "'")
    # merge plain string literals neighbours
    return ' + '.join(out)

def wrap_tpl(s):
    def f(m):
        inner = m.group(1)
        if not ar_re.search(inner): return m.group(0)
        return chunk_expr(inner)
    return re.sub(r'`([^`]*)`', f, s)

files = sys.argv[1:]
for path in files:
    s = open(path).read()
    n0 = s
    s = wrap_tpl(s)
    if s != n0:
        open(path,'w').write(s)
        print('tpl-wrapped', path, 'tx:', s.count('tx('))
