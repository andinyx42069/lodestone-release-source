// Explicit decisions for the shared Lodestone Commons fixture, not parser defaults.
module.exports=async p=>{
await require('./fixture-facility-confirmation.cjs')(p);
p.__answerFixtureCategories=async()=>{
const dialog=p.locator('dialog[aria-label="Facility incident categories"]');if(!await dialog.count())return;
for(const label of await dialog.locator('label').all()){const text=await label.innerText();if(!text.includes('Skin Tear'))throw Error('Fixture needs an explicit category decision: '+text);await label.locator('select').selectOption('no');}
await dialog.locator('[data-apply]').click();
};
};
