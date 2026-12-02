from lib import *
import re, sys, io, openpyxl
ok = fail = 0
def check(name, cond, extra=''):
    global ok, fail
    if cond: ok += 1; print('PASS', name)
    else: fail += 1; print('FAIL', name, '|', str(extra)[:300])
def upload(c, path, match, fields, filename, content, mime='text/csv'):
    f = c.find(path, match); assert f, f'no form {match}'
    data = dict(f[1]); data.update(fields)
    files = {f[0]: (None, '')}
    for k, v in data.items():
        if k != 'file': files[k] = (None, str(v))
    files['file'] = (filename, content, mime)
    return c.s.post(B + path, files=files, allow_redirects=False)
def mailbox(): return requests.get(B + '/dev/mailbox').text
DEMO='demo-summit-2027'; E=f'/admin/events/{DEMO}'
a = C(); a.login('admin@avacast.test')
s = C(); s.login('staff@avacast.test')
att = C(); att.login('attendee@avacast.test')   # attendee has now logged in

# ---- templates
r = a.get(E + '/template?kind=registrations&format=xlsx')
wb = openpyxl.load_workbook(io.BytesIO(r.content))
check('F1 xlsx sample opens in Excel and has the columns', r.status_code == 200 and [c.value for c in wb.worksheets[0][1]][:2] == ['Full name', 'Email'] and len(wb.worksheets) == 2)
r = a.get(E + '/template?kind=guests&format=csv'); check('F2 guests csv sample', r.text.startswith('Name,Email,Phone,Company,Designation,Status'))
check('F3 staff cannot download template', s.get(E + '/template?kind=registrations').status_code == 403)

# ---- registrations import from CSV (temp passwords emailed)
csv = ("Full Name,E-mail ID,Mobile,Organisation,Designation,Status,Password,Favourite colour\n"
 "Ira Sen,ira.sen@example.test,98100 00001,Sen & Co,CEO,,,blue\n"
 "Omar Lal,omar.lal@example.test,,Lal Ltd,,waitlisted,,red\n"
 "Pia Dutt,pia.dutt@example.test,,,,confirmed,PiaOwnPass1,green\n"
 "Bad Email,not-an-email,,,,,,\n"
 "Ira Again,IRA.SEN@example.test,,,,,,\n"
 "Odd Status,odd@example.test,,,,maybe,,\n"
 "Short Pw,short@example.test,,,,,abc,\n"
 "Rohan Attendee,attendee@avacast.test,,,,,,\n")
# 'E-mail ID' normalises to 'emailid' (accepted)
r = upload(a, E + '/registrations', ['event_id', 'file'], {}, 'form.csv', csv.encode())
loc = a.loc(r); check('F4 import redirects to a report', 'import=' in loc, loc)
page = a.get(E + '/registrations?' + loc.split('?')[1]).text
m = lambda lab: re.search(r'<b class="big">(\d+)</b><div class="muted small">' + lab, page)
check('F5 counts: 3 registered, 3 new accounts, 1 already, 4 skipped', [m(x).group(1) for x in ['registered', 'new accounts', 'already there', 'skipped']] == ['3', '3', '1', '4'], re.findall(r'<b class="big">(\d+)</b>', page))
check('F6 problems are listed per row', all(w in page for w in ['Email does not look right', 'Repeated in this file', 'Unknown status', 'shorter than 8', 'Already registered']))
check('F7 ignored column reported', 'Favourite colour' in page)
mb = mailbox()
check('F8 new people were emailed a temporary password', 'ira.sen@example.test' in mb and 'omar.lal@example.test' in mb)
check('F9 the password-in-sheet person was not emailed their password', 'PiaOwnPass1' not in mb)
check('F10 sheet password works', C().login('pia.dutt@example.test', 'PiaOwnPass1') == '/portal')
tmp = re.search(r'ira\.sen@example\.test.*?Temporary password: ([A-Za-z0-9]+)', mb, re.S)
ci = C(); check('F11 emailed temporary password works then forces a change', bool(tmp) and ci.login('ira.sen@example.test', tmp.group(1)) == '/change-password')
reg = a.get(E + '/registrations?q=omar').text
check('F12 imported fields saved (company, status waitlisted)', 'Lal Ltd' in reg and '<option selected="">waitlisted</option>' in reg)
check('F13 duplicate-in-file did not create a second registration', a.get(E + '/registrations?q=ira.sen').text.count('name="full_name" value="Ira Sen"') == 1)

# ---- xlsx import, do not email yet
wb = openpyxl.Workbook(); ws = wb.active
ws.append(['Organization', 'Mobile Number', 'First name', 'Last name', 'Email Address'])
ws.append(['Quill Inc', '99999', 'Neel', 'Quill', 'neel.quill@example.test'])
ws.append(['Raven LLP', '', 'Tara', 'Raven', 'tara.raven@example.test'])
ws['E4'] = 'mail.link@example.test'; ws['E4'].hyperlink = 'mailto:mail.link@example.test'; ws['C4'] = 'Mia'; ws['D4'] = 'Link'
buf = io.BytesIO(); wb.save(buf)
before = mailbox()
r = upload(a, E + '/registrations', ['event_id', 'file'], {'login': 'none'}, 'sheet.xlsx', buf.getvalue(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
page = a.get(E + '/registrations?' + a.loc(r).split('?')[1]).text
check('F14 xlsx imported (3 registered)', '<b class="big">3</b><div class="muted small">registered' in page, a.loc(r))
check('F15 first+last name combined, hyperlink email read', 'Neel Quill' in a.get(E + '/registrations?q=quill').text and 'mail.link@example.test' in a.get(E + '/registrations?q=mail.link').text)
mb2 = mailbox()
check('F16 "do not email yet" sent nothing', 'neel.quill@example.test' not in mb2 and 'tara.raven@example.test' not in mb2)
check('F17 those accounts cannot log in yet', 'incorrect' in C().login('neel.quill@example.test', 'anything12'))

# ---- bad uploads
check('F18 wrong file type refused', 'xlsx or .csv' in a.loc(upload(a, E + '/registrations', ['event_id', 'file'], {}, 'x.pdf', b'%PDF-1.4', 'application/pdf')))
check('F19 no email column refused', 'Email column' in a.loc(upload(a, E + '/registrations', ['event_id', 'file'], {}, 'n.csv', b'Name,Phone\nA,1\n')))
check('F20 header only refused', 'no rows' in a.loc(upload(a, E + '/registrations', ['event_id', 'file'], {}, 'h.csv', b'Name,Email\n')))
check('F21 corrupt xlsx handled', 'could not read' in a.loc(upload(a, E + '/registrations', ['event_id', 'file'], {}, 'bad.xlsx', b'not a zip')))
r = a.post(E + '/registrations', ['event_id', 'file'], {}); check('F22 no file chosen', 'choose an Excel' in a.loc(r), a.loc(r))
# staff cannot import by replaying the action
f = a.find(E + '/registrations', ['event_id', 'file'])
rs = s.s.post(B + E + '/registrations', files={f[0]: (None, ''), 'event_id': (None, f[1]['event_id']), 'file': ('a.csv', csv.encode(), 'text/csv')}, allow_redirects=False)
check('F23 staff cannot import', 'forbidden' in rs.headers.get('location', '') or rs.status_code in (307, 303) and 'import=' not in rs.headers.get('location', ''), rs.headers.get('location'))

# ---- guests import
g = "Name,Company,Email,Status\nGina Park,Park Co,gina@example.test,confirmed\nHal Stone,,,\n,NoName,x@example.test,\nBad Mail,,nope,\nGina Dup,,gina@example.test,\n"
r = upload(a, E + '/guests', ['event_id', 'file'], {}, 'g.csv', g.encode())
page = a.get(E + '/guests?' + a.loc(r).split('?')[1]).text
check('F24 guests: 2 added, 1 already, 2 skipped', [re.search(r'<b class="big">(\d+)</b><div class="muted small">' + x, page).group(1) for x in ['added', 'already there', 'skipped']] == ['2', '1', '2'])
r = upload(a, E + '/guests', ['event_id', 'file'], {}, 'g.csv', g.encode())
page = a.get(E + '/guests?' + a.loc(r).split('?')[1]).text
check('F25 re-import adds nothing new', '<b class="big">0</b><div class="muted small">added' in page)
check('F26 guests shown in the list', 'Gina Park' in a.get(E + '/guests').text and 'Hal Stone' in a.get(E + '/guests').text)

# ---- Email tab
check('F27 email tab loads for admin; staff/attendee blocked', a.get(E + '/email').status_code == 200 and s.get(E + '/email').status_code == 307 and att.get(E + '/email').status_code == 307)
pg = a.get(E + '/email?template=bulk_login_credentials').text
check('F28 sample loads into the composer', '{{password}}' in pg and 'Your login for {{event}}' in pg)
check('F29 sample list contains all 5 samples', all(w in a.get(E + '/email').text for w in ['Sample: invitation', 'Sample: login credentials', 'Sample: reminder', 'Sample: event day', 'Sample: thank you']))
cred = dict(subject='Your login for {{event}}', body='Hi {{name}}, email {{email}} password {{password}} ({{company}})', template='bulk_login_credentials')
r = a.post(E + '/email', ['event_id', 'subject'], {**cred, 'mode': 'test', 'group': 'all'})
mbt = mailbox()
check('F30 test email goes to me, tagged', '[TEST]' in mbt and 'admin@avacast.test' in mbt and 'Sample1234' in mbt, a.loc(r))
check('F31 admin password untouched by the test', C().login('admin@avacast.test') == '/admin')
before = mailbox()
r = a.post(E + '/email', ['event_id', 'subject'], {**cred, 'mode': 'send', 'group': 'all', 'only_new': 'on'})
loc = a.loc(r); check('F32 bulk logins sent', 'Sent' in loc, loc)
mb = mailbox()
check('F33 each recipient got a different password', len(set(re.findall(r'password ([A-Za-z0-9]{10})', mb))) >= 3, re.findall(r'password ([A-Za-z0-9]{10})', mb)[:5])
check('F34 skipped people already logged in', 'already logged in' in loc, loc)
neel = re.search(r'neel\.quill@example\.test password ([A-Za-z0-9]{10})', mb)
check('F35 imported-silent person can now log in with the emailed password', bool(neel) and C().login('neel.quill@example.test', neel.group(1)) == '/change-password', neel and neel.group(1))
check('F36 person who had logged in kept their password', att.get('/portal').status_code == 200 and C().login('attendee@avacast.test') == '/portal')
check('F37 team member keeps password', C().login('staff@avacast.test') == '/staff')
# staff registered as an attendee is still a team account: never given a new password
upload(a, E + '/registrations', ['event_id', 'file'], {'login': 'none'}, 's.csv', b'Name,Email\nStaff Person,staff@avacast.test\n')
r = a.post(E + '/email', ['event_id', 'subject'], {**cred, 'mode': 'send', 'group': 'all'})
check('F34b team accounts skipped, password kept', 'team accounts' in a.loc(r) and C().login('staff@avacast.test') == '/staff', a.loc(r))
# plain bulk message to guests + extras
r = a.post(E + '/email', ['event_id', 'subject'], {'subject': 'Invitation for {{name}}', 'body': 'Hello {{name}}, join {{event}} at {{register_url}}', 'mode': 'send', 'group': 'guests', 'extra': 'ext1@example.test, ext2@example.test\next1@example.test', 'template': ''})
mb = mailbox()
check('F38 guests and extra addresses emailed, duplicates removed', 'gina@example.test' in mb and mb.count('ext1@example.test') == mb.count('ext2@example.test') and 'ext2@example.test' in mb and 'Hello there' in mb and 'Hello Gina Park' in mb, a.loc(r))
r = a.post(E + '/email', ['event_id', 'subject'], {**cred, 'mode': 'send', 'group': 'none', 'extra': 'nobody@example.test'})
check('F39 login emails skip people with no account', 'no account yet' in a.loc(r), a.loc(r))
check('F40 bad extra address rejected', 'do not look like' in a.loc(a.post(E + '/email', ['event_id', 'subject'], {'subject': 's', 'body': 'b', 'mode': 'send', 'group': 'none', 'extra': 'bad@@x'})))
check('F41 empty subject rejected', 'write a subject' in a.loc(a.post(E + '/email', ['event_id', 'subject'], {'subject': '', 'body': 'b', 'mode': 'send', 'group': 'all'})))
check('F42 nobody chosen rejected', 'nobody to send to' in a.loc(a.post(E + '/email', ['event_id', 'subject'], {'subject': 's', 'body': 'b', 'mode': 'send', 'group': 'none', 'extra': ''})))
f = a.find(E + '/email', ['event_id', 'subject'])
rs = s.s.post(B + E + '/email', files={f[0]: (None, ''), 'event_id': (None, f[1]['event_id']), 'subject': (None, 'x'), 'body': (None, 'y'), 'group': (None, 'all'), 'mode': (None, 'send')}, allow_redirects=False)
check('F43 staff cannot send bulk email', 'forbidden' in rs.headers.get('location', ''), rs.headers.get('location'))
o = C(); o.login('owner@avacast.test'); rp = o.get('/admin/roles').text
check('F44 email.send in roles matrix', 'p__admin__email.send' in rp)
check('F45 audit log has import + bulk send', all(w in o.get('/admin/audit').text for w in ['registrations.imported', 'email.bulk_sent']))
print(f'\n{ok} passed, {fail} failed'); sys.exit(1 if fail else 0)
