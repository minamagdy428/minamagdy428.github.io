import re, sys, json

ar = r'\u0600-\u06FF'
BAD = set('(){}[]=;|&<>')

def wrap_text(s):
    def f(m):
        txt = m.group(1)
        if not re.search(f'[{ar}]', txt): return m.group(0)
        core = txt.strip()
        if any(c in BAD for c in core): return m.group(0)
        if 'return' in core or 'const ' in core: return m.group(0)
        lead = txt[:len(txt)-len(txt.lstrip())]; trail = txt[len(txt.rstrip()):]
        return '>' + lead + "{tx('" + core.replace("'", "\\'") + "')}" + trail + '<'
    return re.sub(r'(?<![=\-])>([^<>{}]*?)<', f, s)

def wrap_attr(s):
    def f(m):
        attr, val = m.group(1), m.group(2)
        if not re.search(f'[{ar}]', val) or val.startswith('{'): return m.group(0)
        return f'{attr}{{tx(\'{val.replace(chr(39), chr(92)+chr(39))}\')}}'
    return re.sub(r'(\b(?:title|label|placeholder|hint|sub|empty|text)=)"([^"]*)"', f, s)

def wrap_toast(s):
    def f(m):
        inner = m.group(2)
        if not re.search(f'[{ar}]', inner): return m.group(0)
        return m.group(1) + "tx('" + inner.replace("'", "\\'") + "')"
    return re.sub(r"(toast\.push\(|alert\()'([^']*)'", f, s)

def process(path, funcs):
    s = open(path).read()
    s = wrap_toast(wrap_attr(wrap_text(s)))
    # import
    if "from '@/i18n/useT'" not in s:
        lines = s.split('\n')
        last = max(i for i,l in enumerate(lines) if l.startswith('import '))
        lines.insert(last+1, "import { useT } from '@/i18n/useT'")
        s = '\n'.join(lines)
    for fn in funcs:
        pat = r'^(export default function ' + fn + r'\(.*?\)\s*\{|export function ' + fn + r'\(.*?\)\s*\{|function ' + fn + r'\(.*?\)\s*\{)'
        m = re.search(pat, s, re.M)
        if not m:
            print('!! func not found', path, fn); continue
        start = m.end()
        # existing hook?
        head = s[start:start+400]
        if 'const { tx }' in head.split('\n')[1] or re.search(r'const \{[^}]*\btx\b[^}]*\} = useT\(\)', s[start:start+600]):
            if re.search(r'const \{[^}]*\} = useT\(\)', s[start:start+600]) and 'tx' not in re.search(r'const \{([^}]*)\} = useT\(\)', s[start:start+600]).group(1):
                old = re.search(r'const \{([^}]*)\} = useT\(\)', s[start:start+600])
                s = s[:start] + s[start:].replace(old.group(0), 'const { ' + old.group(1) + ', tx } = useT()', 1)
            continue
        s = s[:start] + "\n  const { tx } = useT()" + s[start:]
    open(path, 'w').write(s)
    print(f'{path}: tx={s.count("tx(")}')

targets = json.load(open('/tmp/targets.json'))
for path, funcs in targets:
    process(path, funcs)
