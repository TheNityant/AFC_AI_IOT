'use client';

import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import * as echarts from 'echarts';
import {Activity, ArrowRight, BrainCircuit, CheckCircle2, Database, LoaderCircle, Play, ShieldCheck, TriangleAlert} from 'lucide-react';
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
  {name: 'Machine access', detail: 'Confirm the paired device', Icon: ShieldCheck},
  {name: 'Sensor evidence', detail: 'Retrieve four input channels', Icon: Database},
  {name: 'Forest inference', detail: 'Score historical checkpoints', Icon: BrainCircuit},
  {name: 'Reference mapping', detail: 'Assemble the replay curve', Icon: Activity},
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
      <span className="replay-kicker">PROCESS MAP</span>
      <span className="replay-process-state">{state === 'working' ? <><LoaderCircle size={13} className="replay-spinner"/> Request in progress</> :
        state === 'complete' ? <><CheckCircle2 size={13}/> Response verified</> :
        state === 'error' ? <><TriangleAlert size={13}/> No result returned</> : 'Ready to run'}</span>
    </div>
    <div className="replay-process-steps">
      {stages.map(({name, detail, Icon}, i) => <div className="replay-process-step" key={name}>
        <div className="replay-step-top"><span className="replay-step-num">0{i+1}</span><Icon size={17} strokeWidth={1.8}/></div>
        <strong>{name}</strong>
        <span>{detail}</span>
        {i !== stages.length-1 && <div className="replay-step-link" aria-hidden="true"><span/></div>}
      </div>)}
    </div>
    <p className="replay-process-caption">{state === 'working'
      ? 'These are the processing stages, not live step-by-step completion signals. Results appear only after the server responds.'
      : 'Historical inputs are evaluated against the experimental model, not live equipment measurements.'}</p>
  </div>;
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
    const values = result.points.map(p => p.relativeDegradationPercent);
    return {
      first: values[0],
      last: values[values.length-1],
      minimum: Math.min(...values),
      maximum: Math.max(...values),
    };
  }, [result]);

  useEffect(() => {
    if (!result || !plot.current) return;
    const chart = echarts.init(plot.current);
    chart.setOption({
      backgroundColor: 'transparent',
      animation: true,
      animationDuration: 900,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'axis', backgroundColor: '#1f3037', borderColor: '#54706a',
        textStyle: {color: '#ecf2f1', fontSize: 12},
        formatter: (params: {value: [number,number]}[]) => {
          const pair = params[0]?.value;
          return pair ? pair[0].toFixed(1) + ' h · ' + pair[1].toFixed(2) + '% relative score' : '';
        },
      },
      grid: {top: 22, right: 20, left: 52, bottom: 65},
      xAxis: {
        type: 'value', name: 'Assigned operating hours', min: 0, max: result.ratedHours,
        nameLocation: 'middle', nameGap: 32,
        axisLabel: {color: '#82908c', fontSize: 11},
        axisLine: {lineStyle: {color: '#cbd6d2'}},
        splitLine: {lineStyle: {color: '#dce5e0', type: 'dashed'}},
      },
      yAxis: {
        type: 'value', min: 0, max: 100,
        name: 'Relative score', nameGap: 32,
        axisLabel: {formatter: '{value}%', color: '#82908c', fontSize: 11},
        splitLine: {lineStyle: {color: '#dce5e0', type: 'dashed'}},
      },
      series: [{
        type: 'line', name: 'Relative degradation score', showSymbol: false,
        symbolSize: 7, smooth: 0.18,
        lineStyle: {color: '#bc7750', width: 3},
        itemStyle: {color: '#bc7750'},
        areaStyle: {color: new echarts.graphic.LinearGradient(0,0,0,1,[
          {offset: 0, color: 'rgba(188,119,80,.24)'},
          {offset: 1, color: 'rgba(188,119,80,0)'},
        ])},
        data: result.points.map(point => [point.operatingHours, point.relativeDegradationPercent]),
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
        setFailure(statusFailure(response.status));
        return;
      }
      const parsed = await response.json() as Replay;
      if (!Array.isArray(parsed.points) || !parsed.points.length ||
          !parsed.points.every(item => Number.isFinite(item.operatingHours) &&
            Number.isFinite(item.predictedOhOd) && Number.isFinite(item.relativeDegradationPercent))) {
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
        <div className="replay-eyebrow"><Activity size={13}/> EXPERIMENTAL / MODEL REPLAY</div>
        <h2>Oil condition analysis</h2>
        <p>Historical sensor observations · random forest inference · relative oil-condition scores</p>
      </div>
      <div className="replay-interval"><span>RATED SERVICE INTERVAL</span><strong>{ratedHours}<small> h</small></strong></div>
    </div>
    <div className="replay-commandbar">
      <div className="replay-input-context"><strong>Model inputs</strong><span>Temperature · viscosity · RH · ≥14 µm particle channel</span></div>
      <form className="replay-form" onSubmit={run}>
        <button className="replay-run-button" type="submit" disabled={busy}>
          {busy ? <LoaderCircle size={17} className="replay-spinner"/> : <Play size={16} fill="currentColor"/>}
          {busy ? 'Evaluating historical data' : result || failure ? 'Run replay again' : 'Run model replay'}
          {!busy && <ArrowRight size={16}/>}
        </button>
      </form>
    </div>
    <InferenceFlow state={state}/>
    {failure && <div className="replay-feedback replay-feedback-error" role="alert">
      <TriangleAlert size={18}/>
      <div><strong>{failure.title}{failure.status ? ' · HTTP '+failure.status : ''}</strong><p>{failure.detail}</p></div>
    </div>}
    {result && summary && <>
      <div className="replay-result-head">
        <div><span className="replay-kicker">REPLAY OUTPUT</span><h3>Model response received</h3>
          <p role="status">{result.points.length} model scores · {Number(result.checkpointHours.toFixed(2))} h per replay point</p></div>
        <span className="replay-verified"><CheckCircle2 size={16}/> Response received</span>
      </div>
      <div className="replay-stats">
        <div><span>Initial relative score</span><strong>{summary.first.toFixed(1)}%</strong></div>
        <div><span>Final relative score</span><strong>{summary.last.toFixed(1)}%</strong></div>
        <div><span>Observed score range</span><strong>{summary.minimum.toFixed(1)}–{summary.maximum.toFixed(1)}%</strong></div>
      </div>
      <div className="replay-chart-panel"><div className="replay-chart-caption"><strong>Condition score over assigned hours</strong><span>Reference scale · experimental</span></div>
        <div className="oil-replay-chart" ref={plot} role="img" aria-label="Relative model score by assigned replay operating hours"/>
      </div>
      <div className="replay-provenance"><span>Inference model</span><code>{result.modelVersion.slice(0,12)}…</code><span>Source</span><strong>Historical replay, not live telemetry</strong></div>
      <details className="replay-details"><summary>Inspect individual model checkpoints</summary>
        <div className="replay-table"><table><thead><tr><th scope="col">Hours</th><th scope="col">Predicted OH OD</th><th scope="col">Relative score</th></tr></thead>
          <tbody>{result.points.map(point => <tr key={point.operatingHours}>
            <td>{point.operatingHours.toFixed(2)}</td><td>{point.predictedOhOd.toFixed(3)}</td>
            <td>{point.relativeDegradationPercent.toFixed(2)}%</td>
          </tr>)}</tbody></table></div>
      </details>
    </>}
    <p className="replay-disclaimer">This is a model demonstration using historical data on a synthetic timeline. Relative degradation scores are not validated remaining-service-life estimates, machine alerts, or a diagnosis of current oil condition.</p>
  </section>;
}
