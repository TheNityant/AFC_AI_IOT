// Actual Next production browser smoke with mock Supabase Auth, Java SSE and CI PostgreSQL.
import {chromium} from 'playwright';
import {readFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const token=JSON.parse(readFileSync('/tmp/afc-ci-tokens.json','utf8')).memberEC;
const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
const user={id:claims.sub,aud:'authenticated',role:'authenticated',email:'viewer@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
const session={access_token:token,token_type:'bearer',expires_in:600,expires_at:claims.exp,refresh_token:'ci-only-unused-refresh',user};
function insert(sequence,hot){
 const sql="set role authenticated; select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false); insert into public.telemetry_samples(device_id,boot_id,sequence,sampled_at,source,payload) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',"+sequence+",now(),'simulated',"+ "'"+JSON.stringify({hotC:hot,coldC:50,viscosityC:55,ambientC:29,p1Bar:1.2,p2Bar:0.9,flowLpm:2.5,viscosityMpaS:45,waterActivity:null,fanOn:true})+"');";
 execFileSync('psql',['-v','ON_ERROR_STOP=1','-c',sql],{stdio:'ignore'});
}
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://127.0.0.1:8765/auth/v1/user',route=>route.fulfill({json:user,headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:3000'}}));
 const authHeaders={
  'Access-Control-Allow-Origin':'http://127.0.0.1:3000',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'apikey, authorization, content-type, x-client-info, x-supabase-api-version',
 };
 await page.route('http://127.0.0.1:8765/auth/v1/otp?**',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:authHeaders});
  assert.equal(new URL(route.request().url()).searchParams.get('redirect_to'),'http://127.0.0.1:3000');
  assert.equal(route.request().postDataJSON().create_user,false);
  assert.equal(route.request().postDataJSON().email,user.email);
  await route.fulfill({json:{},headers:authHeaders});
 });
 await page.route('http://127.0.0.1:8765/auth/v1/verify',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:authHeaders});
  const body=route.request().postDataJSON();
  assert.equal(body.email,user.email);
  assert.equal(body.type,'email');
  assert.equal(body.token,'123456');
  await route.fulfill({json:session,headers:authHeaders});
 });
 await page.goto('http://127.0.0.1:3000');
 await page.getByRole('heading',{name:'Access your unit'}).waitFor();
 await page.getByLabel('Email',{exact:true}).fill(user.email);
 await page.getByRole('button',{name:'Email me a sign-in link or code'}).click();
 await page.getByLabel('Code',{exact:true}).fill('123456');
 insert(3,60.01);
 await page.getByRole('button',{name:'Verify code'}).click();
 await page.locator('.v2-hero-value').filter({hasText:'60.01'}).waitFor({timeout:20000});
 await page.getByText('SIMULATED TELEMETRY · NOT PHYSICAL READINGS',{exact:false}).waitFor();
 await page.getByText('STREAM CONNECTED',{exact:false}).waitFor({timeout:10000});
 assert.equal(await page.locator('.weather-metric').count(),6);
 await page.getByRole('region',{name:'Oil measurements'}).waitFor();
 await page.locator('.meter-temperature .temp-channel').nth(3).waitFor();
 assert.equal(await page.locator('.meter-temperature .temp-channel').count(),4);
 assert.equal(await page.locator('.meter-pressure .pressure-row').count(),2);
 await page.locator('.meter-water').getByText('Awaiting sensor').waitFor();
 assert.ok((await page.locator('.meter-viscosity .meter-reading').innerText()).includes('45.0000'));
 assert.ok((await page.locator('.meter-flow .meter-reading').innerText()).includes('2.5000'));

 await page.getByRole('heading',{name:'Hydraulic circuit'}).waitFor();
 await page.locator('.twin-viewport[data-renderer="ready"],.twin-viewport[data-renderer="fallback"]').waitFor({timeout:20000});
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
 await page.getByRole('button',{name:'Ambient',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Ambient',exact:true}).getAttribute('aria-pressed'),'false');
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
 assert.equal(await page.locator('.scientific-workspace .plot').count(),5);
 await page.screenshot({path:'/tmp/afc-visual/scientific-desktop.png',fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Load history'}).click();
 await page.getByRole('status').filter({hasText:'4 archived samples'}).waitFor({timeout:15000});
 await page.getByRole('button',{name:'Predictive maintenance'}).click();
 await page.getByRole('button',{name:'Check data readiness'}).click();
 await page.getByText('0 usable measurement pairs / 4 samples examined',{exact:false}).waitFor({timeout:15000});
 assert.equal(await page.getByRole('button',{name:'Generate prediction — model not qualified'}).isDisabled(),true);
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
  assert.equal(await page.locator('.weather-metric').count(),6);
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
 assert.deepEqual(errors,[]);
 console.log('PASS: production Next app, auth gate, seeded test session, database-to-SSE-to-render update, navigation, mobile width');
}finally{await browser.close()}
