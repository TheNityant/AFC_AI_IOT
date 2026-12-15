'use client';
import {useEffect,useRef} from 'react';
import {motion,useReducedMotion} from 'motion/react';
import {Activity,ChartNoAxesCombined,BrainCircuit,PanelLeftClose,PanelLeftOpen,LayoutDashboard,X,ShieldCheck} from 'lucide-react';
export type DashboardView='overview'|'scientific'|'predict';
const views=[{id:'overview',label:'Live overview',detail:'Oil condition & 3D system',Icon:Activity},{id:'scientific',label:'Scientific analysis',detail:'Measurements & history',Icon:ChartNoAxesCombined},{id:'predict',label:'Predictive maintenance',detail:'Model readiness',Icon:BrainCircuit}] as const;
function ViewLinks({value,onChange,scope}:{value:DashboardView;onChange:(value:DashboardView)=>void;scope:string}){
 const reduce=useReducedMotion();
 return <nav className="dashboard-links" aria-label="Dashboard views">{views.map(({id,label,detail,Icon})=><button key={id} type="button" className={value===id?'selected':''} title={label} aria-label={label} aria-current={value===id?'page':undefined} aria-pressed={value===id} onClick={()=>onChange(id)}>
 {value===id&&<motion.span className="sidebar-indicator" layoutId={'afc-sidebar-'+scope} transition={reduce?{duration:0}:{type:'spring',stiffness:400,damping:35}} aria-hidden="true"/>}
 <Icon size={20} strokeWidth={1.8} aria-hidden="true"/><span className="sidebar-link-text"><strong>{label}</strong><small>{detail}</small></span></button>)}</nav>;
}
export default function DashboardNav({value,onChange,open,onClose,compact,onCompact}:{value:DashboardView;onChange:(value:DashboardView)=>void;open:boolean;onClose:()=>void;compact:boolean;onCompact:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=dialog.current;if(!el)return;if(open&&!el.open)el.showModal();else if(!open&&el.open)el.close()},[open]);
 useEffect(()=>{const media=window.matchMedia('(min-width:901px)');const change=()=>{if(media.matches&&dialog.current?.open)dialog.current.close()};media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[]);
 return <>
 <aside className="dashboard-sidebar" aria-label="Dashboard navigation"><div className="sidebar-top"><div className="sidebar-title"><LayoutDashboard size={21}/><span>Dashboard</span></div><button className="sidebar-collapse" aria-label={compact?'Expand sidebar':'Collapse sidebar'} onClick={onCompact}>{compact?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button></div>
 <div className="sidebar-label">Workspace</div><ViewLinks value={value} onChange={onChange} scope="desktop"/>
 <div className="sidebar-footer"><ShieldCheck size={17}/><span>Read-only monitoring</span></div></aside>
 <dialog ref={dialog} className="dashboard-drawer" aria-label="Dashboard menu" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget){const rect=e.currentTarget.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)onClose()}}}>
 <div className="sidebar-top"><div className="sidebar-title"><LayoutDashboard size={22}/><span>Dashboard</span></div><button autoFocus className="drawer-close" aria-label="Close dashboard menu" onClick={onClose}><X size={21}/></button></div>
 <div className="sidebar-label">Workspace</div><ViewLinks value={value} onChange={onChange} scope="mobile"/><div className="sidebar-footer"><ShieldCheck size={17}/><span>Read-only monitoring</span></div></dialog>
 </>;
}
