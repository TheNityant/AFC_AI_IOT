'use client';
import {useEffect,useRef,useState} from 'react';
import {API} from '../lib/telemetry';
type Result={status:string;reason:string;validMeasurements?:number;samplesExamined?:number;truncated?:boolean;storage?:string};
export default function Readiness({token}:{token?:string}){
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function check(){
  active.current?.abort();const ac=new AbortController();active.current=ac;setBusy(true);setResult(null);
  try{const r=await fetch(API+'/api/v1/intelligence/readiness',{cache:'no-store',headers:token?{Authorization:'Bearer '+token}:{},signal:ac.signal});
   if(!r.ok&&r.status!==503)throw Error('Request failed ('+r.status+')');
   const value=await r.json() as Result;if(!ac.signal.aborted)setResult(value);
  }catch(e){if(!ac.signal.aborted)setResult({status:'UNAVAILABLE',reason:e instanceof Error?e.message:'Service unavailable'});}
  finally{if(!ac.signal.aborted)setBusy(false);}
 }
 return <section className="panel prediction"><h2>Predictive maintenance</h2><p>Assess recent measured viscosity and capillary temperature availability through the private Python service. No calibrated model is registered.</p>
 <button onClick={()=>void check()} disabled={busy}>{busy?'Checking…':'Check data readiness'}</button>
 {result&&<div role="status"><h3>{result.status==='MODEL_NOT_QUALIFIED'?'Model not qualified':'Service unavailable'}</h3><p>{result.reason}</p>{result.samplesExamined!==undefined&&<p>{result.validMeasurements} usable measurement pairs / {result.samplesExamined} samples examined · {result.storage}{result.truncated?' · limited to newest 1,000 samples':''}</p>}</div>}
 <p>Forecasts and remaining useful life require measured, calibrated experimental data and validation.</p><button disabled>Generate prediction — model not qualified</button></section>
}
