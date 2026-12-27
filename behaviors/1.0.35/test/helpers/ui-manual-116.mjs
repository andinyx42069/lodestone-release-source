import * as Model from '../../src/model.mjs';
import {mountApp} from '../../src/ui.mjs';

export function manualUiStore(){
 const store=Model.createStore({facility:{id:'TEST-MANUAL-116',name:'Test Building 116'}});
 store.coverage.orders=[{from:'2026-12-13',to:'2026-12-13'}];
 const drugs=[['Sertraline','sertraline','antidepressant',false],['Quetiapine','quetiapine','antipsychotic',false],['Trazodone','trazodone','antidepressant',false],['Lorazepam','lorazepam','antianxiety',true]];
 for(const [index,[drugName,medicationKey,psychotropicClass,prn]] of drugs.entries()){
  const pccId='TESTRES'+String(index+1).padStart(2,'0'),key=Model.residentKey(store.facility.id,pccId);
  store.residents[key]={key,pccId,name:'Test, Resident '+String(index+1).padStart(2,'0'),unit:'Test Unit',room:String(index+1),longStay:false,orderListingDates:['2026-12-13']};
  const order={residentKey:key,drugName,medicationKey,psychotropicClass,prn,strength:'25 mg',frequency:prn?'every 6 hours PRN':'daily',orderText:drugName+' 25 mg '+(prn?'every 6 hours PRN':'daily'),status:'Active',orderDate:'2023-01-01',revisionDate:'2026-11-01',snapshotDate:'2026-12-13',seenOn:['2026-12-13']};order.key=Model.orderKey(order);store.orders.push(order);
 }
 return store;
}

export function mountManual(store=manualUiStore(),options={}){
 const globals=Object.fromEntries(['window','location','document','requestAnimationFrame'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const listeners=new Map(),windowListeners=new Map();let nodes=new Map(),caller,app,changes=0;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{id,open:false,textContent:'',innerHTML:'',value:'',hidden:false,disabled:false,required:false,showModal(){this.open=true;},close(){this.open=false;},focus(){document.activeElement=this;},click(){this.clicked=(this.clicked??0)+1;},classList:{toggle(){},add(){},remove(){}}});return nodes.get(id);};
 const host={html:'',contains:()=>true,get innerHTML(){return this.html;},set innerHTML(value){this.html=value;nodes=new Map();},querySelector(selector){if(selector==='[data-action=choose-reports]')return node('choose-reports');if(selector==='#add-reports-dialog[open]')return node('add-reports-dialog').open?node('add-reports-dialog'):null;return null;},querySelectorAll(selector){if(selector==='dialog[open]')return [...nodes.values()].filter(item=>item.open);if(selector==='[data-mark-resident]')return caller?[caller]:[];return [];},addEventListener(name,handler){listeners.set(name,handler);},removeEventListener(){}};
 globalThis.location={hash:'#'+(options.view??'dashboard')};globalThis.window={addEventListener(type,fn){windowListeners.set(type,fn);},removeEventListener(type){windowListeners.delete(type);}};globalThis.document={getElementById:node,querySelector:selector=>selector==='#mark-type option[value=extension]'?node('option-extension'):selector==='#mark-type option[value=started]'?node('option-started'):selector==='#mark-type option[value=stopped]'?node('option-stopped'):null,activeElement:null};globalThis.requestAnimationFrame=()=>{};
 app=mountApp({store,element:host,status:{sample:true,...options.status},onEnsureUser:async()=> 'Test Nurse 01',...options,onChange:async(next,reason)=>{changes++;if(options.onChange)return options.onChange(next,reason,app);app.updateStore(next);return next;}});
 const click=dataset=>{if(dataset.markResident){caller={dataset,focus(){document.activeElement=this;}};document.activeElement=caller;}return listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}});};
 return {app,host,node,listeners,windowListeners,click,get changes(){return changes;},submit:id=>listeners.get('submit')({target:{id,dataset:{}},preventDefault(){}}),changeFile:files=>listeners.get('change')({target:{id:'report-files',files,value:'Test selected',dataset:{}}}),drop:files=>windowListeners.get('drop')({target:{tagName:'BODY'},dataTransfer:{files,types:['Files']},preventDefault(){}}),open:key=>click({resident:key,surface:'psychotropics'}),restore(){app.destroy();for(const[name,descriptor]of Object.entries(globals)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}
