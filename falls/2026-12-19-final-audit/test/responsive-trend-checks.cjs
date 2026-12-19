'use strict';
const assert=require('node:assert/strict');
async function ready(page){
 await page.waitForFunction(()=>{const host=document.querySelector('#trendchart'),svg=host?.querySelector('svg');return svg&&host.getBoundingClientRect().width>0&&Math.abs(svg.viewBox.baseVal.width-host.getBoundingClientRect().width)<0.3;});
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function checkPaint(page){
 await ready(page);
 const result=await page.locator('#trendchart svg').evaluate(svg=>{
  const rect=svg.getBoundingClientRect(),bounds=r=>({left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height});
  const texts=[...svg.querySelectorAll('text')].map(t=>{const m=t.getScreenCTM(),size=parseFloat(getComputedStyle(t).fontSize);return{text:t.textContent.trim(),axis:t.hasAttribute('data-trend-axis-label'),fontSize:size,paintedSize:size*Math.min(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d)),bounds:bounds(t.getBoundingClientRect())};});
  return{width:rect.width,height:rect.height,viewBoxWidth:svg.viewBox.baseVal.width,bounds:bounds(rect),texts,axis:texts.filter(t=>t.axis)};
 });
 assert(result.texts.length>0);assert(Math.abs(result.width-result.viewBoxWidth)<0.3,'chart uses the actual physical viewport width');
 for(const t of result.texts){
  assert(t.fontSize>=11,'computed SVG text minimum: '+t.text);assert(t.paintedSize>=10.99,'actual CTM-scaled SVG text minimum: '+JSON.stringify(t));
  assert(t.bounds.left>=result.bounds.left-0.5&&t.bounds.right<=result.bounds.right+0.5,'SVG text stays inside horizontal bounds: '+JSON.stringify(t));
  assert(t.bounds.top>=result.bounds.top-0.5&&t.bounds.bottom<=result.bounds.bottom+0.5,'SVG text stays inside vertical bounds: '+JSON.stringify(t));
 }
 assert(result.axis.length>0);for(let i=1;i<result.axis.length;i++)assert(result.axis[i].bounds.left>=result.axis[i-1].bounds.right+3,'month axis labels have a visible gap: '+JSON.stringify(result.axis));
 return result;
}
async function semantics(page){return page.evaluate(()=>{const svg=document.querySelector('#trendchart svg');return{ariaLabel:svg.getAttribute('aria-label'),bars:[...svg.querySelectorAll('rect')].map(r=>({height:r.getAttribute('height'),y:r.getAttribute('y'),fill:r.getAttribute('fill'),title:r.querySelector('title')?.textContent||''})),ticks:[...svg.querySelectorAll('text[text-anchor="end"]')].filter(t=>/^\d+$/.test(t.textContent)).map(t=>t.textContent),median:svg.querySelector('[data-trend-median-label]')?.textContent||null,range:document.querySelector('[data-sec=trend] .on')?.getAttribute('data-sec-r')||null,month:document.querySelector('[data-sec-m=trend]').value,period:document.querySelector('[data-period=trend]').textContent,sub:document.querySelector('#trendsub').textContent};});}
async function checkResize(page,{mobile=false}={}){
 const viewport=page.viewportSize();assert(viewport);const before=await semantics(page),originalFocus=await page.evaluateHandle(()=>document.activeElement),scroll=await page.evaluate(()=>({x:scrollX,y:scrollY}));
 const selected=page.locator('[data-sec=trend] button.on'),control=await selected.count()?selected:page.locator('[data-sec-m=trend]');
 let changed,restored;
 try{
  await control.focus();await page.setViewportSize({width:mobile?560:900,height:viewport.height});changed=await checkPaint(page);
  assert.deepEqual(await semantics(page),before,'width redraw preserves selected period, ordered bucket counts, median, scale, coverage and period lines');
  assert(await control.evaluate(el=>document.activeElement===el),'width redraw preserves the focused period control');
 }finally{
  await page.setViewportSize(viewport);restored=await checkPaint(page);assert.deepEqual(await semantics(page),before,'restoring width preserves chart semantics');
  await originalFocus.evaluate(el=>{if(el.isConnected&&typeof el.focus==='function')el.focus({preventScroll:true});});await originalFocus.dispose();await page.evaluate(({x,y})=>scrollTo(x,y),scroll);
 }
 return{changedWidth:changed.width,restoredWidth:restored.width,minimumPaintedSize:Math.min(...changed.texts.concat(restored.texts).map(t=>t.paintedSize)),preservedPeriodCountsMedianAndFocus:true};
}
module.exports={ready,checkPaint,checkResize,semantics};
