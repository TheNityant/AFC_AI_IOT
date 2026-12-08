'use client';
import {useEffect,useState,useMemo,useRef} from 'react';
import {createClient, type Session} from '@supabase/supabase-js';
import {API,Sample,Payload,fmt,diff,numeric,mergeSamples,readStream} from '../lib/telemetry';
import Scientific from './scientific';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth=url&&key?createClient(url,key):null;
const palettes=[[25,248,249,246],[40,218,237,225],[55,244,231,189],[70,249,202,156],[90,248,165,159]];
function palette(t:unknown,stale:boolean){
 if(stale||!numeric(t))return 'rgb(231,234,234)';
 let i=0;while(i<palettes.length-2&&t>palettes[i+1][0])i++;
 const a=palettes[i],b=palettes[i+1],p=Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0])));
 return 'rgb('+a.slice(1).map((v,j)=>Math.round(v+(b[j+1]-v)*p)).join(',')+')';
}
function Spark({values}:{values:(number|null|undefined)[]}){
 const valid=values.filter(numeric);if(valid.length<2)return <div className="emptySpark">Collecting samples</div>;
 const min=Math.min(...valid),max=Math.max(...valid),range=Math.max(max-min,0.000001);
 const d=values.map((v,i)=>numeric(v)?((i===0||!numeric(values[i-1]))?'M':'L')+(i*280/Math.max(1,values.length-1))+' '+(62-54*(v-min)/range):'').join(' ');
 return <svg className="spark" viewBox="0 0 280 70" aria-label="Recent trend"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>;
}
function Gauge({value,max=2}:{value:unknown;max?:number}){
 const n=numeric(value)?Math.min(1,Math.max(0,value/max)):0;
 return <svg className="gauge" viewBox="0 0 150 90"><path d="M15 75 A60 60 0 0 1 135 75" fill="none" stroke="#d5dedb" strokeWidth="12" strokeLinecap="round"/><path d="M15 75 A60 60 0 0 1 135 75" pathLength="100" strokeDasharray={n*100+' 100'} fill="none" stroke="#466b83" strokeWidth="12" strokeLinecap="round"/><path d={'M75 75 L'+(75-48*Math.cos(n*Math.PI))+' '+(75-48*Math.sin(n*Math.PI))} stroke="#263b40" strokeWidth="3"/><circle cx="75" cy="75" r="5" fill="#263b40"/></svg>;
}
function Fan({active}:{active:unknown}){return <svg className={'fan '+(active===true?'spinning':'')} viewBox="0 0 100 100" aria-label={active===true?'Fan reported on':active===false?'Fan reported off':'Fan state unknown'}><circle cx="50" cy="50" r="46" stroke="currentColor" fill="none" opacity=".25"/>{[0,90,180,270].map(a=><path key={a} transform={'rotate('+a+' 50 50)'} d="M50 50 C18 46 15 14 38 15 C60 15 67 37 50 50Z" fill="currentColor" opacity=".8"/>)}<circle cx="50" cy="50" r="8" fill="currentColor"/></svg>}
export default function Home(){
 const [samples,setSamples]=useState<Sample[]>([]),[connected,setConnected]=useState(false),[now,setNow]=useState(0),[mode,setMode]=useState<'overview'|'scientific'|'predict'>('overview'),[session,setSession]=useState<Session|null>(null),[email,setEmail]=useState(''),[otp,setOtp]=useState(''),[sent,setSent]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(timer)},[]);
 useEffect(()=>{if(!auth)return;let active=true;auth.auth.getSession().then(({data})=>{if(active)setSession(data.session)});const sub=auth.auth.onAuthStateChange((_e,s)=>{setSession(s)});return()=>{active=false;sub.data.subscription.unsubscribe()}},[]);
 const token=session?.access_token;
 useEffect(()=>{
   setSamples([]);setConnected(false);
   if(auth&&!token)return;
   const ac=new AbortController();let cancelled=false;
   const headers:Record<string,string>=token?{Authorization:'Bearer '+token}:{};
   async function connect(){let delay=500;
      while(!cancelled){
       try{
        const h=await fetch(API+'/api/v1/telemetry/history',{headers,signal:ac.signal,cache:'no-store'});
        if(!h.ok)throw Error('History unavailable '+h.status);
        const history=await h.json() as Sample[];if(cancelled)return;setSamples(old=>mergeSamples(old,history));
        const res=await fetch(API+'/api/v1/telemetry/stream',{headers,signal:ac.signal,cache:'no-store'});
        if(!res.ok)throw Error('Stream unavailable '+res.status);
        if(cancelled)return;setConnected(true);delay=500;
        await readStream(res,s=>{if(!cancelled)setSamples(old=>mergeSamples(old,[s]))});
       }catch{if(cancelled)return;}finally{if(!cancelled)setConnected(false);}
       await new Promise(resolve=>setTimeout(resolve,delay));delay=Math.min(delay*2,10000);
      }
   }
   void connect();return()=>{cancelled=true;ac.abort()};
 },[token]);
 const latest=samples.at(-1),p:Payload=latest?.payload??{};
 const age=latest&&now?Math.max(0,(now-Date.parse(latest.sampledAt))/1000):null;
 const stale=!connected||age===null||age>5;
 const recent=samples.slice(-90),delta=diff(p.p1Bar,p.p2Bar),cool=diff(p.hotC,p.coldC);
 const prev=samples.findLast(s=>latest&&Date.parse(latest.sampledAt)-Date.parse(s.sampledAt)>=10000);
 const rate=prev&&latest&&numeric(p.hotC)&&numeric(prev.payload.hotC)?(p.hotC-prev.payload.hotC)*60000/(Date.parse(latest.sampledAt)-Date.parse(prev.sampledAt)):null;
 const condition=stale?'Waiting for current data':numeric(p.hotC)&&p.hotC>=75?'Elevated demo temperature':numeric(rate)&&rate<-.1?'Temperature falling':numeric(rate)&&rate>.1?'Temperature rising':'Thermal monitoring';
 async function signIn(){if(!auth)return;const {error}=await auth.auth.signInWithOtp({email,options:{shouldCreateUser:false}});setSent(!error);setMessage(error?.message||'Check your email for a code or link.');}
 async function verify(){if(!auth)return;const {error}=await auth.auth.verifyOtp({email,token:otp,type:'email'});setMessage(error?.message||'Signed in');}
 if(auth&&!session)return <main className="login"><div className="loginPanel"><div className="wordmark">AFC <span>intelligence</span></div><h1>Access your unit</h1><p>Sign in with your authorized email.</p><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><button onClick={signIn} disabled={!email}>Send sign-in code</button>{sent&&<><label>Code<input value={otp} onChange={e=>setOtp(e.target.value)} autoComplete="one-time-code"/></label><button onClick={verify} disabled={!otp}>Verify code</button></>}<p role="status">{message}</p></div></main>;
 return <main className="shell" style={{backgroundColor:palette(p.hotC,stale)}}>
 <header><div className="wordmark">AFC <span>intelligence</span></div><div className="status"><i className={stale?'stale':'live'}/>{stale?'STALE / CONNECTING':'STREAM CONNECTED'} <small>{age===null?'':age.toFixed(1)+'s old'}</small>{auth&&<button onClick={()=>auth.auth.signOut()}>Sign out</button>}</div></header>
 <nav aria-label="Dashboard views">{(['overview','scientific','predict'] as const).map(m=><button key={m} className={mode===m?'selected':''} onClick={()=>setMode(m)}>{m==='overview'?'Live overview':m==='scientific'?'Scientific analysis':'Predictive maintenance'}</button>)}</nav>
 <div className="source">{latest?.source==='simulated'?'SIMULATED TELEMETRY · NOT PHYSICAL READINGS':latest?.source==='measured'?'MEASURED SOURCE · calibration not independently verified':'AWAITING TELEMETRY'} {latest&&' / '+latest.deviceId.slice(0,8)}</div>
 {mode==='overview'?<><section className="hero"><div><div className="eyebrow">{condition}</div><div className="heroValue">{fmt(p.hotC,2)}<span>°C</span></div><p>Hot oil temperature · {numeric(rate)?fmt(rate,2)+' °C/min':'Trend pending'}</p></div><div className="heroFan"><Fan active={stale?null:p.fanOn}/><span>{stale?'Unknown':p.fanOn===true?'Fixed-speed fan ON':p.fanOn===false?'Fan OFF':'Fan state unavailable'}</span></div></section>
 <section className="panel trend"><div className="panelHead"><h2>Thermal trend</h2><span>Recent samples</span></div><Spark values={recent.map(s=>s.payload.hotC)}/></section>
 <section className="cards">
 <article className="panel"><h2>Temperature</h2><div className="metric">{fmt(p.hotC)} <small>°C</small></div><div className="thermals">{[['Hot',p.hotC],['Cold',p.coldC],['Capillary',p.viscosityC],['Ambient',p.ambientC]].map(([label,v])=><div key={String(label)}><div className="therm"><div style={{height:(numeric(v)?Math.min(100,Math.max(0,v)):0)+'%'}}/></div><strong>{fmt(v,2)}°</strong><span>{label}</span></div>)}</div></article>
 <article className="panel purple"><h2>Viscosity</h2><div className="metric">{fmt(p.viscosityMpaS,4)} <small>mPa·s</small></div><Spark values={recent.map(s=>s.payload.viscosityMpaS)}/><p>Dynamic viscosity · reported value</p></article>
 <article className="panel"><h2>Differential pressure</h2><div className="metric">{fmt(delta,4)} <small>bar</small></div><Gauge value={delta}/><p>P1 {fmt(p.p1Bar,4)} · P2 {fmt(p.p2Bar,4)} bar</p></article>
 <article className="panel"><h2>Water activity</h2><div className="metric">{fmt(p.waterActivity,4)} <small>aw</small></div><div className="moisture" style={{background:'conic-gradient(#487c83 '+(numeric(p.waterActivity)?Math.min(100,Math.max(0,p.waterActivity*100)):0)+'%, #dce6e4 0)'}}><span>{fmt(p.waterActivity,3)}</span></div><p>Not water concentration</p></article>
 <article className="panel"><h2>Flow rate</h2><div className="metric">{fmt(p.flowLpm,4)} <small>L/min</small></div><div className={'flow '+(!stale&&numeric(p.flowLpm)&&p.flowLpm>0?'moving':'')}>› › › › ›</div><Spark values={recent.map(s=>s.payload.flowLpm)}/></article>
 <article className="panel"><h2>Cooling ΔT</h2><div className="metric">{fmt(cool,3)} <small>°C</small></div><div className="coolFan"><Fan active={stale?null:p.fanOn}/></div><p>Temperature reduction, not fan RPM</p></article>
 </section></>:mode==='scientific'?<Scientific samples={samples}/>:<section className="panel prediction"><h2>Predictive maintenance</h2><p>Historical samples in this session: {samples.length}. Model readiness is not yet established. The Python inference contract deliberately returns an unavailable state until a trained, validated model is registered.</p><button disabled>Generate prediction — model not qualified</button></section>}
 <footer>{stale?'Values may be outdated. ':''}Display precision is not sensor accuracy. Thermal color ranges are illustrative. No actuator control.</footer></main>
}
