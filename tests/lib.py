import re, requests, html, urllib.parse
B = 'http://localhost:3000'
ATTR = lambda tag, name: (lambda m: html.unescape(m.group(1)) if m else None)(re.search(r'\b' + name + r'="([^"]*)"', tag))

def control(tag_or_block, kind):
    """returns (name, value) for an input/select/textarea element string"""
    if kind == 'input':
        n = ATTR(tag_or_block, 'name'); v = ATTR(tag_or_block, 'value')
        t = ATTR(tag_or_block, 'type')
        if t in ('radio', 'checkbox') and 'checked' not in tag_or_block: return n, None
        if t in ('submit', 'button'): return None, None
        return n, (v if v is not None else ('on' if t == 'checkbox' else ''))
    if kind == 'select':
        n = ATTR(tag_or_block, 'name')
        opts = re.findall(r'<option([^>]*)>(.*?)</option>', tag_or_block, re.S)
        val = ''
        for attrs, text in opts:
            v = ATTR(attrs, 'value'); v = v if v is not None else html.unescape(re.sub('<[^>]+>', '', text))
            if 'selected' in attrs: val = v; break
        else:
            if opts:
                a, t = opts[0]; v = ATTR(a, 'value'); val = v if v is not None else html.unescape(re.sub('<[^>]+>', '', t))
        return n, val
    if kind == 'textarea':
        m = re.match(r'<textarea[^>]*>(.*?)</textarea>', tag_or_block, re.S)
        return ATTR(tag_or_block, 'name'), html.unescape(m.group(1)) if m else ''

class C:
    def __init__(self): self.s = requests.Session()
    def get(self, path, **kw): return self.s.get(B + path, allow_redirects=False, **kw)
    def forms(self, path, text=None):
        text = text if text is not None else self.get(path).text
        # associated controls: anything with form="id" anywhere in the page
        assoc = {}
        for m in re.finditer(r'<(input|select|textarea)\b[^>]*\bform="([^"]+)"[^>]*>', text):
            kind = m.group(1); fid = m.group(2)
            if kind == 'input': n, v = control(m.group(0), 'input')
            elif kind == 'select':
                end = text.index('</select>', m.start()); n, v = control(text[m.start():end + 9], 'select')
            else:
                end = text.index('</textarea>', m.start()); n, v = control(text[m.start():end + 11], 'textarea')
            if n and v is not None and not re.search(r'\sdisabled(=|\s|/|>)', m.group(0)): assoc.setdefault(fid, {})[n] = v
        out = []
        for m in re.finditer(r'<form([^>]*)>(.*?)</form>', text, re.S):
            attrs, body = m.group(1), m.group(2)
            aid = re.search(r'name="(\$ACTION_ID_[^"]+)"', body)
            fields = {}
            for i in re.finditer(r'<(input|select|textarea)\b[^>]*>', body):
                kind = i.group(1)
                if kind == 'input': n, v = control(i.group(0), 'input')
                elif kind == 'select': n, v = control(body[i.start():body.index('</select>', i.start()) + 9], 'select')
                else: n, v = control(body[i.start():body.index('</textarea>', i.start()) + 11], 'textarea')
                if n and v is not None and not n.startswith('$ACTION') and 'form="' not in i.group(0) and not re.search(r'\sdisabled(=|\s|/|>)', i.group(0)): fields[n] = v
            fid = ATTR('<form' + attrs + '>', 'id')
            if fid: fields.update(assoc.get(fid, {}))
            out.append((aid.group(1) if aid else None, fields, body))
        return out
    def find(self, path, match, text=None):
        for f in self.forms(path, text):
            if isinstance(match, dict):
                if all(f[1].get(k) == v for k, v in match.items()): return f
            elif all(k in f[1] for k in match): return f
        return None
    def post(self, path, match, data=None):
        f = self.find(path, match)
        assert f, f'no form {match} on {path}'
        payload = dict(f[1]); payload.update(data or {})
        files = {f[0]: (None, '')}
        for k, v in payload.items(): files[k] = (None, str(v))
        return self.s.post(B + path, files=files, allow_redirects=False)
    def loc(self, r):
        return urllib.parse.unquote_plus(r.headers.get('location', '')) if r.status_code in (301, 302, 303, 307, 308) else f'[{r.status_code}]'
    def login(self, email, pw='Avacast@123'):
        return self.loc(self.post('/login', ['email', 'password'], {'email': email, 'password': pw}))
