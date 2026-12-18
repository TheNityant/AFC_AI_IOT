# Visual experience V4

Three.js 0.180, OrbitControls, Lucide and Motion are integrated directly; no third-party proprietary templates or raw registry components were copied. React Bits, Aceternity and Cult UI serve as design references only.

The interactive model is conceptual and not a CAD model or hydraulic solver. Positive reported flow enables indicative markers; animation speed and distribution do not represent measured velocity, fan RPM or valve position. All actual numerical readings retain the existing data contract. No hardware controls.

WebGL is loaded client-side, pixel ratio capped at 1.5, model geometry reused, offscreen and hidden-tab rendering skipped, reduced motion honored, and resources disposed on unmount. A text inspector remains available when WebGL is unavailable.

Acceptance: CI and actual desktop/mobile visual review are required; fallback smoke coverage is not proof of GPU rendering. Confirm WebGL rendering on a physical browser and verify inspection, orbit/zoom and no horizontal scrolling before merging.
