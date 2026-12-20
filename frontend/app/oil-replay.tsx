'use client';

import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import * as echarts from 'echarts';
import {Activity, BrainCircuit, CheckCircle2, Database, LoaderCircle, Play, ShieldCheck, TriangleAlert} from 'lucide-react';
import {API} from '../lib/telemetry';

type Replay = {
  ratedHours: number;
  checkpointHours: number;
  modelVersion: string;
  points: {operatingHours: number; predictedOhOd: number; relativeDegradationPercent: number}[];
};
type ReplayFailure = {title: string; detail: string; status: number | null};
type FlowState = 'idle' | 'working' | 'complete' | 'error';

const stages = [
  {name: 'Machine access', detail: 'Check access to this machine', Icon: ShieldCheck},
  {name: 'Sensor evidence', detail: 'Read temperature, viscosity, humidity and ≥14 µm particles', Icon: Database},
  {name: 'Forest inference', detail: 'Estimate degradation from each set of readings', Icon: BrainCircuit},
  {name: 'Reference mapping', detail: 'Convert scores to the oil condition scale', Icon: Activity},
] as const;

function statusFailure(status: number): ReplayFailure {
  if (status === 401) return {
    status, title: 'Session needs to be renewed',
    detail: 'Sign out, scan the permanent machine QR again, and retry. The model has not run.',
  };
  if (status === 403) return {
    status, title: 'Machine access was refused',
    detail: 'This is an authorization problem, not a model prediction. Reopen this machine with the permanent QR. If the error persists, verify the EC2 database reader can SELECT machine_guest_members (migration 011).',
  };
  if (status === 409) return {
    status, title: 'Oil cycle changed',
    detail: 'The selected oil cycle is no longer current. Return to the dashboard, refresh your machine, then run the replay again.',
  };
  if (status === 503) return {
    status, title: 'Replay inputs or inference are unavailable',
    detail: 'Check that this machine has one selected historical dataset containing 50 rows, the backend can read it, and the private Python oil model is enabled and reachable.',
  };
  return {status, title: 'Replay could not finish', detail: 'The backend returned HTTP ' + status + '. No score has been produced.'};
}

function InferenceFlow({state}: {state: FlowState}) {
  return <div className={'replay-process replay-process-'+state} aria-label="Model replay pipeline">
    <div className="replay-process-heading">
      <strong>How the replay works</strong>
      <span className="replay-process-state">{state === 'working' ? <><LoaderCircle size={13} className="replay-spinner"/> Request in progress</> :
        state === 'complete' ? <><CheckCircle2 size={13}/> Replay complete</> :
        state === 'error' ? <><TriangleAlert size={13}/> No result returned</> : 'Ready to run'}</span>
    </div>
    <div className="replay-process-steps">
      {stages.map(({name, detail, Icon}, i) => <div className="replay-process-step" key={name}>
        <div className="replay-step-top"><Icon size={17} strokeWidth={1.8}/></div>
        <strong>{name}</strong>
        <span>{detail}</span>
        {i !== stages.length-1 && <div className="replay-step-link" aria-hidden="true"/>}
      </div>)}
    </div>
    <p className="replay-process-caption">{state === 'working'
      ? 'Animation illustrates the workflow while the server runs the replay.'
      : 'The replay uses historical sensor readings.'}</p>
  </div>;
}

type ReplayReading = {sequence: number; viscosityCp: number; simulatedWaterPpm: number};

function ReplayReadings({machine, cycleId, token}: {machine: string; cycleId: string; token: string}) {
  const [reading, setReading] = useState<ReplayReading | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const session = new AbortController();
    const url = API + '/api/v1/machines/' + machine + '/oil-replay/reading?' + new URLSearchParams({cycleId});
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      const started = performance.now();
      try {
        const response = await fetch(url, {
          cache: 'no-store',
          headers: {Authorization: 'Bearer ' + token},
          signal: AbortSignal.any([session.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Replay reading unavailable');
        const next = await response.json() as ReplayReading;
        if (!Number.isInteger(next.sequence) || !Number.isFinite(next.viscosityCp) ||
            !Number.isFinite(next.simulatedWaterPpm)) throw new Error('Invalid replay reading');
        if (session.signal.aborted) return;
        setReading(next);
        setUnavailable(false);
      } catch {
        if (session.signal.aborted) return;
        setReading(null);
        setUnavailable(true);
      }
      if (!session.signal.aborted) timer = setTimeout(refresh, Math.max(0, 1000 - (performance.now() - started)));
    }

    void refresh();
    return () => {
      session.abort();
      clearTimeout(timer);
    };
  }, [machine, cycleId, token]);

  return <section className="replay-readings" aria-label="Simulated replay readings">
    <div>
      <h3>Simulated replay readings</h3>
      <p>{reading ? 'Dataset row ' + reading.sequence + ' of 50 · refreshes every second' :
        unavailable ? 'Waiting for an available replay dataset' : 'Loading selected replay dataset'}</p>
    </div>
    <dl>
      <div><dt>Viscosity</dt><dd>{reading ? reading.viscosityCp.toFixed(2) + ' cP' : '—'}</dd></div>
      <div><dt>Simulated water concentration</dt><dd>{reading ? reading.simulatedWaterPpm.toFixed(1) + ' ppm' : '—'}</dd></div>
    </dl>
    <p>Viscosity comes from the selected dataset. Water concentration uses a demo scale based on relative humidity.</p>
  </section>;
}

function conditionScore(degradation: number) {
  return 100 - degradation;
}

export default function OilReplay({machine, cycleId, ratedHours, token}: {machine: string; cycleId: string; ratedHours: number; token: string}) {
  const [result, setResult] = useState<Replay | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ReplayFailure | null>(null);
  const active = useRef<AbortController | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const state: FlowState = busy ? 'working' : failure ? 'error' : result ? 'complete' : 'idle';

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    active.current?.abort();
    setBusy(false);
    setResult(null);
    setFailure(null);
  }, [machine, cycleId]);

  const summary = useMemo(() => {
    if (!result?.points?.length) return null;
    const values = result.points.map(point => conditionScore(point.relativeDegradationPercent));
    return {
      first: values[0],
      last: values[values.length-1],
    };
  }, [result]);

  useEffect(() => {
    if (!result || !plot.current) return;
    const chart = echarts.init(plot.current);
    chart.setOption({
      backgroundColor: 'transparent',
      animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      animationDuration: 900,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'axis', backgroundColor: '#1f3037', borderColor: '#54706a',
        textStyle: {color: '#ecf2f1', fontSize: 12},
        formatter: (params: {value: [number,number]}[]) => {
          const pair = params[0]?.value;
          return pair ? pair[0].toFixed(1) + ' simulated h · ' + pair[1].toFixed(1) + ' / 100 condition score' : '';
        },
      },
      grid: {top: 22, right: 20, left: 52, bottom: 65},
      xAxis: {
        type: 'value', name: 'Simulated operating hours', min: 0, max: result.ratedHours,
        nameLocation: 'middle', nameGap: 32,
        axisLabel: {color: '#82908c', fontSize: 11},
        axisLine: {lineStyle: {color: '#cbd6d2'}},
        splitLine: {lineStyle: {color: '#dce5e0', type: 'dashed'}},
      },
      yAxis: {
        type: 'value', min: 0, max: 100,
        name: 'Condition score', nameGap: 32,
        axisLabel: {color: '#82908c', fontSize: 11},
        splitLine: {lineStyle: {color: '#dce5e0', type: 'dashed'}},
      },
      series: [{
        type: 'line', name: 'Oil condition score', showSymbol: false,
        symbolSize: 7,
        lineStyle: {color: '#287d6b', width: 3},
        itemStyle: {color: '#287d6b'},
        areaStyle: {color: new echarts.graphic.LinearGradient(0,0,0,1,[
          {offset: 0, color: 'rgba(40,125,107,.24)'},
          {offset: 1, color: 'rgba(40,125,107,0)'},
        ])},
        data: result.points.map(point => [point.operatingHours, conditionScore(point.relativeDegradationPercent)]),
      }],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(plot.current);
    return () => {observer.disconnect(); chart.dispose();};
  }, [result]);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    active.current?.abort();
    setBusy(true);
    setResult(null);
    setFailure(null);
    const request = new AbortController();
    active.current = request;
    try {
      const response = await fetch(API + '/api/v1/machines/' + machine + '/oil-replay?' + new URLSearchParams({cycleId}), {
        cache: 'no-store', headers: {Authorization: 'Bearer ' + token}, signal: request.signal,
      });
      if (!response.ok) {
        if (!request.signal.aborted) setFailure(statusFailure(response.status));
        return;
      }
      const parsed = await response.json() as Replay;
      if (!Array.isArray(parsed.points) || !parsed.points.length ||
          !parsed.points.every(item => Number.isFinite(item.operatingHours) &&
            Number.isFinite(item.predictedOhOd) && Number.isFinite(item.relativeDegradationPercent) &&
            item.relativeDegradationPercent >= 0 && item.relativeDegradationPercent <= 100)) {
        throw new Error('The model response did not contain valid score checkpoints.');
      }
      if (!request.signal.aborted) setResult(parsed);
    } catch (error) {
      if (!request.signal.aborted) setFailure({
        title: 'Unable to retrieve a valid response',
        detail: error instanceof Error ? error.message : 'The replay request failed.',
        status: null,
      });
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return <section className="panel prediction replay-workbench" aria-label="Oil degradation model replay">
    <div className="replay-heading">
      <div>
        <h2>Oil condition analysis</h2>
        <p>See how oil condition changes over a historical replay.</p>
      </div>
      <div className="replay-interval"><span>Configured service interval</span><strong>{ratedHours}<small> h</small></strong></div>
    </div>
    <div className="replay-commandbar">
      <div className="replay-input-context"><strong>Model inputs</strong><span>Temperature · viscosity · RH · ≥14 µm particle channel</span></div>
      <form className="replay-form" onSubmit={run}>
        <button className="replay-run-button" type="submit" disabled={busy}>
          {busy ? <LoaderCircle size={17} className="replay-spinner"/> : <Play size={16} fill="currentColor"/>}
          {busy ? 'Evaluating historical data' : result || failure ? 'Run replay again' : 'Run model replay'}
        </button>
      </form>
    </div>
    <ReplayReadings key={machine + '/' + cycleId} machine={machine} cycleId={cycleId} token={token}/>
    <InferenceFlow state={state}/>
    {failure && <div className="replay-feedback replay-feedback-error" role="alert">
      <TriangleAlert size={18}/>
      <div><strong>{failure.title}{failure.status ? ' · HTTP '+failure.status : ''}</strong><p>{failure.detail}</p></div>
    </div>}
    {result && summary && <>
      <div className="replay-result-head">
        <div><h3>Model response received</h3>
          <p role="status">{result.points.length} model scores · {Number(result.checkpointHours.toFixed(2))} h per replay point</p></div>
      </div>
      <div className="replay-stats">
        <div><span>Condition at start</span><strong>{summary.first.toFixed(1)} / 100</strong></div>
        <div><span>Condition at end</span><strong>{summary.last.toFixed(1)} / 100</strong></div>
        <div><span>Estimated hours remaining</span><strong>Unavailable</strong><small>This model estimates degradation only.</small></div>
      </div>
      <div className="replay-chart-panel"><div className="replay-chart-caption"><strong>Oil condition over the replay</strong><span>Higher scores mean better relative condition</span></div>
        <div className="oil-replay-chart" ref={plot} role="img" aria-label="Oil condition score from 0 to 100 over simulated operating hours"/>
      </div>
      <div className="replay-provenance"><span>Inference model</span><code>{result.modelVersion.slice(0,12)}…</code><span>Source</span><strong>Historical sensor readings</strong></div>
      <details className="replay-details"><summary>Inspect individual model checkpoints</summary>
        <div className="replay-table"><table><thead><tr><th scope="col">Simulated hours</th><th scope="col">Predicted OH OD</th><th scope="col">Relative degradation</th></tr></thead>
          <tbody>{result.points.map(point => <tr key={point.operatingHours}>
            <td>{point.operatingHours.toFixed(2)}</td><td>{point.predictedOhOd.toFixed(3)}</td>
            <td>{point.relativeDegradationPercent.toFixed(2)}%</td>
          </tr>)}</tbody></table></div>
      </details>
    </>}
    <p className="replay-disclaimer">Replay hours are assigned for the demonstration. The condition score compares readings on the model’s reference scale.</p>
  </section>;
}
