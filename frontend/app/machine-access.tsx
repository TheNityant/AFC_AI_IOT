'use client';

import {useCallback, useEffect, useState, type FormEvent, type ReactNode} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import PairingField, {isPairingCode, normalizePairingCode, pairingFromLocation, storePairing} from './pairing-field';

export type Machine = {
  device_id: string;
  name: string;
  can_manage: boolean;
  cycle_id: string | null;
  rated_hours: number | null;
  started_at: string | null;
};

function OilSetup({machine, save, cancel}: {
  machine: Machine;
  save: (name: string, hours: number) => Promise<void>;
  cancel: () => void;
}) {
  const [name, setName] = useState(machine.name);
  const [hours, setHours] = useState(machine.rated_hours?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(!machine.cycle_id);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (machine.cycle_id !== null && !confirmed)) return;
    setError('');
    setBusy(true);
    try {
      await save(name.trim(), Number(hours));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the oil cycle.');
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={submit}>
    <h1>{machine.cycle_id ? 'Start a fresh oil cycle' : 'Set up your machine'}</h1>
    <p>{machine.cycle_id ? 'The previous oil cycle will be archived. Continue only after physically replacing the oil.' : 'Enter the machine name and the rated service interval for its oil.'}</p>
    <label>Machine name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} disabled={busy}/></label>
    <label>Rated oil life (operating hours)<input type="number" min={1} max={100000} step={1} required
      value={hours} onChange={event => setHours(event.target.value)} disabled={busy}/></label>
    {machine.cycle_id && <label><input type="checkbox" checked={confirmed} disabled={busy}
      onChange={event => setConfirmed(event.target.checked)}/> I confirm the oil has been replaced.</label>}
    <button type="submit" disabled={busy || !name.trim() || (machine.cycle_id !== null && !confirmed)}>{busy ? 'Saving…' : 'Start oil cycle'}</button>
    <button type="button" onClick={cancel} disabled={busy}>Back to machines</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export default function MachineAccess({client, viewer, guest, children}: {
  client: SupabaseClient;
  viewer: string;
  guest: boolean;
  children: (machine: Machine, controls: ReactNode, refresh: () => void) => ReactNode;
}) {
  const store = 'afc-machine-' + viewer;
  const [list, setList] = useState<Machine[] | null>(null);
  const [selected, setSelected] = useState('');
  const [settingUp, setSettingUp] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    const {data, error} = await client.rpc('afc_list_machines');
    if (error) throw new Error(error.message);
    const machines = (data ?? []) as Machine[];
    setList(machines);
    return machines;
  }, [client]);

  useEffect(() => {
    const pending = pairingFromLocation();
    setCode(pending);
    if (pending) setShowPicker(true);
    setSelected(localStorage.getItem(store) ?? '');
    void reload().catch(failure => setError(failure.message));
  }, [reload, store]);

  function choose(id: string) {
    localStorage.setItem(store, id);
    setSelected(id);
    setShowPicker(false);
    setSettingUp(false);
  }

  async function pair(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const {data, error: failure} = await client.rpc('afc_redeem_pairing_code', {pair_code: normalizePairingCode(code)});
      if (failure) throw new Error(failure.message);
      if (!data) throw new Error(guest ? 'Use a valid viewer code.' : 'This code is invalid, expired, already used, or temporarily rate limited.');
      storePairing('');
      setCode('');
      await reload();
      choose(data as string);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Pairing failed.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (guest) {
      const {error} = await client.rpc('afc_leave_guest_machines');
      if (error) throw new Error(error.message);
    }
    const {error: failure} = await client.auth.signOut({scope:'local'});
    if (failure) throw new Error(failure.message);
    localStorage.removeItem(store);
    storePairing('');
  }

  function logout() {
    void signOut().catch(failure => {setError(failure.message);setShowPicker(true);});
  }

  const refresh = useCallback(() => {
    void reload().catch(failure => {setError(failure.message);setShowPicker(true);});
  }, [reload]);

  const machine = list?.find(item => item.device_id === selected);
  if (machine?.cycle_id && !settingUp && !showPicker) {
    return children(machine, <div className="machine-controls">
      <button onClick={() => setShowPicker(true)}>{machine.name} · Switch machine</button>
      {machine.can_manage && <button onClick={() => setSettingUp(true)}>Replace oil</button>}
      <button onClick={logout}>Sign out</button>
    </div>, refresh);
  }

  return <main className="login"><div className="loginPanel machine-panel">
    <div className="wordmark">AFC <span>intelligence</span></div>
    {machine && !showPicker && machine.can_manage && <OilSetup key={machine.device_id}
      machine={machine} cancel={() => {setShowPicker(true);setSettingUp(false);}}
      save={async (name, hours) => {
        const {error: failure} = await client.rpc('afc_start_oil_cycle', {
          machine: machine.device_id, machine_name: name, rated: hours, expected_cycle: machine.cycle_id,
        });
        if (failure) throw new Error(failure.message);
        await reload();
        setSettingUp(false);
      }}/>}
    {(!machine || showPicker || !machine.can_manage) && <>
      <h1>Your machines</h1>
      {list === null && !error && <p role="status">Loading machines…</p>}
      {guest && list?.length === 0 && <p>Scan the machine sticker or enter its permanent code to open the machine.</p>}
      {machine && !machine.cycle_id && !machine.can_manage && <p>This temporary viewer code is read-only. Scan the permanent sticker to configure oil life.</p>}
      {list?.map(item => <button className="machine-choice" key={item.device_id}
        onClick={() => choose(item.device_id)}>{item.name}{item.cycle_id ? ' · ' + item.rated_hours + ' h rated' : ' · Setup pending'}</button>)}
      <form onSubmit={pair}>
        <PairingField value={code} onChange={value => {setCode(value);storePairing(value);}} disabled={busy}/>
        <button type="submit" disabled={busy || !isPairingCode(code)}>{busy ? 'Pairing…' : 'Pair machine'}</button>
      </form>
    </>}
    <button className="machine-logout" onClick={logout}>Sign out</button>
    {error && <p role="alert">{error}</p>}
  </div></main>;
}
