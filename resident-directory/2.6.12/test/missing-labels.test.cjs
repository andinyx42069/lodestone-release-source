'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test');
const copy=value=>JSON.parse(JSON.stringify(value));
function harness(){
 class Text{constructor(value){this.nodeType=3;this.textContent=String(value);}}
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.listeners={};this.style={};this.dataset={};this.className='';this.classList={add:(...names)=>{this.className=[...new Set(this.className.split(/\s+/).filter(Boolean).concat(names))].join(' ');},contains:name=>this.className.split(/\s+/).includes(name),toggle(){}};}
  set textContent(value){this.children=value===''?[]:[new Text(value)];}
  get textContent(){return this.children.map(child=>child.textContent).join('');}
  get firstChild(){return this.children[0]||null;}
  setAttribute(key,value){this.attributes[key]=String(value);if(key==='id')this.id=String(value);if(key==='class')this.className=String(value);}
  getAttribute(key){return key==='class'?this.className||null:this.attributes[key]??null;}
  removeAttribute(key){delete this.attributes[key];}
  appendChild(child){child.parentElement=this;this.children.push(child);return child;}
  replaceChildren(...children){this.children=[];children.forEach(child=>this.appendChild(child));}
  addEventListener(type,handler){(this.listeners[type]||=[]).push(handler);}
  matches(selector){if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector.startsWith('.'))return this.classList.contains(selector.slice(1));const match=/^(?:([a-z]+))?\[([\w-]+)(?:="([^"]*)")?\]$/i.exec(selector);return match?(!match[1]||this.tagName===match[1].toUpperCase())&&Object.hasOwn(this.attributes,match[2])&&(match[3]===undefined||this.attributes[match[2]]===match[3]):this.tagName===selector.toUpperCase();}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches&&child.matches(selector)?[child]:[]),...(child.querySelectorAll?child.querySelectorAll(selector):[])]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){let current=this;while(current){if(current.matches&&current.matches(selector))return current;current=current.parentElement;}return null;}
  focus(){}
 }
 const body=new Element('body'),document={body,readyState:'loading',addEventListener(){},createElement:tag=>new Element(tag),createTextNode:value=>new Text(value),getElementById:id=>body.querySelector('#'+id),querySelector:selector=>body.querySelector(selector),querySelectorAll:selector=>body.querySelectorAll(selector)};
 const county=require('../src/county.js'),workflows=require('../src/contact-workflows.js'),workbook=require('../src/workbook.js');
 const window={document,AdmissionBuild:{version:'2.6.9'},AdmissionSecurity:{enforceContext:()=>true,validateTree:require('../src/security.js').validateTree},AdmissionBuilding:require('../src/building.js'),AdmissionCounty:county,AdmissionContactWorkflows:workflows,DirectoryTools:require('../src/directory-tools.js'),AdmissionWorkbook:{...workbook,countySummary:(records,options)=>workbook.countySummary(records,{...options,countyApi:county})},addEventListener(){}};
 const sandbox={window,document,console,URLSearchParams,TextEncoder,AbortController,Blob,setTimeout(){return 0;},clearTimeout(){},requestAnimationFrame(){return 0;},matchMedia(){return{addEventListener(){}};},scrollX:0,scrollY:0};
 const source=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8'),marker='  window.AdmissionApp={';assert.equal(source.split(marker).length,2);
 const instrumented=source.replace(marker,"  window.__blankTest={renderTable,renderCountyResidents,renderCounties,countyFilters,refreshCountyFilters,selectedCountyNames,appendMissing:typeof appendMissing==='function'?appendMissing:null};\n"+marker);
 vm.createContext(sandbox);vm.runInContext(instrumented,sandbox,{filename:'app.js'});
 for(const id of['table-container','county-to-choose']){const element=new Element('div');element.setAttribute('id',id);body.appendChild(element);}
 return{api:window.AdmissionApp,render:window.__blankTest,body,document,Element};
}
const contact=extra=>({name:'Test Contact 01',role:'',relationship:'',responsibleParty:false,homePhone:'',mobilePhone:'',workPhone:'',email:'',address:'',...extra});
const resident=extra=>({key:'test-resident-01',lastName:'Test',firstName:'Resident 01',residentId:'TEST-001',room:'12-B',campus:'Lodestone Commons',mailingAddress:'',previousAddress:'',contacts:[contact()],sourcePages:[1],warnings:[],sourceFile:'Test Admission Record.pdf',...extra});
const visible=node=>node.nodeType===3?node.textContent:node.classList.contains('sr-only')?'':node.children.map(visible).join('');
const spoken=node=>node.nodeType===3?node.textContent:node.getAttribute('aria-hidden')==='true'?'':node.children.map(spoken).join('');
function expectMissing(container,label){
 assert.equal(container.children.length,2);const[dash,hidden]=container.children;
 assert.equal(dash.tagName,'SPAN');assert.equal(dash.getAttribute('aria-hidden'),'true');assert.equal(dash.textContent,'-');
 assert.equal(hidden.tagName,'SPAN');assert.equal(hidden.className,'sr-only');assert.equal(hidden.textContent,label);
 assert.equal(visible(container),'-');assert.equal(spoken(container),label);
 for(const node of[container,dash,hidden]){assert.equal(node.getAttribute('title'),null);assert.equal(node.getAttribute('aria-label'),null);assert(!node.classList.contains('fms-hover-help'));}
}
test('rendered Contacts blanks keep one visible dash and expose exact column-specific speech',()=>{
 const h=harness();h.api.state.records=[resident()];const before=copy(h.api.state.records);h.render.renderTable();
 for(const[key,label]of[['relationship','No relationship'],['mobilePhone','No mobile phone'],['homePhone','No home phone'],['email','No email']]){const cell=h.body.querySelector('[data-column="'+key+'"]');assert(cell.classList.contains('missing'));expectMissing(cell,label);}
 assert.deepEqual(copy(h.api.state.records),before);
});
test('literal source hyphens, whitespace and existing non-hyphen messages retain their exact branches',()=>{
 const h=harness();h.api.state.records=[resident({contacts:[contact({relationship:'-',mobilePhone:' ',homePhone:'-',email:'-'})]})];h.render.renderTable();
 for(const[key,value]of[['relationship','-'],['mobilePhone',' '],['homePhone','-'],['email','-']]){const cell=h.body.querySelector('[data-column="'+key+'"]');assert.equal(cell.textContent,value);assert.equal(cell.querySelectorAll('.sr-only').length,0);assert.equal(cell.classList.contains('missing'),false);}
 h.api.state.records=[resident({contacts:[]})];h.render.renderTable();const noContacts=h.body.querySelector('[data-column="contactName"]');assert.equal(noContacts.textContent,'No contacts');assert.equal(noContacts.querySelectorAll('.sr-only').length,0);assert(noContacts.classList.contains('missing'));
 h.api.state.records=[resident({lastName:'',firstName:'',contacts:[contact({name:''})]})];h.render.renderTable();assert.equal(h.body.querySelector('[data-column="resident"]').querySelector('strong').textContent,'Name not found');assert.equal(h.body.querySelector('[data-column="contactName"]').textContent,'Name not found');
});
test('county resident ID and missing previous address receive labels without new missing classes',()=>{
 const h=harness();h.api.state.records=[resident({residentId:'',previousAddress:''})];h.api.state.countyResidentsKey='__no_previous_address__';const section=h.render.renderCountyResidents();
 const id=section.querySelector('[data-column="residentId"]'),address=section.querySelector('.county-resident-address');expectMissing(id,'No resident ID');expectMissing(address,'No previous address');assert.equal(id.classList.contains('missing'),false);assert.equal(address.parentElement.classList.contains('missing'),false);
 h.api.state.records=[resident({residentId:'-',previousAddress:'Test address'})];h.api.state.countyResidentsKey='__no_county__';const populated=h.render.renderCountyResidents();assert.equal(populated.querySelector('[data-column="residentId"]').textContent,'-');assert.equal(populated.querySelector('[data-column="residentId"]').querySelectorAll('.sr-only').length,0);assert.equal(populated.querySelector('.county-resident-address').textContent,'Test address');
});
test('defensive resident fallback and legacy row fields use displayed column names',()=>{
 const h=harness();h.api.state.records=[resident({residentId:'',room:'',campus:''})];h.api.columns.contacts.find(column=>column[0]==='resident')[2]=()=>'';h.render.renderTable();expectMissing(h.body.querySelector('[data-column="resident"]').querySelector('strong'),'No resident');assert(h.body.querySelector('[data-column="resident"]').classList.contains('missing'));
 h.api.state.view='roster';h.render.renderTable();for(const[key,label]of[['residentId','No resident ID'],['room','No room / bed'],['campus','No facility in report']])expectMissing(h.body.querySelector('[data-column="'+key+'"]'),label);
});
test('generic labels retain displayed wording and acronyms, including every defined optional column',()=>{
 const h=harness();assert.equal(typeof h.render.appendMissing,'function');
 const expected=[['Resident','No resident'],['Contact','No contact'],['Relationship','No relationship'],['Mobile phone','No mobile phone'],['Home phone','No home phone'],['Email','No email'],['Resident ID','No resident ID'],['Previous address','No previous address'],['Room / bed','No room / bed'],['Facility in report','No facility in report'],['Resident mailing address','No resident mailing address'],['Source pages','No source pages'],['Recorded role','No recorded role'],['Responsible party','No responsible party'],['Contact work phone','No contact work phone'],['Contact address','No contact address'],['Resident previous address','No resident previous address'],['Previous address ZIP','No previous address ZIP'],['Previous-address county','No previous-address county'],['Possible ZIP counties','No possible ZIP counties'],['County basis','No county basis']];
 for(const[column,label]of expected){const container=new h.Element('td');h.render.appendMissing(container,column);expectMissing(container,label);}
});
test('new county wording reaches summary, drilldown, filter option and selected filter summary',()=>{
 const h=harness();h.api.state.records=[resident({previousAddress:'Test address'})];h.api.state.countySelections.add('__no_county__');
 assert.equal(h.render.selectedCountyNames(true),'County not assigned');const filter=h.render.countyFilters();h.body.appendChild(filter);h.render.refreshCountyFilters();assert.equal(h.document.getElementById('county-choice-summary').textContent,'Counties: County not assigned');assert.equal(filter.querySelector('.county-choice-name').textContent,'County not assigned');
 const summary=h.render.renderCounties(),link=summary.querySelector('[data-county-key="__no_county__"]');assert.equal(link.querySelector('a').firstChild.textContent,'County not assigned');
 h.api.state.countyResidentsKey='__no_county__';assert.equal(h.render.renderCountyResidents().querySelector('#county-residents-title').textContent,'County not assigned');
});
