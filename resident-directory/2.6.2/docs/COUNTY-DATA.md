# Previous-address county data

The bundled ZIP-to-county reference is the user-provided HUD USPS Q2 2026 workbook `ZIP-COUNTY_062026.xlsx`. It replaces the recovered Q1 2023 ZIP table. The workbook contains geographic reference data, not resident or workplace records.

## Source and checks

- Source period: Q2 2026, as identified by the supplied June 2026 filename and the user's description. The app does not claim this is HUD's newest available quarter.
- Workbook SHA-256: `1175d0496ea66ec6a571ce47adb63502ef8485b20e8f1ded635ea0ff351f5627`.
- HUD documentation: https://www.huduser.gov/portal/datasets/usps_crosswalk.html
- Workbook structure and source documentation checked: November 23, 2026.
- Coverage: 54,570 source rows, 39,484 ZIPs, 3,234 distinct source geographic identifiers, and 11,379 ZIPs with multiple source candidates. A ZIP has at most seven candidates.
- Connecticut's nine planning regions use the official names and GEOIDs in the Census ACS26 county-equivalent table, dated January 1, 2026: https://tigerweb.geo.census.gov/tigerwebmain/Files/acs26/tigerweb_acs26_county_ct.html

This is a verified conversion of the supplied workbook, not an independently authenticated download from a HUD account or a guarantee that every current address is covered. The importer checks the expected workbook hash, columns, identifiers, duplicate rows and ratio ranges before creating the bundled file. Release metadata records the complete generated dataset hash.

## Preserved source values

`vendor/zip-county.json` uses `formatVersion: 2`, with `rowFields` defining eight strings per source row: `zip`, `geoid`, `city`, `state`, `res_ratio`, `bus_ratio`, `oth_ratio`, and `tot_ratio`. Five-digit ZIPs and geographic identifiers retain leading zeros. All source decimal ratio strings are retained without rounding, dropping zero-share rows, or renormalizing values. The import script documents the reproducible conversion.

HUD defines residential, business, other and total-address allocation ratios separately. Residential-address ratios are used for the displayed share. They describe addresses within the ZIP, not the probability that a particular resident lives in a county, and not resident counts. Total-address ratios are preserved but are never silently substituted for residential ratios. HUD notes that rounded source ratios may not sum to exactly one.

Displayed percentages are rounded for readability. A positive share below 0.01% is displayed as `<0.01%`; a share between 99.99% and 100% is displayed as `>99.99%`. These labels do not change the stored source ratios or remove minority candidates.

There are 3,771 source rows with zero residential share and 3,549 ZIPs whose candidates all have zero residential share. These rows remain available as geographic candidates. A recognized, state-consistent single-county ZIP uses the basis `ZIP`, with its lack of residential addresses stated when applicable. It is assigned automatically, keeps its ZIP-derived basis and is not marked as a manual confirmation. No further confirmation is required.

## County names and unresolved identifiers

The county catalog retains its prior real county references and the nine Census planning-region entries. References absent from the current crosswalk remain labeled as legacy references. The underlying catalog and source ratios are unchanged; the 2.0 app holds confirmations only in the open tab.

Five source identifiers are not recognized county GEOIDs: `00048`, `00060`, `00064`, `00068`, and `00070` (nine rows). They are preserved with their original city, postal state and ratios, and shown as county unavailable. They are not invented counties, are not repaired by guessing and cannot be selected as county confirmations. No official explanation for their meaning was established in this review. Census geographic identifier conventions are documented at https://www.census.gov/programs-surveys/geography/guidance/geo-identifiers.html.

## Matching and confirmation

ZIP matching uses only the resident's previous address. A postal state and ZIP must appear at that field's end; ZIP+4 is reduced to five digits. There is no fallback to mailing, contact or facility addresses, a leading five-digit house number, or an unrelated numeric value. The parser keeps the complete wrapped previous address before this module inspects it.

The module preserves every source candidate, including minority, zero-share and cross-state candidates. A single recognized, state-consistent county produces a ZIP-derived county with basis `ZIP (Q2 2026)`. Multiple candidates remain an unresolved split ZIP until a valid manual confirmation or eligible Census result assigns a county. Missing/unmatched ZIPs, state conflicts and unrecognized geographic identifiers remain unresolved. The separate County review filter is removed in 2.0; the Split ZIPs list supplies the addresses to check. Candidate-match filtering is not a confirmed county list.

The earlier derived classification was updated on November 24, 2026. Version 2.0 changes its presentation and adds optional lookup without changing the supplied HUD rows, ratios or provenance. None of these rules independently proves a physical address's county.

A user may confirm a real catalog county after checking a suitable source. The app stores `{fips,address}` on `record.countyConfirmation`, where address is the exact tidied previous-address field. A changed address invalidates this confirmation. A selected county that conflicts with the parsed address state is rejected. A valid manual confirmation overrides ZIP suggestions, including when the ZIP is absent or unmatched. Confirmation describes the user's review; the app does not independently validate it.

## Optional Census result (private 2.0 development preview)

The county model itself makes no network requests. The separate lookup transport
runs only after Look up with Census and explicit Look up confirmation. Only the
previous address is sent to https://geocoding.geo.census.gov; resident names/IDs,
facility, contact data and PDFs are not sent. Census also receives ordinary
request information, including the IP address.

The service-current parameters are Public_AR_Current and Current_Current, with
the Counties geography layer. These aliases can change with the service; they
do not refresh the embedded HUD Q2 2026 table. Because the service does not
support browser CORS reads, the approved transport uses Census JSONP in a
short-lived address-only worker with a Census script-source exception, bounded
result handling and a deadline. Other script/connection origins stay blocked.

One eligible, state-consistent returned county must be among the original ZIP
candidates. Outside-candidate, multiple or absent matches assign nothing.
An unmatched ZIP with no eligible candidates cannot receive an automatic
Census assignment under this rule. Failure leaves the existing record unchanged.

An accepted result stores {fips,address} on record.censusMatch in tab memory
and uses the basis Census address match. A changed previous address invalidates
it. Manual countyConfirmation has priority. Assigned counties only includes
valid Census matches, unambiguous state-consistent single-county ZIPs and manual
county choices. Automatic assignments do not require the manual checkbox and
remain distinct from manual confirmation. ZIP suggestions + assigned also
includes unresolved candidates. Undo restores the prior address-bound metadata.

The Counties checklist counts distinct residents under the current state and
county-match mode; selecting several counties combines them with OR. The state
narrows the list of available counties. No records or choices are saved across
refresh.

Official API checked November 25, 2026:
https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html
Census request handling/privacy:
https://www.census.gov/about/policies/privacy/privacy-policy.html

See SECURITY-REVIEW.md and the exact release evidence for transport tests,
remaining checks and limits. The public live app remains its separately
released 1.8.1 behavior until an explicit promotion.
