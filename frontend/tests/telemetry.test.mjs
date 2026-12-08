import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSamples,diff,readStream} from '../lib/telemetry.ts';
const s=(id,seconds)=>({id,deviceId:'d',bootId:'b',sequence:id,sampledAt:new Date(seconds*1000).toISOString(),ingestedAt:new Date().toISOString(),source:'simulated',payload:{}});
test('deduplicate and order by acquisition timestamp',()=>{
  assert.deepEqual(mergeSamples([s(1,10)],[s(2,9),s(1,10)]).map(v=>v.id),[2,1]);
  assert.equal(diff(null,2),null);
});
test('parse split CRLF SSE frames and ignore heartbeats',async()=>{
 const enc=new TextEncoder();
 const data='event: telemetry\r\ndata: '+JSON.stringify(s(1,10))+'\r\n\r\n:heartbeat\r\n\r\n';
 const stream=new ReadableStream({start(c){for(const ch of data)c.enqueue(enc.encode(ch));c.close()}});
 const received=[];await readStream(new Response(stream),v=>received.push(v));
 assert.equal(received.length,1);assert.equal(received[0].id,1);
});
