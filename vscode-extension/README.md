# Brand Intent Language Extension

VS Code extension providing syntax highlighting, autocomplete, and hover documentation for all file types in the **Brand Intent** language.

---

## What this extension does

Brand Intent is an open language to describe a brand: its voice, its behaviour, its look and the facts it stands on.

| File type | Extension | Defines |
|---|---|---|
| Identity | `.identity` | Brand essence, voice, pillars, audience segments |
| Brand | `.brand` | Token mode, color themes, typography, spacing, fonts |
| Format | `.format` | Canvas size, grid, safe zones, purposes |
| Purpose | `.purpose` | Content types, text slots, typography overrides |
| Composition | `.composition` | How elements are arranged on the canvas |
| Story | `.story` | Ordered pages with fixed, variable (`{weekday}`, `{date}`) and open texts |
| Time | `.time` | The brand's rhythm: founding, seasons, windows, day |
| Place | `.place` | A site the posts speak about: address, capacity, opening hours |
| Person | `.person` | Someone the posts name, quote or show, and what they agreed to |
| Group | `.group` | More than one person under one name: a band, an estate, a mill |
| Work | `.work` | A thing the brand puts out or puts on, with its own date: a bread, a record, a class, an event |

This extension adds:
- **Syntax coloring** -- keywords, values, slot names, rows, columns, hex colors
- **Autocomplete** -- context-sensitive suggestions as you type
- **Hover documentation** -- inline docs for every keyword in all file types
- **Diagnostics** -- every line that does not parse is underlined, with the message the parser gives, as you type. These are the problems of one file; whether the files of a brand fit together is `npx brand-intent check path/to/brand`

---

## How to install

This extension is not published to the VS Code Marketplace. Install it locally:

### Option A -- workspace extension
Place the extension folder at `.vscode/brand-intent-lang/` in your project root. VS Code picks it up automatically.

### Option B -- install globally
```bash
cp -r path/to/brand-intent-lang ~/.vscode/extensions/brand-intent-lang
```

From a clone of the repository, run `npm run build:ext` first: it writes `diagnose.js`, which the extension loads.

Then reload VS Code (`Cmd+Shift+P` / `Ctrl+Shift+P` -> "Reload Window").

---

## File type reference

### .identity files

Define the brand's core identity -- its essence, voice, pillars, and target audiences.

```
# Brand Identity

essence: Accessible adventure for everyone
promise: Making the outdoors welcoming and easy to navigate

voice
  register: warm, clear, confident
  persona: A knowledgeable local who speaks plainly
  rhythm: short-punchy
  always: Use active voice, be specific
  never: Use jargon, be condescending

pillars
  primary: Accessibility
  secondary: Adventure
  avoid: Exclusivity

audience Families
  label: Families with children
  profile: Parents planning day trips or vacations
  motivation: Safe, easy, memorable experiences
  language: Reassuring, practical, enthusiastic
```

### .brand files

Define the brand's visual tokens -- its metadata, token source, color themes, typography styles, fonts, spacing, and content constraints.

```
# Brand Definition

id: my-brand
name: My Brand
language: en
locale: en-US

tokens: inline

font Primary
  name: Inter
  fallback: system-ui
  source: fonts/Inter.woff2

typography heading
  font: $Primary
  weight: 700
  size: 24
  lineHeight: 1.1

theme Primary
  background: #0324B1
  text-primary: #FFFFFF
  text-secondary: #D0D8F0
  logo: #84D3DA
  cta: #E32D39

spacing:
  unit: cqmin
  xs: 1.5
  s: 2
  m: 3
  l: 5
  xl: 6.5
```

### .format files

Define a canvas format -- its dimensions, grid structure, and what content is allowed on it.

```
id: 1:1
label: 1:1
sublabel: Feed Square
category: instagram
post: feed

size: 1080 1080
grid: 2 6

danger: 0 135 0 135
comfort: 40

purposes: announcement, event, ad
```

### .purpose files

Define a content purpose -- what the asset is for and how its text slots behave.

```
id: announcement
name: Announcement
compositions: bottom-stack, center-stage, editorial
density: medium
defaultIcon: megaphone regular

scope
  audience: Families
  pillars: primary

slot primary
  label: Headline
  maxLength: 60
  typography: $heading
  color: $text-primary

slot secondary
  label: Subline
  maxLength: 120

slot detail
  label: Details
  maxLength: 60

slot cta
  label: Call to Action
  maxLength: 20

example
  topic: The summer festival in the park
  primary: Summer Festival 2026
  secondary: Join us for a day of music and food
  detail: June 15, 2026 | Central Park
  cta: Sign Up
```

Slot blocks hold the form (limits, typography, colour); `example` blocks hold whole pages, one topic each. Slot `samples:` is deprecated.

### .composition files

Define how elements are arranged on the canvas. A composition describes the spatial relationship between image, logo, icon, and text slots.

```
id: bottom-stack
name: Bottom Stack

image: full
logo: top col right m

mode: grid
primary    row 5 cols 1--4 left
secondary  row 4 cols 1--4 left
detail     row 6 cols 1--3 left
cta        row 6 cols 4--4 right
```

Flow-based compositions use `mode: flow`:

```
id: half-stack-bottom
name: Half Stack Bottom

image: full
mode: flow

flow: split bottom 1/2
  | primary left
  | spacer-s
  | secondary left
  | spacer-auto
  | detail left
```

## Editing the extension

### Diagnostics -- `diagnostics.js`

Runs the package's `diagnose` on each open Brand Intent file. `diagnose.js` is that function bundled from `parser/` (`npm run build:ext`, run by `vsce publish`); it is not committed.

### Syntax grammars -- `syntaxes/*.tmLanguage.json`

TextMate grammars. Each grammar is a JSON file with `patterns` and a `repository` of named rules. Each rule has a `match` regex and `captures` that assign scope names.

Scope names map to colors via the user's VS Code theme: `keyword.control` = keyword color, `constant.numeric` = number color, `entity.name.tag` = type/class color, `comment.line` = comment color.

### Autocomplete provider -- `extension.js`

Registers `CompletionItemProvider` and `HoverProvider` for each language. The completion provider fires on trigger characters (space, colon, dash) and inspects the current line prefix with regex to decide what to suggest.

### Language configuration -- `language-configuration.json`

Tells VS Code that `#` starts a line comment. Enables `Cmd+/` to toggle comments.

---

## License

MIT
