// Use the same compact Saved disclosure as a user; Settings keeps its controls visible.
async function open(page,id='dfdownload'){
  const control=page.locator('#'+id);
  if(!await control.isVisible()){
    const details=page.locator('#fms-saved-details');
    if(await details.locator(':scope > summary').isVisible()&&await details.getAttribute('open')===null)await details.locator(':scope > summary').click();
  }
}
async function click(page,id='dfdownload',close=false){await open(page,id);await page.locator('#'+id).click();if(close&&await page.locator('#fms-saved-details').getAttribute('open')!==null)await page.keyboard.press('Escape');}
click.open=open;click.copy=page=>click(page,'dfdownload',true);module.exports=click;
