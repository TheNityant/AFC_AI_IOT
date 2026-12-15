'use client';
import {memo,useMemo,useState,type CSSProperties} from 'react';
import dynamic from 'next/dynamic';
import ThermalSpotlight from './thermal-spotlight';
import {Thermometer,ArrowDownRight,ArrowUpRight,Minus,Droplet,Activity,Wind,Gauge,ArrowLeftRight} from 'lucide-react';
import {type Sample,type Payload,fmt,numeric,diff} from '../lib/telemetry';

const HydraulicTwin=dynamic(()=>import('./hydraulic-twin'),{ssr:false,loading:()=> <div className="twin-loading">Loading 3D viewer…</div>});

type ThermalKey='hotC'|'coldC'|'viscosityC'|'ambientC';
const thermalChannels:{key:ThermalKey;label:string;color:string}[]=[{key:'hotC',label:'Hot oil',color:'var(--chart-hot)'},{key:'coldC',label:'Cooled oil',color:'var(--chart-cold)'},{key:'viscosityC',label:'Capillary',color:'var(--chart-capillary)'},{key:'ambientC',label:'Ambient',color:'var(--chart-ambient)'}];
function ThermalChart({recent}:{recent:Sample[]}){
 const [windowSize,setWindowSize]=useState(90),[hidden,setHidden]=useState<ThermalKey[]>([]),[cursor,setCursor]=useState<number|null>(null);
 const rows=useMemo(()=>recent.slice(-windowSize),[recent,windowSize]);
 const active=thermalChannels.filter(c=>!hidden.includes(c.key));
 const valid=rows.flatMap(s=>active.map(c=>s.payload[c.key])).filter(numeric);
 const lo=valid.length?Math.floor(Math.min(...valid)-1):0,hi=valid.length?Math.ceil(Math.max(...valid)+1):1;
 const first=rows.length?Date.parse(rows[0].sampledAt):0,last=rows.length?Date.parse(rows[rows.length-1].sampledAt):0;
 const x=(s:Sample)=>48+600*(Date.parse(s.sampledAt)-first)/Math.max(1,last-first);
 const y=(v:number)=>158-134*(v-lo)/Math.max(1,hi-lo);
 const selectedIndex=cursor===null?-1:rows.findIndex(s=>s.id===cursor);
 const index=selectedIndex<0?Math.max(0,rows.length-1):selectedIndex;
 const selected=rows[index];
 const time=(s:Sample|undefined)=>s?new Date(s.sampledAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}):'—';
 return <section className="weather-trend"><div className="weather-heading"><div><h2>Temperature history</h2><p>Acquisition time · °C</p></div><div className="chart-windows" aria-label="Sample window">{[30,60,90].map(n=><button key={n} aria-pressed={windowSize===n} onClick={()=>{setWindowSize(n);setCursor(null)}}>{n}</button>)}</div></div>
 <div className="weather-chart-legend">{thermalChannels.map(c=><button key={c.key} aria-pressed={!hidden.includes(c.key)} onClick={()=>setHidden(old=>old.includes(c.key)?old.filter(k=>k!==c.key):old.length<3?[...old,c.key]:old)}><i style={{background:c.color}}/>{c.label}</button>)}</div>
 {rows.length>0&&valid.length>0?<><svg className="thermal-plot" viewBox="0 0 668 180" preserveAspectRatio="none" role="img" aria-label="Recorded temperature channels by acquisition time, degrees Celsius">
 {[0,1,2,3,4].map(i=>{const v=lo+(hi-lo)*i/4;return <g key={i}><path d={'M48 '+y(v)+'H648'} stroke="currentColor" opacity=".11" strokeDasharray="3 5"/><text x="40" y={y(v)+4} textAnchor="end" fill="currentColor" opacity=".65" fontSize="10">{v.toFixed(1)}°</text></g>})}
 {active.map(c=>{const d=rows.map((s,i)=>{const v=s.payload[c.key];return numeric(v)?((i===0||!numeric(rows[i-1].payload[c.key]))?'M':'L')+x(s)+' '+y(v):''}).join(' ');return <g key={c.key}><path d={d} stroke={c.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke"/>{selected&&numeric(selected.payload[c.key])&&<circle cx={x(selected)} cy={y(selected.payload[c.key] as number)} r="3.6" fill={c.color} stroke="currentColor" strokeWidth=".7"/>}</g>})}
 {selected&&<path d={'M'+x(selected)+' 19V158'} stroke="currentColor" opacity=".35" strokeDasharray="3 3"/>}
 </svg><div className="weather-chart-axis"><span>{time(rows[0])}</span><span>{rows.length} recorded samples</span><span>{time(rows.at(-1))}</span></div>
 <div className="chart-scrub"><label htmlFor="thermal-scrub">Inspect reading · {time(selected)}</label><input id="thermal-scrub" aria-label="Inspect recorded temperature sample" type="range" min={0} max={Math.max(0,rows.length-1)} value={index} onChange={e=>setCursor(rows[Number(e.target.value)]?.id??null)}/><button onClick={()=>setCursor(null)}>Latest</button></div><div className="chart-readout">{active.map(c=><div key={c.key}><span><i style={{background:c.color}}/>{c.label}</span><strong>{fmt(selected?.payload[c.key],2)}°</strong></div>)}</div></>:<div className="chart-empty"><Thermometer size={22} strokeWidth={1.5}/><strong>No temperature readings yet</strong><span>Measurements will appear when data is received.</span></div>}
 </section>
}


function Trace({values,label='Recent hot-oil measurements'}:{values:(number|null|undefined)[];label?:string}){
 const valid=values.filter(numeric);
 if(valid.length<2)return <div className="small-trend-empty">Not enough readings</div>;
 const min=Math.min(...valid),max=Math.max(...valid),range=Math.max(max-min,.01);
 const d=values.map((v,i)=>numeric(v)?((i===0||!numeric(values[i-1]))?'M':'L')+(i*300/Math.max(1,values.length-1))+' '+(39-33*(v-min)/range):'').join(' ');
 return <svg className="small-trend" viewBox="0 0 300 44" preserveAspectRatio="none" role="img" aria-label={label}><path d="M0 22H300" stroke="currentColor" opacity=".12" strokeDasharray="3 5"/><path d={d} stroke="var(--thermal-accent)" strokeWidth="1.8" fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
function Measurement({label,value,unit,places=2}:{label:string;value:unknown;unit:string;places?:number}){
 return <div className="measurement"><dt>{label}</dt><dd>{fmt(value,places)} <small>{unit}</small></dd></div>;
}
function ThermalScale({value,stale}:{value:unknown;stale:boolean}){
 const valid=!stale&&numeric(value);
 const marker=valid?Math.max(0,Math.min(100,((value as number)-20)/65*100)):0;
 return <div className="thermal-scale"><div className="scale-caption"><span>Thermal color scale</span><span>{valid?'Current reading':'No current reading'}</span></div><div className="scale-track" role="img" aria-label="Illustrative temperature color scale from 20 to 85 degrees Celsius">{valid&&<i style={{left:marker+'%'}}/>}</div><div className="scale-ticks"><span>20°</span><span>40°</span><span>60°</span><span>85°</span></div></div>;
}
function Instrument({value,unit,places=4}:{value:unknown;unit:string;places?:number}){return <div className="instrument-value">{fmt(value,places)} <small>{unit}</small></div>}

function Overview({p,recent,stale,rate,condition}:{p:Payload;recent:Sample[];stale:boolean;rate:number|null;condition:string}){
 const cooling=!stale&&numeric(rate)&&rate<-.1,heating=!stale&&numeric(rate)&&rate>.1;
 const thermal=stale?'unknown':cooling?'cooling':heating?'heating':'steady';
 const delta=diff(p.p1Bar,p.p2Bar),cool=diff(p.hotC,p.coldC);
 const fan=stale?'Unavailable':p.fanOn===true?'On':p.fanOn===false?'Off':'Unavailable';
 const hotSeries=recent.map(s=>s.payload.hotC);
 const TrendIcon=cooling?ArrowDownRight:heating?ArrowUpRight:Minus;
 return <div className="weather-overview" data-thermal={thermal}>
 <ThermalSpotlight className="weather-hero"><div className="section-heading"><h2>Oil temperature</h2><span className="reading-state"><i/>{stale?'Not current':'Receiving data'}</span></div>
 <div className="primary-reading"><span>Hot oil · PT100</span><div className="thermal-contours" aria-hidden="true"><i/><i/><i/><i/></div><div className="v2-hero-value weather-number">{fmt(p.hotC,2)}<small>°C</small></div><div className="thermal-direction"><TrendIcon size={17}/><span>{stale?'Waiting for readings':condition}</span></div><p>{!stale&&numeric(rate)?fmt(rate,2)+' °C/min':'Rate of change unavailable'}</p></div>
 <ThermalScale value={p.hotC} stale={stale}/>
 <div className="mini-history"><div><span>Recent hot-oil readings</span><span>{recent.length} samples</span></div><Trace values={hotSeries}/></div>
 <dl className="current-readings"><Measurement label="Cooled oil" value={p.coldC} unit="°C"/><Measurement label="Cooling difference" value={cool} unit="°C" places={3}/><Measurement label="Ambient temperature" value={p.ambientC} unit="°C"/><div className="measurement"><dt>Cooling fan</dt><dd className="fan-readout"><i data-on={fan==='On'}/>{fan}</dd></div></dl>
 </ThermalSpotlight>
 <section className="weather-circuit"><div className="section-heading"><div><h2>Hydraulic circuit</h2><p>Interactive equipment model</p></div><span className="section-aside">Conceptual model</span></div><HydraulicTwin p={p} stale={stale}/></section>
 <section className="instrument-strip" aria-label="Key oil measurements"><div><span><Droplet size={15}/>Dynamic viscosity</span><Instrument value={p.viscosityMpaS} unit="mPa·s"/></div><div><span><Gauge size={15}/>Differential pressure</span><Instrument value={delta} unit="bar"/></div><div><span><ArrowLeftRight size={15}/>Flow rate</span><Instrument value={p.flowLpm} unit="L/min"/></div><div><span><Activity size={15}/>Water activity</span><Instrument value={p.waterActivity} unit="aw"/></div></section>
 <ThermalChart recent={recent}/>
 <section className="sensor-panel"><div className="section-heading"><div><h2>Measurements</h2><p>Latest received sample</p></div>{stale&&<span className="section-aside">Not current</span>}</div><div className="weather-grid">
 <article className="weather-metric"><h3>Temperature</h3><dl><Measurement label="Hot oil" value={p.hotC} unit="°C"/><Measurement label="Cooled oil" value={p.coldC} unit="°C"/><Measurement label="Capillary" value={p.viscosityC} unit="°C"/><Measurement label="Ambient" value={p.ambientC} unit="°C"/></dl></article>
 <article className="weather-metric"><h3>Dynamic viscosity</h3><dl><Measurement label="Reported viscosity" value={p.viscosityMpaS} unit="mPa·s" places={4}/></dl><div className="metric-history"><Trace label="Recent viscosity measurements" values={recent.map(s=>s.payload.viscosityMpaS)}/></div></article>
 <article className="weather-metric"><h3>Pressure</h3><dl><Measurement label="Upstream (P1)" value={p.p1Bar} unit="bar" places={4}/><Measurement label="Downstream (P2)" value={p.p2Bar} unit="bar" places={4}/><Measurement label="Difference (ΔP)" value={delta} unit="bar" places={4}/></dl></article>
 <article className="weather-metric"><h3>Water activity</h3><dl><Measurement label="Water activity" value={p.waterActivity} unit="aw" places={4}/></dl><div className="activity-track" role="img" aria-label={numeric(p.waterActivity)&&p.waterActivity>=0&&p.waterActivity<=1?'Reported water activity on a 0–1 scale':'Water activity scale unavailable'}>{numeric(p.waterActivity)&&p.waterActivity>=0&&p.waterActivity<=1&&<i style={{width:(p.waterActivity*100)+'%'}}/>}</div><div className="scale-ticks"><span>0</span><span>1</span></div></article>
 <article className="weather-metric"><h3>Flow</h3><dl><Measurement label="Volumetric flow" value={p.flowLpm} unit="L/min" places={4}/></dl><div className="metric-history"><Trace label="Recent flow measurements" values={recent.map(s=>s.payload.flowLpm)}/></div></article>
 <article className="weather-metric"><h3>Cooling</h3><dl><Measurement label="Hot − cold (ΔT)" value={cool} unit="°C" places={3}/><div className="measurement"><dt>Fan state</dt><dd>{fan}</dd></div></dl></article>
 </div></section>
 <p className="weather-note">A dash indicates missing data. Last-known readings remain visible when the stream is stale. Background colors represent illustrative temperature bands; they are not equipment alarm thresholds.</p>
 </div>
}
export default memo(Overview);
