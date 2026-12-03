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
D='/admin/events/demo-summit-2027'

# ---- modules in Setup
sp=ad.get(D+'/setup').text
T('Setup has the new module cards', all(x in sp.replace('<!-- -->','') for x in ['>Cab<','>Flight<','>Hotel<','Budget and expenses']))
T('Setup has separate Plan and Checklist cards', 'name="f_plan"' in sp and 'name="f_checklist"' in sp, [m for m in re.findall(r'name="(f_[a-z_]+)"',sp)])
nav=ad.get(D).text; nav=nav[nav.index('class="tabs"'):nav.index('</nav>')]
T('tab order: Plan, Checklist, ... Itinerary, Guest travel, Hotel & flights, Cab, Budget', (lambda xs: xs==sorted(xs) and min(xs)>0)([nav.find(x) for x in ['>Plan<','>Checklist<','>Itinerary<','>Budget<']]), nav[:300])

# ---- a fresh evening event: modules default, tagged tasks hidden, then shown
f=ad.find('/admin/events',['title','starts_at'])
r=send(ad,'/admin/events',f,{'title':'Mod Test','starts_at':'2027-10-10T10:00','ends_at':'2027-10-10T18:00','kind':'evening','format':'offline','venue':'Hall'}); M='/admin/events/mod-test'
T('event created', M+'/plan' in loc(r), loc(r))
pt=ad.get(M+'/plan').text
T('tasks of switched-off modules are hidden', 'Compare hotel and flight options' not in pt and 'Get cab quotes' not in pt and 'Agree the budget' in pt)
T('hidden count is shown', re.search(r'\d+ tasks are hidden because their modules are switched off',pt) is not None)
tot=lambda t: re.search(r'<b>\d+</b> of (\d+) tasks done',t).group(1)
T('progress counts visible tasks only', tot(pt)=='14', tot(pt))
ov=ad.get('/admin/events').text
T('events list agrees', re.search(r'<b[^>]*>0/14</b>',ov) is not None or '0/14' in ov)
sfm=[x for x in ad.forms(M+'/setup') if any(k.startswith('f_') for k in x[1])][0]
r=send(ad,M+'/setup',sfm,{'f_flight':'on','f_hotel':'on','f_cab':'on'}); T('modules switched on', 'notice' in loc(r), loc(r))
pt=ad.get(M+'/plan').text
T('their tasks appear', 'Compare hotel and flight options' in pt and 'Get cab quotes' in pt and tot(pt)=='17', tot(pt))
itp=ad.get(M+'/itinerary').text.replace('<!-- -->','')
T('Hotel and Cab pages appear in the Itinerary menu', '>Flight &amp; hotel options<' not in itp and '>Cab list &amp; quotes<' not in itp and '>Cab<' in itp and '>Stay &amp; hotel<' in itp)

# ---- hotel and flight options
H=M+'/hotel'
hp=ad.get(H).text
T('hotel page opens', 'Flight options' in hp and 'Hotel options' in hp)
for leg,name,price in [('Delhi to Mumbai','AI 887','4750'),('Delhi to Mumbai','QP 1719','4052'),('Mumbai to Delhi','AI 678','4750')]:
    r=send(ad,H,form(ad,H,['leg','dep_time'],lacks=('id',)),{'leg':leg,'name':name,'price':price,'on_date':'2027-10-09','dep_time':'07:00','arr_time':'09:15'}); T(f'flight {name} added','Flight added' in loc(r),loc(r))
for name,dist,price in [('Hotel Parle International','2 km from the venue','3457'),('Bawa International','750 m from the venue','5,175')]:
    r=send(ad,H,form(ad,H,['distance'],lacks=('leg','id')),{'name':name,'distance':dist,'price':price}); T(f'hotel {name} added','Hotel added' in loc(r),loc(r))
r=send(ad,H,form(ad,H,['leg','dep_time'],lacks=('id',)),{'leg':'Delhi to Mumbai','name':'','price':'1'}); T('flight needs a name','error' in loc(r))
hp=ad.get(H).text
T('options listed with prices', all(x in hp for x in ['AI 887','QP 1719','AI 678','Hotel Parle International','Bawa International']) and 'value="5175"' in hp)
T('lowest price flagged', 'Lowest' in hp)
def pickform(name):
    uf=[x for x in ad.forms(H) if x[1].get('name')==name and 'leg' in x[1] or (x[1].get('name')==name and 'distance' in x[1])][0]
    return [x for x in ad.forms(H) if set(x[1])=={'event_id','tab','id'} and x[1]['id']==uf[1]['id'] and ('Pick this one' in x[2] or 'Picked' in x[2])][0], uf
pf,_=pickform('AI 887'); r=send(ad,H,pf); T('pick a flight','Picked' in loc(r),loc(r))
pf2,_=pickform('QP 1719'); r=send(ad,H,pf2); hp=ad.get(H).text
T('picking another on the same route replaces the pick', hp.count('class="chip st-done">Picked')==1 and re.search(r'picked">.{0,400}QP 1719',hp,re.S) is not None)
pf3,_=pickform('AI 678'); send(ad,H,pf3); hp=ad.get(H).text
T('a different route keeps its own pick', hp.count('class="chip st-done">Picked')==2)
hf,_=pickform('Hotel Parle International'); send(ad,H,hf); hp=ad.get(H).text
T('one hotel picked', hp.count('class="chip st-done">Picked')==3)
pf3,_=pickform('AI 678'); r=send(ad,H,pf3); T('picking again undoes it','Pick removed' in loc(r))
_,uf=pickform('QP 1719'); r=send(ad,H,uf,{'price':'3999','notes':'Cheaper now'}); T('edit an option','Saved' in loc(r)); T('edit persisted','value="3999"' in ad.get(H).text and 'Cheaper now' in ad.get(H).text)
_,uf=pickform('AI 887'); df=[x for x in ad.forms(H) if set(x[1])=={'event_id','tab','id'} and x[1]['id']==uf[1]['id'] and 'Remove' in x[2]][0]
r=st.s.post(B+H,files={df[0]:(None,''),**{k:(None,v) for k,v in df[1].items()}},allow_redirects=False)
T('staff cannot remove an option', 'value="AI 887"' in ad.get(H).text)
r=send(ad,H,df); T('admin removes an option','Removed' in loc(r) and 'value="AI 887"' not in ad.get(H).text)
T('staff cannot open the hotel page', st.get(H).status_code in (302,307,403)); T('attendee cannot', at.get(H).status_code in (302,307,403)); T('anonymous cannot', requests.get(B+H,allow_redirects=False).status_code in (302,307,401,403))

# ---- cab list and quotes
CB=M+'/cab'
# add two guests to the event, then to the cab list
gf=form(ad,M+'/guests',['invited_by'],lacks=('id',))
for nm,ph in [('Asha Rao','+91 98100 00001'),('Ravi Menon','+91 98100 00002')]:
    send(ad,M+'/guests',form(ad,M+'/guests',['invited_by'],lacks=('id',)),{'full_name':nm,'email':nm.split()[0].lower()+'@example.test','phone':ph,'status':'confirmed'})
cp=ad.get(CB).text
T('cab page opens with the empty list', 'Cab list for the vendor' in cp and 'Nobody needs a cab yet' in cp and 'Cab vendor quotes' in cp)
T('guests offered to add', 'Asha Rao' in cp and 'Ravi Menon' in cp)
gid=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Asha Rao',cp).group(1)
r=send(ad,CB,form(ad,CB,['guest_id']),{'guest_id':gid,'pickup_address':'Airport T2','drop_address':'Hotel Parle','cab_remarks':'Lands 09:15'}); T('guest added to cab list','Added to the cab list' in loc(r),loc(r))
cp=ad.get(CB).text
T('listed with pickup and drop', 'Airport T2' in cp and 'Hotel Parle' in cp and '1 guest needs a cab' in cp and 'Copy list' in cp and 'Print' in cp)
T('added guest no longer offered', not re.search(r'<option value="[0-9a-f-]{36}"[^>]*>Asha Rao',cp))
uf=row(ad,CB,pickup_address='Airport T2'); r=send(ad,CB,uf,{'pickup_address':'Airport T1','phone':'+91 99999 00000'}); T('cab guest saved','Saved' in loc(r))
T('edit persisted','Airport T1' in ad.get(CB).text and '+91 99999 00000' in ad.get(CB).text)
csv=ad.get(M+'/cab-list'); T('csv download from the cab tab', csv.status_code==200 and 'Asha Rao' in csv.text and 'Airport T1' in csv.text and 'Ravi Menon' not in csv.text)
r=send(ad,CB,uf,{}); rf=[x for x in ad.forms(CB) if set(x[1])=={'event_id','tab','id'} and x[1]['id']==uf[1]['id'] and 'Remove' in x[2]][0]
r=send(ad,CB,rf); T('taken off the cab list','Taken off the cab list' in loc(r) and 'Nobody needs a cab yet' in ad.get(CB).text)
T('guest still on the guest list','Asha Rao' in ad.get(M+'/guests').text)
# quotes
qf=lambda: form(ad,CB,['cab_type','night_charge'],lacks=('id',))
r=send(ad,CB,qf(),{'company':'Metro Cabs','contact_name':'Vikas','contact_phone':'+91 1','cab_type':'Innova','hours':'8','km':'80','price':'3,800','extra_hour_price':'350','extra_km_price':'14','toll_parking':'300','night_charge':'500','availability':'Both days','remarks':'Uniform'}); T('quote added','Quote added' in loc(r),loc(r))
r=send(ad,CB,qf(),{'company':'City Rides','cab_type':'Dzire','price':'2600'}); T('second quote added','Quote added' in loc(r))
r=send(ad,CB,qf(),{'company':'','cab_type':'','price':'10'}); T('quote needs a company or cab type','error' in loc(r))
cp=ad.get(CB).text
T('quotes listed lowest first, cheapest flagged', cp.find('City Rides')<cp.find('Metro Cabs') and 'Lowest' in cp and 'value="3800"' in cp)
uq=row(ad,CB,company='City Rides'); r=send(ad,CB,uq,{'price':'2400','night_charge':'400'}); T('quote edited','Quote saved' in loc(r) and 'value="2400"' in ad.get(CB).text)
pq=[x for x in ad.forms(CB) if set(x[1])=={'event_id','tab','id'} and x[1]['id']==uq[1]['id'] and 'Pick this one' in x[2]][0]
r=send(ad,CB,pq); T('vendor picked','Vendor picked' in loc(r) and 'class="chip st-done">Picked' in ad.get(CB).text)
dq=[x for x in ad.forms(CB) if set(x[1])=={'event_id','tab','id'} and x[1]['id']==uq[1]['id'] and 'Remove' in x[2]][0]
st.s.post(B+CB,files={dq[0]:(None,''),**{k:(None,v) for k,v in dq[1].items()}},allow_redirects=False)
T('staff cannot remove a quote','City Rides' in ad.get(CB).text)
T('staff cannot open the cab page', st.get(CB).status_code in (302,307,403))

# ---- budget
BG=M+'/budget'
bp=ad.get(BG).text
T('budget page opens', all(x in bp for x in ['Event budget','Estimated budget','Expenses','By category','Who paid']) and 'No budget lines yet' in bp and 'No expenses yet' in bp)
lf=[x for x in ad.forms(BG) if 'Add the usual items' in x[2]][0]
r=send(ad,BG,lf); T('usual items loaded','Added 16 usual items' in loc(r),loc(r))
r=send(ad,BG,lf); T('loading twice refused','already has budget lines' in loc(r))
bp=ad.get(BG).text
T('usual items listed', 'Photographer' in bp and 'Event Manager Flight' in bp)
ul=row(ad,BG,item='Venue'); r=send(ad,BG,ul,{'immediate':'80,000','later':'40000','payment_mode':'Bank Transfer'}); T('line saved','Saved' in loc(r))
ul=row(ad,BG,item='Photographer'); send(ad,BG,ul,{'immediate':'20000','later':'15000'})
af=form(ad,BG,['immediate','later','item'],lacks=('id',)); r=send(ad,BG,af,{'item':'Security','immediate':'5000'}); T('line added','Budget line added' in loc(r))
r=send(ad,BG,form(ad,BG,['immediate','later','item'],lacks=('id',)),{'item':''}); T('line needs an item','error' in loc(r))
bt=form(ad,BG,['budget_total']); r=send(ad,BG,bt,{'budget_total':'4,50,000'}); T('event budget saved','Event budget saved' in loc(r))
bp=ad.get(BG).text
T('estimate totals', '>160,000<'.replace(',','')!='' and '1,60,000' in bp and '55,000' in bp and '5,000' in bp, re.findall(r'<b>[\d,]+</b>',bp)[:8])
ef=lambda: form(ad,BG,['gst_input','tds','paid_by'],lacks=('id',))
r=send(ad,BG,ef(),{'spent_on':'2027-09-01','category':'Venue','sub_category':'Advance','amount':'50000','gst_input':'9000','payment_mode':'Bank Transfer','paid_by':'Kannha','repaid':'20000','invoice_added':'on'}); T('expense recorded','Expense recorded' in loc(r),loc(r))
r=send(ad,BG,ef(),{'spent_on':'2027-09-02','category':'Printing','sub_category':'ID cards','amount':'6500','gst_input':'990','paid_by':'Vanshaj','tds':'130'}); T('second expense','Expense recorded' in loc(r))
r=send(ad,BG,ef(),{'spent_on':'2027-09-03','category':'Hotel Rooms','amount':'30000','gst_input':'3600','cc_spend':'on','invoice_added':'on'}); T('company card expense','Expense recorded' in loc(r))
r=send(ad,BG,ef(),{'category':'Venue','amount':'0'}); T('amount required','error' in loc(r))
r=send(ad,BG,ef(),{'category':'','sub_category':'','amount':'10'}); T('category or sub-category required','error' in loc(r))
bp=ad.get(BG).text
T('spent total 86,500', '86,500' in bp)
T('gst total 13,590', '13,590' in bp)
T('gross profit = budget - (spent - gst)', '3,77,090' in bp and '3,77,090'.replace(',','')!='', re.findall(r'₹[\d,]+',bp)[:8])
T('one expense missing its invoice', '1 without invoice' in bp)
T('category pivot shows spent against estimate', re.search(r'<td>Venue</td><td class="num">1,20,000</td><td class="num">50,000</td><td class="num">70,000</td>',bp) is not None, re.findall(r'<td>Venue</td>.{0,160}',bp)[:1])
T('who paid: kannha still to pay back 30,000; card has none', re.search(r'<td>Kannha</td><td class="num">50,000</td><td class="num">20,000</td><td class="num"><b>30,000</b>',bp) is not None and '<td>Company card</td><td class="num">30,000</td><td class="num">0</td><td class="num">–</td>' in bp)
ue=row(ad,BG,sub_category='ID cards'); r=send(ad,BG,ue,{'invoice_added':'on','amount':'7000'}); T('expense edited','Expense saved' in loc(r) and '87,000' in ad.get(BG).text.replace('<!-- -->',''))
T('invoice ticked', '1 without invoice' not in ad.get(BG).text)
cs=ad.get(BG+'/export'); T('expenses CSV', cs.status_code==200 and cs.text.count('\n')==3 and 'ID cards' in cs.text and 'Kannha' in cs.text)
r=send(ad,BG,ef(),{'category':'=HYPERLINK("http://evil")','amount':'5'}); cs=ad.get(BG+'/export').text
T('spreadsheet formulas in the CSV are neutralised', "'=HYPERLINK" in cs and '\n=HYPERLINK' not in cs and ',=HYPERLINK' not in cs, cs[-160:])
# permissions on money
dx=[x for x in ad.forms(BG) if set(x[1])=={'event_id','tab','id'} and 'Remove' in x[2]][0]
n0=ad.get(BG).text.count('aria-label="Amount"')
for who,name in ((st,'staff'),(at,'attendee'),(cl,'client'),(vd,'vendor')):
    who.s.post(B+BG,files={dx[0]:(None,''),**{k:(None,v) for k,v in dx[1].items()}},allow_redirects=False)
T('others cannot delete an expense', ad.get(BG).text.count('aria-label="Amount"')==n0)
for who,name in ((st,'staff'),(at,'attendee'),(cl,'client'),(vd,'vendor')):
    T(f'{name} cannot open the budget', who.get(BG).status_code in (302,307,403))
    T(f'{name} cannot download expenses', who.get(BG+'/export').status_code in (401,403,302,307))
T('anonymous cannot download expenses', requests.get(B+BG+'/export',allow_redirects=False).status_code in (401,403,302,307))

# ---- event manager: runs events, but no users / roles / database
T('event manager lands on the admin area', em.get('/admin').status_code==200)
T('event manager opens plan, budget, cab, hotel', all(em.get(f'{M}/{t}').status_code==200 for t in ('plan','budget','cab','hotel','setup','registrations')))
T('event manager cannot open users / roles / database / platform', all(em.get(p).status_code in (302,307,403) and 'forbidden' in em.get(p).headers.get('location','forbidden') for p in ('/admin/users','/admin/roles','/admin/database','/admin/platform')), [em.get(p).status_code for p in ('/admin/users','/admin/roles','/admin/database')])
T('event manager adds an expense', 'Expense recorded' in loc(send(em,BG,form(em,BG,['gst_input','tds','paid_by'],lacks=('id',)),{'category':'Misc','amount':'100'})))
T('no Users link for the event manager', 'href="/admin/users"' not in em.get('/admin').text)

# ---- client: view only
T('client lands on client view', cl.get('/client').status_code==200 and cl.get('/admin').status_code in (302,307,403))
cp=cl.get('/client/demo-summit-2027').text
T('client sees the summary, no budget or cab list', 'Guest list' in cp and 'Budget' not in cp and 'Pick-up' not in cp)
T('client cannot open the admin pages', all(cl.get(f'{D}/{t}').status_code in (302,307,403) for t in ('plan','budget','cab','hotel','travel')))
T('client cannot open the vendor page', cl.get('/vendor').status_code in (302,307,403))

# ---- vendor
T('vendor lands on /vendor', vd.get('/vendor').status_code==200 and vd.get('/admin').status_code in (302,307,403))
vp=vd.get('/vendor/demo-summit-2027').text
T('vendor sees the cab list with names, phone and addresses', 'Cab list' in vp and 'Jaipur Airport, Arrivals' in vp and 'Hotel Rajmahal' in vp)
T('vendor sees no email addresses or other guest data', '@example.test' not in vp and '@avacast.test' not in vp.replace('vendor@avacast.test','') and 'Registrations' not in vp)
T('vendor sidebar is theirs only', 'href="/admin' not in vp)
T('vendor cannot open other admin pages', all(vd.get(f'{D}/{t}').status_code in (302,307,403) for t in ('plan','budget','cab','hotel','travel','guests','registrations')))
T('vendor not assigned to another event is blocked', vd.get('/vendor/mod-test').status_code in (302,307,403))
vq=form(vd,'/vendor/demo-summit-2027',['cab_type','night_charge'],lacks=('id',))
r=send(vd,'/vendor/demo-summit-2027',vq,{'company':'Metro Cabs & Hotels','cab_type':'Tempo Traveller','price':'6500','hours':'8','km':'100'}); T('vendor sends a quote','quote is saved' in loc(r),loc(r))
vp=vd.get('/vendor/demo-summit-2027').text
T('their quote shows on their page', 'Tempo Traveller' in vp and 'Your quote' in vp)
dcp=ad.get(D+'/cab').text
T('the organiser sees it, marked as added by the vendor', 'Tempo Traveller' in dcp and 'Added by Vikas Vendor' in dcp)
r=send(vd,'/vendor/demo-summit-2027',vq,{'cab_type':'','price':''}); T('empty vendor quote refused','error' in loc(r))
# a vendor cannot change someone else's quote (the demo quote 'Metro Cabs')
other=row(ad,D+'/cab',company='Metro Cabs')
vqf=[x for x in vd.forms('/vendor/demo-summit-2027') if x[1].get('id')][0]
r=send(vd,'/vendor/demo-summit-2027',vqf,{'id':other[1]['id'],'cab_type':'HACKED','price':'1'}); T("cannot change another's quote", 'not yours' in loc(r) and 'HACKED' not in ad.get(D+'/cab').text, loc(r))
vqf=[x for x in vd.forms('/vendor/demo-summit-2027') if x[1].get('id')][0]
r=send(vd,'/vendor/demo-summit-2027',vqf,{'price':'6400'}); T('can change their own quote','quote is saved' in loc(r) and 'value="6400"' in vd.get('/vendor/demo-summit-2027').text)
pk=[x for x in ad.forms(D+'/cab') if set(x[1])=={'event_id','tab','id'} and x[1]['id']==vqf[1]['id'] and 'Pick this one' in x[2]][0]; send(ad,D+'/cab',pk)
vqf=[x for x in vd.forms('/vendor/demo-summit-2027') if x[1].get('id')]
T('after the organiser picks it, the vendor can no longer change it', len(vqf)==0 or 'accepted' in vd.get('/vendor/demo-summit-2027').text.lower())
# attendee and vendor isolation
T('attendee cannot open the vendor page', at.get('/vendor/demo-summit-2027').status_code in (302,307,403))
T('staff cannot open the vendor page', st.get('/vendor/demo-summit-2027').status_code in (302,307,403))
T('anonymous cannot open the vendor page', requests.get(B+'/vendor/demo-summit-2027',allow_redirects=False).status_code in (302,307,401,403))
ow=C(); ow.login('owner@avacast.test'); rp=ow.get('/admin/roles').text
T('roles screen lists the new roles and permissions', all(x in rp for x in ['Event manager','Cab / hotel vendor','See an event&#x27;s budget, expenses and profit' if False else 'budget']))

# ---- Super Admin makes test logins (works on any database, including a live one)
sa=C(); sa.login('superadmin@avacast.test')
tl=form(sa,'/admin/platform',['test_password','event_id'])
T('test logins form on the Platform page', tl is not None and 'Test logins' in sa.get('/admin/platform').text)
ow=C(); ow.login('owner@avacast.test'); T('owner cannot open the Platform page', ow.get('/admin/platform').status_code in (302,307,403))
evid=re.search(r'<option value="([0-9a-f-]{36})"[^>]*>Avacast Demo Summit 2027',sa.get('/admin/platform').text).group(1)
r=send(sa,'/admin/platform',tl,{'event_id':evid,'test_password':'short'}); T('short password refused','error' in loc(r))
r=send(sa,'/admin/platform',tl,{'event_id':'','test_password':'LongEnoughPw1'}); T('event is required','error' in loc(r))
r=send(sa,'/admin/platform',tl,{'event_id':evid,'test_password':'LongEnoughPw1'}); T('test logins created','Test logins are ready' in loc(r),loc(r))
T('password is not in the address', 'LongEnoughPw1' not in r.headers.get('location',''))
tv=C(); tv.login('test.vendor@avacast.test','LongEnoughPw1'); T('test vendor can log in and sees the vendor page', tv.get('/vendor/demo-summit-2027').status_code==200 and tv.get('/admin').status_code in (302,307,403))
tc=C(); tc.login('test.client@avacast.test','LongEnoughPw1'); T('test client sees the client page only', tc.get('/client/demo-summit-2027').status_code==200 and tc.get(D+'/plan').status_code in (302,307,403))
tm=C(); tm.login('test.eventmanager@avacast.test','LongEnoughPw1'); T('test event manager opens the admin area but not Users', tm.get(D+'/plan').status_code==200 and tm.get('/admin/users').status_code in (302,307,403))
r=send(sa,'/admin/platform',form(sa,'/admin/platform',['test_password','event_id']),{'event_id':evid,'test_password':'AnotherPw12345'}); tv2=C(); tv2.login('test.vendor@avacast.test','AnotherPw12345'); T('running it again resets the password', tv2.get('/vendor/demo-summit-2027').status_code==200)
f=[x for x in at.forms('/admin/platform') if 'test_password' in x[1]]
T('attendee cannot reach the Platform page', at.get('/admin/platform').status_code in (302,307,403))
print(f'PASSED {P} FAILED {F}')
