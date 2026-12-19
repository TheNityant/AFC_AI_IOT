'use client';
import {useEffect,useState,useMemo,type ReactNode} from 'react';
import {thermalAppearance,type ThermalPreview} from '../lib/thermal-appearance';
import {Activity,Moon,Sun,LogOut,Radio,ShieldCheck,Menu} from 'lucide-react';
import dynamic from 'next/dynamic';
import {createClient, type Session} from '@supabase/supabase-js';
import {API,Sample,Payload,fmt,diff,numeric,mergeSamples,readStream} from '../lib/telemetry';
import Overview from './overview';
import DashboardNav,{type DashboardView} from './dashboard-nav';
import MachineAccess,{type Machine} from './machine-access';
import SignIn from './sign-in';
import GuestSignIn from './guest-sign-in';
const Scientific=dynamic(()=>import('./scientific'),{loading:()=> <div className="panel">Loading scientific tools…</div>});
const Archive=dynamic(()=>import('./archive'),{loading:()=> <div className="panel">Loading archive…</div>});
const Readiness=dynamic(()=>import('./readiness'),{loading:()=> <div className="panel">Loading intelligence tools…</div>});
const OilReplay=dynamic(()=>import('./oil-replay'));
const pairingEnabled=process.env.NEXT_PUBLIC_AFC_MACHINE_PAIRING==='true';
const guestEnabled=pairingEnabled&&process.env.NEXT_PUBLIC_AFC_GUEST_PAIRING==='true';
const emptyPayload:Payload={};
const url=process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
const auth=url&&key?createClient(url,key):null;
const authMisconfigured=!auth&&(Boolean(url||key)||process.env.NEXT_PUBLIC_VERCEL_ENV==='production');
export default function Home(){
 const [session,setSession]=useState<Session|null>(null);
 const [authReady,setAuthReady]=useState(!auth);
 const [guestEntry,setGuestEntry]=useState(false);
 const [manager,setManager]=useState(false);
 useEffect(()=>{
   if(!auth)return;
   const {data:{subscription}}=auth.auth.onAuthStateChange((_event,currentSession)=>{
     setSession(currentSession);
     setAuthReady(true);
   });
   return()=>subscription.unsubscribe();
 },[]);
 if(authMisconfigured || (pairingEnabled&&!auth))return <main className="login"><div className="loginPanel"><h1>Sign-in setup incomplete</h1><p>Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY for this deployment, then rebuild the site.</p></div></main>;
 if(!authReady)return <main className="login"><div className="loginPanel" role="status">Checking your session…</div></main>;
 if(auth&&guestEnabled&&!manager&&(!session||guestEntry))return <GuestSignIn client={auth}
   onBegin={()=>setGuestEntry(true)}
   onComplete={()=>setGuestEntry(false)}
   onManager={async()=>{
     if(session?.user.is_anonymous){
       const {error}=await auth.auth.signOut({scope:'local'});
       if(error)throw error;
     }
     setGuestEntry(false);
     setManager(true);
   }}/>;
 if(auth&&!session)return <SignIn auth={auth.auth} pairing={pairingEnabled}
   onBack={guestEnabled?()=>setManager(false):undefined}/>;
 if(auth&&session&&pairingEnabled)return <MachineAccess key={session.user.id} client={auth} viewer={session.user.id} guest={session.user.is_anonymous===true}>
   {(machine,controls,refresh)=><Dashboard key={machine.device_id+'-'+machine.cycle_id} session={session} machine={machine} controls={controls} onCycleChanged={refresh}/>}
 </MachineAccess>;
 return <Dashboard key={session?.user.id??'demo'} session={session}/>;
}

function Dashboard({session,machine,controls,onCycleChanged}:{session:Session|null;machine?:Machine;controls?:ReactNode;onCycleChanged?:()=>void}){
 const [samples,setSamples]=useState<Sample[]>([]),[connected,setConnected]=useState(false),[now,setNow]=useState(0),[mode,setMode]=useState<DashboardView>('overview');
 const [theme,setTheme]=useState<'dark'|'light'>('light');
 const [preview,setPreview]=useState<ThermalPreview>('auto');
 const [menuOpen,setMenuOpen]=useState(false),[compactNav,setCompactNav]=useState(false);
 const machineId=machine?.device_id;
 const cycleId=machine?.cycle_id;
 useEffect(()=>{try{const saved=localStorage.getItem('afc-theme');if(saved==='dark'||saved==='light')setTheme(saved)}catch{}},[]);
 function toggleTheme(){const next=theme==='dark'?'light':'dark';setTheme(next);try{localStorage.setItem('afc-theme',next)}catch{}}
 useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const token=session?.access_token;
 useEffect(()=>{
   setSamples([]);setConnected(false);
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
   async function pollMachine(id:string){
     let after:number|undefined;
     while(!cancelled){
       try {
         const query=new URLSearchParams(cycleId?{cycleId}:{});
         if(after!==undefined)query.set('after',String(after));
         const reply=await fetch(API+'/api/v1/machines/'+id+'/telemetry?'+query,{headers,signal:ac.signal,cache:'no-store'});
         if((reply.status===403||reply.status===409)&&!cancelled){
           setSamples([]);
           setConnected(false);
           onCycleChanged?.();
           return;
         }
         if(!reply.ok)throw Error('Machine telemetry unavailable ('+reply.status+')');
         const rows=await reply.json() as Sample[];
         if(cancelled)return;
         if(rows.length)after=rows.at(-1)!.id;
         setSamples(current=>rows.length?mergeSamples(current,rows):current);
         setConnected(true);
       } catch {
         if(!cancelled)setConnected(false);
       }
       if(!cancelled)await new Promise(resolve=>setTimeout(resolve,2000));
     }
   }
   if(machineId)void pollMachine(machineId);
   else void connect();
   return()=>{cancelled=true;ac.abort()};
 },[token,machineId,cycleId,onCycleChanged]);
 const latest=samples.at(-1),p:Payload=latest?.payload??emptyPayload;
 const age=latest&&now?Math.max(0,(now-Date.parse(latest.sampledAt))/1000):null;
 const stale=!connected||age===null||age>5;
 const appearance=thermalAppearance(p.hotC,stale,mode==='overview'?preview:'auto');
 const recent=useMemo(()=>samples.slice(-90),[samples]);
 const prev=useMemo(()=>samples.findLast(s=>latest&&Date.parse(latest.sampledAt)-Date.parse(s.sampledAt)>=10000),[samples,latest]);
 const rate=prev&&latest&&numeric(p.hotC)&&numeric(prev.payload.hotC)?(p.hotC-prev.payload.hotC)*60000/(Date.parse(latest.sampledAt)-Date.parse(prev.sampledAt)):null;
 const condition=stale?'Waiting for current data':numeric(rate)&&rate<-.1?'Temperature falling':numeric(rate)&&rate>.1?'Temperature rising':'Thermal monitoring';
 return <main className="shell" data-theme={theme} data-view={mode} data-appearance={appearance} data-preview={mode==='overview'&&preview!=='auto'} data-nav-compact={compactNav}>
 <DashboardNav value={mode} open={menuOpen} onClose={()=>setMenuOpen(false)} compact={compactNav} onCompact={()=>setCompactNav(v=>!v)} onChange={(next:DashboardView)=>{setMenuOpen(false);if(next===mode)return;setMode(next);window.scrollTo({top:0,behavior:'instant'})}}/>
 <div className="dashboard-workspace">
 <header className="app-header"><div className="header-leading"><button className="mobile-menu-button" aria-label="Open dashboard menu" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={()=>setMenuOpen(true)}><Menu size={21}/></button><div className="brand-lockup"><div className="brand-symbol"><Activity size={20} strokeWidth={2}/></div><div><div className="wordmark">AFC <span>intelligence</span></div><div className="brand-sub">Hydraulic monitoring</div></div></div></div><div className="header-actions"><div className="status" data-stale={stale}><i className={stale?'stale':'live'}/>{stale?'STALE / CONNECTING':machine?'TELEMETRY CONNECTED':'STREAM CONNECTED'} <small>{age===null?'':age.toFixed(1)+'s old'}</small></div><button className="theme-button" aria-label={theme==='dark'?'Switch to light theme':'Switch to dark theme'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>{auth&&!machine&&<button className="theme-button" aria-label="Sign out" onClick={()=>auth.auth.signOut()}><LogOut size={18}/></button>}</div></header>


 {controls}
 <div className="workspace-heading"><div className="workspace-title"><h1>{mode==='overview'?'System overview':mode==='scientific'?'Measurements and history':'Maintenance readiness'}</h1><p>{mode==='overview'?'Hydraulic oil monitoring':mode==='scientific'?'Live and archived telemetry':machine?'Experimental oil model replay':'Model qualification and data availability'}</p></div><div className="workspace-tools">{mode==='overview'&&<label className="appearance-control"><span>Thermal colors</span><select aria-label="Thermal color preview" value={preview} onChange={e=>setPreview(e.target.value as ThermalPreview)}><option value="auto">Follow readings</option><option value="cool">Cool preview</option><option value="warm">Warm preview</option></select></label>}<div className="source"><Radio size={14} aria-hidden="true"/>{latest?.source==='simulated'?'SIMULATED TELEMETRY · NOT PHYSICAL READINGS':latest?.source==='measured'?'MEASURED SOURCE · calibration not independently verified':'AWAITING TELEMETRY'} {latest&&' / '+latest.deviceId.slice(0,8)}</div></div></div>
 {mode==='overview'&&preview!=='auto'&&<div className="preview-notice" role="status">Color preview only — readings and equipment status are unchanged. <button onClick={()=>setPreview('auto')}>Return to live colors</button></div>}
 {mode==='overview'?<Overview p={p} recent={recent} stale={stale} rate={rate} condition={condition}/>:mode==='scientific'?<><Scientific samples={samples}/><Archive token={token} machine={machineId} cycleId={cycleId??undefined}/></>:machine&&token?<OilReplay cycleId={cycleId!} machine={machine.device_id} ratedHours={machine.rated_hours!} token={token}/>:<Readiness token={token}/>}

 <footer><ShieldCheck size={14} aria-hidden="true"/> {stale?'Values may be outdated. ':''}Read-only monitoring. Display precision does not establish sensor accuracy.</footer></div></main>
}
