'use strict';
// Isolated UI tests use the actual built presentation helpers and facility clock.
// This only supplies closure dependencies; it does not replace expected values.
const vm=require('node:vm');
module.exports=function installDisplayDates(build,box,{now}={}){
  if(!box.FacilityClock){const models={};vm.runInNewContext(build.scripts[0],models);box.FacilityClock=models.FacilityClock;}
  if(now!==undefined){const fixed=Date.parse(now);if(!Number.isFinite(fixed))throw Error('Invalid test clock');box.Date=class extends Date{constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}};}
  if(!vm.isContext(box))vm.createContext(box);
  vm.runInContext(['displayDateParts','displayDate','displayDateTime','displayRecordedDate','displayRecordedDateTime','displayReportDate','displayHistoryValue'].map(build.fn).join('\n'),box);
  return box;
};
