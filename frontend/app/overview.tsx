'use client';
import type {CSSProperties} from 'react';
import {Sample,Payload,fmt,numeric,diff} from '../lib/telemetry';

function Trace({values,color='#487e75',domain}:{values:(number|null|undefined)[],color?:string,domain?:[number,number]}){
 const valid=values.filter(numeric);if(valid.length<2)return <div className="v2-nochart">Collecting readings</div>;
 const lo=domain?.[0]??Math.min(...valid),hi=domain?.[1]??Math.max(...valid),span=Math.max(hi-lo,.00001);
 const d=values.map((v,i)=>numeric(v)?((i===0||!numeric(values[i-1]))?'M':'L')+(i*320/Math.max(1,values.length-1))+' '+(58-50*(v-lo)/span):'').join(' ');
 return <svg className="v2-trace" viewBox="0 0 320 66" preserveAspectRatio="none" aria-label="Recent measurements"><path d="M0 17H320 M0 40H320 M0 63H320" stroke="currentColor" strokeOpacity=".08" strokeDasharray="3 4"/><path d={d} stroke={color} strokeWidth="2.5" fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function Value({v,unit,places=2}:{v:unknown,unit:string,places?:number}){return <div className="v2-value">{fmt(v,places)} <small>{unit}</small></div>}
function Loop({p,stale}:{p:Payload,stale:boolean}){
 const active=!stale&&p.fanOn===true, flowing=!stale&&numeric(p.flowLpm)&&p.flowLpm>0;
 return <svg className="v2-loop" viewBox="0 0 460 258" role="img" aria-label="Conceptual hydraulic cooling loop, not plumbing schematic">
 <defs><linearGradient id="oilpipe" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#c76d45"/><stop offset=".54" stopColor="#dbab70"/><stop offset="1" stopColor="#56948e"/></linearGradient><linearGradient id="tankfill" x2="0" y2="1"><stop stopColor="#c8ded7"/><stop offset="1" stopColor="#82b1a8"/></linearGradient></defs>
 <path d="M89 175V87 Q89 65 111 65H347Q370 65 370 88V178H89" fill="none" stroke="currentColor" strokeOpacity=".09" strokeWidth="17" strokeLinejoin="round"/>
 <path d="M89 175V87 Q89 65 111 65H347Q370 65 370 88V178H89" fill="none" stroke="url(#oilpipe)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
 {flowing&&<path className="v2-flowmotion" d="M89 175V87 Q89 65 111 65H347Q370 65 370 88V178H89" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="2.5" strokeDasharray="5 15"/>}
 <rect x="42" y="162" width="94" height="55" rx="12" fill="#f5faf7" stroke="#88a99f"/><path d="M49 184 Q69 173 89 184T129 184 V205Q129 210 124 210H54Q49 210 49 205Z" fill="url(#tankfill)"/>
 <circle cx="89" cy="120" r="19" fill="#f9f6ee" stroke="#a98c72" strokeWidth="2"/><path d="M82 110L99 120 82 130Z" fill="#a98c72"/>
 <rect x="328" y="87" width="84" height="75" rx="13" fill="#eaf1ed" stroke="#8ca8a0"/>{Array.from({length:8},(_,i)=><path key={i} d={'M'+(337+i*9)+' 97V152'} stroke="#8ea8a0" strokeWidth="2"/>)}
 <g transform="translate(370 124)"><g className={active?'v2-fanspin':''}>{[0,90,180,270].map(a=><path key={a} transform={'rotate('+a+')'} d="M0 0C-24 -4 -22 -23 -8 -21C5 -19 8 -8 0 0Z" fill="#365e59"/>)}</g><circle r="5" fill="#23443e"/></g>
 <circle cx="161" cy="65" r="7" fill="#c76d45" stroke="#fff" strokeWidth="3"/><circle cx="300" cy="178" r="7" fill="#56948e" stroke="#fff" strokeWidth="3"/>
 <g fontSize="11" fill="currentColor"><text x="161" y="23" textAnchor="middle" opacity=".65">HOT OIL</text><text x="161" y="43" textAnchor="middle" fontSize="20" fontWeight="650">{fmt(p.hotC,2)}°</text><text x="300" y="204" textAnchor="middle" opacity=".65">COOLED OIL</text><text x="300" y="228" textAnchor="middle" fontSize="20" fontWeight="650">{fmt(p.coldC,2)}°</text><text x="89" y="235" textAnchor="middle">Reservoir</text><text x="370" y="78" textAnchor="middle">Cooler</text><text x="230" y="113" textAnchor="middle" opacity=".65">FLOW RATE</text><text x="230" y="138" textAnchor="middle" fontSize="20" fontWeight="650">{fmt(p.flowLpm,2)}</text><text x="230" y="153" textAnchor="middle" opacity=".65">L/min</text></g>
 </svg>
}

type Kind='temperature'|'viscosity'|'pressure'|'water'|'flow'|'cooling';
function Glyph({kind}:{kind:Kind}){
 const shapes:Record<Kind,React.ReactNode>={
 temperature:<><path d="M10 5a2 2 0 0 1 4 0v9a5 5 0 1 1-4 0Z"/><path d="M12 9v9"/><circle cx="12" cy="18" r="1.5" fill="currentColor"/></>,
 viscosity:<><path d="M12 2C9 7 4 11 4 15a8 8 0 0 0 16 0c0-4-5-8-8-13Z"/><path d="M8 16c1 2 3 3 5 3"/></>,
 pressure:<><path d="M3 17a9 9 0 1 1 18 0"/><path d="m12 16 4-6M5 17h14"/><circle cx="12" cy="16" r="1" fill="currentColor"/></>,
 water:<><path d="M12 3C9 7 5 12 5 15a7 7 0 0 0 14 0c0-3-4-8-7-12Z"/><path d="M8 15a4 4 0 0 0 4 4"/></>,
 flow:<><path d="M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4"/></>,
 cooling:<><circle cx="12" cy="12" r="9"/><path d="M12 12c-8-2-4-9 0-6 2 2 0 6 0 6Zm0 0c8 2 4 9 0 6-2-2 0-6 0-6Zm0 0c2-8 9-4 6 0-2 2-6 0-6 0Zm0 0c-2 8-9 4-6 0 2-2 6 0 6 0Z"/></>
 };
 return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[kind]}</svg>
}
function Metric({kind,title,children}:{kind:Kind,title:string,children:React.ReactNode}){
 return <article className={'weather-metric weather-'+kind}><div className="weather-card-title"><span className="weather-icon"><Glyph kind={kind}/></span><h3>{title}</h3></div>{children}</article>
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
export default function Overview({p,recent,stale,rate,condition}:{p:Payload,recent:Sample[],stale:boolean,rate:number|null,condition:string}){
 const cooling=!stale&&numeric(rate)&&rate<-.1, heating=!stale&&numeric(rate)&&rate>.1;
 const mode=stale?'neutral':cooling?'cooling':heating?'heating':'steady';
 const delta=diff(p.p1Bar,p.p2Bar),cool=diff(p.hotC,p.coldC);
 const temperatures=recent.flatMap(s=>[s.payload.hotC,s.payload.coldC,s.payload.viscosityC,s.payload.ambientC]).filter(numeric);
 const domain:[number,number]|undefined=temperatures.length?[Math.min(...temperatures)-1,Math.max(...temperatures)+1]:undefined;
 const state=stale?'Fan state unavailable':p.fanOn===true?'Fan on · fixed speed':p.fanOn===false?'Fan off':'Fan state unavailable';
 const tempRows:[string,unknown,string][]=[['Hot oil',p.hotC,'#b95c36'],['Cooled oil',p.coldC,'#337c9a'],['Capillary',p.viscosityC,'#9c6c43'],['Ambient',p.ambientC,'#568879']];
 return <div className={'weather-overview '+mode}>
 <section className="weather-hero">
  <div className="weather-hero-main"><div className="weather-kicker"><span className="weather-dot"/>{stale?'NO CURRENT TELEMETRY':'LIVE THERMAL CONDITION'}</div>
   <h1>Hydraulic oil</h1><div className="v2-hero-value weather-number">{fmt(p.hotC,2)}<span>°C</span></div>
   <div className="weather-condition">{stale?'Waiting for readings':condition}</div>
   <div className="weather-hero-meta"><span>{cooling?'↘':heating?'↗':'→'} {numeric(rate)&&!stale?fmt(rate,2)+' °C/min':'Trend unavailable'}</span><span>Hot oil temperature</span></div>
  </div><ThermalArt p={p} stale={stale}/>
  <div className="weather-hero-bottom"><div><span>COOLED OIL</span><strong>{fmt(p.coldC,2)}<small> °C</small></strong></div><div><span>COOLING DIFFERENCE</span><strong>{fmt(cool,2)}<small> °C</small></strong></div><div><span>AMBIENT</span><strong>{fmt(p.ambientC,2)}<small> °C</small></strong></div></div>
 </section>
 <section className="weather-trend"><div className="weather-heading"><div><span className="weather-kicker">RECENT MEASUREMENTS</span><h2>Temperature over time</h2></div><span className="weather-sub">{recent.length} samples</span></div>
 <div className="weather-chart-legend">{tempRows.map(([label,,color])=><span key={label}><i style={{background:color}}/>{label}</span>)}</div>
 <div className="weather-chart">{(['hotC','coldC','viscosityC','ambientC'] as const).map((k,i)=><Trace key={k} values={recent.map(s=>s.payload[k])} color={tempRows[i][2]} domain={domain}/>)}</div><div className="weather-chart-axis"><span>Earlier</span><span>Latest reading</span></div>
 </section>
 <section className="weather-circuit"><div className="weather-heading"><div><span className="weather-kicker">SYSTEM VISUALIZATION</span><h2>Oil in motion</h2></div><span className="weather-sub">{state}</span></div>
 <div className="weather-circuit-body"><div className="weather-loop-stage"><Loop p={p} stale={stale}/></div><aside className="weather-circuit-summary"><div><span>FLOW RATE</span><strong>{fmt(p.flowLpm,4)}<small> L/min</small></strong></div><div><span>PRESSURE DIFFERENCE</span><strong>{fmt(delta,4)}<small> bar</small></strong></div><div><span>COOLING DIFFERENCE</span><strong>{fmt(cool,3)}<small> °C</small></strong></div><p>Conceptual circuit, not a plumbing schematic. Motion represents reported flow and fan state, not measured RPM.</p></aside></div></section>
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
