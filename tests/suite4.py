import sys, re, urllib.parse; sys.path.insert(0,'/tmp/tests')
from lib import *
passed=failed=0
def T(n,c,i=''):
    global passed,failed
    if c: passed+=1
    else: failed+=1; print('FAIL',n,i)
def mk(em):
    c=C(); c.login(em); return c
def count(t):
    t=re.sub(r'<!--.*?-->','',t); t=re.sub(r'<[^>]+>',' ',t); t=re.sub(r'\s+',' ',t)
    m=re.findall(r'(\d+) (?:people|person)\b',t)
    return int(m[-1]) if m else None
sa=mk('superadmin@avacast.test'); ow=mk('owner@avacast.test'); ad=mk('admin@avacast.test')
st=mk('staff@avacast.test'); cl=mk('client@avacast.test'); at=mk('attendee@avacast.test'); ph=mk('photographer@avacast.test')
for n,c in (('super',sa),('owner',ow),('admin',ad)):
    r=c.get('/admin/database'); T(f'{n} opens database', r.status_code==200 and 'People database' in r.text, r.status_code)
    T(f'{n} sees Database in sidebar', 'href="/admin/database"' in c.get('/admin').text)
for n,c in (('staff',st),('client',cl),('attendee',at),('photographer',ph)):
    T(f'{n} blocked', c.get('/admin/database').status_code in (302,307), c.get('/admin/database').status_code)
    T(f'{n} export blocked', c.get('/admin/database/export').status_code in (401,403,302,307))
T('anon blocked', C().get('/admin/database').status_code in (302,307))
T('anon export blocked', C().get('/admin/database/export').status_code in (401,403,302,307))
T('staff has no Database link', 'href="/admin/database"' not in st.get('/staff').text)
t=ad.get('/admin/database').text
n_all=count(t); print('  default count', n_all)
# demo: 10 attendees + 6 guests = 16 distinct emails
T('deduped one row per email', n_all==16, n_all)
T('meera listed', 'meera.kapoor@example.test' in t)
for q,exp in (('meera',1),('example.test',15),('nomatchzzz',0)):
    c=count(ad.get('/admin/database?q='+q).text); T(f'search {q}', c==exp, c)
c=count(ad.get('/admin/database?event=founders-meetup-2027').text); T('event filter founders', c==1, c)
c=count(ad.get('/admin/database?source=guest').text); T('guest list filter', c==6, c)
c=count(ad.get('/admin/database?source=registered').text); T('registered filter', c==10, c)
c=count(ad.get('/admin/database?source=both').text); T('both filter', c==0, c)
c=count(ad.get('/admin/database?attended=never').text); T('never attended', c is not None and c>=10, c)
# percent / underscore in search must not act as wildcard
c=count(ad.get('/admin/database?q=%25').text); T('percent search is literal', c==0, c)
# SQL injection attempt in filters
r=ad.get("/admin/database?event=x'%20or%201=1--&q='%3B%20drop%20table%20users--"); T('injection harmless', r.status_code==200 and count(r.text)==0)
r=ad.get('/admin/database?page=abc&contact=zzz&source=zzz'); T('bad params fall back', r.status_code==200 and count(r.text)==16)
# do not contact
f=[x for x in ad.forms('/admin/database') if x[1].get('email')=='meera.kapoor@example.test'][0]
r=ad.s.post(B+'/admin/database',files={f[0]:(None,''),**{k:(None,v) for k,v in f[1].items()}},allow_redirects=False)
T('dnc redirect', 'notice' in ad.loc(r) or r.status_code in (302,303), ad.loc(r))
t=ad.get('/admin/database').text
T('dnc hidden by default', 'meera.kapoor@example.test' not in t and count(t)==15, count(t))
t=ad.get('/admin/database?contact=dnc').text
T('dnc filter shows her', 'meera.kapoor@example.test' in t and count(t)==1)
T('dnc badge', 'Do not contact' in t and 'Allow contact' in t)
csv=ad.get('/admin/database/export'); body=csv.content.decode('utf-8')
T('csv served', csv.status_code==200 and 'text/csv' in csv.headers['content-type'], csv.status_code)
T('csv header', body.lstrip('﻿').startswith('Name,Email,Phone,Company'))
T('csv excludes dnc', 'meera.kapoor@example.test' not in body)
T('csv row count', len(body.strip().split('\n'))==16, len(body.strip().split('\n')))
body2=ad.get('/admin/database/export?contact=all').content.decode()
T('csv everyone includes dnc', 'meera.kapoor@example.test' in body2 and len(body2.strip().split('\n'))==17)
body3=ad.get('/admin/database/export?source=guest').content.decode(); T('csv honours filter', len(body3.strip().split('\n'))==7, len(body3.strip().split('\n')))
# allow again
t=ad.get('/admin/database?contact=dnc').text
f=[x for x in ad.forms('/admin/database?contact=dnc') if x[1].get('email')=='meera.kapoor@example.test'][0]
ad.s.post(B+'/admin/database',files={f[0]:(None,''),**{k:(None,v) for k,v in f[1].items()}},allow_redirects=False)
T('allowed again', 'meera.kapoor@example.test' in ad.get('/admin/database').text)
# forged action by staff/attendee
f=[x for x in ad.forms('/admin/database') if x[1].get('email')][0]
for n,c in (('staff',st),('attendee',at),('client',cl)):
    r=c.s.post(B+'/admin/database',files={f[0]:(None,''),'email':(None,'sneha.rao@example.test'),'do_not_contact':(None,'1'),'return_to':(None,'/admin/database')},allow_redirects=False)
    T(f'{n} forged dnc refused', 'forbidden' in c.loc(r) or r.status_code in (302,303,307), c.loc(r))
T('forged dnc did not apply', 'sneha.rao@example.test' in ad.get('/admin/database').text)
# open redirect via return_to
r=ad.s.post(B+'/admin/database',files={f[0]:(None,''),'email':(None,'sneha.rao@example.test'),'do_not_contact':(None,'0'),'return_to':(None,'https://evil.test/x')},allow_redirects=False)
T('return_to stays local', 'evil.test' not in ad.loc(r), ad.loc(r))
# guest phone: add, import, edit, shows in the database and the CSV
slug='demo-summit-2027'
gp=f'/admin/events/{slug}/guests'
T('guests table has Email and Phone columns', '<th>Email</th><th>Phone</th>' in ad.get(gp).text)
T('registrations table has Email column', '<th>Email</th>' in ad.get(f'/admin/events/{slug}/registrations').text)
_af=[x for x in ad.forms(gp) if 'phone' in x[1] and 'id' not in x[1]]
T('add guest form has phone', bool(_af))
if _af: ad.s.post(B+gp,files={_af[0][0]:(None,''),**{k:(None,str(v)) for k,v in {**_af[0][1],'full_name':'Phone Guest','email':'phone.guest@x.test','phone':'+91 99999 00001','company':'PhoneCo'}.items()}},allow_redirects=False)
T('guest added with phone', '+91 99999 00001' in ad.get(gp).text)
# import csv with phone
csvdata='Name,Email,Phone,Company,Status\nImp One,imp.one@x.test,+91 88888 00001,ImpCo,confirmed\nImp Two,,+91 88888 00002,ImpCo,invited\n'
imp=[x for x in ad.forms(gp) if 'file' in x[1]]
T('guest import form', bool(imp))
if imp:
    k,fl,_=imp[0]
    r=ad.s.post(B+gp,files={k:(None,''),'event_id':(None,fl['event_id']),'file':('g.csv',csvdata.encode(),'text/csv')},allow_redirects=False)
    pg=ad.get(gp).text
    T('imported guests with phone', '+91 88888 00001' in pg and '+91 88888 00002' in pg, ad.loc(r))
body=ad.get('/admin/database/export?q=imp.one').content.decode()
T('database csv has guest phone', '+91 88888 00001' in body, body[-200:])
T('database page shows guest phone', '+91 99999 00001' in ad.get('/admin/database?q=phone.guest').text)
# edit phone
f=[x for x in ad.forms(gp) if x[1].get('email')=='phone.guest@x.test'][0]
ad.s.post(B+gp,files={f[0]:(None,''),**{k:(None,v) for k,v in {**f[1],'phone':'+91 77777 00007'}.items()}},allow_redirects=False)
T('guest phone edited', '+91 77777 00007' in ad.get(gp).text)
# sample sheets have the new columns
tp=ad.get(f'/admin/events/{slug}/template?kind=guests&format=csv').text
T('guest sample csv columns', tp.startswith('Name,Email,Phone,Company'), tp[:60])
# formula neutralised, using the admin add-registration form
rf=[x for x in ad.forms(f'/admin/events/{slug}/registrations') if {'full_name','email','password'}<=set(x[1]) and 'id' not in x[1]][0]
ad.s.post(B+f'/admin/events/{slug}/registrations',files={rf[0]:(None,''),**{k:(None,v) for k,v in {**rf[1],'full_name':'=HYPERLINK("http://evil.test","x")','email':'formula2@x.test','password':'Guest@12345'}.items()}},allow_redirects=False)
body=ad.get('/admin/database/export?q=formula2').content.decode()
T('csv formula neutralised (admin-added)', "'=HYPERLINK" in body and '\n=HYPERLINK' not in body, body[-200:])
# audit
T('export audited', 'database exported' in re.sub(r'[._]',' ',ad.get('/admin/audit').text) or 'database exported' in re.sub(r'[._]',' ',ow.get('/admin/audit').text))
# roles page lists the permissions
rp=ow.get('/admin/roles').text; T('roles matrix lists database perms', 'People database' in rp and 'Download the People database' in rp)
# a registration with status cancelled is excluded
print(f'PASSED {passed} FAILED {failed}')
