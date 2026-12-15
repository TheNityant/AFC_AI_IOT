'use client';
import {useEffect,useRef} from 'react';
import * as echarts from 'echarts';
import {Sample,fmt,diff,numeric,Payload} from '../lib/telemetry';
type Series={name:string;get:(s:Sample)=>number|null|undefined};
const field=(k:keyof Payload)=>(s:Sample)=>numeric(s.payload[k])?s.payload[k] as number:null;
const groups:{title:string;unit:string;series:Series[]}[]=[
 {title:'Temperature',unit:'°C',series:[{name:'Hot',get:field('hotC')},{name:'Cold',get:field('coldC')},{name:'Capillary',get:field('viscosityC')},{name:'Ambient',get:field('ambientC')}]},
 {title:'Dynamic viscosity',unit:'mPa·s',series:[{name:'Viscosity',get:field('viscosityMpaS')}]},
 {title:'Pressure',unit:'bar',series:[{name:'P1',get:field('p1Bar')},{name:'P2',get:field('p2Bar')},{name:'ΔP',get:s=>diff(s.payload.p1Bar,s.payload.p2Bar)}]},
 {title:'Water activity',unit:'aw',series:[{name:'Water activity',get:field('waterActivity')}]},
 {title:'Flow',unit:'L/min',series:[{name:'Flow',get:field('flowLpm')}]},
 {title:'Cooling ΔT',unit:'°C',series:[{name:'Cooling ΔT',get:s=>diff(s.payload.hotC,s.payload.coldC)}]}
];
function Plot({group,samples,syncGroup}:{group:typeof groups[number];samples:Sample[];syncGroup:string}){
 const el=useRef<HTMLDivElement>(null),chart=useRef<echarts.ECharts|null>(null);
 useEffect(()=>{if(!el.current)return;const c=echarts.init(el.current);chart.current=c;c.group=syncGroup;echarts.connect(syncGroup);const ro=new ResizeObserver(()=>c.resize());ro.observe(el.current);return()=>{ro.disconnect();c.dispose();chart.current=null}},[syncGroup]);
 useEffect(()=>{chart.current?.setOption({animation:false,tooltip:{trigger:'axis'},legend:{top:0},grid:{left:60,right:24,top:42,bottom:55},xAxis:{type:'time'},yAxis:{type:'value',name:group.unit,scale:true},dataZoom:[{type:'inside'},{type:'slider',height:15,bottom:8}],series:group.series.map(s=>({name:s.name,type:'line',showSymbol:false,connectNulls:false,data:samples.map(v=>[Date.parse(v.sampledAt),s.get(v)??null])}))})},[group,samples]);
 return <article className="panel scientificPanel"><h2>{group.title}</h2><div ref={el} className="plot" role="img" aria-label={group.title+' time series'}/></article>
}
export default function Scientific({samples,archive=false}:{samples:Sample[];archive?:boolean}){
 function csv(){const lines=['timestamp,source,hot_c,cold_c,viscosity_c,ambient_c,p1_bar,p2_bar,flow_lpm,viscosity_mpa_s,water_activity',...samples.map(s=>[s.sampledAt,s.source,s.payload.hotC,s.payload.coldC,s.payload.viscosityC,s.payload.ambientC,s.payload.p1Bar,s.payload.p2Bar,s.payload.flowLpm,s.payload.viscosityMpaS,s.payload.waterActivity].join(','))];const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=archive?'afc-archive-page.csv':'afc-session.csv';a.click();URL.revokeObjectURL(url);}
 return <section><div className="panelHead"><h1>{archive?'Archived measurements':'Scientific analysis'}</h1><button onClick={csv} disabled={!samples.length}>{archive?'Export archive page CSV':'Export session CSV'}</button></div><p>{samples.length} {archive?'archived':'recent'} samples · shared time cursor · no fabricated values</p><div className="scienceGrid">{groups.map(g=><Plot key={g.title} group={g} samples={samples} syncGroup={archive?'afc-archive-sync':'afc-live-sync'}/>)}</div><article className="panel"><h2>{archive?'Last payload on this page':'Latest raw payload'}</h2><pre>{JSON.stringify(samples.at(-1)??null,null,2)}</pre></article></section>
}
