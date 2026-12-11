import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {FALLS_HEADER_ART,FALLS_ORBIT_BEFORE,FALLS_ORBIT_AFTER,FALLS_STRIP_STYLE,FALLS_STRIP_ART_STYLE} from '../vendor/frame.mjs';
import {mountApp} from '../src/ui.mjs';
import {createSample} from '../src/sample.mjs';

const pins=JSON.parse(fs.readFileSync(new URL('../vendor/frame.provenance.json',import.meta.url),'utf8'));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function decoded(uri){const match=/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/.exec(uri);assert.ok(match,'Embedded frame assets are self-contained base64 images.');return {mimeType:match[1],bytes:Buffer.from(match[2],'base64')};}

test('all twelve header image placements and both strip images retain exact canonical Falls bytes',()=>{
  assert.equal(pins.sourceFileSha256,'9ac1ef7f6ef3be603def6ad3864151621513fb438f55cc1de2cbd19e1112b715');
  const images=[...FALLS_HEADER_ART.matchAll(/<img\b[^>]*>/g)];assert.equal(images.length,12);
  for(const [index,[tag]] of images.entries()){
    const actual=decoded(/src="([^"]+)"/.exec(tag)[1]),pin=pins.assetSlots[index];
    assert.equal(actual.mimeType,pin.mimeType);assert.equal(actual.bytes.length,pin.bytes);assert.equal(sha(actual.bytes),pin.sha256);
    assert.equal(/style="([^"]+)"/.exec(tag)[1],pin.placement);
    assert.match(tag,/alt=""/);
  }
  for(const [index,style] of [FALLS_STRIP_STYLE,FALLS_STRIP_ART_STYLE].entries()){
    const actual=decoded(/url\((data:[^)]+)\)/.exec(style)[1]),pin=pins.assetSlots[12+index];
    assert.equal(actual.mimeType,pin.mimeType);assert.equal(actual.bytes.length,pin.bytes);assert.equal(sha(actual.bytes),pin.sha256);
  }
  assert.match(FALLS_STRIP_STYLE,/background-size:130px auto;background-repeat:repeat-y/);
  assert.match(FALLS_STRIP_ART_STYLE,/0 0\/130px 1310px no-repeat/);
});

test('the original orbit markup and decorative image subtree add no links, handlers or remote loads',()=>{
  for(const [index,svg] of [FALLS_ORBIT_BEFORE,FALLS_ORBIT_AFTER].entries()){
    assert.equal(sha(Buffer.from(svg)),pins.orbitMarkup[index].sha256);
    assert.equal(Buffer.byteLength(svg),pins.orbitMarkup[index].bytes);
    assert.match(svg,/aria-hidden="true"/);
  }
  assert.match(FALLS_HEADER_ART,/^<div class="fms-art" aria-hidden="true">/);
  const decorative=FALLS_HEADER_ART+FALLS_ORBIT_BEFORE+FALLS_ORBIT_AFTER;
  assert.doesNotMatch(decorative,/<(?:a|button|script)\b|\son[a-z]+\s*=|(?:href|src)="https?:/i);
});

test('rendered frame keeps the app title and twelve functional menu routes separate from hidden art',()=>{
  const element={innerHTML:'',addEventListener(){},removeEventListener(){}};
  globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};globalThis.document={getElementById:()=>element};
  const app=mountApp({store:createSample(),status:{sample:true},element}),html=element.innerHTML;
  assert.ok(html.includes(FALLS_HEADER_ART));assert.ok(html.includes(FALLS_ORBIT_BEFORE));assert.ok(html.includes(FALLS_ORBIT_AFTER));
  assert.match(html,/<h1>Behavior Management System<\/h1>/);
  const nav=/<nav class="fms-side-nav">([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.equal((nav.match(/<a\b/g)||[]).length,12);
  assert.match(html,/data-action="open-menu"[^>]*aria-controls="side-menu"/);
  assert.match(html,/class="fms-strip-art" aria-hidden="true"/);
  app.destroy();
});
