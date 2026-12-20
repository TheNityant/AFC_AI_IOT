import json, os, time, urllib.request, urllib.error, subprocess
base='http://127.0.0.1:10000'
tokens=json.load(open('/tmp/afc-ci-tokens.json'))
def call(path,token=None,method='GET',extra=None):
 headers=dict(extra or {})
 if token: headers['Authorization']='Bearer '+token
 req=urllib.request.Request(base+path,headers=headers,method=method)
 try:
  with urllib.request.urlopen(req,timeout=5) as r: return r.status,r.read(),{k.lower():v for k,v in r.headers.items()}
 except urllib.error.HTTPError as e: return e.code,e.read(),{k.lower():v for k,v in e.headers.items()}
for i in range(90):
 try:
  if call('/healthz')[0]==200: break
 except OSError: pass
 time.sleep(1)
else: raise AssertionError('live readiness did not become healthy')
for name in ['nonmember','writer','wrongAudience','expired','wrongIssuer']:
 assert call('/api/v1/telemetry/history',tokens[name])[0] in (401,403),name
assert call('/api/v1/telemetry/history')[0]==401
assert call('/api/v1/telemetry/history',tokens['memberEC'])[0]==200
code,body,_=call('/api/v1/telemetry/latest',tokens['member'])
assert code==200 and json.loads(body)['payload']['hotC']==58.42,(code,body)
code,body,_=call('/api/v1/telemetry/history',tokens['member'])
assert code==200 and len(json.loads(body))==1
code,_,headers=call('/api/v1/telemetry/history',method='OPTIONS',extra={'Origin':'http://127.0.0.1:3000','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'})
assert code==200 and headers.get('access-control-allow-origin')=='http://127.0.0.1:3000',(code,headers)
assert call('/api/v1/telemetry/history',method='OPTIONS',extra={'Origin':'https://wrong.example','Access-Control-Request-Method':'GET'})[0]==403
req=urllib.request.Request(base+'/api/v1/telemetry/stream',headers={'Authorization':'Bearer '+tokens['member']})
with urllib.request.urlopen(req,timeout=15) as stream:
 assert 'text/event-stream' in stream.headers['Content-Type']
 def next_sample():
  event=''
  while True:
   line=stream.readline().decode()
   if not line: raise AssertionError('stream disconnected')
   if line.startswith('data:'): event+=line[5:].strip()
   if not line.strip() and event: return json.loads(event)
 assert next_sample()['payload']['hotC']==58.42
 subprocess.run(['psql','-v','ON_ERROR_STOP=1','-c',"""insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',2,now(),'simulated','{"hotC":59.25}')"""],check=True)
 assert next_sample()['payload']['hotC']==59.25
print('PASS: live container readiness, JWT and membership denial, CORS, database read, SSE replay and new row')

from datetime import datetime,timezone,timedelta
from urllib.parse import urlencode
now=datetime.now(timezone.utc)
q={'from':(now-timedelta(hours=1)).isoformat(),'to':(now+timedelta(seconds=2)).isoformat(),'limit':1}
path='/api/v1/telemetry/range?'
assert call(path+urlencode(q))[0]==401
assert call(path+urlencode(q),tokens['writer'])[0]==403
code,body,_=call(path+urlencode(q),tokens['member'])
p=json.loads(body)
assert code==200 and p['storage']=='database' and p['samples'][0]['payload']['hotC']==59.25 and p['nextCursor'],(code,p)
q.update(beforeTime=p['nextCursor']['sampledAt'],beforeId=p['nextCursor']['id'])
code,body,_=call(path+urlencode(q),tokens['member'])
p=json.loads(body)
assert code==200 and p['samples'][0]['payload']['hotC']==58.42 and p['nextCursor'] is None,(code,p)
q['limit']=1001
assert call(path+urlencode(q),tokens['member'])[0]==400
code,body,_=call('/api/v1/intelligence/readiness',tokens['member'])
p=json.loads(body)
assert code==200 and p['status']=='MODEL_NOT_QUALIFIED' and p['validMeasurements']==0 and p['prediction'] is None,(code,p)
assert call('/api/v1/intelligence/readiness',tokens['nonmember'])[0]==403
print('PASS: persisted range pagination, limits, authorization, private inference readiness')

machine='20000000-0000-0000-0000-000000000001'
scoped='/api/v1/machines/'+machine
assert call(scoped+'/telemetry')[0]==401
assert call(scoped+'/telemetry',tokens['nonmember'])[0]==403
assert call(scoped+'/telemetry',tokens['member'])[0]==409
subprocess.run(['psql','-v','ON_ERROR_STOP=1','-c',f"insert into public.machine_oil_cycles(device_id,rated_hours,started_at) select '{machine}',500,sampled_at from public.telemetry_samples where device_id='{machine}' and sequence=2"],check=True)
code,body,_=call(scoped+'/telemetry',tokens['member'])
assert code==200 and [s['payload']['hotC'] for s in json.loads(body)]==[59.25],(code,body)
assert call(scoped+'/telemetry?cycleId=20000000-0000-0000-0000-000000000999',tokens['member'])[0]==409
assert call(scoped+'/range?'+urlencode({'from':q['from'],'to':q['to']}),tokens['member'])[0]==200
cycle_id = subprocess.check_output(['psql', '-At', '-c',
    f"select id from public.machine_oil_cycles where device_id='{machine}' and ended_at is null"], text=True).strip()
reading_path = scoped + '/oil-replay/reading?' + urlencode({'cycleId': cycle_id})
assert call(reading_path,tokens['nonmember'])[0]==403

def check_replay_reading(scenario):
    code, body, _ = call(reading_path, tokens['member'])
    assert code == 200, (code, body)
    reading = json.loads(body)
    sequence = int(reading['sequence'])
    assert 1 <= sequence <= 50
    sql = f"select fps_v, icm_rh, icm_pc14 from public.oil_demo_replays where scenario='{scenario}' and sequence={sequence}"
    row = subprocess.check_output(['psql', '-At', '-c', sql], text=True).strip()
    viscosity, humidity, particles = map(float, row.split('|'))
    assert reading['viscosityCp'] == viscosity, reading
    assert reading['simulatedWaterPpm'] == humidity * 2, reading
    assert reading['relativeHumidityPercent'] == humidity, reading
    assert reading['particleCount14'] == particles, reading

assert call(scoped+'/oil-replay',tokens['nonmember'])[0]==403
assert call(scoped+'/oil-replay',tokens['member'])[0]==503
subprocess.run(['psql','-v','ON_ERROR_STOP=1','-c',f"select public.afc_select_oil_replay('{machine}','good_stable')"],check=True)
check_replay_reading('good_stable')
code,body,_=call(scoped+'/oil-replay?scenario=bad_worsening',tokens['member'])
replay=json.loads(body)
assert code==200 and len(replay['points'])==50 and replay['checkpointHours']==10,(code,replay)
assert replay['points'][0]['operatingHours']==10 and replay['points'][-1]['operatingHours']==500
first_source=subprocess.check_output(['psql','-At','-c',"select fps_temp from public.oil_replay_good_stable where sequence=1"],text=True)
assert replay['points'][0]['predictedOhOd']==float(first_source)
assert 'scenario' not in replay and 'csvRow' not in replay['points'][0]
subprocess.run(['psql','-v','ON_ERROR_STOP=1','-c',f"select public.afc_select_oil_replay('{machine}','bad_worsening')"],check=True)
check_replay_reading('bad_worsening')
code,body,_=call(scoped+'/oil-replay',tokens['member'])
bad_source=subprocess.check_output(['psql','-At','-c',"select fps_temp from public.oil_replay_bad_worsening where sequence=1"],text=True)
assert code==200 and json.loads(body)['points'][0]['predictedOhOd']==float(bad_source)
print('PASS: machine membership, active oil cycle, replay cadence and SQL-to-private-inference data flow')


guest='10000000-0000-0000-0000-000000000222'
guest_api=tokens['guest']
assert call(scoped+'/telemetry',guest_api)[0]==403
subprocess.run(['psql','-v','ON_ERROR_STOP=1','-c',f"insert into auth.users(id) values ('{guest}'); insert into public.machine_guest_members(device_id,user_id,expires_at) values ('{machine}','{guest}',now()+interval '1 hour')"],check=True)
assert call(scoped+'/telemetry',guest_api)[0]==200
code,body,_=call(scoped+'/oil-replay',guest_api)
assert code==200 and len(json.loads(body)['points'])==50,(code,body)
assert call('/api/v1/machines/20000000-0000-0000-0000-000000000002/oil-replay',guest_api)[0]==403
assert call('/api/v1/machines/20000000-0000-0000-0000-000000000002/telemetry',guest_api)[0]==403
assert call('/api/v1/telemetry/history',guest_api)[0]==403
subprocess.run(['psql','-v','ON_ERROR_STOP=1','-c',f"update public.machine_guest_members set expires_at=now()-interval '1 minute' where user_id='{guest}'"],check=True)
assert call(scoped+'/telemetry',guest_api)[0]==403
assert call(scoped+'/oil-replay',guest_api)[0]==403
print('PASS: guest machine telemetry and model replay require unexpired scoped grants')
