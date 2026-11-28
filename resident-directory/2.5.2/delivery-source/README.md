# Resident Directory delivery source

Run the two matching audience commands in ../README.md. The app build defaults
to public. The delivery build checks build-info.json and refuses an audience
mismatch. Both audiences serve the offline app ZIP and redirect the five known
source ZIP URLs to the versioned GitHub folder. No source ZIP payload is built.

The portable template excludes Site identity and owner credentials. Preserve the
existing public or private hosting audience when deploying. Source is
AGPL-3.0-or-later; component notices and Lodestone trademarks remain unchanged.
