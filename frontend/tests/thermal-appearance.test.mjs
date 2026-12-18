import test from 'node:test';
import assert from 'node:assert/strict';
import {thermalAppearance} from '../lib/thermal-appearance.ts';
test('automatic thermal appearance uses only finite current temperatures',()=>{
 assert.equal(thermalAppearance(25,false),'cool');
 assert.equal(thermalAppearance(40,false),'temperate');
 assert.equal(thermalAppearance(55,false),'warm');
 assert.equal(thermalAppearance(75,false),'hot');
 assert.equal(thermalAppearance(65,true),'idle');
 assert.equal(thermalAppearance(null,false),'idle');
 assert.equal(thermalAppearance(Infinity,false),'idle');
});
test('explicit appearance preview never requires telemetry',()=>{
 assert.equal(thermalAppearance(null,true,'cool'),'cool');
 assert.equal(thermalAppearance(25,false,'warm'),'warm');
 assert.equal(thermalAppearance(25,false,'auto'),'cool');
});
