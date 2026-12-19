'use strict';

// Reveal the existing controls through the same disclosures a user opens.
async function followup(host) {
  for (const toggle of await host.locator('[data-followup-review-toggle]').all()) {
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  }
  for (const disclosure of await host.locator('details[data-followup-verified]').all()) {
    if (await disclosure.getAttribute('open') === null) await disclosure.locator(':scope>summary').click();
  }
}

module.exports = followup;
