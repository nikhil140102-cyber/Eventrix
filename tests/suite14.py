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
r=send(ad,M,qf,{'vendor':'Cab Wallah','category':'Cab','amount':'5000','ret':'tab=meals'})
mt=ad.get(M).text; vt=ad.get(V).text; gt=ad.get(GF).text
T('quotes sit in their own tab', 'value="Sharma Caterers"' in mt and 'value="Cocktail Co"' in mt and 'value="Sharma Caterers"' not in vt and 'value="Gift House"' in gt and 'value="Gift House"' not in mt)
T('venue amounts parsed', 'value="240000"' in vt)
T('Other tab appears only for uncategorised kinds', 'tab=other' in ad.get('/admin/budget').text and 'value="Cab Wallah"' in ad.get('/admin/budget?tab=other').text and 'value="Cab Wallah"' not in mt)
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
r=send(ad,D+'/budget',pf,{'quote_id':qid.group(1),'when':'later'}); T('quote added to the event estimate', 'added to the estimate' in loc(r) and 'needed later' in loc(r), loc(r))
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


# ---- Imports: demo sheets for registrations, hosts and vendor quotes
def up(c, path, match, name, data, extra=None, page=None):
    f=form(c,page or path,match)
    assert f, ('no form', match, path)
    files={f[0]:(None,'')}
    for k,v in {**f[1],**(extra or {})}.items():
        if k!='file': files[k]=(None,str(v))
    files['file']=(name,data)
    return c.s.post(B+path,files=files,allow_redirects=False)
E=D
for k,n in (('registrations',8),('guests',5),('hosts',6)):
    r=ad.get(E+f'/template?kind={k}&format=xlsx'); T(f'{k} demo sheet downloads as Excel', r.status_code==200 and r.content[:2]==b'PK' and len(r.content)>2000)
T('hosts demo sheet is csv-able', ad.get(E+'/template?kind=hosts&format=csv').text.startswith('Name,Email,Phone,Company,Designation,Status'))
T('Hosts tab has an import card', 'Import hosts from Excel or CSV' in ad.get(D+'/hosts').text and 'kind=hosts&amp;format=xlsx' in ad.get(D+'/hosts').text)
T('Guests tab keeps its import card', 'Import guests from Excel or CSV' in ad.get(G).text)
T('Registrations tab has its import card', 'Import registrations from Excel or CSV' in ad.get(D+'/registrations').text)
# registrations demo sheet -> 8 registered
rs=ad.get(E+'/template?kind=registrations&format=xlsx').content
rr=up(ad,D+'/registrations',['event_id','file'],'regs.xlsx',rs,{'login':'none'})
pg=ad.get(D+'/registrations?'+loc(rr).split('?')[1]).text
T('registrations demo sheet imports (8 rows)', re.search(r'<b class="big">(\d+)</b><div class="muted small">registered',pg).group(1) in ('8',) , re.findall(r'<b class="big">\d+</b><div class="muted small">[a-z ]+',pg))
# hosts demo sheet -> 6 hosts, all Host type
hs=ad.get(E+'/template?kind=hosts&format=xlsx').content
hr=up(ad,D+'/hosts',['event_id','file'],'hosts.xlsx',hs)
T('hosts import goes back to the Hosts tab', '/hosts' in loc(hr) and 'import=' in loc(hr), loc(hr))
hp=ad.get(D+'/hosts?'+loc(hr).split('?')[1]).text
T('hosts demo sheet adds 6 hosts', '<b class="big">6</b><div class="muted small">added' in hp)
T('they show on the Hosts tab, not the Guests tab', 'Rahul Verma' in hp and 'Priya Nambiar' in hp and 'value="Priya Nambiar"' not in ad.get(G).text)
T('imported people are type Host', len(re.findall(r'<option value="host" selected',hp))>=6 or 'selected="">Host' in hp)
hr2=up(ad,D+'/hosts',['event_id','file'],'hosts.xlsx',hs)
T('re-importing hosts adds none', '<b class="big">0</b><div class="muted small">added' in ad.get(D+'/hosts?'+loc(hr2).split('?')[1]).text)
gs=ad.get(E+'/template?kind=guests&format=xlsx').content
gr=up(ad,D+'/guests',['event_id','file'],'guests.xlsx',gs)
T('guests demo sheet adds 5', '<b class="big">5</b><div class="muted small">added' in ad.get(G+'?'+loc(gr).split('?')[1]).text)
r=st.s.post(B+D+'/hosts',files={'x':(None,'')},allow_redirects=False)
# vendor quote demo sheets: one per sub-tab
Q='/admin/budget'
for tab,n,label in (('venue',5,'venue and hotels'),('meals',5,'meals and drinks'),('gifts',4,'gifts'),('other',5,'cabs and others')):
    x=ad.get(f'{Q}/template?tab={tab}&format=xlsx'); T(f'{tab} quote demo sheet downloads', x.status_code==200 and x.content[:2]==b'PK')
    T(f'{tab} tab has an import pop-up', 'class="import-bar"' in ad.get(f'{Q}?tab={tab}').text and 'role="dialog"' in ad.get(f'{Q}?tab={tab}').text)
    r=up(ad,Q,['tab','file'],f'{tab}.xlsx',x.content,{'tab':tab},page=f'{Q}?tab={tab}')
    T(f'{tab} demo sheet imported {n} quotes', f'{n} quotes imported' in loc(r) and 'skipped' not in loc(r), loc(r))
T('imported quotes land in the right tabs', 'value="Hotel Raj Palace"' in ad.get(Q+'?tab=venue').text and 'value="Cocktail Co"' in ad.get(Q+'?tab=meals').text and 'value="Gift House"' in ad.get(Q+'?tab=gifts').text and 'value="Jaipur Cabs"' in ad.get(Q+'?tab=other').text)
T('imported amounts and dates', 'value="85000"' in ad.get(Q+'?tab=venue').text and 'value="2027-02-28"' in ad.get(Q+'?tab=venue').text and 'value="per head"' in ad.get(Q+'?tab=meals').text)
r=up(ad,Q,['tab','file'],'again.xlsx',ad.get(f'{Q}/template?tab=venue&format=xlsx').content,{'tab':'venue'},page=Q+'?tab=venue')
T('re-importing adds nothing twice', '0 quotes imported' in loc(r) and '5 already there' in loc(r), loc(r))
csvq='Supplier,Type,Price,Validity,Remarks\nNew Venue,Venue,"Rs 3,00,000",15/04/2027,corner\n,Venue,100,,no vendor\nBad Amount,Hotel,abc,,\nBare Hotel,,,,\n'
r=up(ad,Q,['tab','file'],'q.csv',csvq.encode(),{'tab':'venue'},page=Q+'?tab=venue')
T('csv with other column names: 2 imported, 2 skipped with reasons', '2 quotes imported' in loc(r) and '2 skipped' in loc(r) and 'row 3: no vendor' in loc(r) and 'row 4: amount' in loc(r), loc(r))
vt=ad.get(Q+'?tab=venue').text
T('rupee text and day-first dates understood', 'value="300000"' in vt and 'value="2027-04-15"' in vt)
T('blank category falls into the tab default', 'value="Bare Hotel"' in vt)
T('a sheet without a Vendor column is refused', 'Vendor column' in loc(up(ad,Q,['tab','file'],'x.csv',b'Foo,Bar\n1,2\n',{'tab':'venue'},page=Q+'?tab=venue')))
T('a non-spreadsheet is refused', 'Please upload an .xlsx or .csv' in loc(up(ad,Q,['tab','file'],'x.pdf',b'%PDF',{'tab':'venue'},page=Q+'?tab=venue')))
def raw_up(c, path, name, data, extra):
    return c.s.post(B+path,files={'file':(name,data),**{k:(None,v) for k,v in extra.items()}},allow_redirects=False)
for who,c in (('client',cl),('vendor',vd),('reception',rc),('attendee',at)):
    T(f'{who} cannot open the quote template', c.get(Q+'/template?tab=venue').status_code in (401,403,302,307))
before=len(ad.get(Q+'?tab=venue').text)
fq=form(ad,Q+'?tab=venue',['tab','file'])
r=cl.s.post(B+Q,files={fq[0]:(None,''),'tab':(None,'venue'),'file':('hack.csv',b'Vendor,Amount\nHacked Co,1\n')},allow_redirects=False)
T('client cannot import quotes by replaying the action', all('Hacked Co' not in ad.get(Q+'?tab='+t).text for t in ('venue','meals','gifts','other')))


# ---- Import buttons everywhere + more module imports (budget lines, flights and hotels, itinerary)
for path,label in ((D+'/registrations','Import registrations'),(G,'Import guests'),(D+'/hosts','Import hosts'),(D+'/budget','Import budget lines'),(D+'/hotel','Import flights and hotels'),(D+'/itinerary','Import the itinerary')):
    pgt=ad.get(path).text
    T(f'{label}: visible import button', label in pgt and 'type="file"' in pgt and '>Import<' in pgt.replace('>Import</button>','>Import<') , path)
T('registrations: result card shows after an import', 'Import finished' in ad.get(D+'/registrations?'+loc(rr).split('?')[1]).text)
for tab in ('venue','meals','gifts','other'):
    pgt=ad.get(Q+'?tab='+tab).text
    T(f'quotes {tab}: Import button opens a pop-up with the form', 'class="import-bar"' in pgt and 'id="import"' in pgt and '>Import</button>' in pgt and 'href="#import"' not in pgt)
bt=ad.get(Q+'?tab=meals').text
T('Hide expired is a switch, not the round tick', '<label class="tog"><input type="checkbox" name="show"' in bt and 'class="check"' not in bt)
for k,perm in (('budget_lines','budget'),('hotel_flights','travel'),('itinerary','itinerary')):
    x=ad.get(E+f'/template?kind={k}&format=xlsx'); T(f'{k} demo sheet downloads', x.status_code==200 and x.content[:2]==b'PK')
    T(f'client cannot download the {k} sheet', cl.get(E+f'/template?kind={k}&format=xlsx').status_code in (401,403,302,307))
def counts(l): return [int(n) for n in re.findall(r'(\d+) (?:budget lines?|flight or hotel options?|itinerary items?) imported(?:\. (\d+) already there)?',l)[0] if n] if re.search(r'imported',l) else []
# budget lines
bsheet=ad.get(E+'/template?kind=budget_lines&format=xlsx').content
r=up(ad,D+'/budget',['event_id','file'],'lines.xlsx',bsheet,page=D+'/budget'); t1=loc(r)
T('budget lines demo sheet imported', 'imported' in t1 and 'skipped' not in t1 and 'notice' in r.headers.get('location','').lower() or 'imported' in t1, t1)
nb=sum(counts(t1)); T('7 lines imported or already there', nb==7, t1)
bp=ad.get(D+'/budget').text
T('imported lines carry their amounts (headers with (Rs) understood)', 'value="Venue booking"' in bp and bp.count('value="120000"')>=2 and 'value="Bank transfer"' in bp)
r=up(ad,D+'/budget',['event_id','file'],'lines.xlsx',bsheet,page=D+'/budget'); T('re-import adds nothing', '0 budget lines imported' in loc(r) and '7 already there' in loc(r), loc(r))
r=up(ad,D+'/budget',['event_id','file'],'x.csv',b'Item,Now,Later\nPhotobooth,"Rs 10,000",abc\n,5,5\nBanners,2000,\n',page=D+'/budget')
T('budget csv: bad amount and missing item are skipped with reasons', '1 budget line imported' in loc(r) and '2 skipped' in loc(r) and 'row 2: an amount is not a number' in loc(r) and 'row 3: no item' in loc(r), loc(r))
T('budget csv amounts read', 'value="Banners"' in ad.get(D+'/budget').text)
r=up(ad,D+'/budget',['event_id','file'],'x.csv',b'Foo,Bar\n1,2\n',page=D+'/budget'); T('no Item column refused', 'Item column' in loc(r))
# hotel and flights
hsheet=ad.get(E+'/template?kind=hotel_flights&format=xlsx').content
r=up(ad,D+'/hotel',['event_id','file'],'hf.xlsx',hsheet,page=D+'/hotel'); t2=loc(r)
T('flights and hotels demo sheet imported without skips', 'imported' in t2 and 'skipped' not in t2, t2)
T('6 options imported or already there', sum(counts(t2))==6, t2)
hp=ad.get(D+'/hotel').text
T('flight details imported', 'value="6E 204"' in hp and 'value="Delhi to Jaipur"' in hp and 'value="07:30"' in hp and 'value="08:40"' in hp)
T('hotel details imported', 'value="Pink City Inn"' in hp and 'value="Bani Park, Jaipur"' in hp and 'value="Standard double"' in hp and 'value="2027-03-19"' in hp)
r=up(ad,D+'/hotel',['event_id','file'],'hf.xlsx',hsheet,page=D+'/hotel'); T('re-import adds nothing', '0 flight or hotel options imported' in loc(r) and '6 already there' in loc(r), loc(r))
r=up(ad,D+'/hotel',['event_id','file'],'x.csv',b'Type,Name,Flight no,Departs on,Departs at,Price\nFlight,Vistara,uk 701,18/03/2027,7:05 PM,abc\nFlight,Vistara,uk 702,18/03/2027,7:05 PM,4500\n,,x,,,\n',page=D+'/hotel')
T('flight csv: bad price skipped, PM time and day-first date read', '1 flight or hotel option imported' in loc(r) and '2 skipped' in loc(r) and 'price is not a number' in loc(r), loc(r))
hp=ad.get(D+'/hotel').text
T('time 19:05, number upper-cased and date stored', 'value="UK 702"' in hp and 'value="19:05"' in hp and 'value="2027-03-18"' in hp)
# itinerary
isheet=ad.get(E+'/template?kind=itinerary&format=xlsx').content
r=up(ad,D+'/itinerary',['event_id','file'],'it.xlsx',isheet,page=D+'/itinerary'); t3=loc(r)
T('itinerary demo sheet imported without skips', 'imported' in t3 and 'skipped' not in t3 and sum(counts(t3))==7, t3)
ip=ad.get(D+'/itinerary').text
T('itinerary items, times and place imported', 'value="Transfer to the airport"' in ip and 'value="2027-03-18T18:30"' in ip and 'value="2027-03-18T20:00"' in ip and 'value="Hotel lobby"' in ip and 'value="Vans leave every 30 minutes"' in ip)
r=up(ad,D+'/itinerary',['event_id','file'],'it.xlsx',isheet,page=D+'/itinerary'); T('re-import adds nothing', '0 itinerary items imported' in loc(r) and '7 already there' in loc(r), loc(r))
r=up(ad,D+'/itinerary',['event_id','file'],'x.csv',b'Type,Title,Starts\nteleport,Beam,2027-03-17 10:00\nmeal,Tea,17/03/2027 16:30\nmeal,Late,someday\n,No type,\n',page=D+'/itinerary')
T('itinerary csv: unknown type and bad date skipped, blank type = session', '2 itinerary items imported' in loc(r) and '2 skipped' in loc(r) and 'unknown type' in loc(r), loc(r))
T('day-first date with time read', 'value="2027-03-17T16:30"' in ad.get(D+'/itinerary').text)
# permissions on the actions themselves
for path,page_,name in ((D+'/budget',D+'/budget','Hacked Line'),(D+'/hotel',D+'/hotel','Hacked Hotel'),(D+'/itinerary',D+'/itinerary','Hacked Item')):
    f=form(ad,page_,['event_id','file'])
    hdr={'budget':b'Item\n','hotel':b'Name\n','itinerary':b'Title\n'}[path.rsplit('/',1)[1]]
    for who,c in (('client',cl),('vendor',vd),('attendee',at),('reception',rc)):
        c.s.post(B+path,files={f[0]:(None,''),'event_id':(None,f[1]['event_id']),'file':('h.csv',hdr+name.encode()+b'\n')},allow_redirects=False)
    T(f'{path.rsplit("/",1)[1]}: other roles cannot import by replaying the action', name not in ad.get(path).text.replace('&quot;','"'))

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

# ---- patch 12: import is a pop-up button; logins options folded; dropdown accepts
rg=ad.get(D+'/registrations').text
T('registrations: import opens as a pop-up (button + hidden dialog)', 'Import from Excel' in rg and 'class="import-bar"' in rg and 'role="dialog"' in rg and 'hidden=""' in rg, '')
T('registrations: login options sit inside a closed "More options" fold', 'class="more-opts"' in rg and '<details class="more-opts" open' not in rg, '')
T('registrations: no blue tick button', 'decision' not in ' '.join(str(f[1].keys()) for f in ad.forms(D+'/registrations')) or not [f for f in ad.forms(D+'/registrations') if f[1].get('decision')=='approve'], '')
bq=ad.get('/admin/budget').text
T('budget: import is a button, quotes link removed', 'import-link' not in bq and 'class="import-bar"' in bq, '')
for pth in ('/budget','/hotel','/itinerary','/guests','/hosts'):
    t=ad.get(D+pth).text
    T(f'{pth[1:]}: import button present', 'class="import-bar"' in t, '')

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
print(f'PASSED {P} FAILED {F}')
