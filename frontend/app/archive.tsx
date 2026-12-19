'use client';
import {useEffect,useRef,useState} from 'react';
import {API,Sample} from '../lib/telemetry';
import Scientific from './scientific';
type Cursor={sampledAt:string;id:number};
type Page={samples:Sample[];nextCursor:Cursor|null;storage:string};
export default function Archive({token,machine,cycleId}:{token?:string;machine?:string;cycleId?:string}){
 const [hours,setHours]=useState('1'),[page,setPage]=useState<Page|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const bounds=useRef<{from:string;to:string}|null>(null),active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function load(older=false){
  active.current?.abort();const ac=new AbortController();active.current=ac;
  if(!older){const to=new Date();bounds.current={to:to.toISOString(),from:new Date(to.getTime()-Number(hours)*3600000).toISOString()};}
  if(!bounds.current)return;
  const q=new URLSearchParams({...bounds.current,limit:'500'});
  if(cycleId)q.set('cycleId',cycleId);
  if(older&&page?.nextCursor){q.set('beforeTime',page.nextCursor.sampledAt);q.set('beforeId',String(page.nextCursor.id));}
  setBusy(true);setError('');
  try{const res=await fetch(API+(machine?'/api/v1/machines/'+machine+'/range':'/api/v1/telemetry/range')+'?'+q,{cache:'no-store',headers:token?{Authorization:'Bearer '+token}:{},signal:ac.signal});
   if(!res.ok)throw Error('History unavailable ('+res.status+')');
   const next=await res.json() as Page;if(!ac.signal.aborted)setPage(next);
  }catch(e){if(!ac.signal.aborted)setError(e instanceof Error?e.message:'History unavailable');}
  finally{if(!ac.signal.aborted)setBusy(false);}
 }
 return <section className="panel" style={{marginTop:16}}><div className="panelHead"><h2>Historical archive</h2><span>Separate from live session</span></div>
 <p>Query stored measurements in pages of up to 500; older pages do not change live readings.</p>
 <label>Time window <select value={hours} onChange={e=>{setHours(e.target.value);setPage(null);}} disabled={busy}><option value="1">Last hour</option><option value="24">Last day</option><option value="168">Last 7 days</option></select></label> <button onClick={()=>void load()} disabled={busy}>{busy?'Loading…':'Load history'}</button> <button disabled={busy||!page?.nextCursor} onClick={()=>void load(true)}>Older page</button>
 {error&&<p role="alert">{error}</p>}{page&&<><p role="status">{page.samples.length} archived samples · {page.storage}{page.nextCursor?' · more records available':' · end of this query'}</p>{page.samples.length>0&&<Scientific archive samples={[...page.samples].reverse()}/>}</>}
 </section>
}
