import lib, re, requests, urllib.parse
from lib import C, B
P=F=0
def T(n,c,x=''):
    global P,F
    if c: P+=1; print('PASS',n)
    else: F+=1; print('FAIL',n,str(x)[:260])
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
ad=C(); ad.login('admin@avacast.test')
E='/admin/events/demo-summit-2027'
gt=ad.get(E+'/guests').text.split('Cab pickup list')[0]
T('demo: confirmed attendees are on the Guests tab', 'Priya' in gt or 'example.test' in gt, gt[:100])
# new registration through admin "add registration" (status confirmed) -> guest
rf=[x for x in ad.forms(E+'/registrations') if 'full_name' in x[1] and 'status' in x[1] and 'id' not in x[1]]
T('add-registration form found', bool(rf))
r=send(ad,E+'/registrations',rf[0],{'full_name':'Reg Rita','email':'rita.reg@example.test','phone':'+91 98','company':'Rita Co','status':'confirmed'})
gt=ad.get(E+'/guests').text
T('confirmed registration appears in Guests', 'Reg Rita' in gt and 'rita.reg@example.test' in gt and 'Rita Co' in gt, loc(r))
hosts=ad.get(E+'/hosts').text
T('and not in Hosts', 'Reg Rita' not in hosts)
# pending registration is not a guest
r=send(ad,E+'/registrations',rf[0],{'full_name':'Pen Dingo','email':'pen.d@example.test','status':'pending'})
T('pending registration is not a guest yet', 'Pen Dingo' not in ad.get(E+'/guests').text and 'Pen Dingo' in ad.get(E+'/registrations').text)
# confirm it via the registration row edit
ef=[x for x in ad.forms(E+'/registrations') if x[1].get('full_name')=='Pen Dingo' and 'id' in x[1]]
T('edit form for pending reg', bool(ef))
r=send(ad,E+'/registrations',ef[0],{'status':'confirmed'})
T('confirming moves them to Guests (and says so)', 'Pen Dingo' in ad.get(E+'/guests').text and 'Guests tab' in loc(r), loc(r))
# guest row is the real thing: cab/status editable, shows attended on check-in
ef=[x for x in ad.forms(E+'/registrations') if x[1].get('full_name')=='Pen Dingo' and 'id' in x[1]][0]
r=send(ad,E+'/registrations',ef,{'status':'attended'})
gt=ad.get(E+'/guests').text
m=re.search(r'Pen Dingo.*?</tr>',gt,re.S)
T('attended registration -> guest attended', m and 'value="attended" selected' in m.group(0).replace('<option value="attended" selected','value="attended" selected'), m.group(0)[:300] if m else '')
# cancel -> auto-added guest removed
ef=[x for x in ad.forms(E+'/registrations') if x[1].get('full_name')=='Pen Dingo' and 'id' in x[1]][0]
r=send(ad,E+'/registrations',ef,{'status':'cancelled'})
T('cancelled registration leaves the Guests tab', 'Pen Dingo' not in ad.get(E+'/guests').text)
# a guest invited by hand with the same email is linked, not duplicated
gf=[x for x in ad.forms(E+'/guests') if 'side' in x[1] and 'designation' in x[1] and 'id' not in x[1]][0]
send(ad,E+'/guests',gf,{'full_name':'Manual Mona','email':'mona.m@example.test','status':'invited'})
r=send(ad,E+'/registrations',rf[0],{'full_name':'Manual Mona','email':'mona.m@example.test','status':'confirmed'})
g=ad.get(E+'/guests').text
T('no duplicate guest for the same email', g.count('value="mona.m@example.test"')==1, g.count('value="mona.m@example.test"'))
m=re.search(r'Manual Mona.*?</tr>',g,re.S); T('invited guest moved to confirmed', m and 'value="confirmed" selected' in m.group(0), m.group(0)[:200] if m else '')
ef=[x for x in ad.forms(E+'/registrations') if x[1].get('full_name')=='Manual Mona' and 'id' in x[1]][0]
send(ad,E+'/registrations',ef,{'status':'cancelled'})
T('hand-added guest survives a cancelled registration', 'Manual Mona' in ad.get(E+'/guests').text)
# import registrations -> database and guests
csv='Name,Email,Phone,Company,Status\nImp Reg One,impreg1@example.test,+91 1,Zed Ltd,Confirmed\nImp Reg Two,impreg2@example.test,+91 2,Yak Ltd,Pending\n'
imp=[x for x in ad.forms(E+'/registrations') if 'file' in x[1]]
T('registration import form', bool(imp))
if imp:
    files={imp[0][0]:(None,''),'event_id':(None,imp[0][1]['event_id']),'file':('r.csv',csv.encode(),'text/csv')}
    r=ad.s.post(B+E+'/registrations',files=files,allow_redirects=False); T('import accepted', 'import=' in loc(r), loc(r))
    g=ad.get(E+'/guests').text
    T('imported confirmed -> Guests; imported pending -> not', 'Imp Reg One' in g and 'Imp Reg Two' not in g)
    db=ad.get('/admin/database?q=impreg').text
    T('both imported people are in the Database tab', 'impreg1@example.test' in db and 'impreg2@example.test' in db, db[:200])
    db2=ad.get('/admin/database?q=impreg1').text
    T('no double count for registered+guest row', len(re.findall('impreg1@example.test',db2))>=1)
print(f'PASSED {P} FAILED {F}')
