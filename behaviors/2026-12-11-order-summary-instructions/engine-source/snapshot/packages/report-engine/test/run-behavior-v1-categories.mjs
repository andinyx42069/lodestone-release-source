import assert from 'node:assert/strict';
import {behaviorCategory,BEHAVIOR_COLUMN_LABELS,BEHAVIOR_CATEGORY_LABELS} from '../dist/index.js';
const expected={
'Physical toward others':['Grabbing Others','Hitting Others','Kicking Others','Pushing Others','Physically Aggressive Towards Others','Scratching Others'],
'Verbal toward others':['Accusing of Others','Cursing at Others','Express Frustration/Anger at Others','Screaming at Others','Threatening Others'],
'Socially inappropriate':['Disruptive Sounds','Disrobing in Public',"Entering Other Resident's Room/Personal Space",'Public Sexual Acts','Repetitive Motions','Rummaging','Spitting','Throwing/Smearing Food','Throwing/Smearing Bodily Waste'],
'Other':['Agitated','Anxious, Restless','Delusions','Elopement, Exit Seeking','Experiencing Something Not There (Hear, See, Smell, Taste, Touch)','Hallucinations','Hitting Self','Hoarding','Insomnia, Not Sleeping','Neglecting Self Care','Pacing','Panic','Picking At Self','Refusing Care','Sad, Tearful','Scratching Self','Screaming Not At Others','Self Injury','Verbalizing Persistent Beliefs That Are Not True','Wandering','Withdrawn/Isolating'],
};
for(const [category,names]of Object.entries(expected))for(const name of names)assert.equal(behaviorCategory(name),category,name);
for(const name of [...BEHAVIOR_CATEGORY_LABELS,'No Behaviors Observed','Resident Not Available','Resident Refused','Not Applicable','unrecognized'])assert.equal(behaviorCategory(name),'');
assert.equal(Object.values(expected).flat().length,BEHAVIOR_COLUMN_LABELS.length-8);
console.log('Behavior V1 categories passed: exact PCC headed columns, categories and exclusions.');
