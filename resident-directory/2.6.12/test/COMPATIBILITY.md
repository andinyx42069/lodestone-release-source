# Admission Record compatibility contract

Resident Directory accepts searchable PCC Admission Record PDFs. It does not promise support for every PCC report or future layout. Tests use authored fictional data and the supplied fictional sample; no independently obtained second-facility exports were available for this correction.

Resident IDs and rooms are text. Letters, numbers, punctuation, letter case and leading zeros survive parsing, app import and workbook export. IDs differing by case or leading zeros remain distinct within the same normalized facility. Unit and Floor labels bound adjacent source fields; the current record schema does not invent separate unit/floor values.

Every physical page must have a recognized resident identity or an explicitly supported continuation. Blank, scanned, unidentified, conflicting or unreadable pages make the entire selected import fail. Missing or unreadable contacts cannot be treated as an empty contact list. A recognized empty contacts table is accepted. Nonfatal name-review notes remain visible after a complete import.

The parser returns `records`, `warnings`, `recognizedPages`, `issues` and `complete`. Candidate records in an incomplete result are diagnostic only. Both PDF IO and app import call `assertComplete` before replacing any records. Failure leaves the previous list, Undo and selection unchanged, including when a later file in a batch fails.

`parser-compatibility.test.cjs` covers opaque identity values and header aliases, reordered fields, wrapped names and addresses, continuation boundaries, known empty contacts, conflicting details, and unknown/unreadable pages. `io-security.test.cjs` checks completeness refusal and worker cleanup. `session-security.test.cjs` checks atomic multi-file refusal, visible notes, distinct identities and literal workbook values. Browser release checks additionally exercise actual bundled PDF.js workers and XLSX downloads.

Before adding a layout, author an independent expected record set and negative cases for unknown pages/fields, then run registered tests and actual PDF.js import checks. Preserve source text where boundaries are clear; reject ambiguous data rather than guess.
