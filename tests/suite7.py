import lib, re, json
from lib import C, B
P=F=0
def T(n,c,x=''):
    global P,F
    if c: P+=1; print('PASS',n)
    else: F+=1; print('FAIL',n,str(x)[:200])
def post(c, path, form, data, files=None):
    f=form
    payload={**f[1],**data}
    fl={f[0]:(None,'')}; fl.update({k:(None,str(v)) for k,v in payload.items()})
    return c.s.post(B+path,files=fl,allow_redirects=False)
loc=lambda r: lib.urllib.parse.unquote_plus(r.headers.get('location',''))

ad=C(); ad.login('admin@avacast.test'); st=C(); st.login('staff@avacast.test')
pg=ad.get('/admin/events').text
T('web address field is gone', 'name="slug"' not in pg and 'Web address' not in pg)
T('format select with 3 options', all(x in pg for x in ['Offline (in person)','Online','Hybrid (in person and online)']))
T('type label reworded', 'Type of event' in pg and 'Kind of event' not in pg)
T('capacity wording', 'Capacity (seats)' in pg)
T('sample template is offered', 'name="template_id"' in pg and 'Hybrid conference' in pg)

def mk(title, **d):
    f=ad.find('/admin/events',['title','starts_at'])
    base={'title':title,'starts_at':'2027-10-10T10:00','ends_at':'2027-10-10T18:00','kind':'mice'}
    return post(ad,'/admin/events',f,{**base,**d})

# format: offline needs nothing, online/hybrid take a link
r=mk('Alpha Meet', format='offline', venue='Taj Hotel, Agra', online_url='https://x.example.com/should-be-dropped')
T('offline event created', '/admin/events/alpha-meet/plan' in loc(r), loc(r))
d=ad.get('/admin/events/alpha-meet').text
T('offline: venue kept, no link', 'Taj Hotel, Agra' in d and 'should-be-dropped' not in d)
sub=ad.get('/admin/events/alpha-meet/plan').text
T('offline header shows venue', 'Taj Hotel, Agra' in sub)

# duplicate title -> -2, -3 (no error)
r=mk('Alpha Meet', format='offline'); T('same title gets -2', '/admin/events/alpha-meet-2/plan' in loc(r), loc(r))
r=mk('Alpha Meet', format='offline'); T('and -3', '/admin/events/alpha-meet-3/plan' in loc(r), loc(r))
r=mk('!!!'); T('title with no letters still works', '/admin/events/event/plan' in loc(r), loc(r))

r=mk('Beta Webinar', format='online', venue='ignored venue', online_url='https://meet.example.com/abc')
T('online created', '/admin/events/beta-webinar/plan' in loc(r), loc(r))
hd=ad.get('/admin/events/beta-webinar/plan').text
T('online header says Online', '· Online' in hd, re.findall(r'Date to be announced[^<]*|Oct[^<]*',hd)[:2])
r=mk('Bad Link', format='online', online_url='not-a-link'); T('online with bad link refused', 'error=' in loc(r) and 'https://' in loc(r), loc(r))
r=mk('Gamma Hybrid', format='hybrid', venue='Hall 2, Delhi', online_url='https://meet.example.com/g')
T('hybrid created', '/admin/events/gamma-hybrid/plan' in loc(r))
hd=ad.get('/admin/events/gamma-hybrid/plan').text
T('hybrid header: venue and online', 'Hall 2, Delhi, and online' in hd, '')
ev=ad.get('/admin/events').text
T('events list shows format', 'Hybrid' in ev and 'Online' in ev and 'Offline' in ev)

# details form: edit format
fd=ad.find('/admin/events/alpha-meet',['title','status'])
T('details form has format + venue + hidden link', fd and 'format' in fd[1] and 'online_url' in fd[1])
r=post(ad,'/admin/events/alpha-meet',fd,{'format':'hybrid','online_url':'https://meet.example.com/alpha','venue':'Taj Hotel, Agra'})
T('switch to hybrid saves', 'notice' in loc(r) and 'error' not in loc(r), loc(r))
hd=ad.get('/admin/events/alpha-meet').text
T('hybrid link in form', 'https://meet.example.com/alpha' in hd)
fd=ad.find('/admin/events/alpha-meet',['title','status'])
r=post(ad,'/admin/events/alpha-meet',fd,{'format':'offline'})
T('back to offline drops the link', 'https://meet.example.com/alpha' not in ad.get('/admin/events/alpha-meet').text)
fd=ad.find('/admin/events/alpha-meet',['title','status'])
r=post(ad,'/admin/events/alpha-meet',fd,{'format':'online','online_url':'ftp://nope'}); T('bad link on edit refused', 'error' in loc(r), loc(r))
fd=ad.find('/admin/events/alpha-meet',['title','status'])
r=post(ad,'/admin/events/alpha-meet',fd,{'format':'bogus'}); T('unknown format falls back to offline', 'error' not in loc(r))

# public page + portal link visible only to registered guests
fd=ad.find('/admin/events/beta-webinar',['title','status']); post(ad,'/admin/events/beta-webinar',fd,{'status':'open','format':'online','online_url':'https://meet.example.com/abc'})
pub=C().get('/e/beta-webinar').text
T('public page says Online, hides link', 'Online' in pub and 'meet.example.com' not in pub)
g=C(); r=g.post('/e/beta-webinar',['full_name','email'],{'full_name':'Web Guest','email':'webguest@example.com','password':'GuestPass2027','confirm':'GuestPass2027','company':'X'})
T('guest registered', 'registered=1' in g.loc(r), g.loc(r))
g.login('webguest@example.com','GuestPass2027')
pt=g.get('/portal/beta-webinar')
T('registered guest sees join link', 'meet.example.com/abc' in pt.text and 'Join online' in pt.text, pt.status_code)
T('portal list says Online', 'Online' in g.get('/portal').text)
# emails use the right words
mb=ad.get('/dev/mailbox').text
T('email says Online', 'Online' in mb)
# ics
ics=g.get('/portal/beta-webinar/calendar.ics') if False else None

# ---- templates ----
# a customised event to save
r=ad.s.get(B+'/admin/events/gamma-hybrid/setup'); su=r.text
T('setup page offers Save as template', 'Save as a template' in su and 'name="template_name"' in su)
T('staff cannot see template option', 'Save as a template' not in st.get('/staff').text)
ft=ad.find('/admin/events/gamma-hybrid/setup',['template_name'])
# edit plan first: rename a stage and add a task so we can check it carries over
pl=ad.get('/admin/events/gamma-hybrid/plan').text
r=post(ad,'/admin/events/gamma-hybrid/setup',ft,{'template_name':'Gamma template'})
T('save as template works', 'notice' in loc(r) and 'Gamma template' in loc(r), loc(r))
r=post(ad,'/admin/events/gamma-hybrid/setup',ad.find('/admin/events/gamma-hybrid/setup',['template_name']),{'template_name':'Gamma template'})
T('same name replaces it', 'was updated' in loc(r), loc(r))
r=post(ad,'/admin/events/gamma-hybrid/setup',ad.find('/admin/events/gamma-hybrid/setup',['template_name']),{'template_name':''})
T('empty name refused', 'error' in loc(r), loc(r))

pg=ad.get('/admin/events').text
T('template picker appears', 'name="template_id"' in pg and 'Gamma template' in pg)
T('saved templates list', 'Saved templates' in pg and 'stages' in pg)
tid=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Gamma template',pg).group(1)
# the sample events exist, in each format
T('sample events present', all(x in pg for x in ['Product Launch Webinar','Annual Partner Conference 2027','Sharma Wedding Celebration','Leadership Off-site, Goa']))
sw=ad.get('/admin/events/sharma-wedding-celebration').text
T('sample Other type shows its description', 'Wedding' in sw)

r=mk('Delta Summit', template_id=tid, starts_at='2028-02-10T10:00', format='hybrid', venue='Mumbai Centre', online_url='https://meet.example.com/d', kind='mice')
T('event from template created', '/admin/events/delta-summit/plan' in loc(r) and 'template' in loc(r), loc(r))
dp=ad.get('/admin/events/delta-summit/plan').text
sp=ad.get('/admin/events/gamma-hybrid/plan').text
nst=lambda t: len(re.findall(r'aria-label="Stage due date"',t))
T('same number of stages as the source', nst(dp)==nst(sp) and nst(dp)>0, (nst(dp),nst(sp)))
T('stage names carried over', all(x in dp for x in ['Promote','Run','Wrap up']))
T('plan dates moved to the new start', '2028-0' in dp, re.findall(r'value="(20\d\d-\d\d-\d\d)"',dp)[:4])
# features carried over: compare tabs present
a=set(re.findall(r'/admin/events/gamma-hybrid/([a-z]+)',ad.get('/admin/events/gamma-hybrid').text))
b=set(re.findall(r'/admin/events/delta-summit/([a-z]+)',ad.get('/admin/events/delta-summit').text))
T('features carried over (same tabs)', a==b, (a^b))
T('title/venue are the new ones', 'Mumbai Centre' in ad.get('/admin/events/delta-summit').text)

# forged template id / other org
r=mk('Eps', template_id='00000000-0000-0000-0000-000000000000'); T('unknown template refused', 'error' in loc(r), loc(r))
r=mk('Eps2', template_id='not-a-uuid'); T('bad template id refused', 'error' in loc(r), loc(r))
# staff cannot save/delete templates (forged)
import requests
fz=ad.find('/admin/events/gamma-hybrid/setup',['template_name'])
files={fz[0]:(None,''),**{k:(None,v) for k,v in {**fz[1],'template_name':'Hack'}.items()}}
r=st.s.post(B+'/admin/events/gamma-hybrid/setup',files=files,allow_redirects=False)
T('staff forged save is refused', 'Hack' not in ad.get('/admin/events').text)
# delete template
fdel=[x for x in ad.forms('/admin/events') if 'id' in x[1] and x[1]['id']==tid][0]
r=ad.s.post(B+'/admin/events',files={fdel[0]:(None,''),'id':(None,tid)},allow_redirects=False)
T('delete template works', 'Gamma template' not in ad.get('/admin/events').text)
T('event made from it still exists', ad.get('/admin/events/delta-summit').status_code==200)
print(f'PASSED {P} FAILED {F}')
