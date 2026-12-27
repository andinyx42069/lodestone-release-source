import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import * as Model from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {validateFile} from '../src/persistence.mjs';

function mount(store,view='dashboard',options={}){
  const listeners=new Map(),element={innerHTML:'',contains:()=>true,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(type,handler){listeners.set(type,handler);},removeEventListener(){}};
  globalThis.location={hash:'#'+view};globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:()=>element};globalThis.requestAnimationFrame=()=>{};
  const app=mountApp({store,element,status:{sample:true},...options});
  return {app,element,listeners,change(control,value){return listeners.get('change')({target:{dataset:{control},value}});}};
}

test('dashboard retains its established cards and moves paired comparison bars into the last card',t=>{
  const store=createSample(),{app,element}=mount(store);t.after(()=>app.destroy());
  const html=element.innerHTML,data=Model.dashboard(store);
  assert.ok(!html.includes('id="behaviors-by-week"'));
  assert.ok(!html.includes('id="interventions"'));
  for(const id of ['at-a-glance','residents','psychotropics','quality-measure','behaviors-over-time'])assert.ok(html.includes('id="'+id+'"'),id+' remains');
  const glance=html.split('id="at-a-glance"')[1].split('</section>')[0],table=html.split('id="behaviors-by"')[1].split('</section>')[0];
  assert.equal((glance.match(/class="tile"/g)||[]).length,5);assert.match(glance,new RegExp(`tile-number">${data.noIntervention.count}<span class="denom">of ${data.noIntervention.total}`));
  assert.doesNotMatch(glance,/glance-note|breakdowns|bar-legend/);assert.ok(html.indexOf('id="behaviors-by"')>html.indexOf('id="behaviors-over-time"'));
  assert.equal((table.match(/class="behavior-bar current"/g)||[]).length,4);assert.equal((table.match(/class="behavior-bar previous"/g)||[]).length,4);
});

test('opened resident follows safety, three facts, closed history and one open plain review question',async t=>{
  const store=createSample(),ui=mount(store);t.after(()=>ui.app.destroy());
  const resident=Object.values(store.residents).find(r=>Model.residentSummary(store,r.key).directedAtOthers);
  await ui.listeners.get('click')({target:{closest:()=>({dataset:{resident:resident.key,surface:'dashboard'},disabled:false})}});
  const html=ui.element.innerHTML,form=html.slice(html.indexOf('<form class="resident-review"'),html.indexOf('</form>',html.indexOf('<form class="resident-review"')));
  assert.ok(html.includes('resident-one-column'));assert.ok(!form.includes('detail-left'));assert.ok(!form.includes('detail-right'));
  assert.ok(form.indexOf('Toward another resident?')<form.indexOf('resident-at-a-glance'));
  assert.ok(form.indexOf('resident-at-a-glance')<form.indexOf('Behavior and medication history'));
  assert.ok(form.indexOf('Behavior and medication history')<form.indexOf('resident-review-questions'));
  const facts=form.split('class="resident-at-a-glance"')[1].split('</section>')[0];assert.equal((facts.match(/<p(?:\s[^>]*)?>/g)||[]).length,3);assert.ok(!facts.includes('NaN'));
  assert.ok(form.includes(`data-resident-history="${resident.key}">`));assert.ok(form.includes(`data-all-interventions="${resident.key}">`));
  assert.equal((form.match(/class="review-question-toggle"[^>]*aria-expanded="true"/g)||[]).length,1);
  assert.ok(form.indexOf('manual-gdr-dates')<form.indexOf('resident-history'),'manual GDR date controls are visible before collapsed history');
  const withoutTables=form.replace(/<section class="mini-section manual-gdr-dates">[\s\S]*?<\/section>/,'').replace(/<details class="resident-history"[\s\S]*?<\/details>/,'').replace(/<details class="all-interventions"[\s\S]*?<\/details>/,'');assert.ok(!withoutTables.includes('<table'));
  await ui.listeners.get('click')({target:{closest:()=>({dataset:{reviewKey:resident.key,reviewAnswer:'towardResident',answer:'yes'},disabled:false})}});
  assert.match(ui.element.innerHTML,/If this is an alleged violation, report within 2 hours for abuse or serious bodily injury, otherwise within 24 hours\. F609\./);
});

test('draft inputs and question progress persist separately from completed reviews and survive a file roundtrip',async t=>{
  const store=createSample(),changes=[],ui=mount(store,'dashboard',{onEnsureUser:()=> 'Test User',onChange:async(next,reason)=>{changes.push(reason);ui.app.updateStore(next,{refresh:reason!=='review-draft'});return next;}});t.after(()=>ui.app.destroy());
  const key=Object.values(store.residents).find(r=>Model.residentSummary(store,r.key).directedAtOthers).key,oldReviewCount=store.reviews.length,oldFlagCount=Model.residentReviewList(store).length;
  const click=dataset=>ui.listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}});
  await click({resident:key,surface:'dashboard'});
  ui.listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:'context'},value:'  Optional PCC context  '}});
  await click({reviewKey:key,reviewNext:'0'});
  await ui.listeners.get('change')({target:{dataset:{reviewKey:key,investigate:'pain'},checked:true}});
  await ui.app.flushReviewDrafts();
  const draft=Model.getReviewDraft(ui.app.getStore(),key);assert.equal(draft.context,'  Optional PCC context  ');assert.deepEqual(draft.completedQuestions,[true,false,false,false]);assert.equal(draft.openQuestion,1);assert.equal(draft.investigated.pain,true);
  assert.equal(ui.app.getStore().reviews.length,oldReviewCount);assert.equal(Model.residentReviewList(ui.app.getStore()).length,oldFlagCount,'autosaving a draft does not complete the review or clear flags');
  const roundtrip=validateFile(JSON.parse(JSON.stringify(ui.app.getStore()))),other=Object.keys(roundtrip.residents).find(k=>k!==key);assert.equal(Model.getReviewDraft(roundtrip,other),null,'drafts remain bound to the resident');
  const reopened=mount(roundtrip);t.after(()=>reopened.app.destroy());await reopened.listeners.get('click')({target:{closest:()=>({dataset:{resident:key,surface:'dashboard'},disabled:false})}});assert.ok(reopened.element.innerHTML.includes('Optional PCC context'));assert.match(reopened.element.innerHTML,/Context added<\/span>/);
  await ui.listeners.get('submit')({target:{dataset:{reviewForm:key}},preventDefault(){}});
  assert.equal(ui.app.getStore().reviews.length,oldReviewCount+1);assert.equal(ui.app.getStore().reviews.at(-1).author,'Test User');assert.ok(!Object.hasOwn(ui.app.getStore().reviews.at(-1),'openQuestion'));assert.ok(!Object.hasOwn(ui.app.getStore().reviews.at(-1),'completedQuestions'));assert.equal(Model.getReviewDraft(ui.app.getStore(),key),null);await ui.app.flushReviewDrafts();assert.equal(Model.getReviewDraft(ui.app.getStore(),key),null,'a queued older draft cannot reappear after completion');
  assert.ok(changes.includes('review-draft')&&changes.includes('review'));
});

test('Close keeps drafts; only inline confirmed discard removes the selected draft, and read-only stays unchanged',async t=>{
  const store=createSample(),keys=Object.keys(store.residents);Model.setReviewDraft(store,keys[0],{context:'Test draft one'});Model.setReviewDraft(store,keys[1],{note:'Test draft two'});
  const ui=mount(store);t.after(()=>ui.app.destroy());const click=dataset=>ui.listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}});
  await click({resident:keys[0],surface:'dashboard'});await click({action:'close-review',key:keys[0]});assert.equal(Model.getReviewDraft(ui.app.getStore(),keys[0]).context,'Test draft one');
  await click({resident:keys[0],surface:'dashboard'});await click({action:'request-discard-review',key:keys[0]});assert.ok(ui.element.innerHTML.includes('Discard?'));await click({action:'keep-review-draft',key:keys[0]});assert.equal(Model.getReviewDraft(ui.app.getStore(),keys[0]).context,'Test draft one');
  await click({action:'request-discard-review',key:keys[0]});await click({action:'discard-review',key:keys[0]});assert.equal(Model.getReviewDraft(ui.app.getStore(),keys[0]),null);assert.equal(Model.getReviewDraft(ui.app.getStore(),keys[1]).note,'Test draft two');
  const unchanged=JSON.stringify(ui.app.getStore()),readOnly=mount(ui.app.getStore(),'dashboard',{status:{readOnly:true}});t.after(()=>readOnly.app.destroy());await readOnly.listeners.get('click')({target:{closest:()=>({dataset:{reviewKey:keys[1],reviewAnswer:'towardResident',answer:'yes'},disabled:false})}});await readOnly.listeners.get('change')({target:{dataset:{reviewKey:keys[1],investigate:'pain'},checked:true}});assert.equal(JSON.stringify(readOnly.app.getStore()),unchanged);
});

test('typing stays active during its own draft write and later text is queued without enabling unsafe mutations',async t=>{
  const store=createSample(),key=Object.keys(store.residents)[0],writes=[];let releaseFirst,first=true;
  const gate=new Promise(resolve=>{releaseFirst=resolve;});
  const ui=mount(store,'dashboard',{onChange:async(next,reason)=>{assert.equal(reason,'review-draft');writes.push(JSON.parse(JSON.stringify(next)));ui.app.updateStore(next,{refresh:false});await Promise.resolve();ui.app.updateStatus({busy:true,dirty:true,message:'Saving'});if(first){first=false;await gate;}ui.app.updateStatus({busy:false,dirty:false,message:'Saved'});return next;}});t.after(()=>ui.app.destroy());
  const text={id:'native-test-context',dataset:{reviewField:'context'},selectionStart:5,selectionEnd:5},check={dataset:{investigate:'pain'},disabled:false},save={dataset:{action:'save-now'},disabled:false};let disabled=false;
  Object.defineProperty(text,'disabled',{get:()=>disabled,set:value=>{disabled=value;if(value&&document.activeElement===text)document.activeElement=document.body;}});
  globalThis.document.body={};globalThis.document.activeElement=text;
  ui.element.querySelectorAll=selector=>selector.includes('[data-review-field]')?[text,check,save]:[];
  const input=value=>ui.listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:'context'},value}});
  input('first');const writing=ui.app.flushReviewDrafts();await Promise.resolve();await Promise.resolve();
  assert.equal(text.disabled,false);assert.equal(document.activeElement,text,'automatic write cannot blur the active draft textarea');assert.deepEqual([text.selectionStart,text.selectionEnd],[5,5]);assert.equal(check.disabled,true);assert.equal(save.disabled,true);
  input('first plus later typing');await ui.listeners.get('change')({target:{dataset:{reviewKey:key,investigate:'pain'},checked:true}});
  releaseFirst();await writing;await ui.app.flushReviewDrafts();
  assert.equal(Model.getReviewDraft(ui.app.getStore(),key).context,'first plus later typing');assert.equal(Model.getReviewDraft(ui.app.getStore(),key).investigated.pain,false);assert.equal(writes.length,2,'newer text is written after the first write');
  ui.app.updateStatus({busy:true});assert.equal(text.disabled,true,'an unrelated busy operation retains the old guard');input('blocked external operation');ui.app.updateStatus({busy:false,readOnly:true});assert.equal(text.disabled,true);input('blocked read only');await ui.app.flushReviewDrafts();assert.equal(Model.getReviewDraft(ui.app.getStore(),key).context,'first plus later typing');
});

test('trend fact line and even chart maximum follow timeframe and all three filters',async t=>{
  const store=createSample(),ui=mount(store);t.after(()=>ui.app.destroy());
  const check=filters=>{
    const period=Model.periodFor(store),series=Model.dailySeries(store,period,filters),total=series.days.reduce((n,d)=>n+(d.value??0),0);
    assert.ok(ui.element.innerHTML.includes(`${total} behaviors · ${series.priorBehaviors} the 30 days before`));
    if(series.peakDay)assert.ok(ui.element.innerHTML.includes(`most on ${Model.shortDate(series.peakDay.date)} (${series.peakDay.count})`));
    const chart=ui.element.innerHTML.split('id="behaviors-over-time"')[1].split('</svg>')[0];
    const ticks=[...chart.matchAll(/class="axis-label"[^>]*text-anchor="end">(\d+)<\/text>/g)].map(m=>Number(m[1]));
    assert.equal(ticks.at(-1),series.maxY);assert.equal(series.maxY%2,0);assert.ok(series.maxY>=Math.max(...series.days.map(d=>d.value??0)));
  };
  check({});
  const resident=Object.values(store.residents).find(r=>store.behaviors.some(b=>b.residentKey===r.key&&Model.realBehaviors(b).length));
  await ui.change('trend-resident',resident.key);check({residentKey:resident.key});
  await ui.change('trend-unit',resident.unit);check({residentKey:resident.key,unit:resident.unit});
  const behavior=Model.realBehaviors(store.behaviors.find(b=>b.residentKey===resident.key&&Model.realBehaviors(b).length)).map(Model.behaviorName)[0];
  await ui.change('trend-behavior',behavior);check({residentKey:resident.key,unit:resident.unit,behavior});
  await ui.listeners.get('click')({target:{closest:()=>({dataset:{periodScope:'trend',period:'7'},disabled:false})}});
  const series=Model.dailySeries(store,Model.periodFor(store,'7'),{residentKey:resident.key,unit:resident.unit,behavior});
  const total=series.days.reduce((n,d)=>n+(d.value??0),0);assert.ok(ui.element.innerHTML.includes(`${total} behaviors · ${series.priorBehaviors} the 7 days before`));
});

test('expired GDR is semibold wine and building action numbers count rendered flag rows',t=>{
  const store=createSample(),overdue=Model.psychotropics(store).rows.find(row=>row.drugName==='Trazodone'&&!row.prn&&row.resident.pccId==='TESTRES04');Model.addMark(store,{residentKey:overdue.residentKey,drugKey:overdue.drugKey,type:'started',date:'2025-08-31',author:'Test User'});Model.addMark(store,{residentKey:overdue.residentKey,drugKey:overdue.drugKey,type:'gdr-attempt',date:'2025-08-31',author:'Test User'});const {app,element}=mount(store);t.after(()=>app.destroy());
  const html=element.innerHTML,card=html.split('id="psychotropics"')[1].split('id="quality-measure"')[0],data=Model.psychotropics(store);
  assert.match(card,/class="hint wine strong"[^>]*>GDR overdue since Aug 31/);
  const noStart=data.rows.filter(row=>row.noStartDate);assert.ok(noStart.length>0);assert.ok(noStart.every(row=>row.flags.some(flag=>flag.type==='no-start-date'&&flag.counted===false)));
  const flags=data.rows.flatMap(r=>r.flags);
  assert.equal(data.needAction,flags.filter(f=>f.counted&&f.tone==='wine').length);
  assert.equal(data.watch,flags.filter(f=>f.counted&&f.tone==='black').length);
  assert.ok(card.includes(`${data.needAction} need action · ${data.watch} to watch · ${noStart.length} no start date`));
});

test('Section E renders all three bold code labels while mixed movement keeps its explanatory dash',async()=>{
  for(const [scenario,current,prior,expected] of [['worse',2,1,'2 · Worse'],['improved',0,1,'1 · Improved'],['same',1,1,'0 · Same'],['mixed',2,1,'-']]){
    const store=Model.createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}}),key=Model.residentKey('COMMONS','TESTRES01');
    store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Unit 1',room:'101',longStay:false};store.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];
    const row=(day,name)=>({key:'entry-'+store.behaviors.length,residentKey:key,date:'2026-11-'+String(day).padStart(2,'0'),time:'12:00',behaviors:[name],interventions:[]});
    for(let i=0;i<prior;i++)store.behaviors.push(row(1+i,'Hitting Others'));
    for(let i=0;i<current;i++)store.behaviors.push(row(8+i,'Hitting Others'));
    if(scenario==='mixed')store.behaviors.push(row(2,'Wandering'));
    const ui=mount(store,'section-e');await ui.change('prior-ard','2026-11-07');
    if(expected==='-'){assert.match(ui.element.innerHTML,/Items increased: E0200A\. Items decreased: E0900/);assert.ok(!ui.element.innerHTML.includes('<strong>-</strong>'));}
    else assert.ok(ui.element.innerHTML.includes(`<strong>${expected}</strong>`),scenario);
    ui.app.destroy();
  }
});
