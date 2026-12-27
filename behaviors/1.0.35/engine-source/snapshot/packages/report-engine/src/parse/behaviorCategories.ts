import {BEHAVIOR_COLUMN_LABELS, BEHAVIOR_CATEGORY_LABELS} from './behaviorGeometry.js';
export type BehaviorCategory='Physical toward others'|'Verbal toward others'|'Socially inappropriate'|'Other';
const display:BehaviorCategory[]=['Physical toward others','Verbal toward others','Socially inappropriate','Other'];
const excluded=new Set(['No Behaviors Observed','Resident Not Available','Resident Refused','Not Applicable']);
/** Category follows the PCC heading that precedes the actual selectable column. */
export function behaviorCategory(name:string):BehaviorCategory|'' {
  if(excluded.has(name) || BEHAVIOR_CATEGORY_LABELS.some(x=>x===name)) return '';
  const index=BEHAVIOR_COLUMN_LABELS.findIndex(x=>x===name);
  if(index<0)return '';
  for(let category=BEHAVIOR_CATEGORY_LABELS.length-1;category>=0;category--) {
    if(index>BEHAVIOR_COLUMN_LABELS.indexOf(BEHAVIOR_CATEGORY_LABELS[category]))return display[category];
  }
  return '';
}
