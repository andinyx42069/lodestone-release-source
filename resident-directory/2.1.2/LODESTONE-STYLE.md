# Lodestone application style guide

Derived November 22, 2026 from the actual Falls Management System source. This is the design reference for Lodestone applications. Existing behavior, copy, security policy and data handling remain separate concerns.

## Provenance and precedence

- Logical Falls source: `src/Falls_Master.html`.
- Source actually measured for this guide: the canonical working copy at `../falls-management-system/src/Falls_Master.html`, relative to this documentation worktree.
- Exact source SHA-256: `efe7733d9581bc93ea273249c8f6ca70fa234d833ff09e116e4cd5039a7b97a9`.
- That is a file digest, not a Git commit or a claim about deployment. It differs from the older deployed-master pin `21b5d334868ad5a83a7981b3d9ec5c724665d6fcef242b39b4680aaac1a7a011`.
- Brief: `CODEX-admission-parser-restyle.md`. The guide was written before changing the parser styles.
- The source has successive style layers. Read the complete cascade, not the first `:root` or a historical mockup. The main layers are the opening base style, `#fms-styles`, `#fms-ux-reorganization`, `#fms-active-patterns-styles`, `#fms-start-styles`, `#fms-row-date` and `#fms-flat`.
- The user's hard rules below are normative even where Falls currently violates them. Otherwise, actual Falls values win over remembered mockup values. A source example marked **audit only** documents a discrepancy; it does not authorize copying it.
- The current parser task is style only. Preserve every existing word and all parsing, IO, saving, export, sample, Test, Resident 2538 and security behavior. The later instruction to use the existing private Site replaces the brief's local-HTML review delivery; it does not authorize public promotion.

## Typography

The application families are **IBM Plex Sans** for body and UI and **Cormorant Garamond** for headings and big numbers. Source declarations use `font-display:swap`, data-URL WOFF2 and no network font service.

| Role and source selector | Exact source type | Other relevant values |
|---|---|---|
| Body, opening `body` plus later `#fms-styles body` | `400 14.5px/1.5 "IBM Plex Sans", system-ui, sans-serif` | Computed line height `21.75px`; ink `#17201d` |
| Main `.lx-right>main` | IBM Plex Sans; `line-height:1.5` | Inherits `14.5px` body size |
| Main title `.fms-title-note h1` | `700 40px/1 'Cormorant Garamond', Georgia, serif` | `letter-spacing:.01em; margin:0; white-space:nowrap` |
| Header subtitle `.fms-title-note p` | `italic 17px 'Cormorant Garamond', Georgia, serif` | `margin:0`; line height `normal`, not a declared numeric value |
| Main section `.fms-section-head h2, .fms-page h2` | `600 30px/1.15 'Cormorant Garamond', Georgia, serif` | `margin:0` |
| Dashboard card headings, later scoped override at source line 1310 | `700 27px/1.15 'Cormorant Garamond', Georgia, serif` | `#1b3550`; this overrides the earlier 30px/600 card styles on the Dashboard |
| Open-record card headings, source line 1599 | `700 27px/1.15 'Cormorant Garamond', Georgia, serif` | `#1b3550; margin:0` |
| Generic page h3 `.fms-page h3` | `600 24px 'Cormorant Garamond', Georgia, serif` | Line height `normal` from the font shorthand |
| Pattern card `.pat-card-head h3` | `600 21px/1.12 'Cormorant Garamond', Georgia, serif` | Ink; `margin:0` |
| Large overview figures `.fms-number` | `500 60px/.9 'Cormorant Garamond', Georgia, serif` | Lining, tabular numerals; 46px below 600px |
| Ordinary stat `.tile .num` | Cormorant Garamond, `500 32px/1` | Ink; `.tile .tlabel` IBM Plex Sans 13px, margin-top 6px |
| Count `.flag-count .num` | `400 36px/1 'Cormorant Garamond', Georgia, serif` | `.lab` 13px, margin-top 6px |
| Primary action `.fms-add` | IBM Plex Sans, `600 13px` | Line height `normal`; source sets min-height 38px |
| Open action `.fms-open` | `600 13px 'IBM Plex Sans', sans-serif` | Line height `normal`; min-height 40px |
| Generic `button.btn` | Inherited family, 13px, weight 400 | `padding:8px 16px`; line height not explicitly numeric |
| Inputs `.shrow` / `.toolbar` | Inherited family, 13px, weight 400 | Line height `normal` |
| Form labels `.setgrid label, .settbl label` | IBM Plex Sans, 12.5px, weight 400 | Muted; margin-bottom 3px |
| Muted helper `.setnote` | IBM Plex Sans, 12px | Muted; margin-top 6px; new copy detail belongs in hover |
| Notice `.notice` | IBM Plex Sans, `400 13px`, normal style | Body line height inherited; strong text 600 |
| Body paragraphs `.fms-page>p` | 14px/1.6 | `#3e4844` |
| Footer `.fms-footer-line` | IBM Plex Sans, 12px, weight 400 | Inherits 1.5 line height, therefore 18px |
| Footer field label `.fms-foot-label` | 9px, weight 600 | `letter-spacing:.12em; text-transform:uppercase; margin-bottom:3px` |
| Eyebrow `.eyebrow` | 13px, weight 600 | `#5b6661; margin:26px 2px 4px` |
| Open-record eyebrow `.fall-eyebrow, .issue-eyebrow, .fall-facts dt` | 12px, weight 600 | Uppercase, `letter-spacing:.12em`, muted |
| Strong field labels, open-record override | `700 11px/1.45 'IBM Plex Sans', sans-serif` | Uppercase, `letter-spacing:.06em`, muted |
| Open-record values, later override | `400 14px/1.45 'IBM Plex Sans', sans-serif` | Ink |
| Hover `.fms-hover-text` | `400 13px/1.5 'IBM Plex Sans', sans-serif` | Ink, normal text transform and letter spacing |

There is no single universal small-text size in Falls. Keep the role-specific values above; do not replace them with a new rounded type scale. Source values below 14px are deliberate source evidence, not a new accessibility certification.

### Embedded faces and licenses

Copy the exact face bytes rather than downloading a newer font. The Falls base64 `@font-face` definitions live at source lines 14-16 and 875-880. Their complete SHA-256 values are below.

| Family | Style | Weight | WOFF2 bytes | SHA-256 |
|---|---|---:|---:|---|
| IBM Plex Sans | normal | 400 | 22588 | `3b646991d30055a93a4ecc499713d4347953a74a947ecab435ab72070cbdab0e` |
| IBM Plex Sans | normal | 500 | 24184 | `0717336fb31fcdcde4b8deb3675bb4a0f7f6d484864afcd6751ac29975962203` |
| IBM Plex Sans | normal | 600 | 24252 | `8960851d691c054ed38e259bdcf1a6190d157b4203ed5bb32c632a863fb8ec2f` |
| Cormorant Garamond | normal | 400 | 22876 | `8048ac209bec741e1c29cd0cfac5aac1c0c2ba8c3ddbd4a58fa9bd92ef5c63c2` |
| Cormorant Garamond | italic | 400 | 23660 | `e48e58027030df56869b795ca6f19b7012158275f7ad7cde1900b4a0b68d02e2` |
| Cormorant Garamond | normal | 500 | 23312 | `8197bf53615ddc8c423f444c7f0eec63b7fa0ba093fcfbec60dfdd28429b0fc8` |
| Cormorant Garamond | normal | 600 | 23396 | `ae062b6d5ae308e7edf61b28b07b9984bbb6e961b1f34d9b2c2f4389c33f21ea` |
| Cormorant Garamond | normal | 700 | 22340 | `21a0fc1c5c22708cf4aa0c147fd32982e25bf9e21efec0ca31a4495ba41753eb` |

- `vendor/IBM-PLEX-SANS-OFL.txt`: SIL Open Font License, 4456 bytes, SHA-256 `7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da`.
- `vendor/CORMORANT-GARAMOND-OFL.txt`: SIL Open Font License, 4387 bytes, SHA-256 `60700d351cac4650c51f3f9db318d2a420f8b45052dba2715eb5fec41f0f6956`.
- Preserve the license text in `vendor/`, the built license panel and the corresponding source archive. Keep the existing CSP and its permitted `font-src data:` unchanged.
- Use `@font-face{font-family:'IBM Plex Sans';font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,...)}` and the equivalent definition for each copied face.
- Falls has additional embedded families for legacy art, header labels and print: Spectral, Tinos, IM Fell English, IBM Plex Mono and others. They are not the requested two-family body/heading system. Its header brand happens to be `700 12px Tinos,serif`; the parser restyle must not silently add a third font solely for that label. Use the requested body/heading families and report that exception.
- Falls really does use Georgia and system-ui as secondary fallbacks. The brief's earlier instruction removes them as **primary** families and asks for Falls fallbacks. Its later literal `no Georgia` grep language conflicts with that. A correctly loaded embedded family must be primary; the presence of a source-matching fallback is not proof it is the primary face.

## Semantic colors and current tokens

Names are source token names where a token exists. Descriptive names for literals in the inventory are documentation, not invented CSS variables.

| Meaning or role | Current value | Source note |
|---|---|---|
| Dashboard/settings page | `#f3f2ee` | Scoped background on body, right shell, main and footer, source 1233-1237; base body remains white on other views |
| Card | `#fff`, border `#d9dedc` | Current Dashboard/settings/open-record cards |
| Facts / `--ink` | `#17201d` | Text, facts, default focus and strong borders |
| Primary muted / `--mut1` | `#3e4844` | Supporting body text |
| Secondary muted / `--mut2` | `#5b6661` | Labels and metadata |
| Completed / `--mut3` | `#7b847f` | Done, verified, unavailable and quiet state |
| Slate / current `--ever` | `#45616d` | Primary action, ordinary control accent |
| Rule / current `--ever-dk` | `#3f6170` | Strong separators, secondary control ink |
| Heading | `#1b3550` | Later 700/27px Dashboard and open-record card headings |
| Wine / current `--terra` | `#b8355a` | Only a condition requiring action now; never decorate neutral facts with wine |
| Selected lime / `--accent` | `#e6ee9c` | Current selected controls; selection is its semantic role, not a generic notice fill |
| Older evergreen literals | `#2f7d6b`, `#245f52`, `#2f5b3c` | On-track semantics appear in older tokens/art; `--ever` and `--ever-dk` are overridden to slate/rule in the current cascade |
| General line / current `--line` | `#d6e3e6` | Fine separators outside the newer card border |
| Input/control border | `#c9cfcb` | Base inputs and ghost buttons |
| Blue-grey rule | `#86a9b6` | Tables, disclosures, text-field rules, hover borders |

Preserve the user's meanings: wine means needs action now; evergreen means on track; black means facts; lime means selected; grey means done. In the current Falls cascade, some source token **names** no longer describe their literal hue. Do not infer a clinical state from a color or introduce a new tinted status background. If a parser state does not clearly match a meaning, list it for the user rather than inventing a mapping.

The early `:root` values `--ever:#2f7d6b`, `--ever-dk:#245f52`, `--ever-bg:#e7f1ee`, `--terra:#a8503a`, `--terra-bg:#f7e9e3`, `--line:#dde7ea` are historical defaults. The later `#fms-styles :root` wins: `--ever:#45616d; --ever-dk:#3f6170; --ever-bg:#eef4f4; --terra:#b8355a; --terra-bg:#fff0f3; --line:#d6e3e6`. Tinted background tokens remain in Falls but are audit-only for a new app under the hard rules.

## Layout and spacing

Use **1333 × 745 CSS browser pixels** as the primary laptop check, with the user's Windows/Edge 150% display scenario recorded separately from viewport size. A viewport check does not certify physical Windows scaling.

| Element | Exact source layout |
|---|---|
| Box sizing | Global `*{box-sizing:border-box}` |
| Desktop shell | `.lx-right{margin-left:130px;min-width:0}`; left navigation strip 130px wide |
| Main | `.lx-right>main{max-width:960px;padding:16px 22px 64px;min-height:calc(100vh - 180px);margin:0 auto}` |
| Main at 1333px | Right shell width 1203px; main border-box 960px; horizontal main margins 121.5px within right shell; inner content width 916px |
| Header | Height 180px; full right-shell width; 1px ink bottom rule; overflow hidden |
| Title block | `left:max(22px,calc(50% - 458px));top:26px;width:520px;padding:16px 22px 18px;gap:6px` |
| Primary toolbar | Flex, center alignment, gap 28px, `padding:24px 0 0`, wraps |
| Standard current card | `padding:22px 26px 24px; margin:0 0 18px!important; border:1px solid #d9dedc; background:#fff; border-radius:0; box-shadow:none` |
| Card header | Flex, baseline alignment, wrap; open-record header `gap:6px 16px; margin:0 0 14px; padding:0; border:0; background:none` |
| Dashboard card header | `margin:0 0 10px; padding-bottom:0; border-bottom:0` |
| Generic card | Early `.card` is unboxed, `padding:0;margin:44px 0 0;border:0`; newer scoped card rules win on actual Dashboard/settings cards |
| Body gaps | Forms typically 10-14px; card content margins 10-18px; block separators 18-28px |
| Footer | `.fms-footer{margin:26px 0 0;padding:0 0 20px}`; startup margin-top 38px; incident-log margin-top 64px |
| Footer grid | `grid-template-columns:1fr 1fr 1fr 1.4fr`; ink top border, general-line bottom border; cells `padding:12px 14px`, first left padding 0, last right padding 0 |

Breakpoints are source-specific, not a new generic grid: 1200px reduces toolbar gaps; 950px switches major two-column layouts and main header widths; 900px wraps forms; 700px turns the footer into two columns; 600px removes the desktop left margin and uses 16px main side padding; 390px stacks the footer. Keep the parser's established tablet/phone breakpoints working rather than copying a 130px Falls art rail into its markup.

## Components and exact source values

### Header and footer

Falls uses a typographic brand and app name, not the parser's decorative star mark. Its current header has a title note, app name and existing navigation/actions. Source artwork is not a license to introduce decorative icons into another app. Preserve parser wording and place its Help & privacy action in the existing header control area; match the type, ink, rules and spacing without moving behavior.

Source header background is `linear-gradient(180deg,#d6e3e6 0%,#d3dfd9 55%,#c3d1bd 100%)`; its lime title note has `box-shadow:0 14px 30px -18px #17201d73`. Those fills are **audit-only**, because the user's hard rules prohibit pastel/tinted background fills in the parser. A white/page-background header with the measured type and rules is the compliant interpretation, not a copied gradient.

Footer labels use 9px/600 uppercase with `.12em` tracking; values use 12px/18px body type. Controls remain normal words. Source saved-file controls use dotted underlining, but disclosure controls must follow the hard-rule chevron requirement below.

### Buttons

```css
/* Primary source action */
.fms-add {font-size:13px;font-weight:600;background:#45616d;border:0;color:#fff;padding:10px 16px;min-height:38px}
.fms-add:hover {background:#3a5560}
/* Secondary/open action */
.fms-open {font:600 13px 'IBM Plex Sans',sans-serif;background:#fff;color:var(--ink);border:1px solid #b8c6c9;padding:10px 18px;min-height:40px;cursor:pointer}
/* Generic control */
button.btn {font-family:inherit;font-size:13px;padding:8px 16px;border:1px solid var(--ever);background:var(--ever);color:#fff}
button.btn:hover {background:var(--ever-dk)}
button.btn.ghost {background:none;color:var(--ink);border-color:#c9cfcb}
button.btn.ghost:hover {color:var(--ink);border-color:var(--ink)}
/* Text action */
.text-link {border:0;background:none;color:var(--ever-dk);font:inherit;font-size:12px;text-decoration:underline;cursor:pointer;padding:6px 8px}
.text-link:disabled {opacity:.4;cursor:default}
```

All parser control radii are 0. Do not copy the source secondary hover fill `#eaf0f1`; keep neutral background and ink/border feedback under the hard rules. Prefer a 38-40px action height where the corresponding Falls header controls use it; open-record compact actions have separate, smaller source values and are not the general header standard.

### Inputs, selects and disclosure chevrons

```css
.shrow input[type=text],.shrow select,.toolbar input[type=text] {font-family:inherit;font-size:13px;color:var(--ink);border:1px solid #c9cfcb;padding:7px 10px;background:#fff}
.setgrid input,.settbl input,.setsec textarea {width:100%;box-sizing:border-box;font-family:inherit;font-size:13px;color:var(--ink);border:1px solid #c9cfcb;padding:6px 9px;background:#fff}
.setsec textarea {min-height:70px;resize:vertical}
.setgrid label,.settbl label {display:block;font-size:12.5px;color:var(--mut2);margin-bottom:3px}
.bt-add input,.bt-add select,.bt-add textarea {font:inherit;font-size:13.5px;color:var(--ink);border:0;border-bottom:1px solid #86a9b6;background:none;padding:7px 0;max-width:100%}
```

Falls contains several disclosure treatments, not one universal arrow:

- Hidden legacy topbar select wrapper `.bpill:after`: `content:"\25BE";right:12px;top:50%;transform:translateY(-52%);pointer-events:none;font-size:12px`. Its original pale ink/pill styling is not the new-app standard.
- Functional record disclosure `.fall-fold>summary:before`: `content:"\203A";font-size:20px;line-height:1;color:var(--ever-dk);width:14px;transition:transform .15s`; `[open]` rotates it 90deg. The later open-record rule places that 14px chevron at the right of a 3-column summary.
- Pattern disclosure uses `›` when closed and `⌄` when open, at `20px/1 sans-serif`.
- Some current Falls details still use underlined text, `+`/`-` or a separate `.disc-chev`; these are recorded audit discrepancies, not permission to use underlined disclosure links in the parser.

For Columns, Import notes and select arrows, use the source chevron shape, 14px slot and 20px/1 glyph treatment with ink/rule color, neutral background, and 0 radius. Suppress the native details marker when a chevron is supplied. Do not add an arrow icon to ordinary action buttons.

### Tabs

```css
.fms-tabs {display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.fms-tabs a.lx-nav {font:600 25px/1.1 'Cormorant Garamond',Georgia,serif;text-decoration:none;color:#17201d;padding:0 6px;min-height:28px;border:0;background:none;letter-spacing:0;text-transform:none;text-align:left}
/* Dashboard/log later override: min-height:40px; display:inline-flex; align-items:center */
.seg {display:flex}
.seg button {font-family:inherit;font-size:12.5px;padding:7px 13px;background:#fff;color:var(--mut1);border:1px solid #c9cfcb}
.seg button+button {margin-left:-1px}
```

Selected lime is a source semantic token. Falls currently uses a rounded lime tab swash and solid lime selected segmented buttons. Do not copy the rounded swash or tinted panel fill. Keep selected status readable through lime ink/border and weight within the user's square, neutral-surface rules.

### Tables and lists

```css
.bt-table {width:100%;border-collapse:collapse;font-size:14px}
.bt-table th {text-align:left;font-size:12.5px;font-weight:600;color:var(--mut1);padding:8px 12px 8px 0;border-bottom:1px solid #86a9b6}
.bt-table td {padding:10px 12px 10px 0;border-bottom:1px solid var(--line);vertical-align:top}
.settbl table {border-collapse:collapse;min-width:900px;font-size:13px}
.settbl th {text-align:left;font-size:12.5px;color:var(--mut2);font-weight:600;padding:6px;border-bottom:1px solid var(--line);white-space:nowrap}
.settbl td {padding:5px 6px;border-bottom:1px solid #f0eee7;vertical-align:middle}
.pat-table {width:100%;border-collapse:collapse;min-width:560px;text-align:left;font-size:12.5px;color:#17201d}
.pat-table td {border-top:1px solid #e0e9eb;padding:8px 9px;vertical-align:top}
```

The source pattern-table header is `11px/600;letter-spacing:.02em;padding:7px 9px;color:#405953;background:#f3f7f6`. Preserve the type/rules where that role applies, but use white/page background under the hard rule. Current source row hovers `#f3f7f5`, `#f5f8f4`, `#edf2f2` are audit-only tinted fills. Demo-app hover feedback uses neutral surfaces plus source ink/rule changes. Keep overflow inside the table container, not on the page.

### Stat tiles and status text

Current `.tiles` uses four columns, gap `0 28px`, changing to two at 900px. `.tile` is transparent, borderless, padding `14px 4px 14px 16px`; numbers are 32px/1 Cormorant 500 and labels 13px body with 6px top gap. No pill or circular status ornament is needed. Follow the semantic ink rules above: facts black, needs-action-now wine, completed grey, on-track evergreen, selected lime.

### Notices and hover detail

```css
.notice {display:flex;gap:12px;align-items:flex-start;padding:9px 0;margin-bottom:0;border:0;border-bottom:1px solid #c9d3d1;background:none;font-family:'IBM Plex Sans',sans-serif;font-style:normal;font-weight:400;font-size:13px;color:var(--mut1)}
.notice b {display:inline;margin-right:8px;font-weight:600;color:var(--ink)}
.fms-hover-help {position:relative;cursor:help;text-decoration:underline dotted;text-underline-offset:5px}
.fms-hover-text {display:none;position:absolute;top:100%;left:0;z-index:30;box-sizing:border-box;width:min(320px,calc(100vw - 140px));padding:10px 12px;background:#fff;border:1px solid #86a9b6;color:#17201d;font:400 13px/1.5 'IBM Plex Sans',sans-serif;text-decoration:none;box-shadow:0 5px 18px #17201d20}
.fms-hover-help:hover .fms-hover-text,.fms-hover-help:focus .fms-hover-text,.fms-hover-help:focus-within .fms-hover-text {display:block}
```

The hover detail must also be reachable by keyboard. Preserve existing notice words in the parser task; do not move text into a new hover if that would change markup/behavior without authorization. No pastel notice variant or colored left rail is permitted.

### Dialogs, backdrop, shadow and focus

Falls has more than one modal style. Do not invent a single blur value:

```css
.fms-category-dialog {box-sizing:border-box;width:min(600px,calc(100vw - 40px));max-height:calc(100vh - 48px);overflow:auto;padding:24px;border:1px solid #86a9b6;color:#17201d;background:#fff}
.fms-category-dialog::backdrop {background:#17201d80}
.fms-category-dialog h2 {margin:0 0 12px;font:600 30px/1.15 'Cormorant Garamond',Georgia,serif}
#fms-initial-save {width:min(480px,calc(100% - 36px));max-height:calc(100vh - 48px);overflow:auto;box-sizing:border-box;border:1px solid var(--ever-dk);padding:26px;background:#fff;color:var(--ink);font:14px/1.55 'IBM Plex Sans',sans-serif}
#fms-initial-save::backdrop {background:rgba(23,32,29,.4)}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible {outline:3px solid var(--ink);outline-offset:4px}
.fms-open:focus-visible,.fms-add:focus-visible {outline:2px solid var(--ink);outline-offset:3px}
.fms-tabs a:focus-visible {outline:1px solid var(--ink);outline-offset:4px}
```

Dialogs and cards have no universal shadow in Falls. Source shadows are context-specific: file controls `0 8px 25px #0002`, hover `0 5px 18px #17201d20`, report-info popover `0 4px 12px #17201d20`, import side panel `-10px 0 30px rgba(23,32,29,.14)`. Current source has **no `backdrop-filter` or CSS `blur(...)` declaration**. Use the chosen matching dialog's backdrop and no blur, not the brief's remembered soft/lilac treatment. The source focus color is ink, not `#9579b5`.

## Hard rules, verbatim from the user's brief

- **No rounded corners anywhere.** `border-radius: 0` on cards, buttons, inputs, selects, notices, dialogs, the table container, the column grid, review buttons and the brand mark.
- **No pills.** The "Processed in your browser" badge (`.local-badge`) gets restyled the way Falls shows status text.
- **No pastel or tinted background fills.** That covers `.purpose-card` (sage and lavender), `.sample-banner`, `.notice` and its error/warning/success variants, `.import-notes`, `.review-notes`, `.review-button.has-notes`, `.contact-tools`, the sage table header and the row hover. Use white or the page background, with the jewel tones as ink and borders, the way Falls does.
- **No colored left-edge bars or rails** on rows or blocks.
- **No decorative icons.** The ✦ brand mark gets replaced by whatever the Falls header uses.
- **Drop-downs use the Falls chevron**, not underlined text links. That's the Columns `<details>`, Import notes, and the `select` arrow.
- Focus outline, shadows, the dialog backdrop and the blur all match Falls (currently a lilac `#9579b5` outline and soft shadows).

The last parenthetical is contradicted by the measured source and by the brief's final forbidden-palette grep. Follow actual Falls ink focus and measured per-dialog backdrop/shadow, with no blur; do not copy that parenthetical as a CSS value.

## Copy rules and the present style-only boundary

Use as few words as possible on the page. No explanatory sublines or helper text; detail goes in a hover. No em dashes. These are the user's rules for new or explicitly revised copy. They do **not** authorize rewriting or deleting the parser's current words in this style-only task.

Falls does have equivalent eyebrow roles (`.eyebrow`, `.fall-eyebrow`, `.issue-eyebrow`, `.fs-chap`), so matching their type/spacing is possible without changing words. Keep the parser's labels intact: "From one nurse to another", "A simpler starting point", "Example extracted information", "Working with your reports", and "Email addresses from the current list". The source startup chapter label `.fs-chap` is `600 11.5px 'IBM Plex Sans',sans-serif`, tracking `.3em`, gap 14px and a 40px by 1px after-rule. The decorative after-rule is not required for a new app under the no-decoration rule.

## Falls discrepancies to retain in the audit, not fix here

| User rule | Where the measured Falls source differs |
|---|---|
| No rounded corners / pills | Legacy `.bpill select`, `.viewseg`, `.modechip` use 999px; `.modechip .dot`, `#filestatus .gdot`, `.imp-mark`, `.lx-badge` use 50%; `.lx-arch` is an arch; current `.fms-tabs a.on:before` uses `3px 8px 4px 9px`; `.mb-key i:before` uses 2px and `.mb-bar` uses `0 3px 3px 0`. Some legacy nodes are hidden by the current shell, but the rounded tab highlight remains in an active selector. |
| No tinted background fills | Current header gradient/title note, `#fms-start .fs-note`, selected segments/tabs, `.fms-note`, `.imp-status`, `.imp-table th`, `.pat-table th`, `.fall-narrative`, row/task/button hovers use colored fills. Later open-record panel headings clear their older fill; do not mistake the earlier filled declaration for the final card style. |
| No left-edge bars/rails | `.staffed .sfchip.ag` has an inset 3px status rail; `.fall-kind` and `.fall-facts>div` have divider borders; several source table/count column dividers are layout rules rather than new status rails. The parser must not introduce a colored status rail. |
| No decorative icons | The source includes its artwork/rail, `.lx-badge` and decorative source elements. Their presence does not authorize a new star/ornament. Use typographic brand text. |
| Chevron, not underlined details | `.pat-card-tools summary`, `.activity-history summary`, source saving help and startup details retain underline/plus/minus treatments. Use the functional chevron equivalent for parser disclosures. |
| Source ink focus | The brief's lilac focus claim is absent from the source. Focus can be 1px, 2px or 3px by component; do not claim one source-wide 2px lilac rule. |
| Concise copy/no helper sublines | Source `.cardhead .sub`, `.period-dates`, `.fms-data-note`, `.fs-say`, `.setnote`, `.pat-intro` and source guidance retain helper text. Preserve the parser's current wording and list future copy changes rather than silently removing it. |

No Falls application code is changed by this guide.

## Complete CSS hex inventory

The following appendix inventories every distinct literal hex color in the measured source's `<style>` blocks, with embedded `url(...)` payloads excluded. Three/eight-digit aliases remain literal as written. It is an inventory of **101 source literals**, not 101 approved tokens. Functional `rgb()`/`rgba()` colors are additionally described with the components that use them. Art, print and legacy-only values must not become default parser palette colors.

| Hex literal | Source role / meaning | First CSS selector containing it |
|---|---|---|
| `#000` | Literal black heading ink in compact record panels | `.mini-drop .mini-disc .fall-panel-head h2` |
| `#0002` | Black alpha shadow for file-controls popover | `#fms-file-controls` |
| `#111` | Security-print text ink | `body.print-security #security-print` |
| `#16352f` | Historical --hd2 topbar gradient endpoint | `:root` |
| `#17201d` | Current --ink: facts, strong rules and focus | `:root` |
| `#17201d20` | Ink-alpha hover/popover shadow | `.fms-hover-text` |
| `#17201d73` | Ink-alpha title/note shadow; decorative source treatment | `.fms-title-note` |
| `#17201d80` | Category-dialog backdrop | `.fms-category-dialog::backdrop` |
| `#1b1d14` | Legacy illustrated navigation ink | `.lx-navwrap` |
| `#1b1f1c` | Legacy illustrated Home ink/rules | `.lx-home` |
| `#1b3550` | Current Dashboard/open-record card-heading ink | `.fms-sample-card h2` |
| `#1d2420` | Legacy illustrated action text | `.lx-act` |
| `#1d443b` | Historical --hd1 topbar gradient start | `:root` |
| `#1e2c2c` | Legacy chapter/navigation rule | `.lx-navhead` |
| `#203e36` | Pressed/selected task-control text | `.taskline.bt-neuro-question .task-result button.btn[aria-pressed="true"], .open-fall-page .fall-followup .task-result .btn[data-act="review_open_change"][aria-expanded="true"]` |
| `#243833` | Pattern-checklist text | `.pat-checks ul` |
| `#245f52` | Historical --ever-dk; retained literal pattern links | `:root` |
| `#2f5b3c` | Legacy on-track/good ink | `.lx-good` |
| `#2f7d6b` | Historical --ever, overridden in current root | `:root` |
| `#3a5560` | Current primary-action hover | `.fms-add:hover` |
| `#3d443f` | Legacy fine-print ink | `.lx-fine` |
| `#3e4844` | Current --mut1 supporting text | `:root` |
| `#3f6170` | Current --ever-dk / strong rule and slate ink | `.notice.ever` |
| `#405953` | Pattern-table heading ink | `.pat-table th` |
| `#455c56` | Pattern-card secondary text | `.pat-card-head p` |
| `#45616d` | Current --ever / primary control slate | `.wf-chk input` |
| `#4f5c58` | Monitoring hint/body text | `.fms-monitoring-form p,.fms-monitor-hint` |
| `#4f5e59` | Pattern-table secondary-cell ink | `.pat-table td:nth-child(2)` |
| `#555` | Security-print metadata ink | `#security-print .security-print-meta` |
| `#566560` | Pattern-introduction muted ink | `.pat-intro` |
| `#586761` | Pattern-check paragraph ink | `.pat-checks p` |
| `#59645f` | Pattern-pager text | `.pat-pager` |
| `#5b3a24` | Legacy repeat/illustrated brown ink | `.lx-rep` |
| `#5b6661` | Current --mut2 labels and metadata | `:root` |
| `#5c6610` | Source --amber olive warning/filter ink | `:root` |
| `#718d84` | Open-record return-button border | `body[data-open-fall="true"] .fall-breadcrumb .fall-return-button` |
| `#765b1a` | Coverage-note warning ink | `.bd-coverage-note` |
| `#7b847f` | Current --mut3 done/quiet metadata | `:root` |
| `#86612f` | Earlier log-fix-note ink, later overridden to --mut2 | `.log-fix-note` |
| `#86a9b6` | Common blue-grey control/table/disclosure rule | `.colstrip` |
| `#8fb3a2` | Embedded-art navigation-strip ground, not app surface token | `.lx-strip` |
| `#999` | Security-print quiet metadata | `#security-print .security-print-meta` |
| `#9b7545` | Source PCC advisory-flag ink | `.fall-panel-head .pcc-small-flag` |
| `#9eb4b7` | Monitoring-input border | `.fms-monitor-controls input` |
| `#a5b19d` | Software-license-section separator | `#fms-license-notices` |
| `#a6aeac` | Disabled pattern-pager ink | `.pat-pager button:disabled` |
| `#a8503a` | Historical --terra, overridden by wine | `:root` |
| `#a9c3ba` | Legacy topbar wordmark line | `.wordmark .wm1` |
| `#b6c7ca` | Incident-tab control border | `.incident-tabs .incident-tablist button` |
| `#b8355a` | Current --terra / wine for needs-action-now | `.flag-since.hot` |
| `#b8c6c9` | Current secondary/open-action border | `.fms-open` |
| `#b9c2bf` | Previous-comparison bar and neutral input border | `.bdrow .bdbar.bdbar-prev` |
| `#b9cccf` | Monitoring-form border | `.fms-monitoring-form` |
| `#c3d1bd` | Header-art gradient endpoint; tinted source audit item | `.fms-header` |
| `#c3d3d5` | Pattern-pager border | `.pat-pager button` |
| `#c9cfcb` | Base control/ghost-button border | `button.btn.ghost` |
| `#c9d3d1` | Flat notice bottom rule | `.notice` |
| `#c9d6da` | Expanded-flag/record separator | `.flag-open` |
| `#ccc` | Print-only card border | `.card` |
| `#cdc9bf` | QAPI printable writing line | `#qapi .qbox .ln` |
| `#cfdc5e` | Source --amber-2 and startup-step divider | `:root` |
| `#cfe0da` | Legacy topbar select chevron/segmented foreground | `.bpill:after` |
| `#d3dfd9` | Header-art gradient midpoint; tinted source audit item | `.fms-header` |
| `#d6e3e6` | Current --line / fine separator | `:root` |
| `#d9dedc` | Current card border | `#fms-settings>.fms-setting-section,#fms-facility-settings>.card` |
| `#dce6e8` | Pattern-table container border | `.pat-table-scroll` |
| `#dde3df` | Fictional-sample card border | `.fms-sample-card` |
| `#dde7ea` | Historical --line and retained literal row separators | `:root` |
| `#dfe994` | Note hover fill; tinted source audit item | `.fms-note:hover` |
| `#dfeae5` | Legacy enterprise label foreground | `.entlabel` |
| `#e0e9eb` | Table-cell separator | `.wf-list>tbody>tr>td` |
| `#e3e9ea` | Current open-record field-row separator | `.open-fall-page .fall-report .report-text-row,.open-fall-page .fall-report .major-injury-control` |
| `#e4e8e7` | Disabled pager border | `.pat-pager button:disabled` |
| `#e6eae8` | Dashboard mini-chart top separator | `.fms-dash-card .minibars` |
| `#e6ee9c` | Current --accent / selected lime; source also uses note fills | `.seg button.on` |
| `#e7f1ee` | Historical --ever-bg, overridden | `:root` |
| `#e9f4f1` | Legacy illustrated-navigation fill; audit only | `.lx-navwrap` |
| `#eaf0f1` | Secondary-action hover fill; audit only | `.fms-open:hover` |
| `#edf1ef` | Compact task-row fill; audit only | `.mini-drop .taskline` |
| `#edf2f2` | Open-record task-button hover fill; audit only | `.open-fall-page .fall-followup .task-result .btn:hover` |
| `#edf4ef` | Incident-log mode hover fill; audit only | `.fms-log-modes button:hover` |
| `#eef2f3` | Record identity-row fill; audit only | `.idrow` |
| `#eef3f0` | Legacy dark-topbar foreground | `.topbar` |
| `#eef3f4` | Flag/resident row fill; audit only | `.flag-person,.flag-fall` |
| `#eef4f4` | Current --ever-bg; tinted source audit item | `:root` |
| `#f0eee7` | Fine settings/import table separator | `details.imp td` |
| `#f3f0e6` | Legacy illustrated-Home paper ground | `body.fd-open` |
| `#f3f2ee` | Current Dashboard/settings page paper | `body[data-fms-view="dashboard"],body[data-fms-view="dashboard"] .lx-right,body[data-fms-view="dashboard"] .lx-right>main` |
| `#f3f7f5` | Incident-row hover fill; audit only | `.lrow:hover` |
| `#f3f7f6` | Pattern-table header fill; audit only | `.pat-table th` |
| `#f4f1e4` | Legacy illustrated-action fill; audit only | `.lx-act` |
| `#f5f8f4` | Task-row hover fill; audit only | `.fms-task:hover` |
| `#f5f8f6` | Older row-hover fill; source audit item | `.lrow:hover` |
| `#f6f8e4` | Source --amber-bg; tinted source audit item | `:root` |
| `#f6faf8` | Legacy chapter/navigation fill; audit only | `.lx-navhead` |
| `#f7e9e3` | Historical --terra-bg, overridden | `:root` |
| `#f7f9f8` | Expanded drop-row fill; audit only | `tr.drop-open > td` |
| `#fbfaf7` | Enterprise-row hover fill; audit only | `.erow:hover` |
| `#fff` | White card/control/dialog surface | `.viewseg button.on` |
| `#fff0f3` | Current --terra-bg; tinted source audit item | `:root` |
| `#ffffff` | White alias used by source --bg/--card and art borders | `:root` |

### Additional generated-SVG/chart literals

The source's generated SVG and JavaScript chart palettes add these 10 colors outside the CSS style blocks. Together with the 101 CSS literals above, this accounts for 111 distinct color literals in the readable application source. HTML numeric character entities are not color literals; embedded raster/font payloads are not a UI color-token inventory.

| Hex literal | Source name / meaning | Context |
|---|---|---|
| `#4b3f8f` | Additional categorical line-series ink | `LINE_COLORS`; an analytics series, not a default lilac UI accent |
| `#6f7a74` | Chart count-label ink | Generated SVG count text above bars |
| `#6f8f9a` | Additional categorical split-series color | `SPLIT_COLORS` |
| `#9a6c27` | Additional categorical line-series ink | `LINE_COLORS` |
| `#9aa39f` | Chart axis-label ink | Generated SVG horizontal-grid tick labels |
| `#9fb6bd` | Additional categorical split-series color | `SPLIT_COLORS` |
| `#c3d3d8` | Additional categorical split-series color | `SPLIT_COLORS` |
| `#e2768f` | Illustrated sparkline final-point fill | Generated SVG last point; source decorative/semantic audit item, not a generic status token |
| `#e3e8e6` | No-category split-series fill | `SPLIT_NONE`; chart data encoding, not a new empty-panel fill |
| `#eeece4` | Chart gridline rule | Generated SVG horizontal grid lines |

The other generated-chart literals already occur in the CSS inventory. Do not use a categorical chart color to imply action, completion or clinical meaning. The contact parser has no need to import these series colors.

## Example checklist

- Preserve parsing, IO, saving, export, security, CSP, tests, sample data and current wording.
- Keep data-embedded fonts and their two OFL files; no network font requests.
- Inspect the final active cascade, including hover/focus and responsive states.
- Confirm every corner radius is zero, no pills/tinted surfaces/status rails/decorative icons remain, and the forbidden old parser palette is absent from CSS.
- Check 1333 × 745, tablet and phone layouts. Use only the approved fictional Lodestone Commons sample.
- Compare start, roster, contacts, review and help screens with equivalent Falls roles. Record differences, including unavoidable source/brief conflicts.
- Run the requested checks and build a self-contained release internally. Use the existing private Site for the user's review under the later delivery instruction. Do not merge or publish a public/customer release unless the user asks.
