'use client';
import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Box,RotateCcw,Scan,Pause,Play,Move3D,Maximize2,Minimize2,Eye,EyeOff} from 'lucide-react';
import {fmt,numeric,type Payload} from '../lib/telemetry';

type Props={p:Payload;stale:boolean};
type Part='Reservoir'|'Pump'|'Flow meter'|'Hot sensor'|'P1 pressure'|'Viscosity branch'|'T2 capillary'|'P2 pressure'|'Return sensor';
const parts:Part[]=['Reservoir','Pump','Flow meter','Hot sensor','P1 pressure','Viscosity branch','T2 capillary','P2 pressure','Return sensor'];
const labelsByPart:Record<Part,string>={
 'Reservoir':'TANK','Pump':'PUMP','Flow meter':'FLOW','Hot sensor':'PT100 · T1',
 'P1 pressure':'P1 · IN','Viscosity branch':'CAPILLARY','T2 capillary':'PT100 · T2',
 'P2 pressure':'P2 · OUT','Return sensor':'RETURN · T3',
};
function description(part:Part,p:Payload):[string,string]{
 switch(part){
 case 'Reservoir':return ['Reservoir','Oil storage'];
 case 'Pump':return ['Circulation pump','Reported flow: '+fmt(p.flowLpm,4)+' L/min'];
 case 'Flow meter':return ['Flow meter','Reported volumetric flow: '+fmt(p.flowLpm,4)+' L/min'];
 case 'Hot sensor':return ['Hot-oil PT100 · T1',fmt(p.hotC,2)+' °C'];
 case 'P1 pressure':return ['Upstream pressure · P1',fmt(p.p1Bar,4)+' bar'];
 case 'Viscosity branch':return ['Capillary viscosity section','Viscosity '+fmt(p.viscosityMpaS,4)+' mPa·s · P1 / P2 pressure differential'];
 case 'T2 capillary':return ['Capillary temperature · T2',fmt(p.viscosityC,2)+' °C'];
 case 'P2 pressure':return ['Downstream pressure · P2',fmt(p.p2Bar,4)+' bar'];
 case 'Return sensor':return ['Return-line temperature · T3 (schematic)',fmt(p.coldC,2)+' °C'];
 }
}
function labelReading(part:Part,p:Payload):string{
 switch(part){
 case 'Hot sensor':return fmt(p.hotC,1)+'°';
 case 'T2 capillary':return fmt(p.viscosityC,1)+'°';
 case 'Return sensor':return fmt(p.coldC,1)+'°';
 case 'P1 pressure':return fmt(p.p1Bar,2)+' bar';
 case 'P2 pressure':return fmt(p.p2Bar,2)+' bar';
 case 'Flow meter':return fmt(p.flowLpm,2)+' L/min';
 case 'Viscosity branch':return fmt(p.viscosityMpaS,1)+' mPa·s';
 default:return '';
 }
}
export default function HydraulicTwin({p,stale}:Props){
 const mount=useRef<HTMLDivElement>(null),data=useRef({p,stale}),running=useRef(true),api=useRef<{reset:()=>void;top:()=>void;focus:(part:Part)=>void}|null>(null);
 const [selected,setSelected]=useState<Part>('Hot sensor'),[paused,setPaused]=useState(false),[status,setStatus]=useState<'loading'|'ready'|'fallback'>('loading'),[labels,setLabels]=useState(true),[expanded,setExpanded]=useState(false),[touchActive,setTouchActive]=useState(false);
 const selectedRef=useRef<Part>('Hot sensor'),showLabelsRef=useRef(true),labelLayer=useRef<HTMLDivElement>(null),leaderLayer=useRef<SVGSVGElement>(null),dirty=useRef(true);
 useEffect(()=>{selectedRef.current=selected;dirty.current=true},[selected]);
 useEffect(()=>{showLabelsRef.current=labels;dirty.current=true},[labels,expanded]);
 useEffect(()=>{if(!expanded)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setExpanded(false);setTouchActive(false)}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[expanded]);
 useEffect(()=>{data.current={p,stale};dirty.current=true},[p,stale]);
 useEffect(()=>{running.current=!paused;dirty.current=true},[paused]);
 useEffect(()=>{
  const host=mount.current;if(!host)return;let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});}catch{setStatus('fallback');return;}
  const scene=new T.Scene();renderer.setClearColor(0x000000,0);
  const camera=new T.PerspectiveCamera(39,1,.1,60);
  const initial=new T.Vector3(10,9.2,12);camera.position.copy(initial);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,window.matchMedia('(pointer: coarse)').matches?1.25:1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
  host.appendChild(renderer.domElement);renderer.domElement.setAttribute('aria-label','Interactive conceptual 3D hydraulic circuit');renderer.domElement.setAttribute('role','img');
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.6,0);controls.enableDamping=true;controls.enablePan=false;controls.minDistance=7;controls.maxDistance=32;controls.maxPolarAngle=Math.PI*.48;controls.update();const onChange=()=>{dirty.current=true};controls.addEventListener('change',onChange);
  scene.add(new T.HemisphereLight('#d9ecff','#253142',2.6));const key=new T.DirectionalLight('#f5e7d6',3);key.position.set(4,8,5);scene.add(key);const fill=new T.DirectionalLight('#76c5ff',1.7);fill.position.set(-5,4,-6);scene.add(fill);
  const model=new T.Group();scene.add(model);
  const mat=(color:string,metalness=.28,roughness=.38)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const steel=mat('#bbc9cf',.70),dark=mat('#252d31',.36),body=mat('#626e74'),gold=mat('#c88d43',.58),black=mat('#171d23',.15,.63),warmMat=mat('#be7741');
  const pickable:T.Mesh[]=[];
  function add(g:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,parent:T.Object3D=model,part?:Part){const mesh=new T.Mesh(g,m);mesh.position.set(x,y,z);parent.add(mesh);if(part){mesh.userData.part=part;pickable.push(mesh)}return mesh}
  const geometryCache=new Map<string,T.BufferGeometry>();function geometry(key:string,make:()=>T.BufferGeometry){let g=geometryCache.get(key);if(!g){g=make();geometryCache.set(key,g)}return g;}
  const box=(w:number,h:number,d:number,m:T.Material,x:number,y:number,z:number,parent:T.Object3D=model,part?:Part)=>add(geometry('b:'+w+','+h+','+d,()=>new T.BoxGeometry(w,h,d)),m,x,y,z,parent,part);
  const cyl=(r:number,h:number,m:T.Material,x:number,y:number,z:number,parent:T.Object3D=model,part?:Part)=>add(geometry('c:'+r+','+h,()=>new T.CylinderGeometry(r,r,h,24)),m,x,y,z,parent,part);
  const v=(a:number[])=>new T.Vector3(a[0],a[1],a[2]);
  function route(points:number[][],material:T.Material,r=.095){const curve=new T.CatmullRomCurve3(points.map(v),false,'centripetal');add(new T.TubeGeometry(curve,64,r,8,false),material,0,0,0);return curve}
  // The bench photos show one continuous raised hose loop and a side-mounted tank and pump.
  box(10.1,.17,5.9,black,0,-.13,0);
  box(1.65,2.05,1.42,steel,3.7,1.02,1.5,model,'Reservoir');
  box(1.74,.12,1.5,body,3.7,2.08,1.5,model,'Reservoir');
  box(.72,.10,.14,dark,3.7,2.2,1.5,model,'Reservoir');
  box(.35,.23,.04,steel,3.7,1.72,2.23,model,'Reservoir');
  const motor=cyl(.37,.78,dark,3.5,.49,-.95,model,'Pump');motor.rotation.z=Math.PI/2;
  box(.8,.15,.62,body,3.52,.085,-.95,model,'Pump');
  const pumpFace=cyl(.27,.07,gold,3.94,.49,-.95,model,'Pump');pumpFace.rotation.z=Math.PI/2;
  const supply=route([[3.7,.58,.79],[3.58,.58,.15],[3.5,.58,-.55]],dark,.102);
  const loop=route([[3.5,.58,-1.35],[2.6,.58,-2.4],[.5,.58,-2.55],[-1.9,.58,-2.42],
    [-3.7,.58,-1.8],[-4.34,.58,-.35],[-4.02,.58,1.25],[-2.65,.58,2.33],
    [-.35,.58,2.4],[1.85,.58,2.24],[2.86,.58,1.85]],dark,.11);
  for(const t of [.10,.22,.37,.51,.66,.78,.87]){
    const q=loop.getPointAt(t);
    cyl(.082,.52,steel,q.x,.26,q.z);
  }
  function couplingAt(t:number,length:number,part?:Part){
    const point=loop.getPointAt(t), tangent=loop.getTangentAt(t);
    const fitting=cyl(.16,length,steel,point.x,point.y,point.z,model,part);
    fitting.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),tangent);
  }
  for(const t of [.13,.26,.36,.52,.68,.81,.94])couplingAt(t,.38);
  couplingAt(.79,1.05,'Viscosity branch');
  const placement:Record<Part,T.Vector3>={
    'Reservoir':new T.Vector3(3.7,1.1,1.5),
    'Pump':new T.Vector3(3.5,.5,-.95),
    'Flow meter':loop.getPointAt(.17),
    'Hot sensor':new T.Vector3(-3.95,.75,-1.05),
    'P1 pressure':loop.getPointAt(.74),
    'Viscosity branch':loop.getPointAt(.79),
    'T2 capillary':loop.getPointAt(.79).add(new T.Vector3(0,.30,0)),
    'P2 pressure':loop.getPointAt(.85),
    'Return sensor':loop.getPointAt(.95),
  };
  // Distinct 3D instrumentation markers follow the tube centreline.
  // They are schematic marker locations, not validated mounting coordinates.
  const markerBlue=mat('#7ccfdf'),markerGold=mat('#e2b36a');
  const markerGeo=geometry('sensor-marker',()=>new T.SphereGeometry(.13,14,10));
  for(const part of ['Flow meter','P1 pressure','P2 pressure','T2 capillary','Return sensor'] as Part[]){
    const point=placement[part];
    const stem=cyl(.035,.34,markerGold,point.x,point.y+.22,point.z,model,part);
    stem.userData.part=part;
    add(markerGeo,markerBlue,point.x,point.y+.42,point.z,model,part);
  }
  // Capillary and hot-oil sensor are individually selectable in the model.
  cyl(.095,.31,warmMat,-3.95,.75,-1.05,model,'Hot sensor');
  const paths=[supply,loop];
  // Moving markers indicate a reported positive flow, not velocity, branch split or RPM.
  const glow=new T.MeshBasicMaterial({color:'#f9cb8e'});const dotGeo=new T.SphereGeometry(.075,8,6);const particles:T.Mesh[]=[];
  for(let i=0;i<24;i++){const dot=add(dotGeo,glow,0,0,0);dot.visible=false;particles.push(dot);}
  const selectionRing=new T.Mesh(new T.TorusGeometry(.29,.025,8,32),new T.MeshBasicMaterial({color:'#9de5f8'}));selectionRing.rotation.x=-Math.PI/2;model.add(selectionRing);
  const anchorVectors=parts.map(part=>placement[part].clone().add(new T.Vector3(0,.60,0)));
  const projected=new T.Vector3(),particlePoint=new T.Vector3(),hotA=new T.Color('#c5a675'),hotB=new T.Color('#e56b36'),neutral=new T.Color('#617687');
  const ray=new T.Raycaster(),pointer=new T.Vector2();let down:[number,number]|null=null;
  const onDown=(e:PointerEvent)=>{down=[e.clientX,e.clientY]};
  const onUp=(e:PointerEvent)=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5){down=null;return}down=null;const b=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);ray.setFromCamera(pointer,camera);const hit=ray.intersectObjects(pickable,false)[0];if(hit)setSelected(hit.object.userData.part as Part)};
  renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('pointerup',onUp);
  const center=new T.Vector3(0,.75,0);
  const direction=initial.clone().sub(center).normalize(),right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),direction).normalize(),up=new T.Vector3().crossVectors(direction,right).normalize();
  const corner=new T.Vector3();
  function fit(){const ty=Math.tan(T.MathUtils.degToRad(camera.fov/2)),tx=ty*camera.aspect;let distance=0;
   for(const x of [-5.35,5.35])for(const y of [-.35,2.35])for(const z of [-3.35,3.35]){corner.set(x,y,z).sub(center);distance=Math.max(distance,corner.dot(direction)+1.12*Math.max(Math.abs(corner.dot(right))/tx,Math.abs(corner.dot(up))/ty));}
   camera.position.copy(center).addScaledVector(direction,Math.max(8,distance));controls.target.copy(center);controls.update();camera.updateMatrixWorld();dirty.current=true;
  }
  let prevW=0,prevH=0;
  const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);if(w===prevW&&h===prevH)return;prevW=w;prevH=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=camera.aspect<1.3?Math.min(57,42*1.3/camera.aspect):42;camera.updateProjectionMatrix();fit();renderer.render(scene,camera);renderer.domElement.dataset.frame='ready';dirty.current=true};
  const ro=new ResizeObserver(resize);ro.observe(host);resize();
  let visible=true;const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;dirty.current=true},{rootMargin:'30px'});io.observe(host);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,elapsed=0,last=0,dead=false,lastRender=0;
  const heat=(n:number)=>Math.max(0,Math.min(1,(n-25)/65));
  function draw(t:number){
   if(dead)return;frame=requestAnimationFrame(draw);
   if(!visible||document.hidden){last=t;return}
   const {p,stale}=data.current;const animate=running.current&&!reduced.matches;const flow=!stale&&numeric(p.flowLpm)&&p.flowLpm>0;
   const moving=animate&&flow;const changed=controls.update();
   if(!dirty.current&&!moving&&!changed){last=t;return}
   if(moving&&!dirty.current&&!changed&&t-lastRender<32)return;
   const dt=Math.min(.05,Math.max(0,(t-last)/1000));last=t;lastRender=t;
   if(moving)elapsed+=dt;
   for(let i=0;i<particles.length;i++){const path=paths[i%paths.length];particles[i].visible=flow&&animate;if(flow&&animate){path.getPointAt((elapsed*.19+Math.floor(i/paths.length)/6)%1,particlePoint);particles[i].position.copy(particlePoint);}}
   const hotValid=!stale&&numeric(p.hotC);
   if(hotValid)warmMat.color.copy(hotA).lerp(hotB,heat(p.hotC as number));else warmMat.color.copy(neutral);
   selectionRing.position.copy(placement[selectedRef.current]);selectionRing.position.y+=.14;
   camera.updateMatrixWorld();
   const layer=labelLayer.current,leaders=leaderLayer.current;
   if(layer && leaders){
     const w=layer.clientWidth,h=layer.clientHeight;
     leaders.setAttribute('viewBox','0 0 '+w+' '+h);
     const placed:Array<{x:number;y:number;w:number;h:number}>=[];
     for(let i=0;i<parts.length;i++){
       const el=layer.children[i] as HTMLElement|undefined;
       const line=leaders.children[i] as SVGLineElement|undefined;
       if(!el||!line)continue;
       projected.copy(anchorVectors[i]).project(camera);
       const visibleLabel=projected.z>-1&&projected.z<1&&Math.abs(projected.x)<1.35&&Math.abs(projected.y)<1.35;
       if(!visibleLabel){el.style.visibility='hidden';line.style.visibility='hidden';continue;}
       const ax=(projected.x+1)*w/2,ay=(1-projected.y)*h/2;
       const width=el.offsetWidth||62,height=el.offsetHeight||25;
       let x=Math.max(width/2+6,Math.min(w-width/2-6,ax));
       let y=Math.max(height+9,Math.min(h-9,ay-12));
       // Keep projected labels in the view and avoid covering neighbouring sensor labels.
       for(let attempt=0;attempt<18;attempt++){
         const collides=placed.some(r=>Math.abs(x-r.x)<(width+r.w)/2+4&&Math.abs((y-height/2)-(r.y-r.h/2))<(height+r.h)/2+4);
         if(!collides)break;
         y=Math.max(height+9,Math.min(h-9,y+(attempt%2===0?17:-27)));
         if(attempt%3===2)x=Math.max(width/2+6,Math.min(w-width/2-6,x+(i%2===0?28:-28)));
       }
       placed.push({x,y,w:width,h:height});
       el.style.left=x+'px';el.style.top=y+'px';el.style.visibility='visible';
       line.setAttribute('x1',String(ax));line.setAttribute('y1',String(ay));
       line.setAttribute('x2',String(x));line.setAttribute('y2',String(y-height));
       line.style.visibility=showLabelsRef.current || parts[i]===selectedRef.current ? 'visible' : 'hidden';
     }
   }
   dirty.current=false;renderer.render(scene,camera);renderer.domElement.dataset.frame='ready';
  }
  api.current={reset:()=>fit(),top:()=>{camera.position.set(0,15,.01);controls.target.set(0,.4,0);controls.update()},focus:(part)=>{const target=placement[part].clone();target.y+=.35;camera.position.add(target.clone().sub(controls.target));controls.target.copy(target);controls.update();dirty.current=true}};
  const lost=(event:Event)=>{event.preventDefault();dead=true;cancelAnimationFrame(frame);setStatus('fallback')};renderer.domElement.addEventListener('webglcontextlost',lost);
  setStatus('ready');frame=requestAnimationFrame(draw);
  return()=>{dead=true;cancelAnimationFrame(frame);api.current=null;ro.disconnect();io.disconnect();controls.removeEventListener('change',onChange);controls.dispose();renderer.domElement.removeEventListener('pointerdown',onDown);renderer.domElement.removeEventListener('pointerup',onUp);renderer.domElement.removeEventListener('webglcontextlost',lost);const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();scene.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.LineSegments){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m)}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());renderer.dispose();renderer.domElement.remove();};
 },[]);
 const [title,detail]=description(selected,p);
 return <div className={'twin '+(expanded?'twin-expanded':'')}><div className="twin-toolbar"><span><Box size={15}/> 3D view</span><div><button aria-label={labels?'Show selected label only':'Show all sensor labels'} onClick={()=>setLabels(v=>!v)}>{labels?<Eye size={16}/>:<EyeOff size={16}/>}</button><button aria-label={expanded?'Exit expanded view':'Expand 3D view'} onClick={()=>setExpanded(v=>!v)}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button><button aria-label={paused?'Resume visualization':'Pause visualization'} onClick={()=>setPaused(v=>!v)} disabled={status!=='ready'}>{paused?<Play size={16}/>:<Pause size={16}/>}</button><button aria-label="Top view" onClick={()=>api.current?.top()} disabled={status!=='ready'}><Scan size={16}/></button><button aria-label="Reset camera" onClick={()=>api.current?.reset()} disabled={status!=='ready'}><RotateCcw size={16}/></button></div></div>
 <div className="twin-viewport" data-renderer={status} data-touch-active={touchActive||expanded}><div ref={mount} className="twin-canvas" style={{visibility:status==='ready'?'visible':'hidden'}}/>{status!=='ready'&&<div className="twin-fallback"><Box size={36}/><strong>{status==='loading'?'Preparing 3D system':'3D unavailable on this device'}</strong><span>Live component readings remain available below.</span></div>}<svg ref={leaderLayer} className="twin-leaders" aria-hidden="true" style={{display:status==='ready'?'block':'none'}}>{parts.map(part=><line key={part} stroke="#91bdca" strokeWidth="1" strokeDasharray="2 3"/>)}</svg><div className="twin-labels" data-all={labels} ref={labelLayer} style={{display:status==='ready'?'block':'none'}}>{parts.map(part=><span key={part} className={selected===part?'chosen':''}><b>{labelsByPart[part]}</b>{labelReading(part,p)&&<small>{labelReading(part,p)}</small>}</span>)}</div><div className="twin-legend"><span><i/> Circulation loop</span></div><div className="twin-hint"><Move3D size={14}/> Drag to orbit · scroll or pinch to zoom</div>{status==='ready'&&<button className="twin-touch" aria-pressed={touchActive||expanded} onClick={()=>{if(expanded){setExpanded(false);setTouchActive(false)}else setTouchActive(v=>!v)}}>{touchActive||expanded?'Done inspecting':'Explore in 3D'}</button>}</div>
 <div className="twin-parts" aria-label="Inspect hydraulic components">{parts.map(part=><button key={part} aria-pressed={selected===part} onClick={()=>{setSelected(part);api.current?.focus(part)}}>{part}</button>)}</div><div className="twin-inspector" aria-live="off"><strong>{title}</strong><span>{detail}{stale?' · last-known / unavailable':''}</span></div><p className="twin-disclaimer">Geometry follows the photographed bench. Sensor and equipment pins mark approximate schematic positions, not verified physical mounting locations.</p></div>
}
