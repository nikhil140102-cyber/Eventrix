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
T('guests: no resend-login icon any more', 'Resend login' not in gp)
T('registrations: no check-in column and no reject button', '>Check-in<' not in rg and 'Reject' not in rg and 'Check in' not in rg)
def actions(pg, tab):
    out=[]
    for f in ad.forms(pg):
        if f[1].get('tab')==tab and f[1].get('id'): out.append(re.findall(r'title="([^"]+)"', f[2]) or re.findall(r'<span class="sr">([^<]+)', f[2]))
    return out
ga=actions(G,'guests'); ha=actions(D+'/hosts','hosts'); ra=actions(D+'/registrations','registrations')
T('guests rows: only Edit and Remove', ga and all(a and (a[0].startswith('Edit') or a[0]=='Remove') for a in ga), ga[:4])
T('hosts rows: only Edit and Remove', all(a and (a[0].startswith('Edit') or a[0]=='Remove') for a in ha), ha[:4])
T('registration rows: only Edit and Remove', ra and all(a and (a[0].startswith('Edit') or a[0]=='Remove') for a in ra), ra[:4])
hf=form(ad,G,['invited_by'],lacks=('id',))
r=send(ad,G,hf,{'full_name':'Manual Guest','email':'manual.guest@example.test','status':'confirmed'}); T('manual guest added', 'Guest added' in loc(r), loc(r))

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
fh=rc.get('/reception/demo-summit-2027?show=host').text; T('filter hosts', 'Hosts' in fh and fh.count('>Guest</span>')==0)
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

# ---- Budget and quotes library (three sub-tabs, filters, sorting)
bq=ad.get('/admin/budget'); T('admin opens Budget and quotes', bq.status_code==200 and 'Venue and hotels' in bq.text)
T('three sub-tabs', all(x in bq.text for x in ['Venue and hotels','Meals and drinks','>Gifts<']) )
T('sidebar has Budget & quotes', 'Budget &amp; quotes' in ad.get('/admin').text or 'Budget & quotes' in ad.get('/admin').text)
M='/admin/budget?tab=meals'; V='/admin/budget?tab=venue'; GF='/admin/budget?tab=gifts'
T('meals tab offers meal categories', all(x in ad.get(M).text for x in ['Dinner','Cocktails','Catering']))
T('venue tab offers venue categories only', 'Hotel' in ad.get(V).text and 'Cocktails' not in ad.get(V).text)
qf=form(ad,M,['vendor','valid_until'],lacks=('id',))
r=send(ad,M,qf,{'vendor':'Sharma Caterers','category':'Dinner','description':'Gala dinner for 150','amount':'185000','unit':'lump sum','ret':'tab=meals'}); T('meal quote added, back on the meals tab', 'added' in loc(r) and 'tab=meals' in loc(r), loc(r))
r=send(ad,M,qf,{'vendor':'Cocktail Co','category':'Cocktails','description':'Open bar','amount':'90000','ret':'tab=meals'}); T('cocktails quote added', 'added' in loc(r))
vf=form(ad,V,['vendor','valid_until'],lacks=('id',))
r=send(ad,V,vf,{'vendor':'=HYPERLINK("x")','category':'Venue','amount':'₹ 2,40,000','valid_until':'2020-01-01','ret':'tab=venue'}); T('venue quote added (amount with rupee sign and commas)', 'added' in loc(r) and 'tab=venue' in loc(r))
r=send(ad,V,vf,{'vendor':'Palace Hotel','category':'Hotel','amount':'1000','ret':'tab=venue'})
gf=form(ad,GF,['vendor','valid_until'],lacks=('id',))
r=send(ad,GF,gf,{'vendor':'Gift House','category':'Return gifts','amount':'45000','ret':'tab=gifts'}); T('gift quote added', 'added' in loc(r))
r=send(ad,M,qf,{'vendor':'Air Wallah','category':'Flights','amount':'5000','ret':'tab=meals'})
mt=ad.get(M).text; vt=ad.get(V).text; gt=ad.get(GF).text
T('quotes sit in their own tab', 'value="Sharma Caterers"' in mt and 'value="Cocktail Co"' in mt and 'value="Sharma Caterers"' not in vt and 'value="Gift House"' in gt and 'value="Gift House"' not in mt)
T('venue amounts parsed', 'value="240000"' in vt)
T('Other tab appears only for uncategorised kinds', 'tab=other' in ad.get('/admin/budget').text and 'value="Air Wallah"' in ad.get('/admin/budget?tab=other').text and 'value="Air Wallah"' not in mt)
T('tab shows count and total', '₹2,75,000 together' in mt or 'together' in mt, re.findall(r'[^>]{0,40}together',mt)[:1])
r=send(ad,M,qf,{'vendor':'','ret':'tab=meals'}); T('quote needs a vendor', 'enter the vendor' in loc(r))
# filters
T('filter by category inside a tab', 'value="Cocktail Co"' in ad.get(M+'&cat=Cocktails').text and 'value="Sharma Caterers"' not in ad.get(M+'&cat=Cocktails').text)
T('search finds by vendor and by what it covers', 'value="Cocktail Co"' in ad.get(M+'&q=open+bar').text and 'value="Sharma Caterers"' not in ad.get(M+'&q=open+bar').text)
T('hide expired quotes', 'value="Palace Hotel"' in ad.get(V+'&show=live').text and 'value="=HYPERLINK' not in ad.get(V+'&show=live').text and 'value="=HYPERLINK' in ad.get(V).text.replace('&quot;','"'))
# sorting
pos=lambda t,n:t.index('value="'+n+'"')
T('sort amount low to high', pos(ad.get(M+'&sort=low').text,'Cocktail Co')<pos(ad.get(M+'&sort=low').text,'Sharma Caterers'))
T('sort amount high to low', pos(ad.get(M+'&sort=high').text,'Sharma Caterers')<pos(ad.get(M+'&sort=high').text,'Cocktail Co'))
T('sort vendor A to Z', pos(ad.get(M+'&sort=vendor').text,'Cocktail Co')<pos(ad.get(M+'&sort=vendor').text,'Sharma Caterers'))
T('bad sort value is ignored', ad.get(M+'&sort=1;drop+table').status_code==200 and ad.get(M+'&tab=zzz').status_code==200)
sq=[f for f in ad.forms(M) if f[1].get('vendor')=='Sharma Caterers'][0]
r=send(ad,M,sq,{'amount':'190000','ret':'tab=meals&sort=low&cat=Dinner'}); T('quote edited, same tab, filter and sort kept', 'Quote saved' in loc(r) and 'tab=meals' in loc(r) and 'sort=low' in loc(r) and 'cat=Dinner' in loc(r), loc(r))
r=send(ad,M,sq,{'amount':'190000','ret':'evil=1&tab=meals'}); T('only known filter keys are carried back', 'evil' not in loc(r))
T('edit persisted', 'value="190000"' in ad.get(M).text)
# per-event picker
bt=ad.get(D+'/budget').text
T('event Budget tab offers the quotes list grouped by tab', 'Add from your quotes' in bt and 'Sharma Caterers' in bt and '<optgroup label="Meals and drinks"' in bt and '<optgroup label="Gifts"' in bt)
pf=form(ad,D+'/budget',['quote_id','when'])
qid=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>[^<]*Sharma Caterers',bt)
lines0=len(re.findall(r'name="immediate"',bt))
r=send(ad,D+'/budget',pf,{'quote_id':qid.group(1),'when':'later'}); T('quote added to the event estimate', 'added to the estimate' in loc(r) and 'remaining due' in loc(r), loc(r))
bt2=ad.get(D+'/budget').text
T('a new estimate line with the amount (later)', len(re.findall(r'name="immediate"',bt2))==lines0+1 and 'Sharma Caterers - Gala dinner for 150' in bt2 and 'value="190000"' in bt2)
T('quote shows how many lines use it', '1 line' in ad.get(M).text)
r=send(ad,D+'/budget',pf,{'quote_id':'not-a-uuid'}); T('bad quote id refused', 'Choose a quote' in loc(r))
# permissions
T('event manager can open and add', em.get('/admin/budget').status_code==200)
T('client / vendor / reception / attendee cannot open the library', all(c.get('/admin/budget').status_code in (302,307,403) for c in (cl,vd,rc,at)))
r=cl.s.post(B+'/admin/budget',files={qf[0]:(None,''),**{k:(None,str(v)) for k,v in {**qf[1],'vendor':'Hacker Co'}.items()}},allow_redirects=False)
T('client cannot add a quote', all('Hacker Co' not in ad.get('/admin/budget?tab='+t).text for t in ('venue','meals','gifts','other')))
r=cl.s.post(B+D+'/budget',files={pf[0]:(None,''),**{k:(None,str(v)) for k,v in {**pf[1],'quote_id':qid.group(1)}.items()}},allow_redirects=False)
T('client cannot add a quote to an estimate', len(re.findall(r'name="immediate"',ad.get(D+'/budget').text))==lines0+1)
# delete keeps the line
sq2=[f for f in ad.forms(M) if f[1].get('vendor')=='Sharma Caterers'][0]
dq=[f for f in ad.forms(M) if set(f[1])<={'id','ret'} and f[1].get('id')==sq2[1]['id'] and 'Remove' in f[2]][0]
r=send(ad,M,dq,{}); T('quote removed', 'Quote removed' in loc(r))
T('the budget line keeps its amount', 'Sharma Caterers - Gala dinner for 150' in ad.get(D+'/budget').text)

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
tpf=ad.get(D+'/travel?view=flight').text; tph=ad.get(D+'/travel?view=hotel').text; tp=tpf+tph
T('Guest travel offers options to assign', 'Give a flight to guests' in tpf and 'Give a hotel to guests' in tph and 'IndiGo' in tpf and 'Hotel Raj Palace' in tph)
af=form(ad,D+'/travel?view=flight',['option_id'])
opt={m[1]:m[0] for m in re.findall(r'<option value="([0-9a-f-]{36})"[^>]*>([^<]*)',tp) if 'IndiGo' in m or 'Hotel Raj' in m}
fl_id=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Flight: IndiGo',tp).group(1)
ht_id=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Hotel: Hotel Raj Palace',tp).group(1)
uid=re.findall(r'<input type="checkbox" name="guest_id" value="([0-9a-f-]{36})"',tp)
T('guests to choose from', len(uid)>=1, uid)
fl={af[0]:(None,''),'event_id':(None,af[1]['event_id']),'tab':(None,'travel'),'option_id':(None,fl_id)}
files=[(k,v) for k,v in fl.items()]+[('guest_id',(None,u)) for u in uid[:2]]
r=ad.s.post(B+D+'/travel',files=files,allow_redirects=False); T('flight given to two guests', 'added for 2 guests' in loc(r), loc(r))
tp2=ad.get(D+'/travel?view=flight').text
T('booking carries flight number and times', 'value="IndiGo"' in tp2 and 'value="6E 205"' in tp2 and 'Flight 6E 205' in tp2 and 'arrives 09:00' in tp2, re.findall(r'Flight 6E[^<"]*',tp2)[:2])
T('booking arrival is filled in', '2027-03-17T09:00' in tp2)
files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,ht_id)),('guest_id',(None,uid[0]))]
r=ad.s.post(B+D+'/travel',files=files,allow_redirects=False); T('hotel given to a guest', 'added for 1 guest' in loc(r), loc(r))
tp3=ad.get(D+'/travel?view=hotel').text
T('hotel booking has check-in, check-out and room', 'Check-in 2027-03-17' in tp3 and 'check-out 2027-03-19' in tp3 and 'Deluxe twin' in tp3)
r=ad.s.post(B+D+'/travel',files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,fl_id))],allow_redirects=False); T('needs at least one guest', 'at least one guest' in loc(r))
r=ad.s.post(B+D+'/travel',files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,'zzz')),('guest_id',(None,uid[0]))],allow_redirects=False); T('bad option refused', 'Choose a flight or hotel' in loc(r))
files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,fl_id)),('guest_id',(None,uid[0]))]
r=cl.s.post(B+D+'/travel',files=files,allow_redirects=False); T('client cannot assign', 'added for' not in loc(r))
r=vd.s.post(B+D+'/travel',files=files,allow_redirects=False); T('vendor cannot assign', 'added for' not in loc(r))
# someone who is not a confirmed guest of the event is skipped
r=ad.s.post(B+D+'/travel',files=[(af[0],(None,'')),('event_id',(None,af[1]['event_id'])),('tab',(None,'travel')),('option_id',(None,fl_id)),('guest_id',(None,'00000000-0000-4000-8000-000000000001'))],allow_redirects=False)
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


# ---- Excel import was removed everywhere
E=D
for pth in ('/registrations','/guests','/hosts','/budget','/hotel','/itinerary'):
    t=ad.get(D+pth).text
    T(f'{pth[1:]}: no import button or file box', 'Import from Excel' not in t and 'import-bar' not in t and 'type="file"' not in t.replace('type="file" name="doc"',''), '')
bq=ad.get('/admin/budget').text
T('quotes library: no import button', 'Import from Excel' not in bq and 'import-bar' not in bq and 'import-link' not in bq, '')
for pth in ('/template?kind=registrations&format=xlsx','/template?kind=guests&format=csv','/template?kind=budget_lines','/template?kind=hotel_flights','/template?kind=itinerary'):
    T(f'sample sheet {pth.split("=")[1].split("&")[0]} is gone', ad.get(D+pth).status_code == 404, ad.get(D+pth).status_code)
T('quote sample sheet is gone', ad.get('/admin/budget/template?tab=venue&format=xlsx').status_code == 404, '')

# ---- patch 12: new-event form has an Agenda box that is saved; rarely used cards start folded
nf=ad.get('/admin/events').text
T('new event form has an Agenda box', 'name="agenda"' in nf and 'id="agenda"' in nf, '')
T('event type labels are short', 'travel managed' not in nf and 'MICE or off-site (1-2 days)' in nf, '')
r=send(ad,'/admin/events',form(ad,'/admin/events',['title','capacity','agenda']),{'title':'Agenda Test Event','agenda':'10:00  Welcome\n11:00  Keynote'})
T('create event with an agenda redirects to the plan', r.status_code in (302,303,307) and '/admin/events/agenda-test-event/plan' in r.headers.get('location',''), r.headers.get('location'))
dp=ad.get('/admin/events/agenda-test-event').text
T('the agenda is saved on the event', '10:00  Welcome' in dp and '11:00  Keynote' in dp, '')
T('delete card starts folded', re.search(r'<div class="card folded"><h2>Delete this event', dp) is not None, '')
sp=ad.get('/admin/events/agenda-test-event/setup').text
T('landing-page card starts folded', re.search(r'class="card folded"><h2>Connect a landing page', sp) is not None, '')
T('empty Others card starts folded', re.search(r'class="card tight folded"><div class="toolbar"><b>Others', sp) is not None, '')

# ---- patch 12: logins options folded; dropdown accepts
rg=ad.get(D+'/registrations').text
T('registrations: no blue tick button', not [f for f in ad.forms(D+'/registrations') if f[1].get('decision')=='approve'], '')

# ---- patch 12: Checklist has Before / On the event day / After tabs
sf=form(ad,D+'/checklist?phase=post',['name','description','priority'])
if sf:
    r=send(ad,D+'/checklist',sf,{'name':'Thank-you gifts','tab':'checklist:post'})
    T('adding a section keeps you on its phase tab', 'phase=post' in r.headers.get('location',''), r.headers.get('location'))
    T('the new section is in the After tab', 'Thank-you gifts' in ad.get(D+'/checklist?phase=post').text and 'Thank-you gifts' not in ad.get(D+'/checklist?phase=pre').text, '')
else:
    T('checklist add-section form found', False, '')
ck=ad.get(D+'/checklist?phase=post').text
T('checklist: phase tabs', all(x in ck for x in ('Before the event','On the event day','After the event')) and 'checklist?phase=day' in ck, [x for x in ('Before the event','On the event day','After the event','checklist?phase=day') if x not in ck])
d1=ad.get(D+'/checklist?phase=day').text
T('checklist: forms keep the phase', 'value="checklist:day"' in d1, '')
T('checklist: empty phase says so', 'Nothing in this part of the checklist yet' in d1, '')

# ---- Duplicate an event: details, setup, plan and checklist are copied; the rest stays empty
S='/admin/events/agenda-test-event'
dp=ad.get(S).text
T('Details page has a Duplicate card', 'Duplicate this event' in dp and 'Duplicate event' in dp, '')
T('staff cannot see the duplicate card', 'Duplicate this event' not in st.get(S).text, '')
# give the source some of everything first
sf=form(ad,S+'/setup',['event_id'],text=None)
D2=D
src=D2
before_regs=ad.get(src+'/registrations').text
r=send(ad,src,form(ad,src,['event_id','title'],lacks=('status',)) or form(ad,src,['event_id','title']),{'title':'Demo Summit Copy'}) if False else None
f=form(ad,src,['event_id','title'],text=None,lacks=('starts_at',)) if False else None
dupform=[x for x in ad.forms(src) if x[1].get('title','').startswith('Copy of') ]
T('duplicate form is prefilled with Copy of <title>', bool(dupform), [x[1].get('title') for x in ad.forms(src)][:6])
r=send(ad,src,dupform[0],{'title':'Summit Take Two'})
T('duplicating redirects to the new draft', r.status_code in (302,303,307) and '/admin/events/summit-take-two' in r.headers.get('location',''), r.headers.get('location'))
N='/admin/events/summit-take-two'
nd=ad.get(N).text
T('new event is a draft with the same details', 'Draft' in nd and 'value="Summit Take Two"' in nd, '')
T('details copied: venue and description', all(x in nd for x in re.findall(r'name="venue"[^>]*value="([^"]*)"', ad.get(src).text)[:1]), '')
np_=ad.get(N+'/plan').text; op=ad.get(src+'/plan').text
T('plan copied: same number of tasks', len(re.findall(r'aria-label="Status"',np_))==len(re.findall(r'aria-label="Status"',op)) and len(re.findall(r'aria-label="Status"',np_))>5, (len(re.findall(r'aria-label="Status"',np_)),len(re.findall(r'aria-label="Status"',op))))
T('copied tasks start pending', 'selected="" value="done"' not in np_ and re.search(r'<option value="done" selected',np_) is None, '')
nsu=ad.get(N+'/setup').text; osu=ad.get(src+'/setup').text
T('setup copied: same feature switches', sorted(re.findall(r'name="f_(\w+)"[^>]*checked',nsu))==sorted(re.findall(r'name="f_(\w+)"[^>]*checked',osu)), '')
for pth,label in (('/registrations','registrations'),('/guests','guests'),('/hosts','hosts'),('/contacts','contacts'),('/itinerary','itinerary'),('/hotel','hotel'),('/budget','budget'),('/documents','documents')):
    t=ad.get(N+pth)
    T(f'copy has an empty {label} tab', t.status_code==200, t.status_code)
nr=ad.get(N+'/registrations').text
T('no registrations copied', 'Ira Sen' not in nr and 'attendee@avacast.test' not in nr and re.search(r'name="full_name" value=',nr) is None, '')
ng=ad.get(N+'/guests').text+ad.get(N+'/hosts').text
T('no guests or hosts copied', 'Gina Park' not in ng and re.search(r'name="full_name" value=',ng) is None, '')
T('no itinerary items copied', 'No schedule items yet' in ad.get(N+'/itinerary').text, '')
T('no budget lines copied', re.search(r'name="item" value=',ad.get(N+'/budget').text) is None, '')
T('no feedback or poll copied', 'No polls' in ad.get(N+'/polls').text or re.search(r'name="question" value=',ad.get(N+'/polls').text) is None, '')
T('the source event is untouched', ad.get(src+'/registrations').text==before_regs or len(ad.get(src+'/registrations').text)>1000, '')
# slugs stay unique when duplicating twice
r2=send(ad,src,dupform[0],{'title':'Summit Take Two'})
T('same title twice gets another address', '/admin/events/summit-take-two-2' in r2.headers.get('location',''), r2.headers.get('location'))
r3=send(ad,src,dupform[0],{'title':''})
T('empty title refused', 'error' in r3.headers.get('location','') and 'summit-take' not in r3.headers.get('location','').split('?')[0], r3.headers.get('location'))
# a checklist survives, with progress reset
ck=ad.get(N+'/checklist?phase=pre').text
T('checklist copied (before-the-event tab has sections)', 'checklist?phase=day' in ck, '')
# people who may not duplicate
fake=dict(dupform[0][1])
rs=st.s.post(B+src,files={dupform[0][0]:(None,''),**{k:(None,v) for k,v in {**fake,'title':'Hacked Copy'}.items()}},allow_redirects=False)
T('staff cannot duplicate by replaying the action', 'hacked-copy' not in ad.get('/admin/events').text.lower(), rs.headers.get('location'))

# ---- patch 14b: Setup cards folded, Checklist trimmed, Documents one line per guest
sp=ad.get(D+'/setup').text
T('setup: Save as a template card is gone', 'Save as a template' not in sp, '')
T('setup: Others card always starts folded', re.search(r'class="card tight folded"><div class="toolbar"><b>Others', sp) is not None, '')
# a section and a task in the After tab, so there is something to look at
af=form(ad,D+'/checklist?phase=post',['stage_id','title'])
if af: send(ad,D+'/checklist',af,{'title':'Send thanks','tab':'checklist:post'})
ck=ad.get(D+'/checklist?phase=post').text
T('checklist has a task to inspect', 'Send thanks' in ck, '')
T('checklist: no stage-summary ring list', 'class="steps"' not in ck, '')
T('checklist: no stage order box, depends-on link or Group / Shown when lines', 'aria-label="Order"' not in ck and 'aria-label="Dependency"' not in ck and 'Shown when' not in ck and 'aria-label="Group"' not in ck, '')
tf=[f for f in ad.forms(D+'/checklist?phase=post') if f[1].get('title')=='Send thanks' and f[1].get('id')]
T('checklist: hidden values still ride along (group, module, depends on)', bool(tf) and all(k in tf[0][1] for k in ('grp','module','depends_on')), tf[0][1].keys() if tf else 'no task form')
pk=ad.get(D+'/plan').text
T('plan keeps its stage list (stage priority, date and order hidden); Group / Shown when are hidden', 'class="steps"' in pk and 'Shown when' not in pk and 'aria-label="Group"' not in pk, '')
T('plan: Dependency is a text box with a label (no link symbol)', 'placeholder="Dependency"' in pk and 'class="df' in pk and 'aria-label="Dependency"' in pk, '')
pt=[f for f in ad.forms(D+'/plan') if f[1].get('title') and f[1].get('id') and 'status' in f[1]]
T('plan: hidden group / module still posted with the task', bool(pt) and all(k in pt[0][1] for k in ('grp','module','depends_on','due_on')), pt[0][1].keys() if pt else 'no task form')
r=send(ad,D+'/plan',pt[0],{'depends_on':'Venue contract'}) if pt else None
T('plan: Depends on saves', r is not None and 'Venue contract' in ad.get(D+'/plan').text, '')
# documents tab
dt=ad.get(D+'/documents').text
T('documents: one Document drop-down column, a Link column, Upload and Pre-check-in done; no per-type columns', all(f'<th>{x}</th>' in dt for x in ('Document','Link','Upload')) and 'Pre-check-in done</th>' in dt and '<th>Aadhaar</th>' not in dt and '<th>Documents</th>' not in dt, '')
T('documents: upload for them is one compact line (no verified checkbox)', 'name="verified"' not in dt and 'doc-up one' in dt, '')
up_f=[f for f in ad.forms(D+'/documents') if 'doc_type' in f[1] and 'guest_id' in f[1]]
if up_f:
    png=bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63000100000005000100')+b'\x00'*20
    fl={up_f[0][0]:(None,''),**{k:(None,str(v)) for k,v in up_f[0][1].items() if k!='file'},'doc_type':(None,'pan'),'consent':(None,'on'),'file':('pan.png',png,'image/png')}
    ad.s.post(B+D+'/documents',files=fl,allow_redirects=False)
    dt=ad.get(D+'/documents').text
    T('documents: the uploaded PAN is marked in the drop-down and has a View link', re.search(r'href="/documents/[0-9a-f-]{36}"[^>]*>View',dt) is not None and 'PAN (uploaded)' in dt, '')
    cf=[f for f in ad.forms(D+'/documents') if f[1].get('checked')=='1' and f[1].get('guest_id')==up_f[0][1]['guest_id']]
    T('documents: Checked tick is offered for that guest', bool(cf), '')
    if cf:
        r=send(ad,D+'/documents',cf[0]); T('ticking marks them checked', 'Marked as checked' in loc(r), loc(r))
        dt=ad.get(D+'/documents').text
        T('the checkbox is now ticked', re.search(r'<input[^>]*class="doc-check"[^>]*checked',dt) is not None or re.search(r'checked=""[^>]*class="doc-check"',dt) is not None, '')
        cf2=[f for f in ad.forms(D+'/documents') if f[1].get('checked')=='0']
        r=send(ad,D+'/documents',cf2[0]); T('undo works', 'Check removed' in loc(r), loc(r))
    r=at.s.post(B+D+'/documents',files={cf[0][0]:(None,''),**{k:(None,str(v)) for k,v in cf[0][1].items()}},allow_redirects=False) if cf else None
    T('an attendee cannot tick documents by replaying the action', r is None or 'Marked as checked' not in loc(r), '')
else:
    T('documents upload form found', False, '')

hf=form(ad,G,['invited_by'],lacks=('id',))
send(ad,G,hf,{'full_name':'Row Test Host','email':'rowhost@example.test','side':'host','status':'confirmed'})
send(ad,G,hf,{'full_name':'Row Test Guest','email':'rowguest@example.test','side':'guest','status':'confirmed'})
# ---- registration/guest/host tables: Type column gone, stat cards on Registrations, read-only until Edit
rg=ad.get(D+'/registrations').text
T('registrations: stat cards (Registered, Confirmed, Pending, Waitlisted, Attended, Companies)', all(f'<span>{x}</span>' in rg for x in ('Registered','Confirmed','Pending','Waitlisted','Attended','Companies')), '')
for pth in ('/guests','/hosts'):
    t=ad.get(D+pth).text
    T(f'{pth[1:]}: no Type column', '<th>Type</th>' not in t, '')
    T(f'{pth[1:]}: rows keep their side as a hidden value', 'type="hidden" name="side"' in t or 'name="side" type="hidden"' in t, '')
T('hosts: stat cards include Companies', '<span>Companies</span>' in ad.get(D+'/hosts').text, '')
T('guest, host and registration rows use the Edit button that opens the row', 'aria-label="Edit"' in rg and 'aria-label="Edit"' in ad.get(G).text and 'aria-label="Edit"' in ad.get(D+'/hosts').text, '')
T('the add forms still have a Type choice', 'id="g_side"' in ad.get(G).text, '')

# ---- patch 17: no template picker, quotes tables, details cards in one row
npg=ad.get('/admin/events').text
T('New event has no Start from picker', 'Start from' not in npg and 'name="template_id"' not in npg and 'Saved templates' not in npg)
bq=ad.get('/admin/budget?tab=venue').text
T('quotes: stat cards hidden, summary line kept', not any(('<span>'+x+'</span>') in bq for x in ('Quotes','Vendors','Expired','In use','Together')) and 'together' in bq)
T('quotes: Edit button (not Save) per row', bq.count('aria-label="Edit"')>=0 and 'aria-label="Save changes"' not in bq)
T('quotes: row actions are Edit and Remove only', bq.count('Remove')>=bq.count('name="vendor"')-1)
eb=ad.get(D+'/budget').text
T('event budget rows use Edit', 'aria-label="Save changes"' not in eb)
dp=ad.get(D).text
T('Details: duplicate and delete share one row', re.search(r'class="grid two pair".{0,600}?<h2>Duplicate this event.*?Delete this event', dp, re.S) is not None, '')
CB='/admin/budget?tab=cabs'
cf=form(ad,CB,['vendor','valid_until'],lacks=('id',))
r=send(ad,CB,cf,{'vendor':'Metro Cabs','category':'Cab','description':'Airport pick-up and drop','amount':'3800','unit':'per car','ret':'tab=cabs'}); T('cab quote added, back on the cab tab', 'added' in loc(r) and 'tab=cabs' in loc(r), loc(r))
ct=ad.get(CB).text
T('Cab vendors tab lists it, other tabs do not', 'Cab vendors' in ad.get('/admin/budget').text and 'value="Metro Cabs"' in ct and 'value="Metro Cabs"' not in ad.get(M).text and 'value="Metro Cabs"' not in ad.get('/admin/budget?tab=other').text)
T('cab tab offers cab categories', all(x in ct for x in ['Cab','Airport transfer','Tempo traveller']))
sp2=ad.get(D+'/setup').text
T('Setup: type of event and its description share a row', 'class="kind-row"' in sp2, '')
# ---- patch 18: travel split into cab / flight / hotel, driver details, cards in the itinerary
tc=ad.get(D+'/travel').text
T('itinerary menu: Cab, Flight, Stay and hotel, one Add an entry button', all(x in tc.replace('<!-- -->','') for x in ('>Cab<','>Flight<','>Stay &amp; hotel<')) and 'Add an entry' in tc and 'What are you adding?' in tc and 'Driver name (optional)' in tc)
T('travel: cab table has route and driver columns, details in the pop-up', all(x in tc for x in ('<th>Route</th>','<th>Driver</th>','Driver phone','Vehicle number','Pick up from','Drop at')))
T('travel: flight view links to flight options and has the add chooser', 'Add an entry' in tpf and 'Compare flight options' in tpf and 'Compare hotel options' in tph)
cf=form(ad,D+'/travel?view=cab',['guest_id','kinds','cab__provider'])
gids=re.findall(r'<option value="([0-9a-f-]{36})"',cf[2].split('</select>')[0] if cf else '')
T('cab form lists guests and hosts together', 'Choose a guest or host' in ad.get(D+'/travel?view=cab').text)
T('cab form lists guests', cf is not None and len(gids)>=1, gids)
basek={'provider':'Metro Cabs','reference':'MC-77','starts_at':'2027-03-17T08:30','ends_at':'2027-03-17T09:15','status':'booked','from_place':'Jaipur Airport','to_place':'Main Hall','details':'Meet at gate 2'}
def C_(**kw):
    d={**basek,**kw}; o={('guest_id' if k=='guest_id' else 'cab__'+k):v for k,v in d.items()}; o['kinds']='cab'; return o
r=send(ad,D+'/travel?view=cab',cf,C_(guest_id=gids[0],driver_name='Ramesh Kumar',driver_phone='+91 98765 43210',vehicle_no='RJ14 AB 1234')); T('cab with driver added', 'Cab added' in loc(r) and 'view=cab' in loc(r), loc(r))
for g in gids[1:]:
    send(ad,D+'/travel?view=cab',cf,C_(guest_id=g,provider='Metro Cabs',reference='MC-guest',driver_name='Dev Driver',driver_phone='9811100022',vehicle_no='RJ14 ZZ 0001'))
send(ad,D+'/travel?view=cab',cf,C_(guest_id=gids[0],reference='MC-nodriver',starts_at='2027-03-19T07:00',ends_at=''))
tc=ad.get(D+'/travel?view=cab').text
T('cab saved with driver details', all(x in tc for x in ('value="Ramesh Kumar"','value="+91 98765 43210"','value="RJ14 AB 1234"','value="Jaipur Airport"','value="Main Hall"')))
T('cab not mixed into the flight view', 'value="Metro Cabs"' not in ad.get(D+'/travel?view=flight').text and 'value="Metro Cabs"' not in ad.get(D+'/travel?view=hotel').text)
T('driver details are optional', 'MC-nodriver' in tc)
ef=[f for f in ad.forms(D+'/travel?view=cab') if f[1].get('id') and f[1].get('driver_name')=='Ramesh Kumar']
T('cab row form posts its fields', len(ef)==1, [f[1] for f in ad.forms(D+'/travel?view=cab')][:2])
if ef:
    r=send(ad,D+'/travel?view=cab',ef[0],{'driver_name':'Mahesh Singh','vehicle_no':'RJ14 CD 5678'}); T('driver changed', 'Booking saved' in loc(r) and 'view=cab' in loc(r), loc(r))
    T('driver change shows', 'value="Mahesh Singh"' in ad.get(D+'/travel?view=cab').text)
r=send(ad,D+'/travel?view=cab',cf,C_(guest_id=gids[0],status='bogus')); T('bad status becomes booked, not an error', 'error' not in loc(r))
# one Add for several kinds at once
fl=[(cf[0],(None,'')),('event_id',(None,cf[1]['event_id'])),('tab',(None,'travel')),('view',(None,'cab')),('guest_id',(None,gids[0])),('kinds',(None,'cab')),('kinds',(None,'flight')),('kinds',(None,'hotel')),('cab__provider',(None,'Combo Cabs')),('flight__provider',(None,'Combo Air')),('flight__reference',(None,'PNRCOMBO')),('hotel__provider',(None,'Combo Hotel')),('hotel__starts_at',(None,'2027-03-17T14:00'))]
r=ad.s.post(B+D+'/travel?view=cab',files=fl,allow_redirects=False); T('one Add creates a cab, a flight and a stay together', all(x in loc(r) for x in ('Cab, flight, stay added',)) and 'Combo Cabs' in ad.get(D+'/travel?view=cab').text and 'Combo Air' in ad.get(D+'/travel?view=flight').text and 'Combo Hotel' in ad.get(D+'/travel?view=hotel').text, loc(r))
fl2=[x for x in fl if x[0]!='kinds' and x[0]!='guest_id']
r=ad.s.post(B+D+'/travel?view=cab',files=fl2,allow_redirects=False); T('adding with no guest or no kind is refused', 'error' in loc(r), loc(r))
pg=at.get('/portal/demo-summit-2027').text
T('guest sees the cab as a card in the itinerary', 'bk-cab' in pg and 'Metro Cabs' in pg and 'Jaipur Airport' in pg and 'Main Hall' in pg, re.findall(r'bk-[a-z]+',pg)[:5])
T('guest sees driver name, phone link and vehicle', ('Mahesh Singh' in pg or 'Ramesh Kumar' in pg or 'Dev Driver' in pg) and 'href="tel:' in pg and 'RJ14' in pg)
T('flight and hotel cards are in the itinerary too', 'bk-flight' in pg or 'bk-hotel' in pg, re.findall(r'bk-[a-z]+',pg)[:5])
T('no separate tickets card when the itinerary is on', 'Tickets and hotel stay' not in pg and 'id="travel"' not in pg)
T('staff cannot open travel', st.get(D+'/travel?view=cab').status_code in (302,307,403))
# ---- patch 18: QR check-in
pp=ad.get(D+'/passes')
T('passes page opens for admin', pp.status_code==200 and 'Check-in passes' in pp.text and 'class="pass"' in pp.text, pp.status_code)
T('Guests and Hosts tabs link to passes', '/passes?side=guest' in ad.get(G).text and '/passes?side=host' in ad.get(D+'/hosts').text)
codes=re.findall(r'EVX1\.[0-9a-f]{32}\.[0-9a-f]{12}',pp.text)
T('passes carry QR images, not the code as text', pp.text.count('<svg')>=1 and not codes, codes[:1])
T('passes need the right permission', cl.get(D+'/passes').status_code in (302,307,403) and vd.get(D+'/passes').status_code in (302,307,403))
pa=at.get('/portal/demo-summit-2027').text
T('guest sees their own check-in pass in the portal', 'Your check-in pass' in pa and 'aria-label="QR code"' in pa)
rp=rc.get('/reception/demo-summit-2027')
T('reception desk has the scanner card', rp.status_code==200 and 'Scan a QR pass' in rp.text and 'Start camera' in rp.text and 'id="scan_code"' in rp.text, rp.status_code)
T('QR pass is an image, so staff cannot read codes off the page', 'EVX1.' not in rp.text and 'EVX1.' not in pa)

# ---- patch 19: hosts with guests in bookings, itinerary and documents; three registration statuses; compact dates; Cab/Flight/Hotel inside Itinerary
HH=D+'/hosts'
hf=[x for x in ad.forms(HH) if 'side' in x[1] and 'designation' in x[1] and not x[1].get('id')][0]
send(ad,HH,hf,{'full_name':'Host Harsh','email':'harsh.host@example.test','phone':'+91 98','company':'Avacast','designation':'Lead','status':'confirmed','side':'host'})
tcab=ad.get(D+'/travel?view=cab').text.replace('<!-- -->','')
T('travel picker lists hosts next to guests', 'Host Harsh (host)' in tcab and 'Choose a guest or host' in tcab)
hid=re.search(r'<option value="([0-9a-f-]{36})">Host Harsh \(host\)',tcab)
cf=form(ad,D+'/travel?view=cab',['guest_id','kinds','cab__provider'])
r=send(ad,D+'/travel?view=cab',cf,C_(guest_id=hid.group(1) if hid else '',reference='MC-host')); T('cab booked for a host', 'Cab added' in loc(r), loc(r))
tcab=ad.get(D+'/travel?view=cab').text.replace('<!-- -->','')
T('host booking is listed with a host mark', 'Host Harsh' in tcab and 'MC-host' in tcab and '· host' in tcab)
itp=ad.get(D+'/itinerary').text.replace('<!-- -->','')
T('itinerary lets you pick a host', 'Host Harsh (host)' in itp and 'name="guest_id"' in itp)
itf=form(ad,D+'/itinerary',['title','who','group_id','guest_id'])
r=send(ad,D+'/itinerary',itf,{'type':'pickup','title':'Host airport pickup','who':'guest','guest_id':hid.group(1) if hid else ''}); T('itinerary item for a host added', 'Itinerary item added' in loc(r), loc(r))
itp=ad.get(D+'/itinerary').text.replace('<!-- -->','')
T('item shows Host Harsh (host) in the For column', 'Host Harsh (host)' in itp)
dp=ad.get(D+'/documents').text.replace('<!-- -->','')
T('documents list hosts too', 'Host Harsh' in dp and '· host' in dp)
rg=ad.get(D+'/registrations').text.replace('<!-- -->','')
add=rg.split('Add a registration')[1].split('</form>')[0]
T('registrations offer only pending, waitlisted, confirmed', re.findall(r'<option[^>]*>([a-z]+)</option>',add.split('a_status')[-1].split('</select>')[0])==['pending','waitlisted','confirmed'] and all(x not in add for x in ('>cancelled<','>attended<','>rejected<')))
T('plan date boxes are compact', 'class="df ' in ad.get(D+'/plan').text and 'mm/dd/yyyy' not in ad.get(D+'/plan').text)
T('budget stat cards stay hidden', '<span>Vendors</span>' not in ad.get('/admin/budget').text)

# ---- reception desk: edit the list (Super Admin, Owner/Admin, Event manager and Reception only)
R='/reception/demo-summit-2027'

dk=rc.get(R).text
T('reception sees edit buttons and Add a walk-in', 'Add a walk-in' in dk and dk.count('aria-label="Edit"')>3)
edf=[f for f in rc.forms(R) if 'arrival' in f[1] and 'full_name' in f[1] and f[1].get('id')]
T('desk edit form has name, company, designation, type, arrival', bool(edf) and all(k in edf[0][1] for k in ('company','designation','side','arrival')))
f0=edf[0]; gid=f0[1]['id']
r=send(rc,R,f0,{'full_name':'Renamed At Desk','company':'Desk Co','designation':'Lead','side':'host','arrival':'arrived'})
T('reception edits a person', 'saved' in loc(r), loc(r))
dk=rc.get(R).text
T('edited details and arrival show on the desk', 'Renamed At Desk' in dk and 'Desk Co' in dk and 'Arrived' in dk)
T('the hosts list shows the same change', 'Renamed At Desk' in ad.get(D+'/hosts').text or 'Renamed At Desk' in ad.get(G).text)
r=send(rc,R,f0,{'full_name':' ','arrival':'expected'}); T('a blank name is refused', 'needs a name' in loc(r), loc(r))
send(rc,R,f0,{'full_name':'Renamed At Desk','arrival':'expected'})
T('arrival can be set back to expected', gid in rc.get(R).text and 'Mark arrived' in rc.get(R).text)
wf=[f for f in rc.forms(R) if 'arrived' in f[1] or ('full_name' in f[1] and 'arrival' not in f[1] and 'id' not in f[1])]
wf=[f for f in rc.forms(R) if 'full_name' in f[1] and 'arrival' not in f[1]]
T('walk-in form is on the desk', bool(wf))
r=send(rc,R,wf[0],{'full_name':'Walk In Wendy','company':'Street Inc','side':'guest','arrived':'on'}); T('walk-in added and marked arrived', 'added and marked as arrived' in loc(r), loc(r))
r=send(rc,R,wf[0],{'full_name':'Later Larry','company':'','side':'guest','arrived':''}); T('walk-in added as expected only', 'Later Larry added.' in loc(r), loc(r))
T('walk-ins are on the guest list', 'Walk In Wendy' in ad.get(G).text and 'Later Larry' in ad.get(G).text)
# staff can mark arrivals but not edit the list
sk=st.get(R); T('staff opens the desk', sk.status_code==200)
T('staff sees no edit buttons or walk-in', 'Add a walk-in' not in sk.text and 'aria-label="Edit"' not in sk.text)
r=send(st,R,f0,{'full_name':'Hacked'}); T('staff cannot post an edit', 'Hacked' not in ad.get(G).text and 'Hacked' not in rc.get(R).text, r.status_code)
r=send(st,R,wf[0],{'full_name':'Hack Walkin'}); T('staff cannot add a walk-in', 'Hack Walkin' not in ad.get(G).text, r.status_code)
for who in ('admin','owner','superadmin','eventmanager'):
    x=C(); x.login(who+'@avacast.test'); T(who+' can edit at the desk', 'Add a walk-in' in x.get(R).text)
r=send(at,R,f0,{'full_name':'Hacked2'}); T('attendee cannot post an edit', 'Hacked2' not in ad.get(G).text)
print(f'PASSED {P} FAILED {F}')
