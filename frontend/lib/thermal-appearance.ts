// Visual temperature bands only; not equipment safety thresholds.
export type ThermalPreview='auto'|'cool'|'warm';
export type ThermalAppearance='idle'|'cool'|'temperate'|'warm'|'hot';
export function thermalAppearance(hotC:unknown,stale:boolean,preview:ThermalPreview='auto'):ThermalAppearance{
 if(preview==='cool'||preview==='warm')return preview;
 if(stale||typeof hotC!=='number'||!Number.isFinite(hotC))return 'idle';
 if(hotC<40)return 'cool';
 if(hotC<55)return 'temperate';
 if(hotC<75)return 'warm';
 return 'hot';
}
