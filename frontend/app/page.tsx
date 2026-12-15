'use client';
import {useEffect,useState,useMemo} from 'react';
import {thermalAppearance,type ThermalPreview} from '../lib/thermal-appearance';
import {Activity,Moon,Sun,LogOut,Radio,ShieldCheck,Menu} from 'lucide-react';
import dynamic from 'next/dynamic';
import {createClient, type Session} from '@supabase/supabase-js';
import {API,Sample,Payload,fmt,diff,numeric,mergeSamples,readStream} from '../lib/telemetry';
import Overview from './overview';
import DashboardNav,{type DashboardView} from './dashboard-nav';
const Scientific=dynamic(()=>import('./scientific'),{loading:()=> <div className="panel">Loading scientific tools…</div>});
const Archive=dynamic(()=>import('./archive'),{loading:()=> <div className="panel">Loading archive…</div>});
const Readiness=dynamic(()=>import('./readiness'),{loading:()=> <div className="panel">Loading intelligence tools…</div>});
const emptyPayload:Payload={};
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth=url&&key?createClient(url,key):null;
export default function Home(){
 const [samples,setSamples]=useState<Sample[]>([]),[connected,setConnected]=useState(false),[now,setNow]=useState(0),[mode,setMode]=useState<'overview'|'scientific'|'predict'>('overview'),[session,setSession]=useState<Session|null>(null),[email,setEmail]=useState(''),[otp,setOtp]=useState(''),[sent,setSent]=useState(false),[message,setMessage]=useState('');
 const [theme,setTheme]=useState<'dark'|'light'>('light');
 const [preview,setPreview]=useState<ThermalPreview>('auto');
 const [menuOpen,setMenuOpen]=useState(false),[compactNav,setCompactNav]=useState(false);
 useEffect(()=>{try{const saved=localStorage.getItem('afc-theme');if(saved==='dark'||saved==='light')setTheme(saved)}catch{}},[]);
 function toggleTheme(){const next=theme==='dark'?'light':'dark';setTheme(next);try{localStorage.setItem('afc-theme',next)}catch{}}
 useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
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
 const latest=samples.at(-1),p:Payload=latest?.payload??emptyPayload;
 const age=latest&&now?Math.max(0,(now-Date.parse(latest.sampledAt))/1000):null;
 const stale=!connected||age===null||age>5;
 const appearance=thermalAppearance(p.hotC,stale,mode==='overview'?preview:'auto');
 const recent=useMemo(()=>samples.slice(-90),[samples]);
 const prev=useMemo(()=>samples.findLast(s=>latest&&Date.parse(latest.sampledAt)-Date.parse(s.sampledAt)>=10000),[samples,latest]);
 const rate=prev&&latest&&numeric(p.hotC)&&numeric(prev.payload.hotC)?(p.hotC-prev.payload.hotC)*60000/(Date.parse(latest.sampledAt)-Date.parse(prev.sampledAt)):null;
 const condition=stale?'Waiting for current data':numeric(rate)&&rate<-.1?'Temperature falling':numeric(rate)&&rate>.1?'Temperature rising':'Thermal monitoring';
 async function signIn(){if(!auth)return;const {error}=await auth.auth.signInWithOtp({email,options:{shouldCreateUser:false}});setSent(!error);setMessage(error?.message||'Check your email for a code or link.');}
 async function verify(){if(!auth)return;const {error}=await auth.auth.verifyOtp({email,token:otp,type:'email'});setMessage(error?.message||'Signed in');}
 if(auth&&!session)return <main className="login"><div className="loginPanel"><div className="wordmark">AFC <span>intelligence</span></div><h1>Access your unit</h1><p>Sign in with your authorized email.</p><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><button onClick={signIn} disabled={!email}>Send sign-in code</button>{sent&&<><label>Code<input value={otp} onChange={e=>setOtp(e.target.value)} autoComplete="one-time-code"/></label><button onClick={verify} disabled={!otp}>Verify code</button></>}<p role="status">{message}</p></div></main>;
 return <main className="shell" data-theme={theme} data-view={mode} data-appearance={appearance} data-preview={mode==='overview'&&preview!=='auto'} data-nav-compact={compactNav}>
 <DashboardNav value={mode} open={menuOpen} onClose={()=>setMenuOpen(false)} compact={compactNav} onCompact={()=>setCompactNav(v=>!v)} onChange={(next:DashboardView)=>{setMenuOpen(false);if(next===mode)return;setMode(next);window.scrollTo({top:0,behavior:'instant'})}}/>
 <div className="dashboard-workspace">
 <header className="app-header"><div className="header-leading"><button className="mobile-menu-button" aria-label="Open dashboard menu" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={()=>setMenuOpen(true)}><Menu size={21}/></button><div className="brand-lockup"><div className="brand-symbol"><Activity size={20} strokeWidth={2}/></div><div><div className="wordmark">AFC <span>intelligence</span></div><div className="brand-sub">Hydraulic monitoring</div></div></div></div><div className="header-actions"><div className="status" data-stale={stale}><i className={stale?'stale':'live'}/>{stale?'STALE / CONNECTING':'STREAM CONNECTED'} <small>{age===null?'':age.toFixed(1)+'s old'}</small></div><button className="theme-button" aria-label={theme==='dark'?'Switch to light theme':'Switch to dark theme'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>{auth&&<button className="theme-button" aria-label="Sign out" onClick={()=>auth.auth.signOut()}><LogOut size={18}/></button>}</div></header>


 <div className="workspace-heading"><div className="workspace-title"><h1>{mode==='overview'?'System overview':mode==='scientific'?'Measurements and history':'Maintenance readiness'}</h1><p>{mode==='overview'?'Hydraulic oil monitoring':mode==='scientific'?'Live and archived telemetry':'Model qualification and data availability'}</p></div><div className="workspace-tools">{mode==='overview'&&<label className="appearance-control"><span>Thermal colors</span><select aria-label="Thermal color preview" value={preview} onChange={e=>setPreview(e.target.value as ThermalPreview)}><option value="auto">Follow readings</option><option value="cool">Cool preview</option><option value="warm">Warm preview</option></select></label>}<div className="source"><Radio size={14} aria-hidden="true"/>{latest?.source==='simulated'?'SIMULATED TELEMETRY · NOT PHYSICAL READINGS':latest?.source==='measured'?'MEASURED SOURCE · calibration not independently verified':'AWAITING TELEMETRY'} {latest&&' / '+latest.deviceId.slice(0,8)}</div></div></div>
 {mode==='overview'&&preview!=='auto'&&<div className="preview-notice" role="status">Color preview only — readings and equipment status are unchanged. <button onClick={()=>setPreview('auto')}>Return to live colors</button></div>}
 {mode==='overview'?<Overview p={p} recent={recent} stale={stale} rate={rate} condition={condition}/>:mode==='scientific'?<><Scientific samples={samples}/><Archive key={session?.user.id??'demo'} token={token}/></>:<Readiness key={session?.user.id??'demo'} token={token}/>}

 <footer><ShieldCheck size={14} aria-hidden="true"/> {stale?'Values may be outdated. ':''}Read-only monitoring. Display precision does not establish sensor accuracy.</footer></div></main>
}
