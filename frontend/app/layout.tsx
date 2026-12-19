import type { Metadata,Viewport } from 'next';
import './globals.css';
import './machine-improvements.css';
import './replay-experience.css';
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover'};
export const metadata:Metadata={title:'AFC Intelligence',description:'Hydraulic oil condition monitoring'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
