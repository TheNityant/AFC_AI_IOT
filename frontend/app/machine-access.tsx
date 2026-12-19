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
    {machine.cycle_id && <label className="oil-confirmation"><input type="checkbox" checked={confirmed} disabled={busy}
      onChange={event => setConfirmed(event.target.checked)}/><span>I confirm the oil has been physically replaced.</span></label>}
    <button type="submit" disabled={busy || !name.trim() || (machine.cycle_id !== null && !confirmed)}>{busy ? 'Saving…' : 'Start oil cycle'}</button>
    <button type="button" onClick={cancel} disabled={busy}>Back to machines</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

type RefillEntry = {
  id: string;
  cycle_id: string;
  added_at: string;
  volume_liters: number | null;
  note: string | null;
};

function OilRefill({machine, client, save, cancel}: {
  machine: Machine;
  client: SupabaseClient;
  save: (volume: number | null, note: string | null) => Promise<void>;
  cancel: () => void;
}) {
  const [volume, setVolume] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<RefillEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void client.rpc('afc_list_oil_refills', {machine: machine.device_id}).then(({data, error}) => {
      if (!active) return;
      if (error) setError(error.message);
      else setHistory((data ?? []) as RefillEntry[]);
    });
    return () => {active = false;};
  }, [client, machine.device_id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const litres = volume.trim() ? Number(volume) : null;
    if (litres !== null && (!Number.isFinite(litres) || litres <= 0 || litres > 1000)) {
      setError('Enter a refill volume between 0 and 1000 litres, or leave it blank.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await save(litres, note.trim() || null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not record the refill.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="oil-refill-form" onSubmit={submit}>
    <h1>Refill oil</h1>
    <p>Record oil added to the existing system. This does not archive the current oil cycle or restart its rated service life.</p>
    <label>Volume added (litres, optional)<input type="number" min="0.001" max="1000" step="0.001"
      placeholder="e.g. 0.5" value={volume} disabled={busy} onChange={event => setVolume(event.target.value)}/></label>
    <label>Refill note (optional)<textarea maxLength={200} rows={2} placeholder="e.g. Topped up after checking the reservoir"
      value={note} disabled={busy} onChange={event => setNote(event.target.value)}/></label>
    <button type="submit" disabled={busy}>{busy ? 'Saving refill…' : 'Record refill'}</button>
    <button type="button" onClick={cancel} disabled={busy}>Back to dashboard</button>
    {error && <p role="alert">{error}</p>}
    <section className="oil-refill-history" aria-label="Recent oil refills">
      <strong>Recent refills</strong>
      {history === null ? <p>Loading…</p> : history.length === 0 ? <p>No refills recorded yet.</p> :
        <ul>{history.slice(0,5).map(item =>
          <li key={item.id}><span>{new Date(item.added_at).toLocaleString()}</span>
            <span>{item.volume_liters === null ? 'Volume not specified' : Number(item.volume_liters).toFixed(3) + ' L'}{item.note ? ' · ' + item.note : ''}</span>
          </li>
        )}</ul>}
    </section>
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
  const [refilling, setRefilling] = useState(false);
  const [notice, setNotice] = useState('');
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
    setRefilling(false);
    setNotice('');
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
  if (machine?.cycle_id && !settingUp && !refilling && !showPicker) {
    return children(machine, <div className="machine-controls-wrap">
      <div className="machine-controls">
        <button onClick={() => setShowPicker(true)}>{machine.name} · Switch machine</button>
        {machine.can_manage && <button onClick={() => {setSettingUp(true);setNotice('');}}>Replace oil</button>}
        {machine.can_manage && <button onClick={() => {setRefilling(true);setNotice('');}}>Refill oil</button>}
        <button onClick={logout}>Sign out</button>
      </div>
      {notice && <p className="oil-action-success" role="status">{notice}</p>}
    </div>, refresh);
  }

  return <main className="login"><div className="loginPanel machine-panel">
    <div className="wordmark">AFC <span>intelligence</span></div>
    {machine && !showPicker && machine.can_manage && refilling && machine.cycle_id && <OilRefill key={'refill-'+machine.device_id}
      machine={machine} client={client}
      cancel={() => setRefilling(false)}
      save={async (litres, note) => {
        const {error: failure} = await client.rpc('afc_record_oil_refill', {
          machine: machine.device_id, expected_cycle: machine.cycle_id, liters: litres, memo: note,
        });
        if (failure) throw new Error(failure.message);
        setRefilling(false);
        setNotice('Refill recorded. Oil-cycle age and rated service life were not reset.');
      }}/>}
    {machine && !showPicker && machine.can_manage && (!machine.cycle_id || settingUp) && !refilling && <OilSetup key={machine.device_id}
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
