# Alert Audit workbook source contract

Version 0.1.22 adds `recognizesAlertAuditWorkbook` and `parseAlertAuditWorkbook` for sheet-name to row-array input. File reading, persistence, application roles and clinical workflow stay outside the shared engine.

Recognition requires Report Details with Report Name Alert Audit Report. Data uses the fifteen PCC columns in source order. Facility name, number and code retain separate metadata; coverage comes from the explicit Filters date range. Only rows whose details name the Behavior Monitoring task are retained. Other rows supply no resident or action records.

Effective, created, actioned and cleared times remain source local wall-clock ISO timestamps with seconds. No UTC conversion or timezone inference is performed. Source usernames and descriptions remain exact; blank fields stay blank. Resident identifiers come from the final parenthesized token. Parsed PN Note Text collapses whitespace; other recognized Legend codes retain their names, and unknown action content stays raw without being promoted to a Progress Note.

Missing/conflicting required dates, missing headers or invalid kept rows reject the result atomically. Existing text classifiers, all older parsers, clinical/medication mappings, PDF reader and network/persistence boundaries remain unchanged. Public cases are wholly authored numbered Test records at Lodestone Commons.

The Behaviors adapter reads Excel cells locally and recovers bounded actual cell ranges when an export declares only a header-row dimension. That workbook-reader behavior is tested in the app, separately from this neutral array parser.
