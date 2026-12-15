'use client';
import {motion,useReducedMotion} from 'motion/react';
import {Activity,ChartNoAxesCombined,BrainCircuit} from 'lucide-react';
export type DashboardView='overview'|'scientific'|'predict';
const views=[{id:'overview',label:'Live overview',short:'Overview',Icon:Activity},{id:'scientific',label:'Scientific analysis',short:'Analysis',Icon:ChartNoAxesCombined},{id:'predict',label:'Predictive maintenance',short:'Maintenance',Icon:BrainCircuit}] as const;
// Shared-layout active indicator inspired by Aceternity UI Animated Tabs.
// Adapted for a controlled application view rather than animated content stacks.
export default function DashboardNav({value,onChange}:{value:DashboardView;onChange:(value:DashboardView)=>void}){
 const reduce=useReducedMotion();
 return <nav className="dashboard-nav" aria-label="Dashboard views">{views.map(({id,label,short,Icon})=><button key={id} className={value===id?'selected':''} aria-label={label} aria-pressed={value===id} onClick={()=>onChange(id)}>
 {value===id&&<motion.span className="nav-indicator" layoutId="afc-view-indicator" transition={reduce?{duration:0}:{type:'spring',stiffness:400,damping:35}} aria-hidden="true"/>}
 <Icon size={19} strokeWidth={1.8} aria-hidden="true"/><span className="nav-long">{label}</span><span className="nav-short">{short}</span></button>)}</nav>;
}
