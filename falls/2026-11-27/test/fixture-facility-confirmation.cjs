// Existing synthetic import scenarios explicitly confirm their fixture facility.
// facility-verification.cjs exercises the real prompt without this helper.
module.exports=async page=>{
 if(page.__fixtureFacilityConfirmation)return;page.__fixtureFacilityConfirmation=true;
 await page.addInitScript(()=>{const observe=()=>new MutationObserver(()=>{const button=document.querySelector('dialog[aria-label="Confirm report facility"][open] [data-facility-confirm]');if(button)button.click();}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe,{once:true});});
};
