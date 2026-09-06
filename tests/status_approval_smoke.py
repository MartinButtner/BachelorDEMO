import json,subprocess,urllib.request,urllib.error,uuid
base='http://localhost:8082';patient=None

def call(path,body=None,method=None):
    req=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req,timeout=20) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:return e.code,json.load(e)
try:
    status,p=call('/api/patients',{'fakeIdentifier':'SYNTHETIC-STATUS-TEST','displayName':'Synthetic status test','birth':'','address':'','phone':'','email':''})
    assert status==200,p
    patient=p['id'];prefix=f'/api/patients/{patient}'
    call(prefix+'/odontogram/26',{'status':'filling','surfaces':{'mesial':'filling'}},'PUT')
    draft={'draftId':str(uuid.uuid4()),'note':{'providerInitials':'TEST','serviceCode':'','subjective':'Syntetisk test','objective':'Statusundersøgelse. Tand +6: caries distalt.','assessment':'','plan':'Syntetisk plan'},'teeth':[{'number':26,'status':'caries','surfaces':{'distal':'caries'}},{'number':46,'status':'missing','surfaces':{}}]}
    status,note=call(prefix+'/status-examinations',draft);assert status==200,(status,note)
    _,teeth=call(prefix+'/odontogram');tooth=next(t for t in teeth if t['number']==26)
    assert tooth['notation']=='+6' and tooth['status']=='caries'
    assert tooth['surfaces']=={'mesial':'filling','distal':'caries'},tooth
    assert next(t for t in teeth if t['number']==46)['status']=='missing'
    status,retry=call(prefix+'/status-examinations',draft);assert status==200 and retry['id']==note['id']
    _,notes=call(prefix+'/notes');assert len(notes)==1
    _,history=call(prefix+'/odontogram/46/history');assert len(history)==1
    _,ledger=call(prefix+'/ledger');assert len(ledger)==0
    broken={**draft,'draftId':str(uuid.uuid4()),'teeth':[draft['teeth'][0],{'number':49,'status':'missing','surfaces':{}}]}
    status,_=call(prefix+'/status-examinations',broken);assert status==400
    _,after=call(prefix+'/notes');assert len(after)==1
    _,after_teeth=call(prefix+'/odontogram');assert teeth==after_teeth
    print('PASS approval: journal + two teeth, preserves unmentioned surfaces, retry without duplicates, no billing, rejects invalid batch without partial changes')
finally:
    if patient:
        sql='BEGIN;\n'+''.join(f'DELETE FROM clinical."{t}" WHERE "PatientId" = :\'patient_id\';\n' for t in ['ToothChanges','Teeth','JournalNotes','LedgerLines','AccessEvents','PatientProfiles'])+'DELETE FROM clinical."Patients" WHERE "Id" = :\'patient_id\';\nCOMMIT;\n'
        subprocess.run(['docker','compose','exec','-T','postgres','psql','-U','prototype','-d','dental','-v','ON_ERROR_STOP=1','-v',f'patient_id={patient}'],input=sql,text=True,check=True,stdout=subprocess.DEVNULL)
        print('Removed only the synthetic test patient and its test records')
