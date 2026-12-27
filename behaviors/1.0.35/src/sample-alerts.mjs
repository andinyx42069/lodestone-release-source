// Authored Test source facts. Import behavior and report matching use the normal adapter.
import {normalizeAlertsSheets} from './imports.mjs';
import {SAMPLE_ALERT_SHEETS} from './sample-alert-data.mjs';
export function applySampleAlerts(store){
 const batch=normalizeAlertsSheets(SAMPLE_ALERT_SHEETS,store.facility);
 if(batch.alerts.some(alert=>!Object.hasOwn(store.residents,alert.residentKey)))throw new Error('The authored alert sample resident is missing.');
 store.alerts=batch.alerts;
 store.coverage.alerts=batch.coverage.alerts;
 // This authored sample retains its saved Social work role; imports use the model defaults.
 Object.defineProperty(store.settings.alertRoles,'Hitting Others: social work review',{value:'social-work',enumerable:true,writable:true,configurable:true});
 return store;
}
