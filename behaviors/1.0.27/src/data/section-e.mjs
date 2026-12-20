// V1 Section 10 mapping, amended by Andi-approved December 8 fixes, item 13.
// Source: CMS RAI Manual, Section E. The app describes charting support only.
export const SECTION_E = [
  {code:'E0100A',label:'Hallucinations',binary:true,behaviors:['Hallucinations','Experiencing Something Not There (Hear, See, Smell, Taste, Touch)']},
  {code:'E0100B',label:'Delusions',binary:true,behaviors:['Delusions','Verbalizing Persistent Beliefs That Are Not True']},
  {code:'E0200A',label:'Physical toward others',behaviors:['Grabbing Others','Hitting Others','Kicking Others','Pushing Others','Physically Aggressive Towards Others','Scratching Others']},
  {code:'E0200B',label:'Verbal toward others',behaviors:['Accusing of Others','Cursing at Others','Express Frustration/Anger at Others','Screaming at Others','Threatening Others']},
  {code:'E0200C',label:'Other, not toward others',behaviors:['Disrobing in Public','Disruptive Sounds',"Entering Other Resident's Room/Personal Space",'Hitting Self','Pacing','Picking At Self','Public Sexual Acts','Repetitive Motions','Rummaging','Scratching Self','Screaming Not At Others','Self Injury','Spitting','Throwing/Smearing Food','Throwing/Smearing Bodily Waste']},
  {code:'E0800',label:'Rejection of care',behaviors:['Refusing Care']},
  {code:'E0900',label:'Wandering',behaviors:['Wandering','Elopement, Exit Seeking']}
];
export const NOT_IN_SECTION_E=['Agitated','Anxious, Restless','Hoarding','Insomnia, Not Sleeping','Neglecting Self Care','Panic','Sad, Tearful','Withdrawn/Isolating'];
export const NOT_BEHAVIORS=['No Behaviors Observed','Resident Not Available','Resident Refused','Not Applicable'];
export const NOT_INTERVENTIONS=['No Interventions Attempted','Resident Not Available','Resident Refused','Not Applicable'];
export const CATEGORIES=['Physical toward others','Verbal toward others','Socially inappropriate','Other'];
// PCC 65-column report headings, independent of Section E coding categories.
export const PCC_CATEGORY_BEHAVIORS={
 'Physical toward others':['Grabbing Others','Hitting Others','Kicking Others','Pushing Others','Physically Aggressive Towards Others','Scratching Others'],
 'Verbal toward others':['Accusing of Others','Cursing at Others','Express Frustration/Anger at Others','Screaming at Others','Threatening Others'],
 'Socially inappropriate':['Disruptive Sounds','Disrobing in Public',"Entering Other Resident's Room/Personal Space",'Public Sexual Acts','Repetitive Motions','Rummaging','Spitting','Throwing/Smearing Food','Throwing/Smearing Bodily Waste']
};
export const UNMET_NEEDS={'Toilet':'toileting','Offer Food/Drink':'hunger or thirst','Provide Comfort':'pain or discomfort','1:1':'loneliness','Meaningful Activity':'boredom','Provide Calm Environment':'overstimulation','Remove from Situation':'overstimulation or conflict','Redirect and Reapproach':null};
export const INVESTIGATE=['pain','toiletingHungerThirst','sleep','boredomLoneliness','infectionDelirium','medicationChanges','hearingVision','noiseCrowding','other'];
export const INVESTIGATE_LABELS=['Pain','Toileting, hunger, thirst','Sleep','Boredom or loneliness','Infection or delirium signs','Medication changes','Hearing or vision','Noise or crowding','Other'];
export const sectionForBehavior=name=>SECTION_E.find(item=>item.behaviors.includes(typeof name==='string'?name:name.name))?.code??null;
