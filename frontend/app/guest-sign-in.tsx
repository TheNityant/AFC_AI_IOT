'use client';

import {useEffect, useState, type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import PairingField, {isPairingCode, normalizePairingCode, pairingFromLocation, storePairing} from './pairing-field';

export default function GuestSignIn({client, onBegin, onComplete}: {
  client: SupabaseClient;
  onBegin: () => void;
  onComplete: () => void;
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
        const {error} = await client.auth.signOut({scope: 'local'});
        if (error) throw error;
        current = null;
      }
      if (!current) {
        const {data, error} = await client.auth.signInAnonymously();
        if (error) throw error;
        current = data.session;
      }
      if (!current?.user.is_anonymous) throw new Error('Guest sign-in is unavailable.');
      const {data, error} = await client.rpc('afc_redeem_pairing_code', {pair_code: normalizePairingCode(code)});
      if (error) throw error;
      if (!data) throw new Error('Use the permanent machine sticker code or an active viewer code.');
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
    <p>Scan the machine QR or enter its printed code, then set up the oil.</p>
    <form onSubmit={submit}>
      <PairingField value={code} onChange={value => {setCode(value);storePairing(value);}} disabled={busy}/>
      <button disabled={busy || !isPairingCode(code)}>{busy ? 'Opening machine…' : 'Open machine'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </div></main>;
}
