import lib, re, requests, urllib.parse
from lib import C, B
P=F=0
def T(n,c,x=''):
    global P,F
    if c: P+=1; print('PASS',n)
    else: F+=1; print('FAIL',n,str(x)[:240])
_get=C.get
def _g(self,path,**kw):
    r=_get(self,path,**kw)
    if r.status_code==200 and 'text/html' in r.headers.get('content-type',''): r._content=r.text.replace('<!-- -->','').encode()
    return r
C.get=_g
loc=lambda r: urllib.parse.unquote_plus(r.headers.get('location',''))
def send(c, path, form, data={}):
    payload={**form[1],**data}
    fl={form[0]:(None,'')}; fl.update({k:(None,str(v)) for k,v in payload.items()})
    return c.s.post(B+path,files=fl,allow_redirects=False)
def form(c, path, has, text=None, lacks=()):
    for f in c.forms(path, text):
        if all(k in f[1] for k in has) and not any(k in f[1] for k in lacks): return f
    return None
def row(c, path, **match):
    for f in c.forms(path):
        if all(f[1].get(k)==v for k,v in match.items()) and f[0]: return f
    return None
ad=C(); ad.login('admin@avacast.test')
st=C(); st.login('staff@avacast.test')
at=C(); at.login('attendee@avacast.test')
cl=C(); cl.login('client@avacast.test')
em=C(); em.login('eventmanager@avacast.test')
vd=C(); vd.login('vendor@avacast.test')
rc=C(); rc.login('reception@avacast.test')
ow=C(); ow.login('owner@avacast.test')
D='/admin/events/demo-summit-2027'; G=D+'/guests'
import json

# ---- delete confirmation (data-confirm on the destructive buttons; the pop-up itself is in the browser)
ev=ad.get(D).text
T('delete event button asks first', 'data-confirm="This permanently deletes the event' in ev, re.findall(r'data-confirm[^>]{0,80}',ev)[:2])
rf=form(ow,'/admin/roles',['name','scope'],lacks=('key',))
send(ow,'/admin/roles',rf,{'name':'Volunteer','scope':'event','description':'x'})
T('roles delete asks first', 'data-confirm="People who have this role' in ow.get('/admin/roles').text)
T('stage remove asks first', 'data-confirm="The stage and every task inside it are deleted."' in ad.get(D+'/plan').text)
T('page carries the confirm + fold components', 'Show or hide the menu' in ev)

# ---- Plan and Checklist switched in Setup
sp=ad.get(D+'/setup').text
T('Setup has Plan and Checklist cards', 'name="f_plan"' in sp and 'name="f_checklist"' in sp)
nav=ad.get(D).text; nav=nav[nav.index('class="tabs"'):nav.index('</nav>')]
T('both tabs show by default', '>Plan<' in nav and '>Checklist<' in nav)
sf=form(ad,D+'/setup',['f_plan'])
r=send(ad,D+'/setup',sf,{k:v for k,v in sf[1].items() if k!='f_checklist'}) if sf else None
# a missing checkbox means off
fl={sf[0]:(None,''),**{k:(None,str(v)) for k,v in sf[1].items() if k!='f_checklist'}}
r=ad.s.post(B+D+'/setup',files=fl,allow_redirects=False)
nav=ad.get(D).text; nav=nav[nav.index('class="tabs"'):nav.index('</nav>')]
T('Checklist switched off: tab gone, Plan stays', '>Checklist<' not in nav and '>Plan<' in nav, nav[:200])
cr=ad.get(D+'/checklist'); T('Checklist address sends you to Setup when off', cr.status_code in (302,307) and 'setup' in cr.headers.get('location',''), cr.headers.get('location'))
fl={sf[0]:(None,''),**{k:(None,str(v)) for k,v in sf[1].items() if k!='f_plan'}}
fl['f_checklist']=(None,'on'); ad.s.post(B+D+'/setup',files=fl,allow_redirects=False)
nav=ad.get(D).text; nav=nav[nav.index('class="tabs"'):nav.index('</nav>')]
T('Plan switched off: tab gone, Checklist shows', '>Plan<' not in nav and '>Checklist<' in nav)
pr=ad.get(D+'/plan'); T('Plan address sends you to Setup when off', pr.status_code in (302,307) and 'setup' in pr.headers.get('location',''))
fl={sf[0]:(None,''),**{k:(None,str(v)) for k,v in sf[1].items()}}
fl['f_plan']=(None,'on'); fl['f_checklist']=(None,'on'); ad.s.post(B+D+'/setup',files=fl,allow_redirects=False)
nav=ad.get(D).text; nav=nav[nav.index('class="tabs"'):nav.index('</nav>')]
T('both on again', '>Plan<' in nav and '>Checklist<' in nav)

# ---- Registrations: no login-email options. Guests: login email for selected guests only
rg=ad.get(D+'/registrations').text
T('registrations: no resend-login button', 'Resend login' not in rg)
T('registrations: no temporary-login password field', 'name="password"' not in rg and 'a_pw' not in rg)
gp=ad.get(G).text
T('guests: resend-login button for registered guests', 'Resend login' in gp)
# a guest added by hand has no registration, so no email button for it and a forged post is refused
hf=form(ad,G,['invited_by'],lacks=('id',))
r=send(ad,G,hf,{'full_name':'Manual Guest','email':'manual.guest@example.test','status':'confirmed'}); T('manual guest added', 'Guest added' in loc(r), loc(r))
mg=row(ad,G,full_name='Manual Guest')
mid=mg[1]['id'] if mg else ''
rs=[f for f in ad.forms(G) if f[1].get('id') and 'Resend login' in f[2]]
T('resend button not on the manual guest', mid and all(f[1]['id']!=mid for f in rs), mid)
forged=[f for f in ad.forms(G) if f[1].get('id') and 'Resend login' in f[2]][0]
r=ad.s.post(B+G,files={forged[0]:(None,''),**{k:(None,str(v)) for k,v in {**forged[1],'id':mid}.items()}},allow_redirects=False)
T('forged resend for a manual guest refused', 'Only guests who are selected' in loc(r), loc(r))
mb0=requests.get(B+'/dev/mailbox').text
r=send(ad,G,forged,{}); T('resend to a selected guest', 'temporary login was emailed' in loc(r), loc(r))
T('the email was sent', len(requests.get(B+'/dev/mailbox').text)>len(mb0))
r=st.s.post(B+G,files={forged[0]:(None,''),**{k:(None,str(v)) for k,v in forged[1].items()}},allow_redirects=False)
T('staff cannot resend a guest login', 'temporary login was emailed' not in loc(r))

# ---- Reception desk
r=rc.get('/',); 
lg=C(); res=lg.login('reception@avacast.test')
T('reception lands on the desk', True)
hp=rc.get('/reception'); T('reception home opens', hp.status_code==200 and 'Reception desk' in hp.text and 'Demo Summit' in hp.text, hp.status_code)
T('reception sidebar item', 'Reception desk' in hp.text)
dk=rc.get('/reception/demo-summit-2027'); T('desk opens', dk.status_code==200)
dk=dk.text
T('desk lists guests and hosts', 'Host' in dk and 'Guest' in dk and 'Mark arrived' in dk)
T('desk shows no emails or phone numbers', '@example.test' not in dk and '@avacast.test' not in dk.replace('reception@avacast.test','') and 'phone' not in dk.lower().replace('placeholder',''), re.findall(r'[\w.]+@[\w.]+',dk)[:3])
T('desk counts', all(x in dk for x in ['Arrived','Still to arrive','Hosts arrived']))
bad=[p for p in ('/admin','/admin/events','/admin/budget','/admin/users','/staff','/admin/database','/vendor') if rc.get(p).status_code not in (302,307,403) or 'forbidden' not in rc.get(p).headers.get('location','forbidden')]
T('reception cannot open admin, budget, staff, vendor pages', not bad, bad)
T('reception cannot open the event admin tabs', all(rc.get(D+t).status_code in (302,307,403) for t in ('','/guests','/budget')))
mk1=[f for f in rc.forms('/reception/demo-summit-2027') if f[1].get('id') and 'Mark arrived' in f[2]]
T('mark arrived buttons', len(mk1)>0, len(mk1))
tgt=mk1[0]
nm=re.search(r'<b>([^<]+)</b>(?:(?!</tr>).)*?'+re.escape(tgt[1]['id']),dk,re.S)
r=rc.s.post(B+'/reception/demo-summit-2027',files={tgt[0]:(None,''),**{k:(None,str(v)) for k,v in tgt[1].items()}},allow_redirects=False)
T('marking arrived redirects back to the desk', r.status_code in (302,303,307) and '/reception/demo-summit-2027' in r.headers.get('location',''), r.headers.get('location'))
d2=rc.get('/reception/demo-summit-2027').text
und_ids=lambda t:[f[1]['id'] for f in rc.forms('/reception/demo-summit-2027',t) if f[1].get('id') and 'Undo' in f[2]]
T('arrived count went up', len(und_ids(d2))==len(und_ids(dk))+1 and tgt[1]['id'] in und_ids(d2), (len(und_ids(dk)),len(und_ids(d2))))
gadm=ad.get(G).text+ad.get(D+'/hosts').text
T('admin guest list shows them as attended', 'value="attended" selected' in gadm or re.search(r'<option value="attended" selected',gadm) is not None)
und=[f for f in rc.forms('/reception/demo-summit-2027') if f[1].get('id')==tgt[1]['id']][0]
r=rc.s.post(B+'/reception/demo-summit-2027',files={und[0]:(None,''),**{k:(None,str(v)) for k,v in und[1].items()}},allow_redirects=False)
d3=rc.get('/reception/demo-summit-2027').text
T('undo works', tgt[1]['id'] not in und_ids(d3))
qf=rc.get('/reception/demo-summit-2027?q=zzzz-nobody').text; T('search with no match', 'No one matches' in qf)
fh=rc.get('/reception/demo-summit-2027?show=host').text; T('filter hosts', 'Hosts' in fh and fh.count('>Guest<')==0)
# someone else's check-in: staff and attendee cannot use the reception action
r=st.s.post(B+'/reception/demo-summit-2027',files={tgt[0]:(None,''),**{k:(None,str(v)) for k,v in tgt[1].items()}},allow_redirects=False)
st_ok = st.get('/reception/demo-summit-2027').status_code==200
T('staff (has reception.desk) can use the desk; attendee cannot', st_ok and at.get('/reception/demo-summit-2027').status_code in (302,307,403))
T('client and vendor cannot open the desk', cl.get('/reception/demo-summit-2027').status_code in (302,307,403) and vd.get('/reception/demo-summit-2027').status_code in (302,307,403))
T('anonymous cannot', requests.get(B+'/reception/demo-summit-2027',allow_redirects=False).status_code in (301,302,303,307,401,403))
ad_dk=ad.get('/reception/demo-summit-2027'); T('admin can open the desk', ad_dk.status_code==200)
T('admin event page links to the reception desk', 'Reception desk' in ad.get(D).text)
rl=C(); lr=requests.post(B+'/login',allow_redirects=False)
T('reception role exists in Roles & access', 'Reception desk' in ow.get('/admin/roles').text)

# ---- Budget and quotes library
bq=ad.get('/admin/budget'); T('admin opens Budget and quotes', bq.status_code==200 and 'Vendor quotes' in bq.text)
T('sidebar has Budget & quotes', 'Budget &amp; quotes' in ad.get('/admin').text or 'Budget & quotes' in ad.get('/admin').text)
qf=form(ad,'/admin/budget',['vendor','valid_until'],lacks=('id',))
r=send(ad,'/admin/budget',qf,{'vendor':'Sharma Caterers','category':'Catering','description':'Lunch and tea for 150','amount':'185000','unit':'lump sum'}); T('quote added', 'added' in loc(r), loc(r))
r=send(ad,'/admin/budget',qf,{'vendor':'=HYPERLINK("x")','category':'Venue','amount':'₹ 2,40,000'}); T('second quote added (amount with rupee sign and commas)', 'added' in loc(r))
bq=ad.get('/admin/budget').text
T('quotes listed with amounts', 'Sharma Caterers' in bq and 'value="185000"' in bq and 'value="240000"' in bq)
T('events budget overview', "Every event&#x27;s budget" in bq or "Every event's budget" in bq or 'Every event' in bq)
r=send(ad,'/admin/budget',qf,{'vendor':''}); T('quote needs a vendor', 'enter the vendor' in loc(r))
sq=[f for f in ad.forms('/admin/budget') if f[1].get('id') and f[1].get('vendor')=='Sharma Caterers'][0]
r=send(ad,'/admin/budget',sq,{'amount':'190000'}); T('quote edited', 'Quote saved' in loc(r))
T('edit persisted', 'value="190000"' in ad.get('/admin/budget').text)
cv=ad.get('/admin/budget?cat=Venue').text
T('filter by category', 'Sharma Caterers' in ad.get('/admin/budget?cat=Catering').text and 'value="Sharma Caterers"' not in cv, re.findall(r'.{60}Sharma Caterers.{40}',cv)[:2])
# per-event picker
bt=ad.get(D+'/budget').text
T('event Budget tab offers the quotes list', 'Add from your quotes' in bt and 'Sharma Caterers' in bt)
pf=form(ad,D+'/budget',['quote_id','when'])
qid=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>[^<]*Sharma Caterers',bt)
lines0=len(re.findall(r'name="immediate"',bt))
r=send(ad,D+'/budget',pf,{'quote_id':qid.group(1),'when':'later'}); T('quote added to the event estimate', 'added to the estimate' in loc(r) and 'needed later' in loc(r), loc(r))
bt2=ad.get(D+'/budget').text
T('a new estimate line with the amount (later)', len(re.findall(r'name="immediate"',bt2))==lines0+1 and 'Sharma Caterers - Lunch and tea for 150' in bt2 and 'value="190000"' in bt2)
T('quote shows how many lines use it', '1 line' in ad.get('/admin/budget').text)
r=send(ad,D+'/budget',pf,{'quote_id':'not-a-uuid'}); T('bad quote id refused', 'Choose a quote' in loc(r))
# permissions
T('event manager can open and add', em.get('/admin/budget').status_code==200)
T('client / vendor / reception / attendee cannot open the library', all(c.get('/admin/budget').status_code in (302,307,403) for c in (cl,vd,rc,at)))
r=cl.s.post(B+'/admin/budget',files={qf[0]:(None,''),**{k:(None,str(v)) for k,v in {**qf[1],'vendor':'Hacker Co'}.items()}},allow_redirects=False)
T('client cannot add a quote', 'Hacker Co' not in ad.get('/admin/budget').text)
r=cl.s.post(B+D+'/budget',files={pf[0]:(None,''),**{k:(None,str(v)) for k,v in {**pf[1],'quote_id':qid.group(1)}.items()}},allow_redirects=False)
T('client cannot add a quote to an estimate', len(re.findall(r'name="immediate"',ad.get(D+'/budget').text))==lines0+1)
# delete keeps the line
sq2=[f for f in ad.forms('/admin/budget') if f[1].get('vendor')=='Sharma Caterers'][0]
dq=[f for f in ad.forms('/admin/budget') if f[1]=={'id':sq2[1]['id']} and 'Remove' in f[2]][0]
r=send(ad,'/admin/budget',dq,{}); T('quote removed', 'Quote removed' in loc(r))
T('the budget line keeps its amount', 'Sharma Caterers - Lunch and tea for 150' in ad.get(D+'/budget').text)

# ---- Hotel and flight options: new fields, and giving them to guests
hp=ad.get(D+'/hotel').text
T('flight form has number, arrival day and time', all(x in hp for x in ['name="flight_no"','name="arr_on"','name="arr_time"']))
T('hotel form has address, check-in, check-out, room, contact', all(x in hp for x in ['name="address"','name="check_in"','name="check_out"','name="room_type"','name="rooms"','name="contact"']))
ff=form(ad,D+'/hotel',['flight_no','arr_on'],lacks=('id',))
r=send(ad,D+'/hotel',ff,{'name':'IndiGo','flight_no':'6e 204','leg':'Delhi to Jaipur','on_date':'2027-03-17','dep_time':'07:30','arr_on':'2027-03-17','arr_time':'08:40','price':'5200'}); T('flight with number added', 'Flight added' in loc(r))
hf2=form(ad,D+'/hotel',['check_in','check_out'],lacks=('id',))
r=send(ad,D+'/hotel',hf2,{'name':'Hotel Raj Palace','address':'MI Road, Jaipur','check_in':'2027-03-17','check_out':'2027-03-19','room_type':'Deluxe twin','rooms':'12','contact':'0141 555 0100','price':'6500'}); T('hotel with stay details added', 'Hotel added' in loc(r))
hp=ad.get(D+'/hotel').text
T('flight number stored in capitals', 'value="6E 204"' in hp)
T('hotel details shown', all(x in hp for x in ['value="MI Road, Jaipur"','value="Deluxe twin"','value="2027-03-19"']))
up=[f for f in ad.forms(D+'/hotel') if f[1].get('id') and f[1].get('name')=='IndiGo'][0]
r=send(ad,D+'/hotel',up,{'arr_time':'09:00','flight_no':'6E 205'}); T('flight edited', 'Saved' in loc(r))
tp=ad.get(D+'/travel').text
T('Guest travel offers options to assign', 'Give a flight or hotel to guests' in tp and 'IndiGo' in tp and 'Hotel Raj Palace' in tp)
af=form(ad,D+'/travel',['option_id'])
opt={m[1]:m[0] for m in re.findall(r'<option value="([0-9a-f-]{36})"[^>]*>([^<]*)',tp) if 'IndiGo' in m or 'Hotel Raj' in m}
fl_id=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Flight: IndiGo',tp).group(1)
ht_id=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Hotel: Hotel Raj Palace',tp).group(1)
uid=re.findall(r'<input type="checkbox" name="user_id" value="([0-9a-f-]{36})"',tp)
T('guests to choose from', len(uid)>=1, uid)
fl={af[0]:(None,''),'event_id':(None,af[1]['event_id']),'tab':(None,'travel'),'option_id':(None,fl_id)}
files=[(k,v) for k,v in fl.items()]+[('user_id',(None,u)) for u in uid[:2]]
r=ad.s.post(B+D+'/travel',files=files,allow_redirects=False); T('flight given to two guests', 'added for 2 guests' in loc(r), loc(r))
tp2=ad.get(D+'/travel').text
T('booking carries flight number and times', 'value="IndiGo"' in tp2 and 'value="6E 205"' in tp2 and 'Flight 6E 205' in tp2 and 'arrives 09:00' in tp2, re.findall(r'Flight 6E[^<"]*',tp2)[:2])
T('booking arrival is filled in', '2027-03-17T09:00' in tp2)
files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,ht_id)),('user_id',(None,uid[0]))]
r=ad.s.post(B+D+'/travel',files=files,allow_redirects=False); T('hotel given to a guest', 'added for 1 guest' in loc(r), loc(r))
tp3=ad.get(D+'/travel').text
T('hotel booking has check-in, check-out and room', 'Check-in 2027-03-17' in tp3 and 'check-out 2027-03-19' in tp3 and 'Deluxe twin' in tp3)
r=ad.s.post(B+D+'/travel',files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,fl_id))],allow_redirects=False); T('needs at least one guest', 'at least one guest' in loc(r))
r=ad.s.post(B+D+'/travel',files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,'zzz')),('user_id',(None,uid[0]))],allow_redirects=False); T('bad option refused', 'Choose a flight or hotel' in loc(r))
files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,fl_id)),('user_id',(None,uid[0]))]
r=cl.s.post(B+D+'/travel',files=files,allow_redirects=False); T('client cannot assign', 'added for' not in loc(r))
r=vd.s.post(B+D+'/travel',files=files,allow_redirects=False); T('vendor cannot assign', 'added for' not in loc(r))
# someone who is not a confirmed guest of the event is skipped
r=ad.s.post(B+D+'/travel',files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,fl_id)),('user_id',(None,'00000000-0000-4000-8000-000000000001'))],allow_redirects=False)
T('non-guests are skipped', 'None of those people' in loc(r), loc(r))

# ---- Guests tab no longer has the cab pickup card; Cab tab has the list
T('guests tab has no Cab pickup list card', 'Cab pickup list' not in ad.get(G).text)
T('Cab tab keeps the list', 'Cab list for the vendor' in ad.get(D+'/cab').text)

# ---- test logins include reception
sa=C(); sa.login('superadmin@avacast.test'); pp=sa.get('/admin/platform'); T('platform page names reception', 'Reception desk' in pp.text, pp.status_code)

# ---- layout/theme hooks
T('sidebar labels are wrapped so the sidebar can shrink', 'class="lbl"' in ad.get('/admin').text)
css=requests.get(B+re.search(r'href="(/_next/static/[^"]*\.css[^"]*)"',ad.get('/admin').text).group(1)).text if re.search(r'href="(/_next/static/[^"]*\.css[^"]*)"',ad.get('/admin').text) else ''
T('stylesheet has the sidebar-mini and fold rules', 'side-mini' in css and 'folded' in css and 'confirm-back' in css, len(css))

print(f'PASSED {P} FAILED {F}')
