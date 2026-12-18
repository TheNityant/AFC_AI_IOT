'use client';
import {memo,useId,type ReactNode} from 'react';
import {Thermometer,Droplet,Gauge,ArrowLeftRight,Fan,ArrowDownRight,ArrowUpRight,Minus,Waves} from 'lucide-react';
import {type Sample,type Payload,numeric,fmt,diff} from '../lib/telemetry';
type Kind='temperature'|'viscosity'|'pressure'|'water'|'flow'|'cooling';
const icons={temperature:Thermometer,viscosity:Droplet,pressure:Gauge,water:Waves,flow:ArrowLeftRight,cooling:Fan};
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
function TemperatureChannels({p}:{p:Payload}){
 const rows=[{name:'Hot oil',tag:'T1',value:p.hotC,color:'var(--chart-hot)'},{name:'Capillary',tag:'T2',value:p.viscosityC,color:'var(--chart-capillary)'},{name:'Cooled oil',tag:'T3',value:p.coldC,color:'var(--chart-cold)'},{name:'Ambient',tag:'T4',value:p.ambientC,color:'var(--chart-ambient)'}];
 const values=rows.map(r=>r.value).filter(numeric);
 const lo=Math.min(0,...values),hi=Math.max(80,...values);
 return <div className="temp-channels"><div className="meter-chart-heading"><span>Sensor comparison</span><span>{lo.toFixed(0)} to {hi.toFixed(0)} °C display scale</span></div><div className="temp-columns">{rows.map(row=><div className="temp-channel" key={row.tag}><div className="temp-rail"><div className="temp-rail-ticks"/>{numeric(row.value)&&<i style={{height:((row.value-lo)/(hi-lo)*100)+'%',background:row.color}}/>}{!numeric(row.value)&&<span>—</span>}</div><strong>{fmt(row.value,2)}<small>°</small></strong><span>{row.name}</span><small className="temp-tag">{row.tag}</small></div>)}</div></div>;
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
function Cooling({p,stale}:{p:Payload;stale:boolean}){
 const valid=numeric(p.hotC)&&numeric(p.coldC),fan=!stale&&p.fanOn===true;
 const state=stale||p.fanOn==null?'Unavailable':fan?'On':'Off';
 return <div className="cooling-diagram"><div className="cooling-endpoint"><span>Inlet</span><strong>{fmt(p.hotC,2)}°</strong></div><div className="cooling-transfer"><div className="cooling-pipe"/><div className={'cooling-fan '+(fan?'is-running':'')}><Fan size={34} strokeWidth={1.4}/></div><div className="cooling-pipe return"/></div><div className="cooling-endpoint"><span>Outlet</span><strong>{fmt(p.coldC,2)}°</strong></div><div className="cooling-state"><i data-on={fan}/><span>Fan {state.toLowerCase()}</span><small>{valid?'Hot − cold':'Incomplete temperatures'}</small></div></div>;
}
function MeasurementDeck({p,recent,stale}:{p:Payload;recent:Sample[];stale:boolean}){
 const delta=diff(p.p1Bar,p.p2Bar),cool=diff(p.hotC,p.coldC);
 const points=(key:'viscosityMpaS'|'flowLpm')=>recent.map(s=>({t:Date.parse(s.sampledAt),v:s.payload[key]}));
 return <section className="measurement-deck" aria-label="Oil measurements"><div className="deck-heading"><div><h2>Measurements</h2><p>Oil condition and circulation</p></div><span className="deck-state"><i data-live={!stale}/>{!recent.length?'Awaiting telemetry':stale?'Last received sample':'Live readings'}</span></div>
 <div className="measurement-grid">
 <Card kind="temperature" title="Temperature" description="Four thermal channels"><TemperatureChannels p={p}/></Card>
 <Card kind="viscosity" title="Dynamic viscosity" description="Reported oil viscosity"><Reading value={p.viscosityMpaS} unit="mPa·s"/><MiniSeries points={points('viscosityMpaS')} unit="mPa·s" label="Recorded viscosity over time"/><p className="meter-footnote">At capillary temperature: {fmt(p.viscosityC,2)} °C</p></Card>
 <Card kind="pressure" title="Differential pressure" description="Across the capillary"><Reading value={delta} unit="bar"/><PressureComparison p={p}/></Card>
 <Card kind="water" title="Water activity" description="Dimensionless moisture activity"><Reading value={p.waterActivity} unit="aw"/><WaterGauge value={p.waterActivity}/><p className="meter-footnote">0–1 scale · not water concentration in ppm</p></Card>
 <Card kind="flow" title="Flow rate" description="Volumetric oil flow"><Reading value={p.flowLpm} unit="L/min"/><MiniSeries points={points('flowLpm')} unit="L/min" label="Recorded flow rate over time"/><p className="meter-footnote">Reported by the flow sensor</p></Card>
 <Card kind="cooling" title="Cooling" description="Temperature drop across the cooler"><Reading value={cool} unit="°C" places={3}/><Cooling p={p} stale={stale}/><p className="meter-footnote">Fan state only · no RPM inferred</p></Card>
 </div></section>;
}
export default memo(MeasurementDeck);
