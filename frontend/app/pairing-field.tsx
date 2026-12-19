'use client';

import {useEffect, useRef, useState} from 'react';

const key = 'afc-pending-pairing';
const pattern = /^[0-9A-HJKMNP-TV-Z]{9}$/;

export function normalizePairingCode(value: string) {
  return value.replace(/[ -]/g, '').toUpperCase();
}

export function isPairingCode(value: string) {
  return pattern.test(normalizePairingCode(value));
}

export function pairingFromLocation() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const candidate = hash.get('pair');
  if (candidate !== null) {
    hash.delete('pair');
    const rest = hash.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + (rest ? '#' + rest : ''));
    if (isPairingCode(candidate)) storePairing(candidate);
  }
  return sessionStorage.getItem(key) ?? '';
}

export function storePairing(value: string) {
  if (value) sessionStorage.setItem(key, value);
  else sessionStorage.removeItem(key);
}

export default function PairingField({value, onChange, disabled}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const onScan = useRef(onChange);
  useEffect(() => {onScan.current = onChange;}, [onChange]);

  useEffect(() => {
    if (!scanning) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;

    async function scan() {
      const target = video.current;
      if (!navigator.mediaDevices?.getUserMedia || !target) throw new Error('Camera unavailable');
      const {default: decode} = await import('jsqr');
      if (stopped) return;
      stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}}});
      if (stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      target.srcObject = stream;
      await target.play();
      if (stopped) return;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) throw new Error('Camera preview unavailable');
      timer = window.setInterval(() => {
        if (target.readyState < 2 || target.videoWidth === 0) return;
        canvas.width = Math.min(640, target.videoWidth);
        canvas.height = Math.round(target.videoHeight * canvas.width / target.videoWidth);
        ctx.drawImage(target, 0, 0, canvas.width, canvas.height);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const match = decode(frame.data, frame.width, frame.height, {inversionAttempts: 'dontInvert'});
        if (!match) return;
        let code = normalizePairingCode(match.data);
        try {
          const link = new URL(match.data);
          if (link.origin !== window.location.origin) {
            setError('This QR belongs to a different website. Try the printed machine code.');
            return;
          }
          code = normalizePairingCode(new URLSearchParams(link.hash.slice(1)).get('pair') ?? '');
        } catch {
          // A QR may contain the pairing code by itself.
        }
        if (!pattern.test(code)) return;
        onScan.current(code.slice(0, 3) + '-' + code.slice(3, 6) + '-' + code.slice(6));
        setError('');
        setScanning(false);
      }, 160);
    }

    void scan().catch(() => {
      if (!stopped) {
        setError('Camera unavailable. Use the printed machine code instead.');
        setScanning(false);
      }
    });
    return () => {
      stopped = true;
      if (timer !== undefined) window.clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, [scanning]);

  return <div className="pairing-field">
    <label>Machine code
      <input value={value} maxLength={11} disabled={disabled} placeholder="ABC-123-XYZ"
        autoCapitalize="characters" spellCheck={false} onChange={event => onChange(event.target.value.toUpperCase())}/>
    </label>
    <button type="button" className="camera-pairing" disabled={disabled} onClick={() => {
      setError('');
      setScanning(value => !value);
    }}>{scanning ? 'Close camera' : 'Scan machine QR'}</button>
    {scanning && <video ref={video} muted playsInline aria-label="Machine QR camera preview"/>}
    {error && <p role="status">{error}</p>}
  </div>;
}
