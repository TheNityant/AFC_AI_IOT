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
code,_,headers=call('/api/v1/telemetry/history',method='OPTIONS',extra={'Origin':'https://afc-ci.example','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'})
assert code==200 and headers.get('access-control-allow-origin')=='https://afc-ci.example',(code,headers)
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
