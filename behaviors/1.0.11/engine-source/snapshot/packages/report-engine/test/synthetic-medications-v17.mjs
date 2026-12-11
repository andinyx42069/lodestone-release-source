// Authored numbered Test medication examples. These are synthetic source rows.
export const medicationCases = [
  ['Monitor for side effects of antipsychotic medication: sedation, tremors, EPS every shift', 'Pharmacy', ''],
  ['Behavior monitoring for Seroquel use: document episodes of yelling every shift', 'Pharmacy', ''],
  ['AIMS assessment every 6 months related to Haldol use', 'Other', ''],
  ['QUEtiapine Fumarate Tablet 25 MG Give 1 tablet by mouth at bedtime', 'Pharmacy', 'antipsychotic'],
  ['Seroquel Tablet 50 MG (QUEtiapine Fumarate) Give 1 tablet by mouth at bedtime for psychosis', 'Pharmacy', 'antipsychotic'],
  ['Divalproex Sodium Tablet Delayed Release 125 MG Give 1 tablet by mouth two times a day related to BIPOLAR DISORDER', 'Pharmacy', 'mood stabilizer'],
  ['Divalproex Sodium Tablet Delayed Release 125 MG Give 1 tablet by mouth two times a day for seizure disorder', 'Pharmacy', ''],
  ['Lithium Carbonate Capsule 150 MG', 'Pharmacy', 'mood stabilizer'],
  ['hydrOXYzine HCl Tablet 25 MG Give 1 tablet as needed for itching', 'Pharmacy', ''],
  ['hydrOXYzine HCl Tablet 25 MG Give 1 tablet as needed for anxiety', 'Pharmacy', 'antianxiety'],
  ['Nuedexta Capsule 20-10 MG', 'Pharmacy', 'other psychotropic'],
];
export function medicationCsv(cases = medicationCases, category = true) {
  const quote = value => `"${String(value).replaceAll('"', '""')}"`;
  return [['Resident Name','Resident Number','Order Summary', ...(category ? ['Order Category'] : []),'Order Status','Revision Date'],
    ...cases.map(([summary, kind], index) => [`Test, Resident ${String(index + 1).padStart(2, '0')}`, `TEST-${String(index + 1).padStart(2, '0')}`, summary, ...(category ? [kind] : []), 'Active', '12/10/2026'])]
    .map(row => row.map(quote).join(',')).join('\n');
}
