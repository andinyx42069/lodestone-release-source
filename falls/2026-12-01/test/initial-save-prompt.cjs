// These older workflows deliberately defer setup; initial-save.cjs tests setup itself.
module.exports=async function deferInitialSave(page){
 await require('./fixture-facility-confirmation.cjs')(page);
 await page.addLocatorHandler(page.locator('#fms-initial-save[open]'),async()=>{
  await page.locator('#fms-initial-save [data-initial-save-later]').click();
 });
};
