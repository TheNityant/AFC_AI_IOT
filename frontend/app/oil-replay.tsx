'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import * as echarts from 'echarts';
import {API} from '../lib/telemetry';

const scenarios = {
  good_stable: 'Good oil · stable',
  good_degrading: 'Good oil · degrading',
  bad_stable: 'Bad oil · stable',
  bad_worsening: 'Bad oil · worsening',
};
type Scenario = keyof typeof scenarios;
type Replay = {
  scenario: Scenario;
  ratedHours: number;
  checkpointHours: number;
  modelVersion: string;
  points: {operatingHours: number; csvRow: number; predictedOhOd: number; relativeDegradationPercent: number}[];
};

export default function OilReplay({machine, cycleId, ratedHours, token}: {machine: string; cycleId: string; ratedHours: number; token: string}) {
  const [scenario, setScenario] = useState<Scenario>('good_stable');
  const [result, setResult] = useState<Replay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => () => active.current?.abort(), []);

  useEffect(() => {
    if (!result || !plot.current) return;
    const chart = echarts.init(plot.current);
    chart.setOption({
      animation: false,
      tooltip: {trigger: 'axis'},
      grid: {top: 18, right: 15, left: 48, bottom: 48},
      xAxis: {type: 'value', name: 'Replay operating hours', nameLocation: 'middle', nameGap: 28, max: result.ratedHours},
      yAxis: {type: 'value', min: 0, max: 100, axisLabel: {formatter: '{value}%'}},
      series: [{type: 'line', name: 'Relative model score', itemStyle: {color: '#bc7750'},
        data: result.points.map(point => [point.operatingHours, point.relativeDegradationPercent])}],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(plot.current);
    return () => {observer.disconnect(); chart.dispose();};
  }, [result]);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    setError('');
    const request = new AbortController();
    active.current = request;
    try {
      const response = await fetch(API + '/api/v1/machines/' + machine + '/oil-replay?' + new URLSearchParams({scenario, cycleId}), {
        cache: 'no-store', headers: {Authorization: 'Bearer ' + token}, signal: request.signal,
      });
      if (!response.ok) throw new Error(response.status === 503 ? 'Oil model or replay data unavailable.' : 'Replay request failed (' + response.status + ').');
      if (!request.signal.aborted) setResult(await response.json() as Replay);
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not run the replay.');
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return <section className="panel prediction">
    <h2>Oil degradation replay</h2>
    <p>Historical sensor rows on an assigned demo timeline. Each point is scored by the experimental model.</p>
    <p>Rated oil interval · {ratedHours} operating hours</p>
    <form className="replay-form" onSubmit={run}>
      <label>Scenario <select value={scenario} disabled={busy} onChange={event => {
        setScenario(event.target.value as Scenario);
        setResult(null);
        setError('');
      }}>{Object.entries(scenarios).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <button disabled={busy}>{busy ? 'Scoring inputs…' : 'Run model replay'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <>
      <p role="status">{result.points.length} model scores · {Number(result.checkpointHours.toFixed(2))} h per replay point</p>
      <div className="oil-replay-chart" ref={plot} role="img" aria-label="Relative model score by assigned replay operating hours"/>
      <details><summary>View model scores and source rows</summary>
        <div className="replay-table"><table><thead><tr><th scope="col">Hours</th><th scope="col">Predicted OH OD</th><th scope="col">Relative score</th><th scope="col">CSV row</th></tr></thead>
          <tbody>{result.points.map(point => <tr key={point.csvRow}>
            <td>{point.operatingHours.toFixed(2)}</td><td>{point.predictedOhOd.toFixed(3)}</td>
            <td>{point.relativeDegradationPercent.toFixed(2)}%</td><td>{point.csvRow}</td>
          </tr>)}</tbody></table></div>
      </details>
    </>}
    <p>Relative score uses the model’s reference scale. Remaining service life requires a validated time-to-failure model.</p>
  </section>;
}
