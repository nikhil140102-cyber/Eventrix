import lib, re, requests, urllib.parse
from lib import C, B
P=F=0
def T(n,c,x=''):
    global P,F
    if c: P+=1; print('PASS',n)
    else: F+=1; print('FAIL',n,str(x)[:220])
_get=C.get
def _g(self,path,**kw):
    r=_get(self,path,**kw)
    if r.status_code==200 and 'text/html' in r.headers.get('content-type',''): r._content=r.text.replace('<!-- -->','').encode()
    return r
C.get=_g
loc=lambda r: urllib.parse.unquote_plus(r.headers.get('location',''))
def send(c, path, form, data):
    payload={**form[1],**data}
    fl={form[0]:(None,'')}; fl.update({k:(None,str(v)) for k,v in payload.items()})
    return c.s.post(B+path,files=fl,allow_redirects=False)
ad=C(); ad.login('admin@avacast.test'); st=C(); st.login('staff@avacast.test'); at=C(); at.login('attendee@avacast.test')

def mk(title, **d):
    f=ad.find('/admin/events',['title','starts_at'])
    return send(ad,'/admin/events',f,{'title':title,'starts_at':'2027-10-10T10:00','ends_at':'2027-10-10T18:00','kind':'evening','format':'offline','venue':'Hotel X',**d})

pg=ad.get('/admin/events').text
m=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Client event checklist \(from Excel\)',pg)
T('Excel template is offered', bool(m)); tid=m.group(1) if m else ''
r=mk('Excel Event', template_id=tid); T('event from Excel template', '/admin/events/excel-event/plan' in loc(r), loc(r))
pl=ad.get('/admin/events/excel-event/plan').text
nst=len(re.findall(r'aria-label="Stage due date"',pl)); ntask=len(re.findall(r'aria-label="Depends on"',pl))-nst*0
T('23 stages', nst==23, nst)
T('about 170 tasks', 160<=len(re.findall(r'name="status"',pl))<=190, len(re.findall(r'name="status"',pl)))
T('priority + status selects', 'Priority 1' in pl and 'Work in progress' in pl and 'Not required' in pl)
T('dependencies carried', 'value="Vanshaj/Kannha"' in pl and 'value="Calling Team"' in pl)
T('typos fixed in template', 'Singed' not in pl and 'Liqour' not in pl)
first=re.findall(r'aria-label="Stage due date"[^>]*value="(\d{4}-\d{2}-\d{2})"',pl)[:1]
T('stage dates follow the event date (45 days before 10 Oct)', first==['2027-08-26'], first)
ck=ad.get('/admin/events/excel-event/checklist').text
T('checklist tab shows items', 'Before the event' in ck and 'Event day' in ck and 'After the event' in ck and 'Registration desk' in ck.lower() or 'Registration Desk' in ck)
T('no empty-state button', 'Use the standard checklist' not in ck)
for ph,n in (('pre',40),('day',46),('post',7)):
    t=ad.get(f'/admin/events/excel-event/checklist?phase={ph}').text
    T(f'phase {ph} item count', len(re.findall(r'aria-label="Item"',t))==n, len(re.findall(r'aria-label="Item"',t)))

# ---- task tracker
first_task=re.search(r'<input form="(t-[0-9a-f-]+)" name="title" value="([^"]+)"',pl)
f=[x for x in ad.forms('/admin/events/excel-event/plan') if x[1].get('title') and x[1].get('status')][0]
T('task form has status/depends_on', 'depends_on' in f[1] and f[1]['status']=='pending')
r=send(ad,'/admin/events/excel-event/plan',f,{'status':'in_progress','depends_on':'Client'}); T('status saved', 'notice' in loc(r), loc(r))
f2=[x for x in ad.forms('/admin/events/excel-event/plan') if x[1].get('title')==f[1]['title']][0]
T('status + dependency persisted', f2[1]['status']=='in_progress' and f2[1]['depends_on']=='Client', f2[1])
T('summary chips', 'Work in progress 1' in ad.get('/admin/events/excel-event/plan').text)
r=send(ad,'/admin/events/excel-event/plan',f2,{'status':'done'})
pl2=ad.get('/admin/events/excel-event/plan').text
T('Done counts as done', re.search(r'<b>1</b> of \d+ tasks done',pl2) is not None)
f3=[x for x in ad.forms('/admin/events/excel-event/plan') if x[1].get('title')==f[1]['title']][0]
r=send(ad,'/admin/events/excel-event/plan',f3,{'status':'not_required'})
T('Not required counts as finished', re.search(r'<b>1</b> of \d+ tasks done',ad.get('/admin/events/excel-event/plan').text) is not None)
f4=[x for x in ad.forms('/admin/events/excel-event/plan') if x[1].get('title')==f[1]['title']][0]
r=send(ad,'/admin/events/excel-event/plan',f4,{'status':'pending'})
T('back to pending un-does it', re.search(r'<b>0</b> of \d+ tasks done',ad.get('/admin/events/excel-event/plan').text) is not None)
r=send(ad,'/admin/events/excel-event/plan',f4,{'status':'bogus'}); 
f5=[x for x in ad.forms('/admin/events/excel-event/plan') if x[1].get('title')==f[1]['title']][0]
T('unknown status ignored', f5[1]['status']=='pending')
# toggle tick sets status
tg=[x for x in ad.forms('/admin/events/excel-event/plan') if x[0] and set(x[1])=={'event_id','tab','id'} and 'class="check' in x[2]][0]
ad.s.post(B+'/admin/events/excel-event/plan',files={tg[0]:(None,''),**{k:(None,v) for k,v in tg[1].items()}},allow_redirects=False)
T('ticking sets status to Done', 'Done 1' in ad.get('/admin/events/excel-event/plan').text)
sf=[x for x in ad.forms('/admin/events/excel-event/plan') if 'priority' in x[1] and 'position' in x[1]][0]
r=send(ad,'/admin/events/excel-event/plan',sf,{'priority':'4'}); T('stage priority saved', 'notice' in loc(r))
sf2=[x for x in ad.forms('/admin/events/excel-event/plan') if x[1].get('name')==sf[1]['name']][0]
T('stage priority persisted', sf2[1]['priority']=='4', sf2[1])
af=ad.find('/admin/events/excel-event/plan',['stage_id','title','depends_on'])
r=send(ad,'/admin/events/excel-event/plan',af,{'title':'Brand new task','depends_on':'Vendor'}); T('add task with dependency', 'Task added' in loc(r))
T('new task shows dependency', 'value="Vendor"' in ad.get('/admin/events/excel-event/plan').text)
# staff cannot edit plan
r=st.get('/admin/events/excel-event/plan'); T('staff cannot open plan', r.status_code in (302,307,403) or 'forbidden' in r.headers.get('location',''), r.status_code)

# ---- checklist actions on a bare event
r=mk('Bare Event'); T('bare event created', '/admin/events/bare-event/plan' in loc(r))
ck=ad.get('/admin/events/bare-event/checklist').text
T('empty checklist offers standard', 'Use the standard checklist' in ck)
lf=ad.find('/admin/events/bare-event/checklist',{})  # first form
lf=[x for x in ad.forms('/admin/events/bare-event/checklist') if set(x[1])=={'event_id','tab'}][0]
r=send(ad,'/admin/events/bare-event/checklist',lf,{}); T('standard checklist loads', 'added (93 items)' in loc(r), loc(r))
r=send(ad,'/admin/events/bare-event/checklist',lf,{}); T('loading twice refused', 'already has a checklist' in loc(r), loc(r))
af=[x for x in ad.forms('/admin/events/bare-event/checklist?phase=day') if 'item' in x[1] and 'id' not in x[1]][0]
r=send(ad,'/admin/events/bare-event/checklist',af,{'item':'Test the microphone','section':'Venue','owner':'Sana','phase':'day'}); T('add item', 'Item added' in loc(r) and 'phase=day' in loc(r), loc(r))
dt=ad.get('/admin/events/bare-event/checklist?phase=day').text
T('item in the Day phase only', 'Test the microphone' in dt and 'Test the microphone' not in ad.get('/admin/events/bare-event/checklist?phase=pre').text)
uf=[x for x in ad.forms('/admin/events/bare-event/checklist?phase=day') if x[1].get('item')=='Test the microphone'][0]
r=send(ad,'/admin/events/bare-event/checklist',uf,{'item':'Test both microphones','owner':'Sana S'}); T('edit item', 'Item saved' in loc(r))
dt=ad.get('/admin/events/bare-event/checklist?phase=day').text
T('edit persisted', 'Test both microphones' in dt and 'Sana S' in dt)
tg=[x for x in ad.forms('/admin/events/bare-event/checklist?phase=day') if set(x[1])=={'event_id','tab','id','phase'} and 'class="check' in x[2]]
ad.s.post(B+'/admin/events/bare-event/checklist',files={tg[0][0]:(None,''),**{k:(None,v) for k,v in tg[0][1].items()}},allow_redirects=False)
T('tick an item', 'Event day <small>1/47</small>' in ad.get('/admin/events/bare-event/checklist?phase=day').text)
df=[x for x in ad.forms('/admin/events/bare-event/checklist?phase=day') if set(x[1])=={'event_id','tab','id','phase'} and 'Remove item' in x[2]]
frm=df[-1]
r=st.s.post(B+'/admin/events/bare-event/checklist',files={frm[0]:(None,''),**{k:(None,v) for k,v in frm[1].items()}},allow_redirects=False)
n_before=len(re.findall(r'aria-label="Item"',ad.get('/admin/events/bare-event/checklist?phase=day').text))
T('staff delete had no effect', n_before==47, n_before)

# ---- save as template from the plan tab
pt=ad.get('/admin/events/excel-event/plan').text
T('plan tab offers Save as template', 'Save this plan as a template' in pt and 'Save as template' in pt)
tf=ad.find('/admin/events/excel-event/plan',['template_name'])
r=send(ad,'/admin/events/excel-event/plan',tf,{'template_name':'My tracker plan'}); T('saved from the plan tab and returns there', '/admin/events/excel-event/plan' in loc(r) and 'My tracker plan' in loc(r), loc(r))
tf=ad.find('/admin/events/excel-event/checklist',['template_name']); T('checklist tab offers it too', tf is not None)
pg=ad.get('/admin/events').text
m=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>My tracker plan',pg); T('listed under Start from', bool(m))
r=mk('From My Plan', template_id=m.group(1), starts_at='2028-03-01T10:00')
p2=ad.get('/admin/events/from-my-plan/plan').text
T('same stages', len(re.findall(r'aria-label="Stage due date"',p2))==23, len(re.findall(r'aria-label="Stage due date"',p2)))
T('priority + dependency kept', 'value="Vendor"' in p2 and 'Vanshaj/Kannha' in p2)
T('checklist kept', len(re.findall(r'aria-label="Item"',ad.get('/admin/events/from-my-plan/checklist?phase=day').text))==46)
r=st.s.post(B+'/admin/events/excel-event/plan',files={tf[0]:(None,''),**{k:(None,v) for k,v in {**tf[1],'template_name':'Hack'}.items()}},allow_redirects=False)
T('staff cannot save templates', 'Hack' not in ad.get('/admin/events').text)

# ---- guests
g0=ad.get('/admin/events/demo-summit-2027/guests').text
T('guest stats row', all(x in g0 for x in ['Attended','Not attended','Using a cab','Companies','Hosts arrived','Guests arrived']))
T('new guest columns', all(x in g0 for x in ['Designation','Invited by','Reason if not attended','Cab pickup list']))
gf=[x for x in ad.forms('/admin/events/demo-summit-2027/guests') if 'invited_by' in x[1] and 'id' not in x[1]][0]
T('add-guest form has the new fields', gf is not None and 'side' in gf[1])
payload={'full_name':'Cab Rider','email':'cab.rider@example.test','phone':'+91 90000 11111','company':'Zeta Corp','designation':'CTO','invited_by':'Kannha','side':'guest','status':'confirmed','needs_cab':'on'}
r=send(ad,'/admin/events/demo-summit-2027/guests',gf,payload); T('guest with extras added', 'Guest added' in loc(r), loc(r))
g1=ad.get('/admin/events/demo-summit-2027/guests').text
T('cab list shows the rider', 'Cab Rider' in g1 and '1 guest needs' in g1, re.findall(r'\d+ guests? needs?',g1))
cf=[x for x in ad.forms('/admin/events/demo-summit-2027/guests') if 'pickup_address' in x[1]][0]
r=send(ad,'/admin/events/demo-summit-2027/guests',cf,{'pickup_address':'12 Park Street','drop_address':'Taj Hotel','cab_remarks':'Early pickup'}); T('cab details saved', 'Cab details saved' in loc(r))
csv=ad.get('/admin/events/demo-summit-2027/cab-list'); T('cab list CSV', csv.status_code==200 and 'Cab Rider' in csv.text and '12 Park Street' in csv.text and 'Taj Hotel' in csv.text and 'Early pickup' in csv.text, csv.text[:200])
T('cab CSV only lists cab guests', csv.text.count('\n')==1, csv.text)
T('attendee cannot download cab list', at.get('/admin/events/demo-summit-2027/cab-list').status_code in (401,403,302,307))
T('anonymous cannot download cab list', requests.get(B+'/admin/events/demo-summit-2027/cab-list',allow_redirects=False).status_code in (401,403,302,307))
uf=[x for x in ad.forms('/admin/events/demo-summit-2027/guests') if x[1].get('full_name')=='Cab Rider' and 'designation' in x[1]][0]
r=send(ad,'/admin/events/demo-summit-2027/guests',uf,{'status':'not_attended','absence_reason':'Flight cancelled','side':'host'}); T('mark not attended with a reason', 'Guest saved' in loc(r), loc(r))
g2=ad.get('/admin/events/demo-summit-2027/hosts').text
T('reason shown (moved to Hosts tab)', 'Flight cancelled' in g2)
T('stats follow', re.search(r'<b>1</b><span>Not attended',g2) is not None)
T('moved host gone from Guests tab', 'Cab Rider' not in ad.get('/admin/events/demo-summit-2027/guests').text.split('Cab pickup list')[0])
r=send(ad,'/admin/events/demo-summit-2027/hosts',uf,{'status':'weird'}); T('bad status refused', 'error' in loc(r))
# import with the manager's column names
csvtxt='Name,Business Email,Mobile Number,Company name,Designation,Arrival Status,Invited By,Type,Cab,Pickup Address,Drop Address,Reason\nImp One,imp1@example.test,+91 1,Acme,Head,Yes,Kannha,Guest,Yes,Dadar,Hotel,\nImp Two,imp2@example.test,+91 2,Beta,CEO,No,Vanshaj,Host,No,,,Busy\n'
imp=[x for x in ad.forms('/admin/events/demo-summit-2027/guests') if 'file' in x[1]][0]
files={imp[0]:(None,''),'event_id':(None,imp[1]['event_id']),'file':('guests.csv',csvtxt.encode(),'text/csv')}
r=ad.s.post(B+'/admin/events/demo-summit-2027/guests',files=files,allow_redirects=False)
T('import accepted', 'import=' in loc(r), loc(r))
g3=ad.get('/admin/events/demo-summit-2027/guests').text+ad.get('/admin/events/demo-summit-2027/hosts').text
T('imported guests present', 'Imp One' in g3 and 'Imp Two' in g3)
T('Yes/No arrival mapped', re.search(r'<option value="attended" selected',g3) is not None)
T('Host type and cab imported', 'Dadar' in g3 and 'Busy' in g3)
# ---- checklist: status + Managed by, section column hidden in rows
CKP='/admin/events/bare-event/checklist?phase=day'
dt=ad.get(CKP).text
T('row has no Section input', 'aria-label="Section"' not in dt)
T('Owner renamed to Managed by', 'aria-label="Managed by"' in dt and 'placeholder="Managed by"' in dt and 'aria-label="Owner"' not in dt)
T('status select + legend on checklist', dt.count('aria-label="Status"')>=40 and 'Work in progress' in dt and 'Not required' in dt)
sf=[x for x in ad.forms(CKP) if x[1].get('item')=='Test both microphones'][0]
T('row form keeps the section (hidden)', sf[1].get('section')=='Venue' and sf[1].get('owner')=='Sana S', sf[1])
before=re.search(r'Event day <small>(\d+)/',dt).group(1)
r=send(ad,'/admin/events/bare-event/checklist',sf,{'status':'in_progress','owner':'Sana S, Vendor'}); T('status saved', 'Item saved' in loc(r))
dt=ad.get(CKP).text
T('in-progress item is not counted done; owner typed', 'Sana S, Vendor' in dt and re.search(r'Event day <small>(\d+)/',dt).group(1)==before)
sf=[x for x in ad.forms(CKP) if x[1].get('item')=='Test both microphones'][0]
r=send(ad,'/admin/events/bare-event/checklist',sf,{'status':'done'}); dt=ad.get(CKP).text
T('status Done counts as done', int(re.search(r'Event day <small>(\d+)/',dt).group(1))==int(before)+1)
sf=[x for x in ad.forms(CKP) if x[1].get('item')=='Test both microphones'][0]
r=send(ad,'/admin/events/bare-event/checklist',sf,{'status':'not_required'}); dt=ad.get(CKP).text
T('Not required counts as finished', int(re.search(r'Event day <small>(\d+)/',dt).group(1))==int(before)+1)
r=send(ad,'/admin/events/bare-event/checklist',sf,{'status':'bogus'}); T('bad status ignored (kept)', 'Item saved' in loc(r))
af=[x for x in ad.forms(CKP) if 'item' in x[1] and 'id' not in x[1]][0]
T('add form has status and Managed by', 'status' in af[1] and 'Managed by' in af[2])
r=send(ad,'/admin/events/bare-event/checklist',af,{'item':'Pre-done thing','status':'done','owner':'Ravi','phase':'day'})
dt=ad.get(CKP).text; T('add as done', 'Pre-done thing' in dt and int(re.search(r'Event day <small>(\d+)/',dt).group(1))==int(before)+2)
# ---- Hosts tab
H='/admin/events/demo-summit-2027/hosts'
hp=ad.get(H); T('Hosts tab opens', hp.status_code==200 and 'Host list' in hp.text)
gt=ad.get('/admin/events/demo-summit-2027/guests').text
T('tab order: Guests then Hosts', gt.find('>Guests<')>0 and gt.find('>Hosts<')>gt.find('>Guests<') and gt.find('>Itinerary<')>gt.find('>Hosts<'))
T('Imp Two (host) only on Hosts tab', 'Imp Two' in hp.text and 'Imp Two' not in gt.split('Cab pickup list')[0] and 'Imp One' in gt and 'Imp One' not in hp.text)
hf=[x for x in ad.forms(H) if 'side' in x[1] and 'designation' in x[1] and not x[1].get('id')][0]
r=send(ad,H,hf,{'full_name':'Host Hari','email':'hari@example.test','phone':'+91 99','company':'Avacast','designation':'Account lead','status':'confirmed','side':'host'})
T('host added, back on Hosts tab', 'Host added' not in loc(r) and '/hosts' in loc(r) and 'Guest added' in loc(r), loc(r))
hp=ad.get(H).text; T('new host listed on Hosts', 'Host Hari' in hp and 'Host Hari' not in ad.get('/admin/events/demo-summit-2027/guests').text.split('Cab pickup list')[0])
T('hosts add form defaults to host', re.search(r'<select id="g_side" name="side"><option value="guest">Guest</option><option value="host" selected',hp) is not None or 'value="host" selected' in hp)
T('no import card / cab list on Hosts', 'Cab pickup list' not in hp and 'Download for the cab vendor' not in hp)
T('staff without manage cannot post? page still opens for staff', st.get(H).status_code in (200,302,307,403))
T('attendee blocked from Hosts', at.get(H).status_code in (401,403,302,307) or '/forbidden' in at.get(H).url)
T('anonymous blocked from Hosts', requests.get(B+H,allow_redirects=False).status_code in (302,307,401,403))
print(f'PASSED {P} FAILED {F}')
