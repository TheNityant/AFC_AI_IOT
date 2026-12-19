'use client';

import {useEffect, useState, type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import PairingField, {isPairingCode, normalizePairingCode, pairingFromLocation, storePairing} from './pairing-field';

export default function GuestSignIn({client, onBegin, onComplete, onManager}: {
  client: SupabaseClient;
  onBegin: () => void;
  onComplete: () => void;
  onManager: () => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {setCode(pairingFromLocation());}, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !isPairingCode(code)) return;
    setBusy(true);
    setError('');
    onBegin();
    try {
      const {data: existing, error: sessionError} = await client.auth.getSession();
      if (sessionError) throw sessionError;
      let current = existing.session;
      if (current && !current.user.is_anonymous) {
        onComplete();
        return;
      }
      if (!current) {
        const {data, error} = await client.auth.signInAnonymously();
        if (error) throw error;
        current = data.session;
      }
      if (!current?.user.is_anonymous) throw new Error('Guest sign-in is unavailable.');
      const {data, error} = await client.rpc('afc_redeem_pairing_code', {pair_code: normalizePairingCode(code)});
      if (error) throw error;
      if (!data) throw new Error('Use a valid, unused viewer code. Installer codes require manager sign-in.');
      localStorage.setItem('afc-machine-' + current.user.id, data as string);
      storePairing('');
      onComplete();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the machine.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="login"><div className="loginPanel machine-panel">
    <div className="wordmark">AFC <span>intelligence</span></div>
    <h1>Open a machine</h1>
    <p>Scan a viewer QR or enter the printed machine code.</p>
    <form onSubmit={submit}>
      <PairingField value={code} onChange={value => {setCode(value);storePairing(value);}} disabled={busy}/>
      <button disabled={busy || !isPairingCode(code)}>{busy ? 'Opening machine…' : 'Open machine'}</button>
    </form>
    <button className="machine-logout" type="button" disabled={busy} onClick={() => {
      setError('');
      setBusy(true);
      void onManager().catch(failure => setError(failure.message)).finally(() => setBusy(false));
    }}>Machine manager sign-in</button>
    {error && <p role="alert">{error}</p>}
  </div></main>;
}
