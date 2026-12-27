// Authored public source examples; every row belongs to a numbered Test record.
export const brandFirstOrders = [
  {text:'Depakote Tablet Delayed Release 125 MG (Divalproex Sodium)',name:'Depakote',key:'divalproex',strength:'125 MG',kind:''},
  {text:'Lamictal Tablet 25 MG (LamoTRIgine)',name:'Lamictal',key:'lamotrigine',strength:'25 MG',kind:''},
  {text:'Lithobid Tablet Extended Release 300 MG (Lithium Carbonate)',name:'Lithobid',key:'lithium',strength:'300 MG',kind:'mood stabilizer'},
  {text:'Tegretol Tablet 200 MG (carBAMazepine)',name:'Tegretol',key:'carbamazepine',strength:'200 MG',kind:''},
];
export const mixedIndicationOrders = [
  {text:'Divalproex Sodium DR 250 MG ... related to SEIZURE DISORDER and BIPOLAR DISORDER',name:'Divalproex',key:'divalproex',strength:'250 MG',kind:'mood stabilizer'},
  {text:'hydrOXYzine HCl Tablet 25 MG ... as needed for anxiety or itching',name:'hydrOXYzine',key:'hydroxyzine',strength:'25 MG',kind:'antianxiety'},
];
export function medicationCsv18(cases=[...brandFirstOrders,...mixedIndicationOrders]) {
  const quote = value => `"${String(value).replaceAll('"','""')}"`;
  return [['Resident Name','Resident Number','Order Summary','Order Category','Order Status','Revision Date'],
    ...cases.map((item,index)=>[`Test, Resident ${String(index+1).padStart(2,'0')}`,String(10001+index),item.text,'Pharmacy','Active','12/11/2026'])]
    .map(row=>row.map(quote).join(',')).join('\n');
}
export function medicationPrn18(cases=mixedIndicationOrders) {
  const header=['PRN Medication Audit Report','Resident Name','Administered PRN Schedule','Administered Date','Administered By','Follow-up Status'];
  return [...header,...cases.flatMap((item,index)=>[`Test, Resident ${String(index+1).padStart(2,'0')} (${10001+index})`,item.text,'Effective Start Date: 12/01/2026 08:00','Active','12/11/2026 15:00','Test User','Effective'])].join('\n');
}
