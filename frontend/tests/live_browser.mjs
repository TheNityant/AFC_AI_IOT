// Actual Next production browser smoke with mock Supabase Auth, Java SSE and CI PostgreSQL.
import {chromium} from 'playwright';
import {readFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const tokens=JSON.parse(readFileSync('/tmp/afc-ci-tokens.json','utf8'));
const token=tokens.guest;
const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
const user={id:claims.sub,aud:'authenticated',role:'authenticated',is_anonymous:true,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
const session={access_token:token,token_type:'bearer',expires_in:600,expires_at:claims.exp,refresh_token:'ci-guest-refresh',user};
function insert(sequence,hot){
 const sql="set role authenticated; select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false); insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',"+sequence+",now(),'simulated',"+ "'"+JSON.stringify({hotC:hot,coldC:50,viscosityC:55,ambientC:29,p1Bar:1.2,p2Bar:0.9,flowLpm:2.5,viscosityMpaS:45,waterActivity:null,fanOn:true})+"');";
 execFileSync('psql',['-v','ON_ERROR_STOP=1','-c',sql],{stdio:'ignore'});
}
const machine='20000000-0000-0000-0000-000000000001';
function sql(query){
 return execFileSync('psql',['-qAt','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'}).trim();
}
function asViewer(query){
 return sql("set local role authenticated; set local \"request.jwt.claim.sub\" = '"+claims.sub+"'; set local \"request.jwt.claims\" = '{\"is_anonymous\":true}'; "+query);
}

sql("delete from public.machine_oil_cycles where device_id='"+machine+"'");
const pairingCode=sql("select public.afc_issue_machine_sticker_code('"+machine+"')");
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const authHeaders={
  'Access-Control-Allow-Origin':'http://127.0.0.1:3000',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'apikey, authorization, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer',
 };
 let guestSignups=0;
 await page.route('http://127.0.0.1:8765/auth/v1/user',route=>route.fulfill({json:user,headers:authHeaders}));
 await page.route('http://127.0.0.1:8765/auth/v1/signup',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:authHeaders});
  assert.equal(route.request().postDataJSON().email,undefined);
  guestSignups++;
  return route.fulfill({json:session,headers:authHeaders});
 });
 await page.route('http://127.0.0.1:8765/rest/v1/rpc/**',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:authHeaders});
  const method=new URL(route.request().url()).pathname.split('/').at(-1);
  if(method==='afc_list_machines'){
   const rows=asViewer("select coalesce(json_agg(t),'[]') from public.afc_list_machines() t");
   return route.fulfill({json:JSON.parse(rows),headers:authHeaders});
  }
  if(method==='afc_redeem_pairing_code'){
   assert.equal(route.request().postDataJSON().pair_code,pairingCode.replaceAll('-',''));
   return route.fulfill({json:asViewer("select public.afc_redeem_pairing_code('"+pairingCode+"')"),headers:authHeaders});
  }
  if(method==='afc_start_oil_cycle'){
   const body=route.request().postDataJSON();
   const cycle=sql("select id from public.machine_oil_cycles where device_id='"+machine+"' and ended_at is null");
   assert.equal(body.machine,machine);
   assert.equal(body.machine_name,'Bench rig fresh oil');
   assert.ok(body.rated===500 || body.rated===300);
   assert.equal(body.expected_cycle,cycle||null);
   const answer=asViewer("select public.afc_start_oil_cycle('"+machine+"','Bench rig fresh oil',"+body.rated+","+(cycle?"'"+cycle+"'":"null")+")");
   return route.fulfill({json:answer,headers:authHeaders});
  }
  if(method==='afc_list_oil_refills'){
   assert.equal(route.request().postDataJSON().machine,machine);
   const rows=asViewer("select coalesce(json_agg(r),'[]') from public.afc_list_oil_refills('"+machine+"') r");
   return route.fulfill({json:JSON.parse(rows),headers:authHeaders});
  }
  if(method==='afc_record_oil_refill'){
   const {machine:target,expected_cycle,liters,memo}=route.request().postDataJSON();
   assert.equal(target,machine);
   assert.equal(expected_cycle,sql("select id from public.machine_oil_cycles where device_id='"+machine+"' and ended_at is null"));
   assert.equal(liters,0.75);
   assert.equal(memo,'Topped up after inspection');
   return route.fulfill({json:asViewer("select public.afc_record_oil_refill('"+machine+"','"+expected_cycle+"',0.75,'Topped up after inspection')"),headers:authHeaders});
  }
  if(method==='afc_leave_guest_machines')
   return route.fulfill({json:asViewer("select public.afc_leave_guest_machines()"),headers:authHeaders});
  throw Error('Unexpected Supabase RPC '+method);
 });
 await page.goto('http://127.0.0.1:3000/#pair='+pairingCode);
 await page.getByRole('heading',{name:'Open a machine'}).waitFor();
 assert.equal(await page.getByLabel('Email',{exact:true}).count(),0);
 await page.getByRole('button',{name:'Open machine',exact:true}).click();
 await page.getByRole('heading',{name:'Set up your machine'}).waitFor();
 await page.getByLabel('Machine name').fill('Bench rig fresh oil');
 await page.getByLabel('Rated oil life (operating hours)').fill('500');
 await page.getByRole('button',{name:'Start oil cycle'}).click();
 await page.getByRole('button',{name:'Bench rig fresh oil · Switch machine'}).waitFor();
 const originalCycle=sql("select id from public.machine_oil_cycles where device_id='"+machine+"' and ended_at is null");
 await page.getByRole('button',{name:'Refill oil',exact:true}).click();
 await page.getByRole('heading',{name:'Refill oil',exact:true}).waitFor();
 await page.getByLabel('Volume added (litres, optional)').fill('0.750');
 await page.getByLabel('Refill note (optional)').fill('Topped up after inspection');
 await page.getByRole('button',{name:'Record refill'}).click();
 await page.getByText('Refill recorded. Oil-cycle age and rated service life were not reset.').waitFor();
 assert.equal(sql("select id from public.machine_oil_cycles where device_id='"+machine+"' and ended_at is null"),originalCycle);
 assert.equal(sql("select count(*) from public.machine_oil_refills where cycle_id='"+originalCycle+"'"),'1');
 insert(3,60.01);
 assert.equal(guestSignups,1);
 await page.locator('.v2-hero-value').filter({hasText:'60.01'}).waitFor({timeout:20000});
 await page.getByText('SIMULATED TELEMETRY · NOT PHYSICAL READINGS',{exact:false}).waitFor();
 await page.getByText('TELEMETRY CONNECTED',{exact:false}).waitFor({timeout:10000});
 assert.equal(await page.locator('.weather-metric').count(),5);
 await page.getByRole('region',{name:'Oil measurements'}).waitFor();
 await page.locator('.meter-temperature').getByText('PT100 · T1').waitFor();
 await page.locator('.meter-particles').getByText('Awaiting calibrated particle sensor').waitFor();
 assert.equal(await page.locator('.meter-pressure .pressure-row').count(),2);
 await page.locator('.meter-water').getByText('Awaiting sensor').waitFor();
 assert.ok((await page.locator('.meter-viscosity .meter-reading').innerText()).includes('45.0000'));
 const waterCard = await page.locator('.meter-water').boundingBox();
 const particleCard = await page.locator('.meter-particles').boundingBox();
 const viscosityCard = await page.locator('.meter-viscosity').boundingBox();
 assert.ok(waterCard && particleCard && viscosityCard &&
   Math.abs(waterCard.y - particleCard.y) <= 1 && waterCard.width > viscosityCard.width &&
   Math.abs(waterCard.width - particleCard.width) <= 1, 'the bottom cards share the wider row');

 await page.getByRole('heading',{name:'Hydraulic circuit'}).waitFor();
 await page.locator('.twin-viewport[data-renderer="ready"],.twin-viewport[data-renderer="fallback"]').waitFor({timeout:20000});
 if(await page.locator('.twin-viewport').getAttribute('data-renderer')==='ready'){
   assert.equal(await page.locator('.twin-labels').getAttribute('data-all'),'true');
   assert.equal(await page.locator('.twin-labels>span').count(),9);
   await page.locator('.twin-labels').getByText('P1 · IN').waitFor();
   await page.locator('.twin-labels').getByText('PT100 · T2').waitFor();
   await page.getByRole('button',{name:'P1 pressure',exact:true}).click();
   await page.getByText('Upstream pressure · P1',{exact:true}).waitFor();
 }
 await page.getByRole('button',{name:'Viscosity branch',exact:true}).click();
 await page.getByText('Capillary measurement',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Hot sensor',exact:true}).click();
 if(await page.locator('.twin-viewport').getAttribute('data-renderer')==='ready') await page.getByRole('button',{name:'Reset camera'}).click();
 assert.equal(await page.locator('.shell').getAttribute('data-theme'),'light');
 const colorPreview=page.getByRole('combobox',{name:'Thermal color preview'});
 await colorPreview.selectOption('cool');
 assert.equal(await page.locator('.shell').getAttribute('data-appearance'),'cool');
 await page.getByText('Color preview only',{exact:false}).waitFor();
 mkdirSync('/tmp/afc-visual',{recursive:true});
 await page.screenshot({path:'/tmp/afc-visual/overview-cool.png',fullPage:true,animations:'disabled'});
 await colorPreview.selectOption('warm');
 assert.equal(await page.locator('.shell').getAttribute('data-appearance'),'warm');
 await page.screenshot({path:'/tmp/afc-visual/overview-warm.png',fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Return to live colors'}).click();
 assert.equal(await page.locator('.shell').getAttribute('data-preview'),'false');
 await page.getByRole('button',{name:'Switch to dark theme'}).click();
 assert.equal(await page.locator('.shell').getAttribute('data-theme'),'dark');
 await page.getByRole('button',{name:'Switch to light theme'}).click();
 assert.equal(await page.locator('.shell').getAttribute('data-theme'),'light');
 await page.getByRole('button',{name:'30',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'30',exact:true}).getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'Expand 3D view'}).click();
 await page.locator('.twin-expanded').waitFor();
 await page.keyboard.press('Escape');
 await page.locator('.twin-expanded').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 mkdirSync('/tmp/afc-visual',{recursive:true});
 await page.screenshot({path:'/tmp/afc-visual/overview-desktop.png',fullPage:true,animations:'disabled'});
 await page.locator('.measurement-deck').screenshot({path:'/tmp/afc-visual/measurements-desktop.png',animations:'disabled'});

 insert(4,61.25);
 await page.locator('.v2-hero-value').filter({hasText:'61.25'}).waitFor({timeout:15000});
 await page.getByRole('button',{name:'Collapse sidebar'}).click();
 assert.equal(await page.locator('.shell').getAttribute('data-nav-compact'),'true');
 await page.getByRole('button',{name:'Expand sidebar'}).click();
 await page.getByRole('button',{name:'Scientific analysis'}).click();
 await page.locator('.science-empty').getByText('No water activity readings',{exact:true}).waitFor();
 assert.equal(await page.locator('.scientific-workspace .plot').count(),4);
 await page.screenshot({path:'/tmp/afc-visual/scientific-desktop.png',fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Load history'}).click();
 await page.getByRole('status').filter({hasText:'2 archived samples'}).waitFor({timeout:15000});
 await page.getByRole('button',{name:'Predictive maintenance'}).click();
 await page.getByRole('button',{name:'Run model replay'}).click();
 await page.getByRole('status').filter({hasText:'50 model scores'}).waitFor({timeout:20000});
 await page.getByText(/Poor oil · Worsening/).waitFor();
 await page.getByText('0 hrs',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Live overview'}).click();
 await page.setViewportSize({width:390,height:844});
 await page.locator('.measurement-deck').screenshot({path:'/tmp/afc-visual/measurements-mobile.png',animations:'disabled'});
 await page.locator('.twin-viewport[data-renderer="ready"],.twin-viewport[data-renderer="fallback"]').waitFor({timeout:20000});
 await page.locator('.twin-viewport').scrollIntoViewIfNeeded();
 if(await page.locator('.twin-viewport').getAttribute('data-renderer')==='ready') await page.locator('.twin-canvas canvas[data-frame="ready"]').waitFor();
 await page.locator('.twin-viewport').screenshot({path:'/tmp/afc-visual/mobile-model.png'});
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:'/tmp/afc-visual/overview-mobile.png',fullPage:true,animations:'disabled'});
 for(const width of [360,390,430,768,1024,1366]){
  await page.setViewportSize({width,height:width<500?844:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal overflow at '+width);
  assert.equal(await page.locator('.weather-metric').count(),5);
  if(width<=900){
   await page.getByRole('button',{name:'Open dashboard menu'}).click();
   const drawer=page.getByRole('dialog',{name:'Dashboard menu'});
   await drawer.waitFor();
   assert.ok((await drawer.getByRole('button',{name:'Scientific analysis'}).boundingBox())?.height>=44);
   if(width===390)await page.screenshot({path:'/tmp/afc-visual/dashboard-mobile-menu.png',animations:'disabled'});
   await page.keyboard.press('Escape');
   await drawer.waitFor({state:'hidden'});
  }else{
   await page.locator('.dashboard-sidebar').waitFor();
  }
  await page.screenshot({path:'/tmp/afc-visual/overview-'+width+'.png',fullPage:true,animations:'disabled'});
 }
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Open dashboard menu'}).click();
 await page.getByRole('dialog',{name:'Dashboard menu'}).getByRole('button',{name:'Scientific analysis'}).click();
 await page.getByRole('button',{name:'Load history'}).waitFor();
 await page.getByRole('button',{name:'Open dashboard menu'}).click();
 await page.getByRole('dialog',{name:'Dashboard menu'}).getByRole('button',{name:'Live overview'}).click();
 await page.locator('.twin-viewport[data-renderer="ready"],.twin-viewport[data-renderer="fallback"]').waitFor({timeout:20000});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await page.getByRole('button',{name:'Replace oil'}).click();
 await page.getByLabel('Machine name').fill('Bench rig fresh oil');
 await page.getByLabel('Rated oil life (operating hours)').fill('300');
 assert.equal(await page.getByRole('button',{name:'Start oil cycle'}).isDisabled(),true);
 const checkBox=page.locator('.oil-confirmation input[type="checkbox"]');
 const checkBounds=await checkBox.boundingBox();
 const captionBounds=await page.locator('.oil-confirmation span').boundingBox();
 assert.ok(checkBounds&&captionBounds&&checkBounds.x+checkBounds.width<=captionBounds.x+1,'checkbox must align left of text');
 assert.ok(Math.abs(checkBounds.y-captionBounds.y)<18,'checkbox must share the text row');
 await page.getByLabel('I confirm the oil has been physically replaced.').check();
 await page.getByRole('button',{name:'Start oil cycle'}).click();
 await page.getByRole('button',{name:'Bench rig fresh oil · Switch machine'}).waitFor();
 await page.getByText('AWAITING TELEMETRY',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Open dashboard menu'}).click();
 await page.getByRole('dialog',{name:'Dashboard menu'}).getByRole('button',{name:'Predictive maintenance'}).click();
 await page.locator('.replay-process-idle').waitFor();
 assert.equal(await page.locator('.replay-process-step').count(),4);
 const replayPath=/\/api\/v1\/machines\/[^/]+\/oil-replay/;
 await page.route(replayPath,async route=>{
   if(route.request().method()!=='GET')return route.continue();
   await new Promise(resolve=>setTimeout(resolve,1100));
   return route.continue();
 });
 await page.getByRole('button',{name:'Run model replay'}).click();
 await page.locator('.replay-process-working').waitFor();
 await page.getByRole('button',{name:'Evaluating historical data'}).waitFor();
 assert.equal(await page.locator('.oil-replay-chart').count(),0);
 await page.getByRole('status').filter({hasText:'30 model scores'}).waitFor({timeout:20000});
 await page.locator('.replay-process-complete').waitFor();
 await page.getByText('Model response received').waitFor();
 assert.equal(await page.locator('.oil-replay-chart').count(),1);
 await page.unroute(replayPath);
 await page.route(replayPath,async route=>{
   if(route.request().method()!=='GET')return route.continue();
   return route.fulfill({status:403,body:'',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:3000'}});
 });
 await page.getByRole('button',{name:'Run replay again'}).click();
 await page.getByRole('alert').getByText('Machine access was refused',{exact:false}).waitFor();
 await page.locator('.replay-process-error').waitFor();
 assert.equal(await page.locator('.oil-replay-chart').count(),0);
 await page.unroute(replayPath);
 
 const guestPage=await browser.newPage({viewport:{width:390,height:844}});
 guestPage.on('pageerror',e=>errors.push(e.message));
 const secondToken=tokens.guestSecond;
 const secondClaims=JSON.parse(Buffer.from(secondToken.split('.')[1],'base64url').toString());
 sql("insert into auth.users(id) values ('"+secondClaims.sub+"') on conflict do nothing");
 const secondUser={...user,id:secondClaims.sub};
 const secondSession={...session,user:secondUser,access_token:secondToken,expires_at:secondClaims.exp};
 let secondSignups=0;
 await guestPage.route('http://127.0.0.1:8765/auth/v1/user',route=>route.fulfill({json:secondUser,headers:authHeaders}));
 await guestPage.route('http://127.0.0.1:8765/auth/v1/signup',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:authHeaders});
  secondSignups++;
  return route.fulfill({json:secondSession,headers:authHeaders});
 });
 await guestPage.route('http://127.0.0.1:8765/rest/v1/rpc/**',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:authHeaders});
  const method=new URL(route.request().url()).pathname.split('/').at(-1);
  const prefix="set local role authenticated; set local \"request.jwt.claim.sub\" = '"+secondClaims.sub+"'; set local \"request.jwt.claims\" = '{\"is_anonymous\":true}'; ";
  if(method==='afc_redeem_pairing_code'){
   assert.equal(route.request().postDataJSON().pair_code,pairingCode.replaceAll('-',''));
   return route.fulfill({json:sql(prefix+"select public.afc_redeem_pairing_code('"+pairingCode+"')"),headers:authHeaders});
  }
  if(method==='afc_list_machines'){
   const rows=sql(prefix+"select coalesce(json_agg(t),'[]') from public.afc_list_machines() t");
   return route.fulfill({json:JSON.parse(rows),headers:authHeaders});
  }
  throw Error('Unexpected second-guest RPC '+method);
 });
 await guestPage.goto('http://127.0.0.1:3000/#pair='+pairingCode);
 await guestPage.getByRole('button',{name:'Open machine',exact:true}).click();
 await guestPage.getByRole('button',{name:'Bench rig fresh oil · Switch machine'}).waitFor({timeout:20000});
 assert.equal(await guestPage.getByRole('button',{name:'Replace oil',exact:true}).count(),1);
 assert.equal(secondSignups,1);
 await guestPage.reload();
 await guestPage.getByRole('button',{name:'Bench rig fresh oil · Switch machine'}).waitFor({timeout:15000});
 assert.equal(secondSignups,1);
 await guestPage.close();
 assert.deepEqual(errors,[]);
 console.log('PASS: permanent QR reused by separate operator, first oil setup, refill and replacement, sensor labels and machine-scoped API, UI and responsive navigation');
}finally{await browser.close()}
