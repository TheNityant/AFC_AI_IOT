'use client';
import {memo,useMemo,useState,type CSSProperties} from 'react';
import dynamic from 'next/dynamic';
import {motion,useReducedMotion} from 'motion/react';
import {Thermometer,Droplet,Gauge,Waves,ArrowLeftRight,Fan} from 'lucide-react';
const HydraulicTwin=dynamic(()=>import('./hydraulic-twin'),{ssr:false,loading:()=> <div className="twin-loading">Loading interactive system…</div>});
import {Sample,Payload,fmt,numeric,diff} from '../lib/telemetry';

function Trace({values,color='#487e75',domain}:{values:(number|null|undefined)[],color?:string,domain?:[number,number]}){
 const valid=values.filter(numeric);if(valid.length<2)return <div className="v2-nochart">Collecting readings</div>;
 const lo=domain?.[0]??Math.min(...valid),hi=domain?.[1]??Math.max(...valid),span=Math.max(hi-lo,.00001);
 const d=values.map((v,i)=>numeric(v)?((i===0||!numeric(values[i-1]))?'M':'L')+(i*320/Math.max(1,values.length-1))+' '+(58-50*(v-lo)/span):'').join(' ');
 return <svg className="v2-trace" viewBox="0 0 320 66" preserveAspectRatio="none" aria-label="Recent measurements"><path d="M0 17H320 M0 40H320 M0 63H320" stroke="currentColor" strokeOpacity=".08" strokeDasharray="3 4"/><path d={d} stroke={color} strokeWidth="2.5" fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function Value({v,unit,places=2}:{v:unknown,unit:string,places?:number}){return <div className="v2-value">{fmt(v,places)} <small>{unit}</small></div>}
type Kind='temperature'|'viscosity'|'pressure'|'water'|'flow'|'cooling';
function Glyph({kind}:{kind:Kind}){const Icon={temperature:Thermometer,viscosity:Droplet,pressure:Gauge,water:Waves,flow:ArrowLeftRight,cooling:Fan}[kind];return <Icon size={23} strokeWidth={1.7} aria-hidden="true"/>}
function Metric({kind,title,children}:{kind:Kind,title:string,children:React.ReactNode}){
 const reduce=useReducedMotion();return <motion.article initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:reduce?0:.32}} className={'weather-metric weather-'+kind}><div className="weather-card-title"><span className="weather-icon"><Glyph kind={kind}/></span><h3>{title}</h3></div>{children}</motion.article>
}
function PressureArt({a,b}:{a:unknown,b:unknown}){
 const values=[a,b];return <div className="weather-pressure-art">{values.map((v,i)=><div key={i}><div className="weather-pressure-track"><i style={{width:numeric(v)?Math.min(100,Math.max(0,v/2*100))+'%':'0%'}}/></div><div className="weather-pressure-label"><span>{i===0?'Upstream · P1':'Downstream · P2'}</span><b>{fmt(v,4)} bar</b></div></div>)}</div>
}
function ThermalArt({p,stale}:{p:Payload,stale:boolean}){
 return <svg className="weather-thermal-art" viewBox="0 0 300 240" role="img" aria-label="Decorative thermal field, not measured spatial temperature">
 <defs><linearGradient id="thermalbody" x1="0" y1="1" x2="1" y2="0"><stop stopColor="var(--thermal-deep)"/><stop offset="1" stopColor="var(--thermal-light)"/></linearGradient><radialGradient id="thermoglow"><stop stopColor="var(--thermal-light)" stopOpacity=".9"/><stop offset="1" stopColor="var(--thermal-light)" stopOpacity="0"/></radialGradient></defs>
 <circle cx="150" cy="112" r="110" fill="url(#thermoglow)"/>
 {[98,78,58].map((r,i)=><circle key={r} cx="150" cy="112" r={r} fill="none" stroke="currentColor" strokeOpacity={.12+i*.035} strokeWidth="1" strokeDasharray={i===0?'3 7':undefined}/>)}
 <path d="M132 48a18 18 0 0 1 36 0v70a38 38 0 1 1-36 0Z" fill="#fff" fillOpacity=".68" stroke="#fff" strokeOpacity=".75" strokeWidth="2"/>
 <path d="M144 75a6 6 0 0 1 12 0v57a23 23 0 1 1-12 0Z" fill="url(#thermalbody)" opacity={stale?.45:1}/>
 {[0,1,2,3,4].map(i=><path key={i} d={'M170 '+(62+i*13)+'h'+(i%2===0?11:6)} stroke="currentColor" strokeOpacity=".45" strokeLinecap="round"/>)}
 <circle cx="150" cy="153" r="12" fill="var(--thermal-light)" opacity=".65"/>
 <path d="M32 180q28-23 56 0t56 0t56 0t56 0" stroke="currentColor" strokeOpacity=".12" strokeWidth="1.5" fill="none"/>
 <text x="150" y="222" textAnchor="middle" fontSize="11" fill="currentColor" opacity=".65">{stale?'Awaiting current data':numeric(p.hotC)?'Thermal condition':'Temperature unavailable'}</text></svg>
}
type ThermalKey='hotC'|'coldC'|'viscosityC'|'ambientC';
const thermalChannels:{key:ThermalKey;label:string;color:string}[]=[{key:'hotC',label:'Hot oil',color:'#f59b67'},{key:'coldC',label:'Cooled oil',color:'#55c9e4'},{key:'viscosityC',label:'Capillary',color:'#dab87a'},{key:'ambientC',label:'Ambient',color:'#8ed5ac'}];
function ThermalChart({recent}:{recent:Sample[]}){
 const [windowSize,setWindowSize]=useState(90),[hidden,setHidden]=useState<ThermalKey[]>([]),[cursor,setCursor]=useState<number|null>(null);
 const rows=useMemo(()=>recent.slice(-windowSize),[recent,windowSize]);
 const active=thermalChannels.filter(c=>!hidden.includes(c.key));
 const valid=rows.flatMap(s=>active.map(c=>s.payload[c.key])).filter(numeric);
 const lo=valid.length?Math.floor(Math.min(...valid)-1):0,hi=valid.length?Math.ceil(Math.max(...valid)+1):1;
 const first=rows.length?Date.parse(rows[0].sampledAt):0,last=rows.length?Date.parse(rows[rows.length-1].sampledAt):0;
 const x=(s:Sample)=>48+600*(Date.parse(s.sampledAt)-first)/Math.max(1,last-first);
 const y=(v:number)=>158-134*(v-lo)/Math.max(1,hi-lo);
 const selected=rows[Math.min(cursor??Math.max(0,rows.length-1),Math.max(0,rows.length-1))];
 const time=(s:Sample|undefined)=>s?new Date(s.sampledAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}):'—';
 return <section className="weather-trend"><div className="weather-heading"><div><span className="weather-kicker">LIVE HISTORY / ACQUISITION TIME</span><h2>Thermal signature</h2></div><div className="chart-windows" aria-label="Sample window">{[30,60,90].map(n=><button key={n} aria-pressed={windowSize===n} onClick={()=>{setWindowSize(n);setCursor(null)}}>{n}</button>)}</div></div>
 <div className="weather-chart-legend">{thermalChannels.map(c=><button key={c.key} aria-pressed={!hidden.includes(c.key)} onClick={()=>setHidden(old=>old.includes(c.key)?old.filter(k=>k!==c.key):old.length<3?[...old,c.key]:old)}><i style={{background:c.color}}/>{c.label}</button>)}</div>
 {rows.length>0&&valid.length>0?<><svg className="thermal-plot" viewBox="0 0 668 180" role="img" aria-label="Recorded temperature channels by acquisition time, degrees Celsius">
 {[0,1,2,3,4].map(i=>{const v=lo+(hi-lo)*i/4;return <g key={i}><path d={'M48 '+y(v)+'H648'} stroke="currentColor" opacity=".11" strokeDasharray="3 5"/><text x="40" y={y(v)+4} textAnchor="end" fill="currentColor" opacity=".65" fontSize="10">{v.toFixed(1)}°</text></g>})}
 {active.map(c=>{const d=rows.map((s,i)=>{const v=s.payload[c.key];return numeric(v)?((i===0||!numeric(rows[i-1].payload[c.key]))?'M':'L')+x(s)+' '+y(v):''}).join(' ');return <g key={c.key}><path d={d} stroke={c.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke"/>{selected&&numeric(selected.payload[c.key])&&<circle cx={x(selected)} cy={y(selected.payload[c.key] as number)} r="3.6" fill={c.color} stroke="currentColor" strokeWidth=".7"/>}</g>})}
 {selected&&<path d={'M'+x(selected)+' 19V158'} stroke="currentColor" opacity=".35" strokeDasharray="3 3"/>}
 </svg><div className="weather-chart-axis"><span>{time(rows[0])}</span><span>{rows.length} recorded samples</span><span>{time(rows.at(-1))}</span></div>
 <div className="chart-scrub"><label htmlFor="thermal-scrub">Inspect reading · {time(selected)}</label><input id="thermal-scrub" aria-label="Inspect recorded temperature sample" type="range" min={0} max={Math.max(0,rows.length-1)} value={Math.min(cursor??rows.length-1,rows.length-1)} onChange={e=>setCursor(Number(e.target.value))}/><button onClick={()=>setCursor(null)}>Latest</button></div><div className="chart-readout">{active.map(c=><div key={c.key}><span><i style={{background:c.color}}/>{c.label}</span><strong>{fmt(selected?.payload[c.key],2)}°</strong></div>)}</div></>:<div className="chart-empty"><ActivityPlaceholder/><strong>Waiting for recorded temperatures</strong><span>Actual sensor readings will appear here.</span></div>}
 </section>
}
function ActivityPlaceholder(){return <Thermometer size={27} strokeWidth={1.4}/>}

function Overview({p,recent,stale,rate,condition}:{p:Payload,recent:Sample[],stale:boolean,rate:number|null,condition:string}){
 const cooling=!stale&&numeric(rate)&&rate<-.1, heating=!stale&&numeric(rate)&&rate>.1;
 const mode=stale?'neutral':cooling?'cooling':heating?'heating':'steady';
 const delta=diff(p.p1Bar,p.p2Bar),cool=diff(p.hotC,p.coldC);
 const state=stale?'Fan state unavailable':p.fanOn===true?'Fan on · fixed speed':p.fanOn===false?'Fan off':'Fan state unavailable';
 const tempRows:[string,unknown,string][]=[['Hot oil',p.hotC,'#b95c36'],['Cooled oil',p.coldC,'#337c9a'],['Capillary',p.viscosityC,'#9c6c43'],['Ambient',p.ambientC,'#568879']];
 return <div className={'weather-overview '+mode}>
 <section className="weather-hero">
  <div className="weather-hero-main"><div className="weather-kicker"><span className="weather-dot"/>{stale?'NO CURRENT TELEMETRY':'LIVE THERMAL CONDITION'}</div>
   <h1>Oil temperature</h1><div className="v2-hero-value weather-number">{fmt(p.hotC,2)}<span>°C</span></div>
   <div className="weather-condition">{stale?'Waiting for readings':condition}</div>
   <div className="weather-hero-meta"><span>{cooling?'↘':heating?'↗':'→'} {numeric(rate)&&!stale?fmt(rate,2)+' °C/min':'Trend unavailable'}</span><span>Hot oil temperature</span></div>
  </div><ThermalArt p={p} stale={stale}/>
  <div className="weather-hero-bottom"><div><span>COOLED OIL</span><strong>{fmt(p.coldC,2)}<small> °C</small></strong></div><div><span>COOLING DIFFERENCE</span><strong>{fmt(cool,2)}<small> °C</small></strong></div><div><span>AMBIENT</span><strong>{fmt(p.ambientC,2)}<small> °C</small></strong></div></div>
 </section>
 <ThermalChart recent={recent}/>
 <section className="weather-circuit"><div className="weather-heading"><div><span className="weather-kicker">SYSTEM VISUALIZATION</span><h2>Oil in motion</h2></div><span className="weather-sub">{state}</span></div>
 <div className="weather-circuit-body"><div className="weather-loop-stage"><HydraulicTwin p={p} stale={stale}/></div></div></section>
 <div className="weather-heading weather-sensor-heading"><div><span className="weather-kicker">SENSOR TELEMETRY</span><h2>Oil condition at a glance</h2></div><span className="weather-sub">Six measurement groups</span></div>
 <section className="weather-grid">
 <Metric kind="temperature" title="Temperature"><Value v={p.hotC} unit="°C"/><div className="weather-thermals">{tempRows.map(([label,v,c])=><div key={label}><div className="weather-therm-track"><i style={{height:numeric(v)?Math.min(100,Math.max(0,v))+'%':'0%',background:c}}/></div><strong>{fmt(v,2)}°</strong><span>{label}</span></div>)}</div><p>All four thermal channels · illustrative 0–100°C scale</p></Metric>
 <Metric kind="viscosity" title="Dynamic viscosity"><Value v={p.viscosityMpaS} unit="mPa·s" places={4}/><div className="weather-viscosity-art"><svg viewBox="0 0 220 75" role="img" aria-label="Illustrative oil layers"><path d="M0 24Q55 3 110 24T220 24V75H0Z" fill="#9f8ab9" opacity=".27"/><path d="M0 42Q55 20 110 42T220 42V75H0Z" fill="#8c6da6" opacity=".30"/><path d="M0 60Q55 38 110 60T220 60V75H0Z" fill="#775b98" opacity=".5"/></svg></div><Trace values={recent.map(s=>s.payload.viscosityMpaS)} color="#775b98"/><p>Reported viscosity · no inferred value</p></Metric>
 <Metric kind="pressure" title="Differential pressure"><Value v={delta} unit="bar" places={4}/><PressureArt a={p.p1Bar} b={p.p2Bar}/><p>Upstream minus downstream · illustrative 0–2 bar bars</p></Metric>
 <Metric kind="water" title="Water activity"><div className="weather-water-body"><div><Value v={p.waterActivity} unit="aw" places={4}/><p>{numeric(p.waterActivity)?'Dimensionless water activity':'Sensor value unavailable'}</p></div><div className="weather-water-gauge" style={{'--ring':numeric(p.waterActivity)?Math.max(0,Math.min(1,p.waterActivity))*100+'%':'0%'} as CSSProperties}><div><Glyph kind="water"/><span>{numeric(p.waterActivity)?fmt(p.waterActivity,2):'—'}</span></div></div></div><p>Water activity scale: 0–1</p></Metric>
 <Metric kind="flow" title="Flow rate"><Value v={p.flowLpm} unit="L/min" places={4}/><svg className={'weather-flow-art '+(!stale&&numeric(p.flowLpm)&&p.flowLpm>0?'active':'')} viewBox="0 0 240 62" aria-hidden="true"><rect x="2" y="9" width="236" height="44" rx="22" fill="#b2dce9" opacity=".6"/><path d="M16 31H224" stroke="#377f9f" strokeWidth="4" strokeLinecap="round" strokeDasharray="15 14"/>{[50,120,190].map(x=><path key={x} d={'M'+x+' 22l11 9-11 9'} fill="none" stroke="#377f9f" strokeWidth="2.5" strokeLinecap="round"/>)}</svg><Trace values={recent.map(s=>s.payload.flowLpm)} color="#337c9a"/><p>Reported volumetric flow</p></Metric>
 <Metric kind="cooling" title="Cooling difference"><Value v={cool} unit="°C" places={3}/><div className="weather-cooling-art"><div className={'weather-fan '+(!stale&&p.fanOn===true?'active':'')}><Glyph kind="cooling"/></div><div><strong>{state}</strong><p>Hot oil minus cooled oil</p></div></div><Trace values={recent.map(s=>diff(s.payload.hotC,s.payload.coldC))} color="#397d65"/></Metric>
 </section><p className="weather-note">Thermal theme is illustrative, not a calibrated safety limit. Stale values are retained for context, not treated as live readings.</p>
 </div>
}

export default memo(Overview);
