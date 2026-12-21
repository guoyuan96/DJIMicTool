import fs from 'node:fs';

import test from 'node:test'; import assert from 'node:assert';
import {gaugeApprox,crc16,frameCrcOk,extractFrames,parseStatusFrame,SUPPORTED} from '../src/dji-battery.js';
test('gauge approx 7-level',()=>{assert.equal(gaugeApprox(1),100);assert.equal(gaugeApprox(6),17);assert.equal(gaugeApprox(7),null);assert.equal(gaugeApprox(0),null)});
test('supported pids',()=>assert.deepEqual(Object.keys(SUPPORTED).map(Number),[0x4011,0x4015,0x4115]));
test('crc/extract rejects garbage',()=>{assert.equal(frameCrcOk(new Uint8Array(54)),false);assert.equal(extractFrames(new Uint8Array([1,2,3])).frames.length,0);assert.equal(typeof crc16(new Uint8Array([0x55]),0),'number')});
test('parse v2 status frame',()=>{const f=new Uint8Array(86);f[0]=0x55;f[1]=86;f[2]=4;f[8]=0;f[9]=0x5b;f[10]=3;f[11]=3;f[52]=2;f[53]=1;f[57]=0x1a;f[59]=(1<<2);const r=parseStatusFrame(f,0x4011);assert.equal(r.transmitters[0].approx,100);assert.equal(r.receiver,null);assert.match(r.receiverNote,/未公开/)});
test('non-status null',()=>assert.equal(parseStatusFrame(new Uint8Array(54),0x4011),null));

// 检查更新：版本号比对 + GitHub Release 404/新版/最新版判定（假 fetch，不联网）
const _uc = fs.readFileSync(new URL('../src/update-check.js', import.meta.url), 'utf8')
const _extract = (src, name) => { const i = src.indexOf('function ' + name + '('); let d = 0; for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') d++; if (src[j] === '}' && --d === 0) return src.slice(i, j + 1) } }
const _cmp = new Function(_extract(_uc, 'compareVersion') + ';return compareVersion')()
const _check = new Function('compareVersion', 'APP_VERSION', 'return async ' + _extract(_uc, 'checkForUpdate'))(_cmp, '1.0.0')
test('compareVersion', () => { assert.equal(_cmp('1.3.0','1.2.9'),1); assert.equal(_cmp('v2.0.0','2.0.0'),0); assert.equal(_cmp('1.0','1.0.1'),-1) })
test('checkForUpdate no-release 404 honest', async () => { const r = await _check('X','1.0.0', async () => ({ status: 404, ok: false })); assert.equal(r.status,'no-release') })
test('checkForUpdate available picks dmg', async () => { const r = await _check('X','1.0.0', async () => ({ status: 200, ok: true, json: async () => ({ tag_name: 'v1.1.0', html_url: 'h', assets: [{ name: 'a.zip', browser_download_url: 'z' }, { name: 'a.dmg', browser_download_url: 'd' }] }) })); assert.equal(r.status,'available'); assert.equal(r.url,'d') })
test('checkForUpdate latest', async () => { const r = await _check('X','1.0.0', async () => ({ status: 200, ok: true, json: async () => ({ tag_name: 'v1.0.0', assets: [] }) })); assert.equal(r.status,'latest') })
