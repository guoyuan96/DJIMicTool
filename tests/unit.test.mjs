
import test from 'node:test'; import assert from 'node:assert';
import {gaugeApprox,crc16,frameCrcOk,extractFrames,parseStatusFrame,SUPPORTED} from '../src/dji-battery.js';
test('gauge approx 7-level',()=>{assert.equal(gaugeApprox(1),100);assert.equal(gaugeApprox(6),17);assert.equal(gaugeApprox(7),null);assert.equal(gaugeApprox(0),null)});
test('supported pids',()=>assert.deepEqual(Object.keys(SUPPORTED).map(Number),[0x4011,0x4015,0x4115]));
test('crc/extract rejects garbage',()=>{assert.equal(frameCrcOk(new Uint8Array(54)),false);assert.equal(extractFrames(new Uint8Array([1,2,3])).frames.length,0);assert.equal(typeof crc16(new Uint8Array([0x55]),0),'number')});
test('parse v2 status frame',()=>{const f=new Uint8Array(86);f[0]=0x55;f[1]=86;f[2]=4;f[8]=0;f[9]=0x5b;f[10]=3;f[11]=3;f[52]=2;f[53]=1;f[57]=0x1a;f[59]=(1<<2);const r=parseStatusFrame(f,0x4011);assert.equal(r.transmitters[0].approx,100);assert.equal(r.receiver,null);assert.match(r.receiverNote,/未公开/)});
test('non-status null',()=>assert.equal(parseStatusFrame(new Uint8Array(54),0x4011),null));
