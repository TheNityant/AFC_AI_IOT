'use client';
import {useRef,type HTMLAttributes,type PointerEvent} from 'react';
// Adapted from React Bits SpotlightCard (David Haz, 2026).
// See docs/third-party/REACT_BITS_LICENSE.md for upstream license.
// Local pointer handling only; no ambient RAF, global listeners or WebGL.
export default function ThermalSpotlight({className='',children,...rest}:HTMLAttributes<HTMLElement>){
 const root=useRef<HTMLElement>(null);
 function onMove(e:PointerEvent<HTMLElement>){
  if(e.pointerType!=='mouse'||!root.current||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const rect=root.current.getBoundingClientRect();
  root.current.style.setProperty('--spot-x',(e.clientX-rect.left)+'px');
  root.current.style.setProperty('--spot-y',(e.clientY-rect.top)+'px');
  root.current.dataset.spot='true';
 }
 return <section ref={root} {...rest} className={'thermal-spotlight '+className} onPointerMove={onMove} onPointerLeave={()=>{if(root.current)root.current.dataset.spot='false'}}>{children}</section>;
}
