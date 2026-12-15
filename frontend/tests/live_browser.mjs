// Actual Next production browser smoke; mock Auth session, actual Java SSE + CI PostgreSQL.
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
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
 await page.goto('http://127.0.0.1:3000');
 await page.getByRole('heading',{name:'Access your unit'}).waitFor();
 await page.evaluate(s=>localStorage.setItem('sb-127-auth-token',JSON.stringify(s)),session);
 insert(3,60.01);
 await page.reload();
 await page.locator('.v2-hero-value').filter({hasText:'60.01'}).waitFor({timeout:20000});
 await page.getByText('SIMULATED TELEMETRY · NOT PHYSICAL READINGS',{exact:false}).waitFor();
 await page.getByText('STREAM CONNECTED',{exact:false}).waitFor({timeout:10000});
 assert.equal(await page.locator('.weather-metric').count(),6);
 await page.getByRole('heading',{name:'Oil in motion'}).waitFor();
 await page.locator('.twin-viewport[data-renderer="ready"],.twin-viewport[data-renderer="fallback"]').waitFor({timeout:20000});
 await page.getByRole('button',{name:'Viscosity branch',exact:true}).click();
 await page.getByText('Capillary measurement',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Hot sensor',exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 insert(4,61.25);
 await page.locator('.v2-hero-value').filter({hasText:'61.25'}).waitFor({timeout:15000});
 await page.getByRole('button',{name:'Scientific analysis'}).click();
 await page.getByRole('button',{name:'Load history'}).click();
 await page.getByRole('status').filter({hasText:'4 archived samples'}).waitFor({timeout:15000});
 await page.getByRole('button',{name:'Predictive maintenance'}).click();
 await page.getByRole('button',{name:'Check data readiness'}).click();
 await page.getByText('0 usable measurement pairs / 4 samples examined',{exact:false}).waitFor({timeout:15000});
 assert.equal(await page.getByRole('button',{name:'Generate prediction — model not qualified'}).isDisabled(),true);
 await page.getByRole('button',{name:'Live overview'}).click();
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(errors,[]);
 console.log('PASS: production Next app, auth gate, seeded test session, database-to-SSE-to-render update, navigation, mobile width');
}finally{await browser.close()}
