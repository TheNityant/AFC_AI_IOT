'use client';
import {memo,useId,type ReactNode} from 'react';
import {Thermometer,Droplet,Gauge,ScanLine,Waves} from 'lucide-react';
import {type Sample,type Payload,numeric,fmt,diff} from '../lib/telemetry';
import type {ReplayReading} from '../lib/replay-reading';
type Kind='temperature'|'viscosity'|'pressure'|'water'|'ambient'|'particles';
const icons={temperature:Thermometer,viscosity:Droplet,pressure:Gauge,water:Waves,ambient:Thermometer,particles:ScanLine};
function Card({kind,title,description,children}:{kind:Kind;title:string;description:string;children:ReactNode}){
 const Icon=icons[kind];
 return <article className={'weather-metric instrument-card meter-'+kind}><div className="meter-heading"><div className="meter-icon"><Icon size={20} strokeWidth={1.65} aria-hidden="true"/></div><div><h3>{title}</h3><p>{description}</p></div></div>{children}</article>;
}
function Reading({value,unit,places=4}:{value:unknown;unit:string;places?:number}){
 return <div className="meter-reading"><span>{fmt(value,places)}</span><small>{unit}</small></div>;
}
function Meta({label,value}:{label:string;value:string}){return <div className="meter-meta"><span>{label}</span><strong>{value}</strong></div>}
type Point={t:number;v:number|null|undefined};
function MiniSeries({points,unit,places=2,label}:{points:Point[];unit:string;places?:number;label:string}){
 const id=useId().replaceAll(':','');
 const valid=points.filter(p=>numeric(p.v));const nums=valid.map(p=>p.v as number);
 const min=nums.length?Math.min(...nums):null,max=nums.length?Math.max(...nums):null;
 const first=points[0]?.t??0,last=points.at(-1)?.t??first;
 const spread=min!==null&&max!==null?max-min:0;
 const x=(t:number)=>8+284*(t-first)/Math.max(1,last-first);
 const y=(v:number)=>spread===0?38:60-44*(v-(min??0))/spread;
 const line=points.map((p,i)=>numeric(p.v)?((i===0||!numeric(points[i-1].v))?'M':'L')+x(p.t)+' '+y(p.v):'').join(' ');
 // Filled areas only for uninterrupted runs, never bridge missing observations.
 const runs:Point[][]=[];let run:Point[]=[];
 for(const p of points){if(numeric(p.v)){run.push(p)}else if(run.length){runs.push(run);run=[]}}
 if(run.length)runs.push(run);
 const area=runs.filter(s=>s.length>1).map(s=>'M'+x(s[0].t)+' 68 '+s.map(p=>'L'+x(p.t)+' '+y(p.v as number)).join(' ')+' L'+x(s.at(-1)!.t)+' 68 Z').join(' ');
 const tail=valid.at(-1);
 return <div className="meter-series">
 <div className="meter-chart-heading"><span>Recent history</span><span>{nums.length} readings</span></div>
 {nums.length?<svg viewBox="0 0 300 76" preserveAspectRatio="none" role="img" aria-label={label} className="meter-spark"><defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--meter-color)" stopOpacity=".19"/><stop offset="1" stopColor="var(--meter-color)" stopOpacity="0"/></linearGradient></defs><path d="M8 16H292 M8 38H292 M8 60H292" stroke="currentColor" opacity=".14" strokeDasharray="3 5"/><path d={area} fill={'url(#'+id+')'}/><path d={line} stroke="var(--meter-color)" strokeWidth="1.8" fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>{valid.map((p,i)=>i===valid.length-1||nums.length===1?<circle key={i} cx={x(p.t)} cy={y(p.v as number)} r="3" fill="var(--meter-color)"/>:null)}</svg>:<div className="meter-chart-empty">No recorded readings</div>}
 <div className="meter-extents"><Meta label="Min" value={fmt(min,places)+(min===null?'':' '+unit)}/><Meta label="Max" value={fmt(max,places)+(max===null?'':' '+unit)}/></div>
 </div>
}
function PressureComparison({p}:{p:Payload}){
 const vals=[p.p1Bar,p.p2Bar].filter(numeric),lo=Math.min(0,...vals),hi=Math.max(2,...vals),width=hi-lo;
 const baseline=(-lo/width)*100;
 return <div className="pressure-comparison"><div className="meter-chart-heading"><span>Pressure taps</span><span>bar</span></div>{[{name:'Upstream',id:'P1',v:p.p1Bar},{name:'Downstream',id:'P2',v:p.p2Bar}].map((row,i)=><div className="pressure-row" key={row.id}><div><span><b>{row.id}</b> {row.name}</span><strong>{fmt(row.v,4)}</strong></div><div className="pressure-rail"><i className="pressure-zero" style={{left:baseline+'%'}}/>{numeric(row.v)&&<i className={'pressure-fill pressure-fill-'+i} style={{left:Math.min(baseline,(row.v-lo)/width*100)+'%',width:Math.abs(row.v)/width*100+'%'}}/>}</div></div>)}<div className="pressure-axis"><span>{fmt(lo,1)}</span><span>{fmt(hi,1)}</span></div><p className="meter-footnote">Shared display scale · P1 − P2</p></div>;
}
function WaterGauge({value}:{value:unknown}){
 const valid=numeric(value)&&value>=0&&value<=1;
 return <div className="water-display"><svg viewBox="0 0 180 112" role="img" aria-label={valid?'Water activity '+fmt(value,4)+' on a scale from zero to one':'Water activity unavailable or outside display scale'}>
 <path d="M18 88 A72 72 0 0 1 162 88" stroke="var(--meter-track)" strokeWidth="11" strokeLinecap="round" fill="none" pathLength="100"/>
 {valid&&value>0&&<path d="M18 88 A72 72 0 0 1 162 88" stroke="var(--meter-color)" strokeWidth="11" strokeLinecap="round" fill="none" pathLength="100" strokeDasharray={value*100+' 100'}/>}
 {[0,.25,.5,.75,1].map(t=>{const a=Math.PI*(1-t);return <path key={t} d={'M'+(90+59*Math.cos(a))+' '+(88-59*Math.sin(a))+'L'+(90+53*Math.cos(a))+' '+(88-53*Math.sin(a))} stroke="currentColor" opacity=".35"/>})}
 <text x="18" y="108" textAnchor="middle" fill="currentColor" fontSize="10">0</text><text x="162" y="108" textAnchor="middle" fill="currentColor" fontSize="10">1</text><text x="90" y="16" textAnchor="middle" fill="currentColor" fontSize="9">0.5</text>
 </svg><div className="water-center"><Droplet size={24} strokeWidth={1.5}/><span>{valid?'Water activity':numeric(value)?'Outside scale':'Awaiting sensor'}</span></div></div>;
}
function MeasurementDeck({p,recent,stale,replay}:{p:Payload;recent:Sample[];stale:boolean;replay:ReplayReading|null}){
 const delta=diff(p.p1Bar,p.p2Bar);
 const replayViscosity = !numeric(p.viscosityMpaS) ? replay?.viscosityCp : undefined;
 const replayPpm = !numeric(p.waterPpm) ? replay?.simulatedWaterPpm : undefined;
 const replayHumidity = !numeric(p.relativeHumidityPercent) ? replay?.relativeHumidityPercent : undefined;
 const replayParticles = !numeric(p.particleCount14PerMl) ? replay?.particleCount14 : undefined;
 const points=(key:'hotC'|'viscosityMpaS'|'ambientC'|'particleCount14PerMl')=>recent.map(s=>({t:Date.parse(s.sampledAt),v:s.payload[key]}));
 return <section className="measurement-deck" aria-label="Oil measurements"><div className="deck-heading"><div><h2>Measurements</h2><p>Oil condition and circulation</p></div><span className="deck-state"><i data-live={!stale}/>{!recent.length?'Awaiting telemetry':stale?'Last received sample':'Live readings'}</span></div>
 <div className="measurement-grid">
 <Card kind="temperature" title="Hot-oil temperature" description="PT100 · T1"><Reading value={p.hotC} unit="°C" places={2}/><MiniSeries points={points('hotC')} unit="°C" label="Recorded hot-oil temperature over time"/></Card>
 <Card kind="viscosity" title="Dynamic viscosity" description={numeric(replayViscosity)?"Replay dataset · simulated":"Reported oil viscosity"}><Reading value={replayViscosity??p.viscosityMpaS} unit="mPa·s"/><MiniSeries points={points('viscosityMpaS')} unit="mPa·s" label="Recorded viscosity over time"/></Card>
 <Card kind="pressure" title="Differential pressure" description="Across the capillary"><Reading value={delta} unit="bar"/><PressureComparison p={p}/></Card>
 <Card kind="water" title="Water activity" description="Dimensionless moisture activity"><Reading value={p.waterActivity} unit="aw"/><WaterGauge value={p.waterActivity}/><p className="meter-footnote">{numeric(p.waterPpm)?'Reported water concentration: '+fmt(p.waterPpm,1)+' ppm':numeric(replayPpm)?'Simulated water concentration: '+fmt(replayPpm,1)+' ppm':'Water concentration (ppm) awaiting oil-specific calibration'}</p><p className="meter-footnote">{numeric(replayHumidity)?'Replay relative humidity: '+fmt(replayHumidity,1)+'%':numeric(p.relativeHumidityPercent)?'Reported relative humidity: '+fmt(p.relativeHumidityPercent,1)+'%':null}</p></Card>
 <Card kind="ambient" title="Ambient temperature" description="Air temperature near the rig"><Reading value={p.ambientC} unit="°C" places={2}/><MiniSeries points={points('ambientC')} unit="°C" label="Recorded ambient temperature over time"/></Card>
 <Card kind="particles" title="Particle count" description={numeric(replayParticles)?"Replay dataset · simulated":"14 µm channel"}><Reading value={replayParticles??p.particleCount14PerMl} unit={numeric(replayParticles)?"14 µm channel":"particles/mL"} places={1}/><MiniSeries points={points('particleCount14PerMl')} unit="particles/mL" label="Recorded 14 micrometre particle count"/><p className="meter-footnote">{numeric(p.particleCount14PerMl)?'Reported by particle sensor':numeric(replayParticles)?'Historical particle channel value':'Awaiting calibrated particle sensor'}</p></Card>
 </div></section>;
}
export default memo(MeasurementDeck);
