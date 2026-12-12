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
function Card({name,kicker,children,kind}:{name:string,kicker:string,children:React.ReactNode,kind:string}){return <article className={'v2-card '+kind}><div className="v2-cardhead"><h3>{name}</h3><span>{kicker}</span></div>{children}</article>}
export default function Overview({p,recent,stale,rate,condition}:{p:Payload,recent:Sample[],stale:boolean,rate:number|null,condition:string}){
 const cooling= !stale&&numeric(rate)&&rate<-.1;
 const heating= !stale&&numeric(rate)&&rate>.1;
 const color=stale?'neutral':cooling?'cooling':heating?'heating':'steady';
 const delta=diff(p.p1Bar,p.p2Bar),cool=diff(p.hotC,p.coldC);
 const temps=recent.flatMap(s=>[s.payload.hotC,s.payload.coldC]).filter(numeric);
 const domain:[number,number]|undefined=temps.length?[Math.min(...temps)-1,Math.max(...temps)+1]:undefined;
 const state=stale?'State unavailable':p.fanOn===true?'Fan on · fixed speed':p.fanOn===false?'Fan off':'Fan state unavailable';
 return <div className={'v2-overview '+color}>
 <section className="v2-hero">
 <div className="v2-hero-copy"><span className="v2-eyebrow">THERMAL CONDITION / 01</span><h1>Oil at a glance.</h1><div className="v2-hero-value">{fmt(p.hotC,2)}<span>°C</span></div><div className="v2-hero-label">Hot oil temperature</div><div className="v2-trendlabel"><span>{cooling?'↘':heating?'↗':'—'}</span> {numeric(rate)?fmt(rate,2)+' °C/min':'Trend pending'} <b>{stale?'Not current':condition}</b></div><p>Illustrative thermal colors, not equipment limits.</p></div>
 <div className="v2-loopbox"><div className="v2-loophead"><span>HYDRAULIC LOOP</span><span>{state}</span></div><Loop p={p} stale={stale}/><div className="v2-loopfoot">Conceptual system view · values from telemetry</div></div>
 </section>
 <section className="v2-history"><div className="v2-sectionhead"><div><span className="v2-eyebrow">RECENT SAMPLES</span><h2>Thermal evolution</h2></div><span className="v2-inline">Hot <i/> Cold <i/></span></div><div className="v2-historyplot"><Trace values={recent.map(s=>s.payload.hotC)} color="#bb6747" domain={domain}/><Trace values={recent.map(s=>s.payload.coldC)} color="#468982" domain={domain}/></div><div className="v2-axis"><span>Earlier</span><span>Latest · {recent.length} samples</span></div></section>
 <div className="v2-sectionhead v2-sensorhead"><div><span className="v2-eyebrow">SENSOR TELEMETRY</span><h2>Inside the oil circuit</h2></div><span>Six measurement groups</span></div>
 <section className="v2-grid">
 <Card name="Temperature" kicker="01 / °C" kind="v2-temp"><Value v={p.hotC} unit="°C"/><div className="v2-temprows">{[['Hot',p.hotC],['Cold',p.coldC],['Capillary',p.viscosityC],['Ambient',p.ambientC]].map(([label,v],i)=><div key={String(label)}><span>{label}</span><div><i style={{width:(numeric(v)?Math.max(0,Math.min(100,v)):0)+'%',background:['#bc684c','#6b9eaa','#bd9b67','#8ba79b'][i]}}/></div><b>{fmt(v,2)}°</b></div>)}</div></Card>
 <Card name="Dynamic viscosity" kicker="02 / mPa·s" kind="v2-visc"><Value v={p.viscosityMpaS} unit="mPa·s" places={4}/><Trace values={recent.map(s=>s.payload.viscosityMpaS)} color="#86739f"/><p>Reported viscosity · no inferred value</p></Card>
 <Card name="Differential pressure" kicker="03 / bar" kind="v2-pressure"><Value v={delta} unit="bar" places={4}/><div className="v2-pair"><div><span>UPSTREAM / P1</span><b>{fmt(p.p1Bar,4)}</b></div><div><span>DOWNSTREAM / P2</span><b>{fmt(p.p2Bar,4)}</b></div></div><Trace values={recent.map(s=>diff(s.payload.p1Bar,s.payload.p2Bar))} color="#537eaa"/></Card>
 <Card name="Water activity" kicker="04 / aw" kind="v2-water"><div className="v2-waterbody"><div><Value v={p.waterActivity} unit="aw" places={4}/><p>{numeric(p.waterActivity)?'Dimensionless water activity':'Sensor value unavailable'}</p></div><div className="v2-ring" style={{'--ring':numeric(p.waterActivity)?Math.max(0,Math.min(1,p.waterActivity))*100+'%':'0%'} as CSSProperties}><span>{numeric(p.waterActivity)?fmt(p.waterActivity,2):'—'}</span></div></div></Card>
 <Card name="Flow rate" kicker="05 / L/min" kind="v2-flow"><Value v={p.flowLpm} unit="L/min" places={4}/><Trace values={recent.map(s=>s.payload.flowLpm)} color="#427f93"/><p>Reported volumetric flow</p></Card>
 <Card name="Cooling difference" kicker="06 / °C" kind="v2-cool"><Value v={cool} unit="°C" places={3}/><Trace values={recent.map(s=>diff(s.payload.hotC,s.payload.coldC))}/><p>{state} · hot minus cold</p></Card>
 </section></div>
}
