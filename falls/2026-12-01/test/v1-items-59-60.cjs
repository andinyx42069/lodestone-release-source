// Item 83 replaces the item 59/60 resident controls; the replacement regression
// covers their saved reviews, exports and responsive behavior, then continues
// the remaining independent follow-up and Patterns tests.
module.exports=async function(browser,build){
 await require('./v1-item-83.cjs')(browser,build);
 await require('./v1-items-61-68.cjs')(browser,build);
};
if(require.main===module){const {chromium}=require('playwright'),build=require('./build-source.cjs');(async()=>{const b=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium'});try{await module.exports(b,build);}finally{await b.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});}
