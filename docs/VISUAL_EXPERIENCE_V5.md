# Visual experience V5

- Dark instrument workspace by default, persistent light theme, adaptive thermal accent, compact navigation and earlier digital twin placement.
- Thermal chart uses actual acquisition timestamps, channel toggles, 30/60/90 sample windows and keyboard-accessible sample scrubber. No synthetic readings.
- Three.js scene adds equipment labels, selected part marker, equipment detail, camera fit on narrow displays and expanded view. Rendering skips idle frames and targets about 30 FPS for autonomous animation; interaction can render at display rate. Shared static geometry and reusable color/vector objects reduce allocation. Offscreen and hidden-tab drawing remain suspended.
- Scientific analysis is dynamically loaded, live overview is memoized against clock-only updates. Existing auth, telemetry, CSV, archive and model readiness contracts unchanged.
- Tests exercise theme switching, channel filtering, sample window and expansion in addition to existing integration tests. Actual visual inspection and measured GPU/CPU performance are not yet established. The model is conceptual, not mechanical CAD or a hydraulic simulation.
