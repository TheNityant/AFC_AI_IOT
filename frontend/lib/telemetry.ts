export type Payload={hotC?:number|null;coldC?:number|null;viscosityC?:number|null;ambientC?:number|null;p1Bar?:number|null;p2Bar?:number|null;flowLpm?:number|null;viscosityMpaS?:number|null;waterActivity?:number|null;particleCount14PerMl?:number|null;waterPpm?:number|null;relativeHumidityPercent?:number|null;fanOn?:boolean|null;quality?:string;calibrationVersion?:number|null};
export type Sample={id:number;deviceId:string;bootId:string;sequence:number;sampledAt:string;ingestedAt:string;source:'simulated'|'measured';payload:Payload};
export const API=process.env.NEXT_PUBLIC_API_ORIGIN||'http://localhost:8080';
export function numeric(v:unknown):v is number{return typeof v==='number'&&Number.isFinite(v);}
export function diff(a:unknown,b:unknown){return numeric(a)&&numeric(b)?a-b:null;}
export function fmt(v:unknown,places=3){return numeric(v)?v.toFixed(places):'—';}
export function mergeSamples(old:Sample[],incoming:Sample[]){
  const m=new Map<string,Sample>();
  for(const s of [...old,...incoming]) if(s&&s.payload&&Number.isFinite(Date.parse(s.sampledAt)))m.set(s.deviceId+':'+s.bootId+':'+s.sequence,s);
  return [...m.values()].sort((a,b)=>Date.parse(a.sampledAt)-Date.parse(b.sampledAt)||a.id-b.id).slice(-2048);
}
export async function readStream(response:Response,onSample:(s:Sample)=>void){
  if(!response.ok||!response.body)throw Error('Stream unavailable: '+response.status);
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='';
  try{while(true){const {value,done}=await reader.read();if(done)break;
    pending=(pending+value).replace(/\r\n/g,'\n');
    let i:number;
    while((i=pending.indexOf('\n\n'))>=0){
      const event=pending.slice(0,i);pending=pending.slice(i+2);
      if(!event.split('\n').some(l=>l.trim()==='event:telemetry'||l.trim()==='event: telemetry'))continue;
      const data=event.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
      if(data)onSample(JSON.parse(data) as Sample);
    }
    if(pending.length>1024*1024)throw Error('Oversized event');
  }}finally{try{await reader.cancel()}finally{reader.releaseLock()}}
}
