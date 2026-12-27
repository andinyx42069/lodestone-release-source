'use strict';

// Follow the same permanent destinations and contextual switches as a user.
// This migrates old tests without retaining obsolete controls in the product.
async function page(p, name) {
  if (await p.locator('body').getAttribute('data-fms-view') !== name) {
    await p.locator('[data-fms-page="' + name + '"]').filter({visible: true}).first().click();
  }
}

async function mode(p, value) {
  if (value === 'incidents') return page(p, 'incident-log');
  await page(p, 'residents');
  const button = p.locator('button[data-fms-log-mode="' + value + '"]');
  if (await button.getAttribute('aria-pressed') !== 'true' && !await button.evaluate(e => e.classList.contains('on'))) {
    await button.click();
  }
}

async function onPage(p, name) {
  if (name === 'needs-review') await mode(p, name);
  else if (name === 'timeframe') {
    const current = await p.locator('body').getAttribute('data-fms-view');
    if (!['dashboard', 'incident-log', 'residents'].includes(current) || current === 'residents' && await p.locator('body').getAttribute('data-fms-log-mode') === 'needs-review') await page(p, 'dashboard');
  } else await page(p, name);
  return p;
}

module.exports = {page, mode, onPage, review: p => mode(p, 'needs-review'), patterns: p => page(p, 'patterns')};
