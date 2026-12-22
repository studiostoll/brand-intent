# Brand Intent / The language

This document defines the formal grammar for all Brand Intent file types: the five layers, stories, and the five fact files a story orchestrates: time, place, person, group and work. It describes the language as of the newest release of the `brand-intent` package; where something arrived later than the rest, it names the version. What each release added is in the [changelog](CHANGELOG.md).

---

## General Syntax

All Brand Intent files share these rules:

- **Line-based.** Each non-blank, non-comment line is a statement.
- **Indentation-based nesting.** Child properties use 2-space indentation. Sub-blocks use 4-space indentation.
- **`#` comments.** Whole-line comments are ignored by the parser. Inline comments (after a value) are allowed.
- **No quotes required** for simple string values. Quotes are only needed when a value contains `#` (which would otherwise start a comment).
- **`$reference` syntax** for cross-referencing named values within the same file (e.g., `$primary` referencing a color named `primary` in `brand-colors`).
- **Presence as boolean.** Some flags (e.g., `italic`, `uppercase`) are set by presence alone (no `: true` needed).
- **Named blocks** use the form `keyword NAME` (e.g., `theme Shop`, `audience regulars`), not `keyword: { NAME: { ... } }`.

### Value Types

| Type | Examples | Notes |
|------|----------|-------|
| `string` | `Libre Franklin`, `informal` | Unquoted unless contains `#` |
| `int` | `800`, `1080` | Integer |
| `float` | `1.15`, `0.02` | Decimal number |
| `hex` | `#2C1810`, `#FAF6F0` | CSS hex color (3, 6, or 8 digits) |
| `enum` | `left`, `informal`, `local` | One of a fixed set of values |
| `list` | `a, b, c` | Comma-separated or space-separated |
| `insets` | `40`, `40 80`, `40 80 50 60` | 1, 2, or 4 values (CSS shorthand) |
| `ref` | `$primary`, `$white` | Reference to a named value in the same file |
| `x` | `2x`, `0.75x` | A count of x, the unit of the brand's [`print`](#print-block) block |
| `flag` | `italic`, `uppercase` | Bare word = true; absence = false |

---

## Layer 1: Identity (`.identity`)

**Cardinality:** One per brand.
**File extension:** `.identity`
**Filename convention:** `brandname.identity` (e.g., `krume.identity`)

The identity file encodes brand strategy in machine-readable form. It contains no visual properties of any kind.

### Top-Level Keys

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `essence:` | string | Yes | One-sentence brand essence (2-5 words ideal) |
| `promise:` | string | Yes | Brand promise: the commitment to the audience |
| `tagline:` | string | No | Public-facing brand claim (also known as "Claim" in DACH) |
| `positioning:` | string | No | Competitive positioning: what makes this brand the only one of its kind |
| `purpose:` | string | No | Brand purpose: why the brand exists, the inner motivation (distinct from `promise:`, `mission:`, `vision:`) |
| `mission:` | string | No | Organizational mission: what the brand does, for whom |
| `vision:` | string | No | Aspirational future state: what the world looks like if the brand succeeds |
| `archetype:` | string | No | Brand archetype shorthand (e.g., `craftsman`, `sage`, `explorer`) |
| `narrative NAME` | block | No | Named brand narrative (repeatable; exactly one should carry `primary` flag) |
| `voice` | block | Yes | Voice and tone definition |
| `values` | block | No | Core brand values with behavior statements (repeatable) |
| `pillars` | block | Yes | Content pillar definitions |
| `audience NAME` | block | Yes (1+) | Audience segment (repeatable) |
| `anti-audience NAME` | block | No | Explicitly not-our-audience (repeatable) |
| `imagery` | block | No | Rules for photos and film |
| `image-theme NAME` | block | No | Named image theme, optionally tied to a narrative (repeatable) |
| `goal NAME` | block | No | Communication goal, e.g. one share of a content mix (repeatable) |
| `review` | block | No | Questions to check before publishing |

### `voice` Block

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `register:` | string | Yes | Formality level (e.g., `informal, Du`) |
| `persona:` | string | Yes | Voice character description |
| `rhythm:` | string | No | Sentence structure guidance |
| `always:` | list | Yes | Concrete rules the brand always follows |
| `never:` | list | Yes | Concrete rules the brand never breaks |
| `instead:` | list | No | Phrases to replace, each as `PHRASE -> REPLACEMENT` |

`always:` and `never:` use YAML-style list syntax:
```
always:
  - Sauerteig, not "artisan bread"
  - konkrete Mehlsorten (Tipo 1, Roggen 1150) over "beste Zutaten"
```

**Design principle:** Every item in `always` and `never` should be a concrete, testable rule, not a description or aspiration. An AI agent should be able to evaluate any piece of content against these rules with a yes/no answer.

`instead:` pairs a phrase the brand avoids with the wording it uses. A pair teaches the rewrite, not just the ban. Quotes around either side are optional and stripped.

```
instead:
  - "the finest ingredients" -> Tipo 1 from the mill in Dachau
  - "baked with love" -> eighteen hours of fermentation
```

### `narrative NAME` Block

Named brand narratives. Each narrative has a lowercase identifier, an optional `primary` flag (exactly one narrative should be marked primary), and free-form multi-line text.

`NAME` is a free-form title — natural language is encouraged (e.g., `In a Special Light`, `Origin Story`, `Flour Water Time`).

| Element | Type | Required | Description |
|---------|------|----------|-------------|
| `NAME` | string | Yes | Narrative title (free-form, after `narrative` keyword) |
| `primary` | flag | No | Marks this as the brand's dominant narrative (exactly one) |
| *(text lines)* | string | Yes | Free-form narrative content (indented, multi-line) |

The `primary` narrative is the brand's default story — the one AI agents use when no specific narrative is requested. Supporting narratives serve specific contexts (editorial, campaigns, internal culture).

```yaml
narrative Flour Water Time
  primary
  Founded in 2019, when the baker quit her agency job
  to do what she had done every morning since she was
  sixteen: bake bread.

narrative Eighteen Hours
  The bread takes eighteen hours. No step is cut short,
  no flour is swapped.
```

### `values` Block

Repeatable named entries. Each value has a name and a behavior statement that makes it actionable, not just a keyword.

```yaml
values
  Craft
    We name the process, not the result.
    Fermentation in hours, the flour by name.

  Honesty
    No bread without an ingredient list. No promises
    the dough can't keep.
```

Each value is a named block (the value name on its own line, unindented within `values`), followed by 2-space indented behavior description lines.

A value can carry examples: `say:` for a line that carries the value, `not:` for one that misses it. Both are repeatable and go after the behavior lines.

```yaml
values
  Craft
    We name the process, not the result.
    say: The rye has been proofing since last night.
    not: Handmade with love.
```

### `pillars` Block

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `primary:` | list | Yes | Primary content topics |
| `secondary:` | list | No | Secondary content topics |
| `avoid:` | list | Yes | Topics the brand does not inhabit |

### `audience NAME` Block

`NAME` is a lowercase identifier (e.g., `regulars`, `newcomers`).

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `label:` | string | Yes | Human-readable audience name |
| `profile:` | string | No | Demographic and behavioral description |
| `motivation:` | string | Yes | What this audience wants from the brand |
| `language:` | string | Yes | Tone and register guidance for this audience |

### `anti-audience NAME` Block

Defines who the brand is explicitly *not* for. This gives an AI agent a concrete "never sound like you're addressing this person" signal.

`NAME` is a lowercase identifier (e.g., `influencers`, `bargain-hunters`).

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `label:` | string | Yes | Human-readable name |
| `description:` | string | Yes | Who they are and why the brand is not for them |

### `imagery` Block

What photos and film always show and never show. The image counterpart of `voice`: the same yes/no principle applies, so an AI agent can review a photo or write an image brief against it.

```yaml
imagery
  always:
    - real steps of the work in the bakehouse, nothing staged
    - flour, dough and tools with signs of use
  never:
    - posed smiles into the camera
    - AI-generated or AI-altered images
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `always:` | list | No | What every photo and film shows |
| `never:` | list | No | What the imagery never shows |

How photos are framed and treated belongs to the `.brand` file ([`framing`](#framing-name-block), [`photo-look`](#photo-look-block)).

### `image-theme NAME` Block

A named subject for photos and film. `NAME` is free-form. An optional `narrative:` line ties the theme to a narrative by its exact name; the rest is free-form text. Image themes do not have to cover every narrative, and a theme can stand without one.

```yaml
image-theme Dough in the Morning
  narrative: Eighteen Hours
  Hands in dough, flour on the bench,
  the first light through the bakehouse window.
```

### `goal NAME` Block

What a piece of content is for, as opposed to what it is (its [purpose](#layer-4-purpose-purpose)). The same purpose can serve different goals: a quote can show the craft or introduce a neighbour. `NAME` is a lowercase identifier. Goals are listed in declaration order.

```yaml
goal craft
  label:      Show the craft
  share:      60%
  question:   How is the bread made?
  narratives: Eighteen Hours
  always:
    - show one concrete step of the work

goal neighbours
  label:      Neighbourhood
  share:      40%
  question:   Who comes here, and why?
  narratives: Flour Water Time
  always:
    - a person with their name and their reason to come
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `label:` | string | Yes | Human-readable goal name |
| `share:` | percentage | No | Target share of produced content. Shares add up to 100% at most. Where the share applies (channel, period) goes in a comment |
| `question:` | string | No | The question content for this goal answers |
| `narratives:` | list | No | Narrative names this goal draws on (comma-separated, exact names) |
| `always:` | list | No | Rules content for this goal follows |
| `never:` | list | No | Rules content for this goal never breaks |

A purpose names its default goal with `goal:`; implementations let the person change it per page. Framings name the goals they serve in the `.brand` file.

### `review` Block

Questions to check before publishing, as a short editorial check. Each one should be answerable with yes or no.

```yaml
review
  copy:
    - Is the occasion clear to a customer at a glance?
    - Does the text name the bread, the flour or the fermentation time?
  image:
    - Does the picture show a real step of the work?
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `copy:` | list | No | Questions for texts |
| `image:` | list | No | Questions for photos and film |

### Exclusion Rule

An `.identity` file must NOT contain: hex values, font names, type sizes, spacing values, composition rules, canvas dimensions, or platform specifications.

### Example

```yaml
# krume.identity

essence:  Bread is craft, not lifestyle. Flour, water, time.
promise:  Walk in and you smell at once that someone has been
          standing here since four in the morning.

voice
  register:  informal, first names
  persona:   The baker behind the counter: direct, dry, proud of the craft
  rhythm:    short sentences, concrete facts, no explaining

  always:
    - sourdough, not "artisan bread"
    - named flours (Tipo 1, rye 1150) over "the finest ingredients"
    - fermentation in hours, not "slow-fermented"
    - the Kiez by name (Neukölln, Weserstraße) over "our location"

  never:
    - lifestyle language (curated, hand-picked, moment of indulgence)
    - "artisan" or "artisanal": we say craft
    - food-blog words where a baker's word exists (crumb structure, flavour profile)

narrative Flour Water Time
  primary
  Founded in 2019, when the baker quit her agency job
  to do what she had done every morning since she was
  sixteen: bake bread.

narrative Eighteen Hours
  The bread takes eighteen hours. No step is cut short,
  no flour is swapped.

pillars
  primary:   sourdough, craft, ingredients, Kiez
  secondary: seasonal, sustainability, baking know-how
  avoid:     lifestyle gastronomy, wellness eating, influencer culture

audience regulars
  label:       Regulars from the Kiez
  profile:     25-65, daily or weekly, know the breads
  motivation:  their bread, their shop, a reliable rhythm
  language:    brief, direct, no explaining: they know

audience newcomers
  label:       The curious and passers-by
  profile:     tourists, new neighbours, market visitors
  motivation:  find good bread, understand what is different
  language:    inviting, concrete, explains without lecturing
```

---

## Layer 2: Brand (`.brand`)

**Cardinality:** One per brand.
**File extension:** `.brand`
**Filename convention:** `brandname.brand` (e.g., `krume.brand`)

The brand file encodes derived expression intent: visual language and operationalized voice parameters. Every decision should be traceable to a statement in `.identity`.

### Top-Level Keys

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Brand identifier |
| `name:` | string | Yes | Display name |
| `language:` | string | Yes | ISO 639-1 language code (e.g., `de`) |
| `locale:` | string | Yes | BCP 47 locale (e.g., `de-DE`) |
| `unbroken:` | word list | No | Names and words no line ever breaks, with or without a hyphen: `unbroken: Moonwalker, Zen Energy` (each word of an entry on its own, case ignored). A product name is no word for hyphenation |
| `brand-colors` | block | Yes | Color primitive definitions (flat or grouped) |
| `state-colors` | block | No | Per-brand fixed state colors (problem/warning/success/info/inactive) |
| `color-bounds` | block | No | Luminance + saturation bounds for guided derivation |
| `color-mode:` | enum | No | `static` \| `dynamic` \| `guided` \| `brand` — color resolution mode |
| `color-strategy:` | enum | No | `monochrome` \| `duotone` \| `tricolor` \| `spectrum` — default palette strategy for guided shuffle |
| `color-adherence:` | enum + block | No | `strict` \| `on-brand` \| `flexible` — guided derivation tightness, with optional tolerance overrides |
| `color-rules` | block | No | Contrast minimums and tone combinations to avoid |
| `color-families` | block | No | Ordered color sets with roles, borrowing rules and curated pairs |
| `theme NAME` | block | Yes (1+) | Semantic theme (repeatable) |
| `combine:` | theme names, comma list | No | Themes whose grounds and text colors may be put together (repeatable, see [Combining themes](#combining-themes)) |
| `background NAME` | block | No | The layer under the page: a gradient or a pattern, and the themes it lies under (repeatable) |
| `number-mark:` | block | No | The look of a [number in a circle](#number-marks), `((1))` in a slot's text |
| `finish NAME` | block | No | The surface over the whole page: grain or a texture image, and the themes it lies on (repeatable, one per page) |
| `font NAME` | block | Yes (1+) | Font definition (repeatable) |
| `typography NAME` | block | Yes (1+) | Named typography style (repeatable) |
| `spacing:` | block | No | Spacing token scale |
| `print` | block | No | The brand's measures for print: the unit x, margin, gutter, logo height, distances |
| `divider NAME` | block | No | Named divider style (repeatable) |
| `label:` | block | No | Label badge style (padding + radius) |
| `cta:` | block | No | CTA pill style (padding + radius) |
| `icons` | block | No | Brand icon set (font glyphs, SVGs, adopted Phosphor icons) |
| `counter` | block | No | List counter component |
| `camera` | block | No | Camera defaults: facing and viewfinder grid |
| `photo-look` | block | No | Photo treatment for user photos: saturation, contrast, warmth, fade, mono, duotone; scrim under light text |
| `location` | block | No | The area the brand is in: name and coordinates, for sky and weather story variables. Sites such as shops are [`.place`](#place-place) files; the brand's seasons, windows, week and day are its [`.time`](#time-time) file |
| `framing NAME` | block | No | Photo framing module: horizon position for camera guides (repeatable) |
| `logo NAME` | block | No | Brand-declared logo asset (repeatable) |
| `photo NAME` | block | No | Brand-declared photo asset (repeatable) |
| `video NAME` | block | No | Brand-declared video asset (repeatable) |
| `illustration NAME` | block | No | Brand-declared illustration asset (repeatable) |

### `brand-colors` Block

Named color primitives. Each entry is `name: hex`. Optional 4-space indented print specs below each color.

**Brand colors must be solid hex values.** Alpha/opacity is not allowed in this block — alpha expresses *usage*, not a primitive, and belongs in theme slots. Writing `#FFFFFF 50%` or `rgba(...)` as a brand color is a hard parser error.

```yaml
brand-colors
  primary:   #2C1810
    pantone: 286 C
    cmyk: 97/80/0/31
  accent1:   #C8A47E
  white:     #FAF6F0
```

#### Grouped Syntax (v0.8.0+)

As of v0.8.0, `brand-colors` also accepts a **grouped** shape that expresses color relationships, roles, meanings, and distributions. The parser auto-detects the shape from the first non-blank indented line: a bare group keyword (`primary`, `secondary`, `accent`, `neutral`) triggers grouped mode; otherwise the block stays flat. The two shapes are mutually exclusive within a single block.

The grouped shape unlocks **guided color mode** (`color-mode: guided`), which requires at minimum: the `primary` group with ≥1 color, and the `neutral` group with both `role: light` and `role: dark` entries.

```
brand-colors

  primary
    meaning: identity, recognition, authority
    distribution: 60%

    #2C1810  Espresso
      meaning: the core mark, anchoring
    #5C3A28  Walnut
      role: warmth
      meaning: softer companion, supporting weight

  secondary
    meaning: warmth, craft, natural quality
    distribution: 30%

    #C8A47E  Wheat

  accent
    meaning: distinction, sparingly used surprise
    distribution: 10%

    #D4A574  Honey

  neutral
    meaning: structure, readability, quiet presence

    #FAF6F0  Flour
      role: light
      meaning: base canvas
    $primary.default
      role: dark
      meaning: text, headings, structural weight
```

**Comments:** an indented line that starts with `#` and a space (`  # Red: rose, red, wine`) is a comment in either form, also when it holds a colon. A `#` directly followed by a digit or letter is a hex.

**Group rules:**

- Groups are declared in this order: `primary`, `secondary`, `accent`, `neutral`. Declaration order is load-bearing for references — a group can only reference colors in earlier groups.
- `meaning:` is authored prose — engine ignores it.
- `distribution:` is a selection-probability weight (0–100), valid only on identity groups (`primary`, `secondary`, `accent`). Declaring `distribution:` on `neutral` is a hard error.

**Entry rules:**

- Each entry header is either `#HEX  Display Name` (two spaces between hex and name) or a `$group.role` reference line.
- Sub-properties (4-space indent): `role:`, `meaning:`, and the existing print specs `pantone:`, `hks:`, `cmyk:`.
- In identity groups, `role:` is authored freely (`depth`, `warmth`, `signal`, …). The single reserved role is `default` — it marks the group representative. If no entry has `role: default`, the first-declared entry is the default implicitly.
- In the `neutral` group, `role:` is a fixed vocabulary: `light | subtle | mid | muted | dark`. Endpoints `light` and `dark` are required. Other values raise a parser error.

**Layer 2 references:**

- The header line `$group.role` replaces `#HEX  Name`. The target color contributes its hex + display name; the reference entry authors its own `role:` and `meaning:` locally.
- References may only point to groups declared earlier. Forward and self-references are hard errors.
- Neutrals may reference identity groups; identity groups may not reference neutrals.

**Flat projection:** grouped-syntax brands continue to expose `brandColors` (flat map) so legacy consumers work unchanged. The key is the entry's display name lowercased with whitespace replaced by hyphens.

### `state-colors` Block

Per-brand fixed colors for interface states. All values are solid hex. Optional — if omitted, consumers use sensible defaults.

```
state-colors
  problem:   #C62828
  warning:   #E65100
  success:   #2E7D32
  info:      #1565C0
  inactive:  #757575
```

State colors are perceptual anchors (red = problem, green = success). Always strict — never shifted in hue by guided derivation regardless of adherence level.

### `color-bounds` Block

Constraints for all guided derivation — brand color scales, state color variants, neutral interpolation. All fields are optional; sensible defaults apply when omitted.

```
color-bounds
  light: 0.95
  dark: 0.04
  saturation-floor: 15
```

- `light` — maximum luminance for derived tints (0–1).
- `dark` — minimum luminance for derived shades (0–1).
- `saturation-floor` — minimum saturation (0–100) for derived colors, preventing washed-out grays in warm brands.

### `color-mode:`, `color-strategy:`, `color-adherence:`

Top-level keys that configure the color resolution engine.

```
color-mode: guided
color-strategy: duotone

color-adherence: on-brand
  hue-tolerance: 4
  sat-tolerance: 8
```

- `color-mode:` — `static` (themes only, today's default), `dynamic` (random moods + photo derivation, today's behavior), `guided` (algorithmic within brand constraints), or `brand` (new pages start from a declared theme; with `color-families`, a curated pair of the active family; shuffle stays among those themes).
- `color-strategy:` — the default palette strategy for Path A (guided shuffle). Values: `monochrome`, `duotone`, `tricolor`, `spectrum`. Optional; derived from distribution when absent.
- `color-adherence:` — how tightly guided derivation follows brand groups. Values: `strict`, `on-brand`, `flexible`. Accepts an indented override block with `hue-tolerance:` (degrees) and `sat-tolerance:` (percentage points) to dial the level without switching it.

`color-mode: guided` requires either grouped `brand-colors` syntax with the minimum structure above, or a `color-families` block with at least two families. Otherwise it raises a parse error. When families exist, guided generation draws from them and the grouped groups/distribution are not used for generation.

`color-mode: brand` requires at least one theme (an authored `theme` block or a valid family pair) or a `levels` block. Otherwise it raises a parse error. If the brand also meets the guided minimum structure, guided generation stays available as an explicit choice; `brand` only sets the default.

### `color-rules` Block

Brand-wide contrast and tone rules. All fields optional; when the block is absent, nothing is checked (existing brands are unaffected).

```
color-rules
  text:   4.5            # min contrast for text on ground
  figure: 3              # min contrast between ground and figure (logo, signet, large shapes)
  avoid:  light+light, mid+mid
  tones:  1.8, 4.5       # tone thresholds, contrast vs white
```

- `text:` / `figure:` — WCAG contrast ratios (1–21). Defaults `4.5` / `3`.
- `tones:` — every color gets a tone class from its contrast against white: below the first value `light`, at or above the second `dark`, otherwise `mid`. Default `1.8, 4.5`.
- `avoid:` — comma-separated tone combinations (`light | mid | dark` joined by `+`, unordered) a ground/figure pair must not form.

Where rules apply:

- **Every theme**: `text-primary` vs `background` and `logo` vs `background` are checked. Violations are **warnings**, not errors.
- **Family pairs** (below): a pair failing a rule is rejected with a warning.
- **Guided generation**: rules are a hard filter on generated pairs.

### `tones` Block

Declared tone ladders: each listed color on the same steps, from dark to light. Brands with a tone system of their own (e.g. one step per CIELAB L*) write it here instead of letting tools compute shades. The block is declared, never generated: the brand's colour system is the source.

```
tones   # imported, don't edit by hand
  steps: 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 98
  $logo-blue: #0B1A30 #1C3558 #2B4C7E #4A6896 #6984AE #88A0C4 #A7BBD8 #C5D3E8 #E2EAF4 #F0F4FA #F9FBFD
  $green:     #14231A #22382A #334D3C #40604B #5E7D68 #7A9884 #96B3A0 #B2CEBC #CFE8D8 #E2F2E8 #F1FAF4
```

- `steps:` — ascending whole numbers, required. Every line has one hex per step, in that order.
- One line per color: `$name:` names a color in `brand-colors` or a named family color. The color's own hex must appear on its line (its anchor step); a line without it is a hard error.
- Not every color needs a line (white usually has none).
- Reference a tone as `$name.step`, e.g. `$logo-blue.10`, wherever a `$ref` is accepted: theme slots (with alpha: `$logo-blue.10 70%`), family roles and pairs, `shared:`, `photo-fallback:`, `photo-look duotone`.
- Inline comments in this block need a space after `#` (`# note`), since hex values start with `#`.

**Import:** `npx tsx scripts/import-tones.ts <export.json> <file.brand>` writes the block from a Figma colour export (ladders per mode, the anchor step aliased to a primitive). It matches ladders to `brand-colors` entries by the anchor hex, so names stay in the `.brand` file, and replaces the block in place.

### `color-families` Block

Ordered sets of colors that belong together — seasons, times of day, sections, editions. Each family may borrow colors from its neighbours, within a configurable reach.

```
color-families
  order:    cycle            # cycle | sequence
  borrow:   both             # previous | next | both | none
  distance: 1                # how many steps borrowing reaches
  shared:   $logo-blue, $white
  photo-fallback: $logo-blue, $white, $blue-mid, $blue-dark

  family Winter
    season:   winter         # optional: the .time season this family is for
    core:     #2F6FD6  Sky
    accent:   #4E6458  Sage
    accent:   #C4D0D8
    contrast: #2C3520  Olive
    strong:   #2C3520 / $pale-blue   # optional: the pair `palette: strong` asks for
    pairs
      #2F6FD6 / #F4F7B0
      #2C3520 / $pale-blue

  family Spring
    season:   spring
    …
```

**Block keys** (before the first `family`):

| Key | Default | Values |
|-----|---------|--------|
| `order:` | `cycle` | `cycle` (last family neighbours the first) \| `sequence` (no wrap-around) |
| `borrow:` | `both` | `previous` \| `next` \| `both` \| `none` |
| `distance:` | `1` | whole number ≥ 1 — steps borrowing may reach |
| `shared:` | — | comma-separated `$refs` to `brand-colors`, allowed in every family |
| `photo-fallback:` | — | comma-separated `$refs` to `brand-colors`, in order of preference: text and figure colors for a photo that no color of the pair reads on. Used only over photos, never in pairs or guided generation, so shades that would be off-brand as grounds (e.g. a very dark blue) can serve here |

**Families:**

- `family NAME` — declaration order is the family order. Names are unique.
- Roles are a fixed vocabulary: `core` (exactly one), `accent` (zero or more), `contrast` (at most one — the text carrier).
- Values are `#HEX`, optionally followed by a display name, or a `$ref` (`$ref.step`) to a color declared elsewhere. Unnamed colors get `{family}-{role}`, accents numbered (`winter-accent-2`). Use `$ref` when families share a color: declare it once in `brand-colors`, reference it in each family.
- `season: NAME` (optional) — the [`.time`](#time-time) season this family is for. A family is in season when its season is; apps pick it then (`familyIndexForDate`), e.g. as the default family or for a seasonal app icon. Each season is named by at most one family. `checkBrand` reports a season the `.time` doesn't declare.
- Families without `season:` next to seasonal ones are **hand-picked contexts** (e.g. a plain context with only the logo color): never in season, off the borrow cycle (they don't borrow and aren't borrowed from). Apps offer them by hand, per page or purpose.
- `strong: ground / figure` (optional, v0.70) — the family's strong pair, `#HEX` or `$ref` values. It must be one of the family's valid `pairs`; otherwise it is ignored with a warning. A purpose asks for it with [`palette: strong`](#palette-field). The strong pair is set in its two colors: its pair theme's text is the figure (v0.70.1), not a derived text color; where that misses `color-rules.text`, the parser warns.
- `signal: VALUE / VALUE` and `level NAME` overrides: see `levels` below.
- All inline family colors join the flat `brandColors` projection (name lowercased, spaces → hyphens), so themes can reference them. A name colliding with an existing brand color is a hard error. `$ref` colors are already there and don't join again.

**Reach:** a family may use its own colors, the `shared` colors, and colors of families up to `distance` steps away in the `borrow` direction(s). A tone (`$name.step`) counts as its color: a tone of a family color is that family's own, a tone of a `shared` color is shared, a neighbour's tone follows the same reach. A reach that covers every family (e.g. a cycle of four with `both` and `distance: 2`) raises a warning — the borrow rule has no effect then.

**Pairs:** optional `pairs` sub-block, one `ground / figure` per line (`#HEX` or `$ref`). Each pair is checked against reach and `color-rules`:

- Valid pairs become pair themes named `{Family}-{n}`, where `n` is the pair's declared position (stable when the reach config changes).
- Invalid pairs are skipped with a warning naming the reason (e.g. `#F9FF9D from Spring is out of reach`). Warnings, not errors, so changing `borrow:` to test a variant never breaks the brand.
- Text color: the family's `contrast` color if it reaches `color-rules.text` on the ground, else the `shared` colors in order, else the neutral `dark` / `light` entries. If none passes, the highest-contrast candidate is used with a warning.

### `levels` Block

Levels say *how much colour* a page carries, independent of *which family*. Every level fills the same 13 slots; a page is family × level. The block declares defaults per level; families override where they differ.

```
levels
  level Neutral
    ground:              $white
    on-ground/headline:  $logo-blue
    …
  level Strong
    ground:              required      # every family sets its own
    on-ground/headline:  a2.95
    on-ground/text:      $white
    on-contrast:         strong.ground # another cell
    …

color-families
  family Dusk
    season: autumn
    core:   $ink
    accent: $moss
    accent: $mist
    signal: a1.40 / $white             # signal / on-signal, same in every level
    level Strong
      ground: a2.20
```

**Slots** (fixed): `ground` · `on-ground/headline`, `on-ground/text`, `on-ground/accent`, `on-ground/line`, `on-ground/divider` · `contrast` · `on-contrast` · `inset` · `on-inset/text`, `on-inset/accent` · `signal` · `on-signal`. Unknown slots are errors. The vocabulary is medium-neutral: apps map their own parts (buttons, stickers, panels) onto slots.

**Levels:** `level NAME`, declared from weakest to strongest (e.g. `Neutral`, `Light`, `Medium`, `Strong`). Names are unique; `p`, `a1`, `a2` are reserved.

**Values:**

| Form | Example | Meaning |
|------|---------|---------|
| `p`, `a1`, `a2` | `a1` | the family's core, first accent, second accent (a missing accent falls back to the core) |
| `p.step`, `a1.step`, `a2.step` | `a2.95` | that tone of the family color (`tones` block) |
| `$ref`, `$ref.step` | `$white`, `$logo-blue.10` | a brand color or its tone |
| `#HEX` | `#FFFFFF` | a literal color |
| `level.slot` | `strong.ground` | another cell of the same family (level name in any case) |
| `required` | | defaults only: every family must set this slot |

No alpha. Cell references resolve within the family; cycles are errors.

**Resolution:** for each family × level × slot, the family's `level` override wins, then the family's `signal:` (for `signal` / `on-signal`), then the level default. A slot without a value, or `required` without an override, is a hard error. Overrides for an undeclared level are errors. `signal:` and family `level` blocks need a `levels` block.

**Rules:** with a `color-rules` block, every cell is checked and violations are **warnings** naming the cell (`Dusk / Light / on-ground/accent on ground 2.1:1 < 3`): `on-ground/headline`, `on-ground/text`, `on-contrast`, `on-inset/text`, `on-signal` against `text:`; `on-ground/accent`, `on-ground/line`, `on-inset/accent` against `figure:`. Dividers are decorative and unchecked.

**Output:** `levels.names` (declaration order) and `levels.cells[family][level][slot]` (6-digit hex). `color-mode: brand` is satisfied by levels; curated `pairs` become optional.

### `theme NAME` Block

Maps semantic slot names to colors. Values are `$references` to `brand-colors` names, raw hex, or either of those with an optional alpha suffix.

**Value grammar:**

| Form | Example | Renders as |
|------|---------|-----------|
| `$ref` | `$white` | resolved hex of the brand color |
| `$ref.step` | `$blue.95` | that step of the color's `tones` ladder |
| `#HEX` | `#FFFFFF` | pass-through hex |
| `$ref NN%` | `$white 75%` | `rgba(...)` with alpha |
| `#HEX NN%` | `#FFFFFF 30%` | `rgba(...)` with alpha |

**Alpha rules:**

- Separator between base and alpha is exactly one space. `$white/75%`, `$white@75%`, `$white75%` are parser errors.
- Alpha is `0`–`100`, integer or decimal (`12.5%` is valid).
- `100%` emits solid hex, not `rgba()`, to keep output clean.
- Raw `rgba(...)` literals are tolerated for backwards compatibility but discouraged — they bypass the `$ref` chain.

**Pair themes:** instead of writing every slot, a theme may declare a ground/figure pair. Missing slots are derived; explicitly written slots override the derived value.

```
theme Green
  ground: $green
  figure: $white
  text:   $white          # optional
```

| Slot | Derived value |
|------|---------------|
| `background` | ground |
| `text-primary`, `headline` | text |
| `text-secondary` / `text-tertiary` / `text-subtle` / `text-muted` | text at 85% / 70% / 55% / 40% |
| `logo`, `cta`, `divider`, `icon`, `illustration`, `sticker-bg`, `label-bg`, `counter-bg` | figure |
| `sticker-fg`, `label-fg`, `counter-fg` | ground |

- `ground:` and `figure:` come together — one without the other is a hard error. Values must be solid (`$ref` or `#HEX`, no alpha).
- Without `text:`, text resolves to the neutral `dark` or `light` entry (whichever reaches `color-rules.text`, default 4.5), else black or white.

**Valid theme slots:**

| Slot | Description |
|------|-------------|
| `background` | Canvas background |
| `text-primary` | Primary text color |
| `headline` | Headline color. Default: `text-primary` |
| `text-secondary` | Secondary text color |
| `text-tertiary` | Tertiary text color |
| `text-subtle` | Subtle text |
| `text-muted` | Most muted text |
| `logo` | Logo color |
| `cta` | Call-to-action color |
| `label-bg` | Label badge background |
| `label-fg` | Label badge foreground |
| `sticker-bg` | Sticker background |
| `sticker-fg` | Sticker foreground |
| `counter-bg` | List counter background. Default: `label-bg` |
| `counter-fg` | List counter digits. Default: `label-fg` |
| `icon` | Icon color |
| `divider` | Divider color |
| `illustration` | Illustration line color (optional, only for brands with illustrations) |

```yaml
theme Shop
  background:     $white
  text-primary:   $primary
  text-secondary: $secondary
  text-tertiary:  $primary 60%
  text-muted:     $primary 30%
  cta:            $accent2
  divider:        $accent1 40%
```

A theme's `background` slot (in a pair theme, `ground:`) is the plain colour of the page. What lies on it, a gradient or a pattern, is a [`background NAME` block](#background-name-block), which names the themes it belongs to. Before v0.61 a theme named its gradient with `gradient:`; the parser rejects the key and writes out the block that replaces it.

### Combining Themes

`combine:` names themes whose parts may be put together: the ground of one of them with the text colors of another, where the two still read well enough.

```yaml
combine: Dusk, Dawn, Noon
```

Three themes give up to nine combinations: the three themes themselves and up to six more. Nothing outside the list takes part, and a combination mixes whole sets, never single slots.

A combination of the ground theme A with the text colors of theme B takes:

| From | What |
|------|------|
| A (ground) | the `background` slot, and with it everything that names A: its [background blocks](#background-name-block) and its [finish](#finish-name-block) |
| B (text colors) | every other slot: the text slots and `headline`, and the colors that travel with the type (`logo`, `cta`, `divider`, `icon`, `illustration`, the `label-*`, `sticker-*` and `counter-*` slots) |

Where one of B's slots has the value of B's own `background` (the ground showing through, as `label-fg` in a pair theme), it takes A's `background` instead.

- A combination is not a theme, so `palette:` and a background's or finish's `themes:` can't name it. A story page may pick one by hand: `theme: Dusk + Dawn` is Dusk's ground with Dawn's text colors. Its `background:` must lie under the ground theme.
- A combination is a person's choice: an implementation never takes one by itself (shuffle, `palette: rotate`, a story's turns stay with the themes). Who is offered the choice is the implementation's.
- A page in a combination is checked as any page, its text against its ground.
- The line lists two or more declared themes, each with a `background`. The key may repeat; a theme stands in at most one line. A name the brand doesn't declare is an error.

#### The contrast floor

A combination below the floor does not exist: an implementation never offers it, and `brand-intent check` reports it as a warning, with both themes and the ratio.

- **Measured:** the contrast of B's `text-primary` on A's `background` slot, the ground every theme check uses, also where a gradient lies over it. Where either is not a 6-digit hex, nothing is measured and the combination exists.
- **Floor:** the weakest of the same measure over the declared themes of the line, so no combination reads worse than a theme the brand itself declared. Where the brand declares [color-rules](#color-rules-block), a combination must reach their `text:` minimum as well.
- The declared themes are never left out. There is no list of exceptions.

### `background NAME` Block

The background is the layer under the page: above the theme's plain `background` colour, below a photo or video. A page has at most one. `NAME` is a lowercase kebab-case identifier; `kind:` says what the background is, and each kind has its own keys. Since v0.61.

```yaml
background dusk
  label:  Dusk
  kind:   gradient
  src:    backgrounds/dusk.png
  themes: Dusk

background ripples
  label:     Ripples
  kind:      pattern
  generator: ripples
  tone:      shade
```

| Key | Type | Kind | Required | Description |
|-----|------|------|----------|-------------|
| `label:` | string | all | No | Display name. Default: the block's name |
| `kind:` | `gradient` \| `pattern` | all | Yes | What the background is |
| `themes:` | theme names, comma list | all | Gradient: yes. Pattern: no | The themes it lies under (see Pairing) |
| `src:` | path | gradient | one of `src:`, `points`, `mesh` (since v0.67; before, required) | The gradient as a `.png`, `.jpg` or `.webp` file inside the brand folder |
| `points` | sub-block | gradient | one of `src:`, `points`, `mesh` | The gradient drawn from colour points, one per line: `#RRGGBB at X% Y% size S%` (see Points) (since v0.67) |
| `mesh` | sub-block | gradient | one of `src:`, `points`, `mesh` | The gradient drawn through a grid of colours, one row per line: `#RRGGBB #RRGGBB …` (see Mesh) (since v0.67) |
| `size:` | px | gradient with `points` or `mesh` | Yes | The side of the square sheet it is drawn on, in canvas px (since v0.67) |
| `motion:` | `drift Ns` | gradient | No | The gradient flows slowly and is back after `N` seconds. Absent: it stands still (since v0.67) |
| `generator:` | id | pattern | Yes | The generator that draws it. Ids are the implementation's, like a logo's `generator:` (for example `ripples`, `swell`, `wind`) |
| `tone:` | `shade` \| `tint` | pattern | Yes | A shade is darker than the ground, a tint lighter |

**Gradient.** Its colours are free: an image brings its own, `points` and `mesh` write theirs, brand colours or not. It names the themes it lies under, and each of them keeps its `ground:` (or `background`) as the colour the gradient stands for: contrast is checked against it, and the slots derived from the ground (`label-fg`, `sticker-fg`) take it. Several gradients may name one theme; a page gets one of them, the one its story page names (`background: NAME`), or none when its story page gives a plain colour. The image is drawn at its own size, one image pixel to one canvas pixel, and enlarged only as far as it must be to cover the canvas, so its grain (the noise that keeps a gradient from banding) looks the same on every format. Each page takes its own section: any position, turned in quarter turns, mirrored or not. The implementation chooses the section when the page gets the background and keeps it with the page, so no two pages look alike and a page looks the same every time it is shown.

**Points.** A gradient can be drawn instead of loaded. Its sheet is a square of `size:` px, treated like an image of that size (sections, turns, mirroring). Each point gives its colour most weight at its place, less with distance, as a bell `size` wide (% of the sheet); a spot on the sheet has the colours of all points mixed by their weights. Places may lie outside the sheet (below 0 % or above 100 %): a point off the edge still tints it. With `motion: drift`, each point moves on a small closed path around its place; the same round repeats without a seam, so a still is the moment the round starts.

```yaml
background dusk
  kind:   gradient
  themes: Dusk
  size:   1920
  motion: drift 24s
  points
    #3B2A5C at 10% 20% size 30%
    #E08A5F at 80% 90% size 22%
```

**Mesh.** A gradient can also be drawn through a grid of colours: each line of `mesh` is a row, top to bottom, each colour a node, left to right; all rows have the same number of colours, at least two rows of two. The nodes lie evenly from edge to edge of the square sheet (`size:` px, placed like an image). The surface passes through every node's colour and runs smoothly between neighbours, so the colours written are the colours seen.

```yaml
background dusk
  kind:   gradient
  themes: Dusk
  size:   1920
  motion: drift 24s
  mesh
    #3B2A5C #E08A5F #3B2A5C
    #E08A5F #F4C59B #3B2A5C
```

**Drift.** With `motion: drift Ns` a gradient moves slowly and is back where it started after `N` seconds, so the round repeats without a seam and a still is the moment it starts. Points wander around their places; a mesh or an image flows, gently warped like liquid. Exports and a reader who asks for reduced motion get the still.

**Pattern.** A pattern has one colour, taken from the ground: a shade is darker, a tint lighter, and near black or white the direction turns so the pattern stays visible. So a pattern fits any theme. How strong, how large and in which direction it is drawn are the page's, not the language's.

**Pairing.** The background names its themes, the theme doesn't name its background.

- A background with `themes:` lies under every page in those themes. A theme named by several takes one of them per page. A story page chooses with `background:`: a name, or a plain colour for no background.
- A pattern without `themes:` fits every theme and lies under no page until someone picks it.
- A theme in `themes:` the brand doesn't declare is an error.

A photo or video on the page lies above the background; with `image: full` it is covered.

**Contrast.** A background adds no rule to its themes: each is checked against its ground, as every theme. Whether text reads on a gradient is checked per page, against the part of the gradient under the text, by an implementation that reads the image.

**Later kinds.** Unknown kinds and keys are errors, so new ones arrive without breaking a brand. Grain over the page is a [finish](#finish-name-block), not a background.

### `finish NAME` Block

A finish is the surface of the whole page: it lies over everything on it, ground, background, photo, text and logo, on screen and in print. A brand that wants grain or a paper texture declares it; an implementation adds no finish of its own. `NAME` is a lowercase kebab-case identifier; `kind:` says what the finish is, and each kind has its own keys. Since v0.64.

```yaml
finish grain
  label:   Grain
  kind:    grain
  amount:  12%
  size:    0.15
  blend:   overlay
  opacity: 40%

finish paper
  label:   Paper
  kind:    image
  src:     finishes/paper.png
  fit:     tile
  scale:   40
  blend:   multiply
  themes:  Day
```

| Key | Type | Kind | Required | Description |
|-----|------|------|----------|-------------|
| `label:` | string | all | No | Display name. Default: the block's name |
| `kind:` | `grain` \| `image` | all | Yes | What the finish is: generated grain, or a texture image |
| `themes:` | theme names, comma list | all | No | The themes whose pages it lies on. Without it, every page |
| `blend:` | a blend mode (see Blend) | all | No | How it meets what lies under it. Default: `overlay` |
| `opacity:` | percentage, 1–100% | all | No | How strongly it shows. Default: `100%` |
| `amount:` | percentage, 1–100% | grain | Yes | The share of the surface that carries a grain |
| `size:` | number, cqmin | grain | Yes | The size of one grain, in % of the canvas's shorter side |
| `src:` | path | image | Yes | The texture as a `.png`, `.jpg` or `.webp` file inside the brand folder. `brand-intent check` reports a file that isn't there |
| `fit:` | `tile` \| `cover` | image | Yes | `tile` repeats the image; `cover` stretches one image over the page |
| `scale:` | number (cqmin) or output pixels (`475px`) | image, `tile` | Yes | The width of one tile: in % of the canvas's shorter side, or with `px` in pixels of the format's output. `cover` takes none |

**Sizes.** `size:` and `scale:` are in cqmin, like type sizes, so a grain and a tile are the same share of the page on a square, a portrait and a story. They are numbers, not spacing tokens: spacing steps are distances between blocks (`xs` is 1.5 cqmin, 16 px on a 1080 px post), and a grain is a fraction of that.

**Output pixels.** `scale: 475px` is a tile 475 pixels wide in the format's output, so a texture is as fine on every format instead of growing with the page. On a screen format these are the format's own pixels (475 on a post 1080 wide, and 475 on a screen 3840 wide); on a print format they count at 300 per inch of the printed piece (475 px are 40 mm on an A4 sheet and on a 1 m sign). A preview scales the tile with the page. Since the lab branch.

**Blend.** The modes are the sixteen a browser (`mix-blend-mode`) and a PDF (blend modes of the transparency model) both have, under the same names, so a finish looks the same on screen and in print: `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`. `normal` lays the finish over the page at its `opacity:`; `multiply`, `darken` and `color-burn` darken; `screen`, `lighten` and `color-dodge` lighten; `overlay`, `soft-light` and `hard-light` do both and keep the page's mid tones; `difference` and `exclusion` invert; `hue`, `saturation`, `color` and `luminosity` take one property of the finish's colour.

**Pairing.** A page has one finish. A finish without `themes:` lies on every page; with it, on the pages in those themes. Two finishes that would lie on one page are an error: two without `themes:`, one without and one with, or two that name the same theme. A theme in `themes:` the brand doesn't declare is an error. A brand that wants grain on a paper texture puts both in one image.

**Print.** A grain smaller than the halftone screen disappears in print. An implementation that prints keeps a grain at least two halftone cells wide (about 0.35 mm at 150 lpi), and keeps a tile at least its source pixels at the print resolution. The language says how large a grain is on the page; how far print must enlarge it is the implementation's. On screen, a grain is drawn no smaller than one device pixel.

**Contrast.** A finish adds no contrast rule: text and logo are checked against the ground, as without it.

**Later kinds.** Unknown kinds and keys are errors, so new ones arrive without breaking a brand.

### `font NAME` Block

`NAME` is a lowercase identifier. The first font defined is the brand default.

| Key | Type | Required | Values |
|-----|------|----------|--------|
| `name:` | string | Yes | Font family name |
| `fallback:` | string | Yes | CSS fallback (e.g., `sans-serif`) |
| `source:` | enum | Yes | `local` \| `system` \| `google` |
| `variable:` | path | No | Variable font filename (relative to brand `fonts/`). Used by preview where weight interpolation matters. |
| `variable-italic:` | path | No | Italic variable font filename, when the family ships separate Roman/Italic variable files. |
| `static-{weight}:` | path | No | Static font instance for the given CSS weight (100–900). E.g. `static-400:`, `static-700:`. |
| `static-{weight}i:` | path | No | Italic static instance for the given weight. E.g. `static-400i:`. |

Static instances are required for export pipelines that cannot embed variable or WOFF2 fonts (Chromium PDF, print). Filenames are relative to the brand's `fonts/` directory and may include subdirectories.

```yaml
font primary
  name:            Helvetica
  fallback:        sans-serif
  source:          local
  variable:        Helvetica-Variable.ttf
  static-400:      Helvetica-Regular.ttf
  static-600:      Helvetica-SemiBold.ttf
  static-400i:     Helvetica-Italic.ttf
```

### `typography NAME` Block

`NAME` is a lowercase identifier (e.g., `headline`, `body`, `caption`, `number`, `label`).

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `weight:` | int | Yes | Font weight (100-900) |
| `size:` | float | Yes, unless `cap:` is set | Font size in cqmin (% of the canvas's shorter side, like spacing) |
| `lineHeight:` | float or percent | Yes | Line height as a multiplier or a percentage: `1.1` and `110%` are the same value |
| `cap:` | x | No | Height of the capitals in print, in x (`cap: 2x`). Needs a [`print`](#print-block) block with `x:` |
| `font:` | string | No | Named font key; defaults to brand primary |
| `strong:` | int | No | Weight for `**strong**` markup (100-900) |
| `opsz:` | float | No | Optical size axis value |
| `letterSpacing:` | float | No | Letter spacing in em |
| `autofit-min:` | float | No | Minimum autofit size (cqmin) |
| `autofit-max:` | float | No | Maximum autofit size (cqmin) |
| `italic` | flag | No | Enable italic |
| `uppercase` | flag | No | Enable uppercase transform |
| `figures:` | `tabular` \| `proportional` | No | The figures the text is set in: `tabular` gives every figure the same width, so numbers under each other line up (the font needs them). Default: the font's own |
| `trim:` | `cap` \| `side` \| `cap side` \| `none` | No | Trim of the text: `cap` top and bottom, see [Vertical trim](#vertical-trim) (since v0.66); `side` left and right, see [Side trim](#side-trim) (since v0.72). Default: `none` |
| `label:` | string | No | The style's name where the brand's scale is shown (`Headline 1`). Default: the style's id |
| `group:` | string | No | The group of the scale the style stands in. Styles name the same group by the same words; groups follow in the order they first appear |
| `wrap:` | `balance` \| `none` | No | How the text breaks into lines, see [Balanced lines](#balanced-lines). Default: `none` (since v0.71) |
| `balance-shrink:` | percentage | No | With `wrap: balance` and autofit, how much smaller the text may be set to save a line, `0%`–`15%`, see [Balanced lines](#balanced-lines). Default: `0%` (since v0.71) |

#### Vertical trim

A line box is taller than its letters: the line height adds room above the capitals and below the baseline, more or less of it depending on the font. Without `cap` (`trim: none`) a text box is its full line boxes, so the space between two blocks is the distance plus that room. With `trim: cap` the box runs from the cap height of its first line to the baseline of its last line; the line height between the lines stays as it is.

```yaml
typography headline
  weight:     700
  size:       8
  lineHeight: 1.1
  trim:       cap
```

Every distance then measures to the trimmed box: a `spacer-TOKEN` between two slots, a panel's padding, and an anchored flow's position (`flow: top xl` puts the cap height of the first line `xl` below the safe area's top line; `flow: bottom` puts the last baseline on the bottom line). So a distance written in the language is the distance the eye sees, whatever font and line height a style has.

Descenders (g, p, y) hang below a trimmed box, and accents on capitals (É, Å) above it. The box doesn't make room for them, and the safe area must still hold them: a trimmed text whose last baseline sits on the safe area's bottom line (`flow: bottom` without a distance) puts its descenders outside the safe area. A composition that sets trimmed text on an edge gives it a distance at least as deep as the descenders, `flow: bottom s` rather than `flow: bottom`.

`trim:` is a property of the style, so a slot can change it in its `override:`. The slot's value replaces the style's whole value (`trim: cap` on a style with `cap side` keeps the vertical trim only, `trim: none` turns both off). An unknown value is an error.

#### Side trim

A glyph also carries room at its sides, its side bearings, and fonts differ in how much. Where two fonts or two sizes share an edge, their letters then don't line up: the larger or wider-set line starts visibly inside it. With `trim: side` each line stands with its ink on the edge it is aligned to. `side` combines with the vertical trim as `cap side`, written in that order.

```yaml
typography headline
  weight:     700
  size:       8
  lineHeight: 1.1
  trim:       cap side
```

- A left-aligned line moves left by the left side bearing of its first glyph.
- A right-aligned line moves right by the right side bearing of its last glyph, together with any letter spacing set after that glyph.
- A justified line moves as a left-aligned one; one stretched to the full width also ends with its ink on the right edge.
- A centred line stays where it is: it is aligned to an axis, not to an edge another text shares.

The bearing is taken per line, from the glyph that line begins or ends with, in the font and at the size it is set. A glyph that reaches past its advance (a negative bearing) moves the line the other way, so its ink stops on the edge too. The trim only moves lines: line breaks, autofit sizes and the box are those of the same text without it. It applies to lines that stand on the page; list items and text on a ground of its own (`scrim:`, a `label` or `cta` badge) keep their bearings.

A style is the one source for type, on screen and in print. `size:` is its size on a screen format, `cap:` its size in print; font, weight and line height are the same in both. A style with `cap:` and no `size:` is a style for print only.

#### Balanced lines

With `wrap: none` each line takes as many words as fit, so a headline can end on a single short word under long lines. With `wrap: balance` the lines of a paragraph are of even length.

```yaml
typography headline
  weight:     700
  size:       8
  lineHeight: 1.1
  wrap:       balance
  autofit-min:    5
  balance-shrink: 5%
```

A balanced paragraph has the number of lines it has with `wrap: none` at the same size: it is set in the narrowest width that still gives that number, so nothing gets taller. A line break written in the text stays, and each paragraph between such breaks is balanced on its own. The text box keeps its width and position; only the lines inside it get shorter, aligned as before (a left-aligned text starts where it started, a centred one stays centred). Balancing never breaks inside a word and never adds a hyphenated break: where the narrower width could only be reached that way, the paragraph stays wider. Justified text (`textAlign: justify`) fills its width and ignores the key.

Narrowing alone can't help where a word misses its line by a little and takes a line of its own. With `balance-shrink: N%` a balanced slot with autofit may also be set up to N % smaller, never below `autofit-min`, when that sets its text in fewer lines; implementations take the largest such size. A size someone set by hand stays. Without the key (`0%`), balancing only narrows and the size stays. The value is a percentage from `0%` to `15%`; any other value is an error. The key does nothing without `wrap: balance` or without autofit.

`wrap:` and `balance-shrink:` are properties of the style, so a slot can change them in its `override:` (`wrap: none` turns a style's `balance` off for one slot, `balance-shrink: 0%` its shrinking); the slot wins. An unknown `wrap:` value is an error.

### `roles KIND` Block

A kind of use (`sign`, `campaign`) names its roles. A role is a name of the use, a style is a size of the brand's scale: the role says what the text is for, the style says how large and in which face it is set. A purpose that declares [`use:`](#top-level-keys-1) names roles of that kind in its slots' `typography:`.

```
roles sign
  statement: title-plain
  heading: headline-4 font display weight 400
  display: title autofit 1.5x 3x
  label: text-3 spacing 0.08
```

A kind may name its own x: `x: short/24`. Its roles' sizes in x (a style's `cap:`, `autofit`), the spacers and the logo's height are then counted in it, so the whole kind grows or shrinks together and keeps its proportions. The x says how far the piece is read from: a post on a phone, a poster across a square, a card in the hand. A kind without one takes the [`print`](#print-block) block's `x:`. `x` is no role name.

A kind may name its own logo height: `logo-height: 3x`, a count of the kind's x, in place of the `print` block's `logo-height:` for its pieces. `logo-height` is no role name.

A kind may space its type: `letter-spacing: 0.07em`, a share of the type's size, for every line of the kind set in the primary face. A role whose face is another of the brand's fonts keeps that style's own spacing. `letter-spacing` is no role name.

```
roles social
  x: short/24
  headline: headline-1 autofit 1x 2x
```

A line is `ROLE: STYLE`, then in any order `font KEY`, `weight N`, `spacing N` (letter spacing in em) and `autofit A B` (two heights in x, the smaller first). A role may also carry the keys a `typography` style takes, in square brackets and parted by `;`: `[trim: cap side; wrap: balance; balance-shrink: 5%; lineHeight: 120%; strong: 700; opsz: 14; figures: tabular; italic; uppercase; cap: 2x]`. They are read and checked by the same functions as the style's own keys, so a value that is an error in a style is one in a role, and the role's value replaces the style's. Any other key in the brackets is a parser error. `KIND` and `ROLE` are lowercase letters, digits and hyphens. A style that is no `typography` of the brand, a `font` that is no font of the brand, an unknown word and a malformed `autofit` are parser errors.

### `spacing KIND` Block

A kind of use (the kinds of [`roles KIND`](#roles-kind-block)) may name its own spacing tokens, the names the compositions use for gaps and dividers (`xs`, `s`, `m`, `l`, `xl`), as counts of the kind's x:

```
spacing social
  xs: 0.35x
  s: 0.5x
  m: 0.75x
  l: 1.5x
  xl: 2x
```

A line is `TOKEN: Nx`. `KIND` and `TOKEN` are lowercase letters, digits and hyphens. The block is no [`spacing:`](#spacing-block) scale: that one is the brand's own and is written with the colon. A token is any count of x, as the brand's own `spacing:` values are free numbers: the `print` block's `spacers:` are the steps a brand may choose, not a check. A duplicate `roles KIND` or `spacing KIND` and an invalid kind name are parser errors of the file. Any other fault of a kind's block (a malformed count, a token or role twice, an empty block, an unknown word, a style that is none of the brand's) leaves that kind out and names it in `kindProblems` (`block`, `kind`, `line`, `message`): the rest of the file reads as it is.

### `spacing:` Block

```yaml
spacing:
  unit: cqmin
  xs: 1.5
  s: 2
  m: 3
  l: 5
  xl: 6.5
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `unit:` | string | `cqmin` | Unit for all spacing values |
| `xs`, `s`, `m`, `l`, `xl` | float | - | Spacing scale values |
| `2xl`, `3xl` | float | - | Larger steps, optional: only there when declared (since v0.62) |

### `print` Block

The brand's measures for print. They are counted in x, a unit that grows with the sheet, so one set of numbers holds for every size of paper. At most one per brand.

```yaml
print
  x: short/30          # the unit: a thirtieth of the sheet's short side
  margin: 2x
  gutter: 0.75x
  logo: wordmark
  logo-height: 2x
  clear-space: 1x
  spacers: 0.25x, 0.5x, 0.75x, 1x, 1.5x, 2x, 3x

typography headline
  font: $display
  weight: 400
  size: 6
  lineHeight: 110%
  cap: 2x              # in print its capitals are 2 x high
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `x:` | `short/N` | Yes, when the brand uses x | The unit: the sheet's short side divided by `N`. On an A4 sheet, `short/30` is 7 mm, upright or landscape |
| `margin:` | x, or `max(x, length)` | No | The margin on all four sides. `max(2x, 6mm)` keeps it at least 6 mm on a small sheet, where x is small; the floor is in mm, and only the margin has one |
| `gutter:` | x | No | The distance between two columns |
| `logo:` | string | No | Id of the [`logo`](#logo-name-photo-name-video-name-blocks) printed matter carries |
| `logo-height:` | x | No | The logo's height |
| `clear-space:` | x | No | The room every mark keeps free around it |
| `spacers:` | list of x | No | The distances a layout may use, ascending |
| `lines:` | list of `Nl` | No | The distances a layout may use on a format with a [line grid](#line-grid), in lines, ascending (e.g. `1l, 2l, 4l, 8l`) |

The block holds measures, not type and not colour. A type size for print is `cap:` on a [`typography`](#typography-name-block) style; colours come from the brand's themes, families and levels. A measure in x without `x:`, a `cap:` in a brand without `x:`, an unknown key, a `logo:` that is no declared logo and spacers out of order are parser errors.

**What `spacers` means.** Every vertical distance between two lines of type is one of the spacers, measured from the baseline of the upper line to the top of the capitals of the lower one:

- The distance above a line is the largest spacer that is not larger than the line's `cap:`. Where every spacer is larger, it is the smallest.
- A style with a line height over 1.2 takes the next larger spacer. Text carries air between its own lines; without the step, the distance would read as one more line of the text.
- A group is a headline with the lines that belong to it. Within a group every distance is the same: the one its smallest style asks for.
- Between two groups stands the next larger spacer after the `cap:` of the group's headline.

With the spacers above, text with `cap: 0.75x` and a line height of 1.3 stands 1 x below its headline, and a group under a `cap: 2x` headline starts 3 x below the group before it.

### `divider NAME` Block

Divider color is **not configurable per-divider** — it is always sourced from the active theme's `divider` slot. Adding a `color:` line to a divider block is a hard parser error.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `thickness:` | float | `0.2` | Line thickness (cqmin) |
| `width:` | string | `100%` | Width as percentage |
| `align:` | enum | `left` | `left` \| `center` \| `right` |
| `spacing:` | string | `xs` | Spacing token name |

### `label:` and `cta:` Blocks

Badge/pill style for `label` and `cta` slot rendering. Both optional; both fall back to sensible defaults when omitted.

```yaml
label:
  padding: 0.89 1.78 1.24 1.78
  radius: 0

cta:
  padding: 1.42 4.44
  radius: 999
```

| Key        | Type          | Description                                            |
|------------|---------------|--------------------------------------------------------|
| `padding:` | CSS shorthand | 1–4 values in cqmin, CSS order (top/right/bottom/left)   |
| `radius:`  | float         | Corner radius in cqmin; `999` = full pill                |

**Defaults** when a block is omitted or a field is missing:

- `label` — padding `0.89 1.78 1.24 1.78`, radius `0`
- `cta` — padding `1.42 4.44`, radius `999`

### Number marks

`((1))` in a slot's text is the number in a circle: one or two digits between double round brackets. Anything else between them stays literal text. It is one piece of its line, never broken apart, and takes part in line breaking, alignment and fitting like a letter. The circle is filled with the text's own colour; the digits are cut out of it, so what lies under the text shows through them. The circle is centred on the height of the capitals. Plain-text readers (alternative text, length limits, search) read a number mark as its number.

The optional `number-mark:` block says how the brand draws it, once for every text:

```yaml
number-mark:
  font: $numbers
  weight: 400
  diameter: 0.87
  digit: 0.83
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `font:` | font key | the body face | The face of the digits, a [`font`](#font-name-block) block |
| `weight:` | int | `400` | The digits' weight |
| `diameter:` | float | `0.87` | The circle's diameter, in em of the surrounding type |
| `digit:` | float | `0.83` | The digits' size, in em of the surrounding type |

There is no colour key: a number mark is always the colour of its text.

### `icons` Block

The brand's icon set: one entry per icon, a semantic id plus a source. Pickers show only these icons. Without an `icons` block the brand has no set: icons come only from `defaultIcon:` references in `.purpose` files.

```yaml
icons
  quote: font $display U+201C     # glyph by codepoint
  pin:   font $display icon.pin   # glyph by name (unencoded glyphs are fine)
  map:   icons/map.svg            # SVG, relative to the brand folder
  wave:  phosphor wave light      # Phosphor icon adopted into the set
```

| Source | Description |
|--------|-------------|
| `font [$FONT] U+XXXX` | Glyph by codepoint (4–6 hex digits). `$FONT` names a `font` block; omitted → the first font |
| `font [$FONT] GLYPHNAME` | Glyph by its name in the font file |
| `PATH.svg` | SVG file, relative to the brand folder |
| `phosphor NAME [WEIGHT]` | [Phosphor](https://phosphoricons.com) icon, kebab-case name, optional weight (`thin` \| `light` \| `regular` \| `bold` \| `fill` \| `duotone`) |

- Ids are lowercase kebab-case and unique. Order is picker order.
- Sources can be mixed, so a set can start with Phosphor picks and swap entries for brand glyphs without touching purposes or pages.
- Brand icons have one cut; weights apply to Phosphor sources only.
- Font glyphs are fitted to their own bounds. Implementations render them as vector paths, not text, so glyph metrics don't affect the icon box.
- Colour comes from the theme's `icon` slot.

### `counter` Block

The list counter component: numbered markers for list slots with `marker: counter`. Optional; defaults apply when omitted.

```yaml
counter
  format:     01         # 1 | 01 | 1. | (1) | i
  typography: counter    # a typography style
  shape:      circle     # none | circle | square | pill
  size:       1.2em
  padding:    0.2em
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `format:` | enum | `1` | `1` \| `01` (zero-padded) \| `1.` \| `(1)` \| `i` (lowercase roman) |
| `typography:` | string | item typography | Typography style for the digits |
| `shape:` | enum | `circle` | `none` \| `circle` \| `square` \| `pill` |
| `size:` | em | `1` | Counter height relative to the list item text |
| `padding:` | em | `0.2` | Inner padding |

Colours come from the theme slots `counter-bg` (shape) and `counter-fg` (digits).

### `camera` Block

Camera defaults. Optional; without it the rear camera opens and the viewfinder has no grid.

```yaml
camera
  facing: rear     # rear | front
  grid:   3        # N (N × N) or ROWS COLS, 2–12
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `facing:` | enum | `rear` | Which camera opens first. Purposes override it with `camera: front \| rear` |
| `grid:` | int or int pair | — | Viewfinder grid as cells: `3` = thirds, `4 3` = 4 rows × 3 columns. Drawn inside the framing crop when one is active |

### `framing NAME` Block

Photo framing modules: where the horizon sits in the final crop. Implementations offer them as camera guides. Optional and repeatable; declaration order is picker order. A brand without `framing` blocks gets no camera guides.

```yaml
framing wide
  label:       Wide
  horizon:     40%
  description: The setting leads. The shop and its street, seen from across the square.

framing close
  label:       Close
  horizon:     none
  description: Hands and the bread lead. No far line in the frame.
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `horizon:` | % \| `none` | required | Horizon position as a share of image height, measured from the top. `none` for close-ups without a far line |
| `label:` | string | id | Display name |
| `description:` | string | — | The photographic task, one line |
| `caption:` | string | — | What a text adds to a photo in this framing, one line (e.g. who is learning what, and how to join) |
| `goals:` | list | — | Ids of identity [`goal`](#goal-name-block) blocks this framing serves, comma-separated. Implementations suggest the framing for content with that goal |

A purpose can name its module with `framing:` (see [Purpose](#layer-4-purpose-purpose)); the camera then opens on it.

The horizon is measured in the final crop, not the camera frame. Implementations show the target format's crop in the viewfinder and place the line relative to it.

### `photo-look` Block

How user photos are treated. Optional; without it photos stay as taken. Keys follow the adjustment sliders of common phone photo editors, so a guideline ("Sättigung −15") and the DSL read the same.

```yaml
photo-look
  saturation: -15          # -100..100
  contrast:   10           # -100..100
  warmth:     5            # -100 (cool) .. 100 (warm)
  fade:       20           # 0..100, lifted black point
  # mono                   # grayscale
  # duotone:  $ink $sand   # shadows → highlights
  # fixed:    mono         # keys the person cannot change
  # scrim:    45%          # dark gradient under light text, at most this dark
  # scrim-padding: 1.78 2.84   # paragraph and line scrim: space around the text
  # scrim-gap: 0.71        # paragraph and line scrim: space between two grounds
  # scrim-ground: figure   # paragraph and line scrim: the ground takes the figure, the text the background
  # scrim-opacity: 90%     # paragraph and line scrim: how opaque the ground is
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `saturation:` | int | `0` | Colour intensity, `-100` (grey) to `100` |
| `contrast:` | int | `0` | `-100` (flat) to `100` (hard) |
| `warmth:` | int | `0` | Colour temperature, `-100` (cool, blue) to `100` (warm, amber) |
| `fade:` | int | `0` | Lifted black point for a matte look, `0` to `100` |
| `mono` | flag | — | Grayscale (monochrome) |
| `duotone:` | color pair | — | Maps luminance onto two colors, shadow first. Each is a `$ref` to `brand-colors` or `#HEX`. Excludes `mono` |
| `fixed:` | key list | — | Keys the person cannot change. Each must be set in the block |
| `scrim:` | percent | — | Under light text on a photo a dark gradient may lie, at most this dark (`1%`–`100%` black). Absent → no scrim |
| `scrim-padding:` | 1–4 numbers | `1.78 2.84` | [Paragraph and line scrim](#paragraph-and-line-scrim): space between the text and the edge of its ground, in cqmin, CSS order (top/right/bottom/left) |
| `scrim-gap:` | number | `0.71` | Paragraph and line scrim: space between two grounds, in cqmin |
| `scrim-ground:` | `figure` \| `background` | `figure` | Paragraph and line scrim: the colour of the ground. `figure`: the theme's figure (the logo's colour), the text on it the theme's `background`. `background`: the other way round, the ground the theme's `background`, the text its text colour |
| `scrim-opacity:` | percentage, 1–100 | `100%` | Paragraph and line scrim: how opaque the ground is; below 100% the photo shows through a little |

**Starting values, not rules.** Every key not listed in `fixed:` is a default: implementations apply it and let the person adjust it, including back to neutral. Use `fixed:` for treatments that define the brand (a grayscale-only or duotone brand).

**Scope.** Applies to photos people add (camera or library). Brand-declared `photo` assets are not affected.

**Scrim.** Not an adjustment of the photo but a layer between photo and text: transparent where the photo shows freely, darkening towards the edge behind the text. The brand declares only whether and how dark; where the gradient lies is the implementation's job, derived from where the text sits. Implementations draw it only when the text on the photo is light (under dark text it would work against it), and count it when they check whether the text reads. Unlike the other keys it covers every photo under light text, brand-declared `photo` assets included, and it is not a starting value the person adjusts, so it cannot be listed in `fixed:`. A `.purpose` or a `.story` can take it off with `scrim: none`; whether a gradient helps depends on the photo and the context, how dark it gets stays the brand's.

#### Paragraph and line scrim

A `.purpose` can give the scrim a finer unit: instead of one gradient behind all the text, a solid ground behind each piece of it. The text of a short notice then reads on any photo or video, moving or still, whatever lies behind it.

- `scrim: paragraph`: one ground behind each paragraph, as wide as the paragraph's longest line. A text without an empty line is one paragraph, so every slot gets its ground.
- `scrim: line`: one ground behind each line, as wide as that line. The lines of a paragraph touch, so its edge steps with the line lengths.

An empty line in a text starts a new paragraph, and with it a new ground, `scrim-gap` away from the one before. Two slots that follow each other without a spacer keep the same gap. The ground is the theme's figure (the logo's colour), opaque unless `scrim-opacity` says less, with square corners; the text on it takes the theme's `background`, so the pair is the one the theme already checks, the other way round. With `scrim-ground: background` the ground is the theme's `background` and the text keeps the theme's text colour. `scrim-padding` and `scrim-gap` are the brand's, like the gradient's strength; they need no `scrim:` percentage, and the gradient is not drawn under a purpose with a paragraph or line scrim.

A slot can set its own `scrim:` (`none`, `paragraph` or `line`), which wins over the purpose's for that slot: a subline in its ground under a headline that stands free on the photo is `scrim: none` on the purpose and `scrim: line` on the subline. The gradient lies only under the text that keeps it, the slots without a ground and without `none`.

**Non-destructive.** The photo file stays as taken; the values are stored with the page and applied when rendering and exporting. Adjustments apply in the order `saturation`, `warmth`, `contrast`, `fade`, then `mono` or `duotone`.

### `location` Block

The area the brand is in, as a whole: an island, a town, a city. Optional; the sky and weather [story variables](#variables) need it unless the story's [place](#place-place) has coordinates. Single sites with an address or opening hours (a shop, an office) are `.place` files, not this block.

```yaml
location
  name:      Harbour Town
  latitude:  54.32       # decimal degrees, north positive
  longitude: 10.14       # decimal degrees, east positive
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `name:` | string | Yes | Place name, as people say it. Implementations may show it, e.g. next to a weather credit |
| `latitude:` | number | Yes | Decimal degrees, `-90` to `90` |
| `longitude:` | number | Yes | Decimal degrees, `-180` to `180` |

One location per brand. A brand whose sites lie in one area keeps that area here and gives each site a `.place` file.

### `logo NAME`, `photo NAME`, `video NAME`, `illustration NAME` Blocks

Brand-declared assets — curated logos, photos, videos and illustrations that ship with the brand. Each asset has an id (block header), a display label, and, for logos and illustrations, a source file path.

An illustration is a drawing the brand places on a page beside the text: a composition says where ([`illustration:` placement](#illustration-placement)), a purpose's or a story page's `illustration:` says which. An SVG is coloured with the theme's `illustration` slot, a PNG stays as it is.

**The media libraries are two folders: `media/photos/` and `media/videos/`.** Every image below `media/photos/` is a photo, every video file below `media/videos/` a video (`.mp4`, `.mov`, `.webm`). The id is the file name without extension (`media/photos/Tasting/notizen.jpg` → `notizen`), so a file name is lowercase kebab-case and unique across all folders of its library. A `photo` or `video` block names no file: it adds facts (a label, for a photo `work:`, `focus:` …, for a video `loop`) to the file of its id. A file without a block is in the library with its id as label. Folders are the library's structure, named as written, two levels at most: the first is a section (`Tasting`, `Releases`), the second a group within it (`Releases/Nachtfahrt`). Files directly in the library folder come first, then the sections, newest first by the latest one-off `on:` of the [`.work`](#work-work)s their photos show, the rest in order of first appearance; the groups within a section sort the same way. Each library has an `index.json` that lists its files (paths below the folder); `brand-intent media <brand folder>` writes both, `--check` only compares. Consumers resolve the libraries with `photoLibrary(blocks, files)` and `videoLibrary(blocks, files)`, which reject a block without a file, a file name that is no id, two files of one name and a third folder level. Before v0.46 a photo named its file with `src:` and its section with `section:`; before v0.52 the photos lay in `photos/`, the videos in `videos/` with a `src:` on each `video` block. The parser rejects the keys, `brand-intent check` the old folders.

```yaml
logo primary
  label: Primary Logo
  src: logos/primary.svg
  aspect: 5.25

logo mark-3d
  label: Mark 3D
  src: logos/mark.svg
  gltf: logos/mark.glb
  aspect: 1
  animated

logo wordmark
  label: Wordmark
  src: logos/wordmark-centered.svg
  aspect: 1.82
  align-left
    src: logos/wordmark-left.svg
    aspect: 1.79

logo spiral
  label: Spiral
  src: logos/spiral.svg
  generator: spiral
  generator-params
    turns: 3
    radius: 0.4
    thickness: 0.05
  aspect: 1
  animated

photo hero                 # media/photos/hero.jpg
  label: Hero Shot

photo old-harbour          # media/photos/Harbour/old-harbour.jpg
  label: Old Harbour
  focus: 40% 55%

video intro                # media/videos/intro.mp4
  label: Intro Clip
  loop

illustration loaf
  label: Loaf
  src: illustrations/loaf.svg
  aspect: 1.4
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `label:` | string | No | Display label (defaults to block id) |
| `src:` | string | Yes (logos, illustrations) | Path to the asset file (relative to brand base). A subfolder below the top folder is the library section, named as written: `logos/Seasonal/mark.svg` sits in "Seasonal". One subfolder at most. Photos and videos take no `src:`: their file is `media/photos/…/<id>.<ext>` or `media/videos/…/<id>.<ext>` (see above) |
| `aspect:` | float | No | Aspect ratio (width / height) |
| `scale:` | float | No | Size multiplier when rendered |
| `lottie:` | string | No | Path to Lottie JSON (for animated assets) |
| `animated` | flag | No | Marks asset as animated |
| `loop` | flag | No | Marks video/lottie as looping |
| `when:` | string | No | Photos only. Name of a [`.time`](#time-time) entry the photo fits: a window or a season. Absent: all year |
| `framing:` | string | No | Photos only. Id of the [framing](#framing-name-block) module the photo was taken in |
| `place:` | string | No | Photos only. Where the photo was taken |
| `person:` | string | No | Photos only. Id of the [`.person`](#person-person) shown. The person's `photos:` lists this photo; `checkBrand` reports an unknown id |
| `group:` | string | No | Photos only. Id of the [`.group`](#group-group) shown: the band's van, the estate's cellar. The group's `photos:` lists this photo. A photo that shows a face names the `person:`, whose consent it needs; `checkBrand` reports an unknown id |
| `work:` | string | No | Photos only. Id of the [`.work`](#work-work) shown: the sleeve, the bottle, the loaf. The work's `photos:` lists this photo; `checkBrand` reports an unknown id |
| `taken:` | date | No | Photos only. Date taken, `YYYY-MM-DD` |
| `focus:` | `X% Y%` or `none` | No | Photos only. Position of the main subject, measured from the top left. `none`: the photo has no single subject. Consumers keep it inside the crop |
| `horizon:` | `N%` or `none` | No | Photos only. Height of the horizon line from the top; for a tilted horizon, its mean height. `none`: no horizon visible. Consumers can crop so it meets the [framing](#framing-name-block) horizon |
| `gltf:` | string | No | Path to a glTF/GLB 3D model (logos only). When present, the asset renders as a live 3D object; `src` stays as the 2D fallback for thumbnails and export. |
| `generator:` | string | No | Procedural generator id (logos only). Renders live geometry from code (e.g. `spiral`, `mobius`, `ribbon`); `src` stays as the 2D fallback. |
| `generator-params` | sub-block | No | Indented block of numeric defaults for the named generator, keyed `name: number`. Each consumer defines its own param names. |
| `align-left` / `align-center` / `align-right` | sub-block | No | Logos only. Artwork for that horizontal placement, with its own `src:` and optional `aspect:`. A logo placed at the left uses `align-left`, and so on. Without a matching variant, the base `src` is used. Use this when a mark is set differently per alignment (e.g. a stacked wordmark flush left vs. centred), so the brand picks the artwork, not the person placing it. |

### Exclusion Rule

A `.brand` file must NOT contain: identity reasoning, audience definitions, content pillar descriptions, strategic prose, composition rules, or platform specifications. The `print` block holds the measures every printed piece shares; its size, columns and rows, regions and which style stands where belong to its format and composition, not the brand.

---

## Layer 3: Format (`.format`)

**Cardinality:** Multiple per brand.
**File extension:** `.format`
**Filename convention:** descriptive kebab-case (e.g., `instagram-4-5-feed-portrait.format`)

The format file describes a canvas: platform, dimensions, safe zones. It knows nothing about what content means or how elements should be arranged.

### Keys

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Unique identifier (e.g., `4:5`, `A4`) |
| `label:` | string | Yes | Display label |
| `sublabel:` | string | Yes | Secondary label (e.g., `Feed Portrait`) |
| `category:` | enum | Yes | `instagram` \| `facebook` \| `linkedin` \| `print` \| `signage` \| `presentation` \| `digital-signage`. A `presentation` page is a slide in a presentation, in px, not posted. A `digital-signage` page is shown on a screen in a place (an info screen), in px, not posted |
| `post:` | enum | No | `feed` \| `story` \| `reel`: how a page in this format is posted. A `reel` is a video: its pages are posted when something on them moves. Absent = the format is not posted |
| `size:` | string | Yes | Dimensions in pixels (e.g., `1080 1350`) or mm (e.g., `210mm 297mm`) |
| `grid:` | string | Yes | Row × column grid (e.g., `5 4`). For a print format used by a composition in regions mode, the rows are the page's fields: equal heights between the brand's print margins, a print gutter apart |
| `danger:` | insets | No | Pixels/mm always cropped by platform (default: `0`) |
| `crop:` | insets or `none` | No | Pixels/mm that may be cropped by UI (default: `none`) |
| `comfort:` | float | No | Safe reading margin (default: `0`) |
| `dpi:` | int | No | Print resolution (default: `300` for print/signage) |
| `bleed:` | float | No | Print bleed margin in mm. `0`: the printer takes none |
| `pages:` | `MIN-MAX` or `MIN-MAX by STEP` | No | Print only. How many pages a document in this format may have: MIN to MAX, a multiple of STEP (default 1), e.g. `4-64 by 4` for a folded newspaper. MIN and MAX are multiples of STEP. Without it, any number. `checkStory` reports a [story](#story-story) that starts with another count |
| `purposes:` | list | No | Valid purpose IDs for this format (default: all) |
| `baseline:` | `Npt` or `Nmm` | No | Print only, with `fields:`. The height of a line of the page's [line grid](#line-grid) |
| `fields:` | `Nl Nl` | With `baseline:` | A field's height and the distance between two fields, in lines (e.g. `5l 2l`) |
| `edges:` | `cap Hmm` or `cap Hpt` | No | Print only, with the line grid. The fields stand on [type edges](#type-edges): H is the height of the running text's capitals, less than a line |
| `print-area:` | `Nmm` | No | Print only. Nothing prints nearer than N mm to the trim, grounds and photos included: see [Print Area and Fold](#print-area-and-fold) |
| `fold:` | `inside` | No | Print only. The pages face each other in pairs and fold on their inside edge |
| `source:` | `https://…` | No | Any category. The page the format's guidelines were read on. Comes with `source-date:` |
| `source-date:` | `YYYY-MM-DD` | With `source:` | The day that page was read; an app shows when it is old |
| `source-name:` | text | No | Who issues the guidelines (e.g. a printer) |
| `source-note:` | text | No | A short summary of what the source says. No ` #` in it |

### Line Grid

A print format with `baseline:` and `fields:` stands on a line grid. The fields of `grid:` are each as high as `fields:` says, so the lines the page holds are rows × field + (rows − 1) × distance, and the margin is what they leave, half above and half below, the same on all four sides. It takes the place of the brand's print margin; the print gutter stays the distance between two columns. Format example: 12 fields of 5 lines, 2 apart, at 12 pt are 82 lines.

Lines are counted from the top margin. Every text's first baseline stands on a line, and its leading is the nearest whole or half line to its style's. In [regions](#regions-mode) a distance may then be counted in lines, `Nl`: at least N lines from the baseline of the upper line to the capitals of the lower one, whose baseline stands on the next line. `0l` is no distance asked for: the next line the capitals fit on. A brand names the distances its compositions use in its print block (`lines:`).

### Type Edges

Without `edges:` a field is a run of whole line boxes. With `edges: cap H` it runs between the edges of its type: it starts on the top of the capitals of its first line and ends on the baseline of its last. What is placed on fields, a photo or a block, runs from that cap line to that baseline; a text in a field has its first baseline on the field's first line (larger type: on the first line its capitals fit below the field's top). The lines are counted from the first baseline, H below the top margin; a field of F lines is H + (F − 1) lines high, and from its foot to the next field's top are (G + 1) lines − H (`fields: Fl Gl`). That distance is also the gutter between two columns, in place of the brand's print gutter. A logo `Nl` high runs from a capital line to the Nth baseline, as a field of N lines does. The grid is rows × F + (rows − 1) × G lines, from the first capitals to the last baseline, and the margin is what it leaves, the same on all four sides.

A sheet's edges have names: `field N top`, `field N foot`, `column N left`, `column N right` (N from 1, a spread's columns counted across both pages), line N's baseline, and `fold`.

Example: 12 fields of 6 lines, 1 apart, at 12 pt with capitals of 2.35 mm are 83 lines; on a page 380 mm high the margin is 15.26 mm and the gutter 6.12 mm.

### Print Area and Fold

`print-area: N` is for a printer that takes no ink near the trim: the paper is the ground there. No ground, photo, rule, logo or letter, including accents and descenders, reaches nearer than N to the trim; a layout keeps its type inside, where need be a line further in. The grid's margin may not be smaller than N.

With `fold: inside` the pages face each other in pairs, odd pages right of the fold, and the inside edge is the fold, not a trim: there the print area reaches the edge. A spread is one sheet with the fold down its middle; what lies across it prints.

### Safe Zone Model

```
┌─────────────────────────────────────┐
│ danger - always cropped by platform │
│  ┌──────────────────────────────┐   │
│  │ crop - may be cropped by UI  │   │
│  │  ┌───────────────────────┐   │   │
│  │  │ comfort - safe reading│   │   │
│  │  │                       │   │   │
│  │  │     content area      │   │   │
│  │  │                       │   │   │
│  │  └───────────────────────┘   │   │
│  └──────────────────────────────┘   │
└─────────────────────────────────────┘
```

### Inset Shorthand

- **1 value:** all sides (`40` → top/right/bottom/left = 40)
- **2 values:** vertical horizontal (`40 80` → top/bottom = 40, left/right = 80)
- **4 values:** top right bottom left (`40 80 50 60`)

### Exclusion Rule

A `.format` file must NOT contain: color values, typography, voice, brand strategy, slot definitions, or composition rules.

---

## Layer 4: Purpose (`.purpose`)

**Cardinality:** Multiple per brand. Can be shared across brands.
**File extension:** `.purpose`
**Filename convention:** descriptive kebab-case (e.g., `daily-bread.purpose`)

The purpose file defines a content type through semantic slots and composes AI context from upstream layers.

### Top-Level Keys

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Unique purpose identifier |
| `name:` | string | No | Display name (derived from id if omitted) |
| `compositions:` | list | Yes | Valid composition IDs for this purpose, at least one: a piece is always one purpose and one composition |
| `use:` | string | No | The kind of use the purpose serves (`use: sign`). The `.brand` must have [`roles`](#roles-kind-block) for it, and each slot's `typography:` names a role of that kind instead of a style. Without `use:`, `typography:` names a style |
| `density:` | enum | No | `light` \| `medium` \| `full` |
| `palette:` | string | No | Color palette strategy (see below) |
| `logo:` | string | No | Id of the logo a new page of this purpose shows. Absent: the implementation picks one of the brand's |
| `illustration:` | string list | No | Illustration ids from the `.brand`, comma-separated. A new page shows one of them. A `.story` page's `illustration:` overrides this list |
| `photo:` | string list | No | Photo ids from the `.brand`, comma-separated. A new page starts with the first one that is [in season](#when-in-season); none in season → no photo. A `.story` page's `photo:` overrides this list |
| `video:` | string | No | Id of one video in the [video library](#logo-name-photo-name-video-name-illustration-name-blocks). A new page starts with it on a format that takes moving pictures. A `.story` page's `video:` decides for that page |
| `bg-prompt:` | string | No | Words for a page that has no picture yet, such as `Show us your loaf`. An implementation may show them in the empty place; they are not part of the page's text. Quotes around them are dropped |
| `scope` | block | No | Narrows the composed upstream |
| `context` | block | No | Adds purpose-specific AI context |
| `voice` | block | No | Purpose-specific writing rules (key-value pairs) |
| `camera:` | bool \| enum | No | `false` hides Take Photo / Upload. `front` \| `rear` overrides the brand's camera `facing:` for this purpose. Default: `true` |
| `scrim:` | `none` \| `paragraph` \| `line` | No | The [scrim](#photo-look-block) under this purpose's text. `none`: no scrim, even when the brand declares one. `paragraph` or `line`: a solid ground behind each paragraph or each line instead of the gradient ([paragraph and line scrim](#paragraph-and-line-scrim)). Absent: the brand's gradient. How dark the gradient gets, and the padding and gap of the grounds, stay the brand's |
| `framing:` | string | No | Id of a brand `framing` block. Photos for this purpose are shot in that module: implementations open the camera on it and may hide the others. Unknown ids are ignored |
| `goal:` | string | No | Id of an identity [`goal`](#goal-name-block) block this purpose serves by default |
| `person:` | `required` | No | Every page of this purpose speaks about a [person](#person-person): a quote, a portrait, a regular's recommendation. A page without one, or with a person who has neither a quote nor a photo, is not posted; `checkStory` reports it |
| `group:` | `required` | No | Every page of this purpose speaks about a [group](#group-group): the band, the estate. A page without one is not posted; `checkStory` reports it |
| `work:` | `required` | No | Every page of this purpose speaks about a [work](#work-work): the bread of the day, the release. A page without one is not posted; `checkStory` reports it |
| `analyze:` | bool | No | Include in photo/video AI analysis. Default: `true` |
| `defaultIcon:` | icon ref | No | Default icon for the icon slot (see [Icon References](#icon-references)) |
| `item ID: SLOTID ...` | string | No | Slots that repeat together on one page (repeatable): `item way: arrow destination time`. A page holds a list of such items, each with its own texts for these slots: the ways of a direction board. The slots are declared as usual; each stands in one item at most. An example writes them in `ID` blocks ([items](#items-in-an-example)), a composition places them in a region with [`repeat: ID`](#regions-mode) |
| `slot SLOTID` | block | No | Semantic slot definition (repeatable): the form of a slot. A purpose without slots is a page without text: its picture or video, and what the composition places besides (the logo) |
| `example` | block | Yes (1+)* | One example page (repeatable): the content of all slots together |

\* Not needed when every slot has a fixed `value:`, or when the purpose has no slots.

### Semantic Slots

The following slot IDs are valid:

| Slot ID | Role |
|---------|------|
| `primary` | Main communicative act (headline, key message) |
| `secondary` | Supporting signal (subline, number, kicker) |
| `detail` | Extended content (body text, list items) |
| `meta` | Contextual information (date, place, caption) |
| `cta` | Call to action |
| `label` | Orientation marker (category badge, tag) |
| `credit` | Attribution the content requires (data source, photo credit) |

These seven names carry a meaning in the language. They travel through the entire stack: a composition places `primary` without knowing what it contains; a purpose defines what `primary` means without knowing where it sits.

A purpose may also name slots of its own. A slot ID is any name of lowercase letters, digits and hyphens that starts with a letter, like `opening-hours`. The seven keep their meaning (`label` is a badge, `cta` an action, `credit` is filled by the implementation or by `value:`); any other name is a plain text or list slot. A purpose's `example` blocks may fill only slots the purpose declares, and a composition places a new name like any other slot. A slot cannot be named like a keyword of the composition language (`logo`, `icon`, `photo`, `flow`, `spacer-*`, `divider-*` and the like): the purpose parser refuses `slot logo`, and a composition refuses to place one.

`credit` is not editorial. It carries what a licence or a source asks to be named: a fixed `value:` (a photographer), or a text the implementation fills (the data source of a value on the page). No example has to fill it, and AI never writes it. It usually gets the brand's smallest style and its own place, apart from `meta`.

### `slot SLOTID` Block

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `label:` | string | Yes | Human-readable slot name |
| `typography:` | string | Yes | Named typography style from `.brand`; a role of the purpose's `use:` kind when the purpose has one |
| `color:` | string | No | Theme slot name (e.g., `text-primary`, `cta`) |
| `scrim:` | `none` \| `paragraph` \| `line` | No | This slot's [scrim](#paragraph-and-line-scrim), over the purpose's `scrim:`. Absent: the purpose's |
| `maxLength:` | int | Yes | Character limit. The hard limit: layouts are built for it |
| `words:` | range | No | Editorial word range, `N` or `MIN..MAX` (e.g. `3..8`). Guidance for writing and review on top of `maxLength` |
| `sentences:` | range | No | Editorial sentence range, `N` or `MIN..MAX` |
| `value:` | string | No | Fixed text, never AI-generated or shuffled. The slot takes no example text. A bare `value:` takes the text on the 4-space lines below it, one line each (since v0.62) |
| `editable` | bool | No | When `false`, slot is locked (no user editing in any mode). Default: `true` |
| `write-in: true` | bool | No | A person fills the slot (a name, a date, a number), usually in a [write-in field](#elements-on-cells). It is empty until then: no example has to fill it, and AI never writes it |
| `fit:` | role name | No | Lab. Where the page doesn't hold, the slot may get smaller, down to the capitals of that role (a role of the kind the purpose's `use:` names, in the `.brand`'s [`roles`](#roles-kind-block)). Absent: the slot keeps its size |
| `breaks:` | `name` \| `text` | No | Lab. The line breaks the slot's text takes. `text`: no break after a word that ends in a hyphen (`Tier- und`), none before a hyphen that starts a word, `QR-Code` stays whole. `name`: a name that may take two lines and never shrinks: one line where it fits, else two of about equal length, broken at a space, after a hyphen or at a soft hyphen; a line break in the text forces one |
| `type:` | enum | No | `text` (default) or `list` |
| `override:` | block | No | Typography property overrides (4-space indent) |

A slot block describes form only: limits, typography, colour. Its content comes from the purpose's [`example`](#example-block) blocks.

#### `type: list` Sub-Block (4-space indent)

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `maxItems:` | int | - | Maximum items |
| `maxLength:` | int | - | Max characters per item, without its `[ID]` prefix |
| `marker:` | enum | `none` | `none` \| `counter` \| `icon` (item marker) |
| `defaultIcon:` | icon ref | - | Icon for items without an `[ID]` prefix (`marker: icon` only) |
| `iconOnly:` | bool | `false` | Icons only, no text (implies `marker: icon`) |
| `iconGap:` | float | `0.4` | Gap between marker and text (em) |
| `iconSize:` | float | `1` | Size of an icon marker (em of the list's text; `marker: icon` only) |
| `direction:` | enum | `vertical` | `vertical` \| `horizontal` |
| `itemGap:` | float | `0.5` | Gap between items (em) |
| `columns:` | int | `1` | Grid columns (1–6) for a vertical list, filled row by row; `itemGap` is the gap between rows and columns |
| `labels:` | enum | `none` | `none` \| `above`: each item is `Label: value`, the label set small above the value \| `below`: the value first, the label under it (an event's name over its date and place) |
| `labelSize:` | float | `0.7` | Label size relative to the item text (`labels: above` or `below`); `1` sets both the same size |
| `divider:` | enum | `none` | `none` \| `hairline`: a line between grid columns (`columns:` 2 or more) |

**Markers:** `counter` numbers the items with the brand's [`counter`](#counter-block) component. `icon` puts an icon from the brand set before each item; an item in an example can name its icon with an `[ID]` prefix, otherwise `defaultIcon:` applies.

```yaml
slot detail
  label: Stops
  typography: body
  type: list
    maxItems: 3
    marker: icon
    defaultIcon: pin

example
  detail:
    [shop] Shop at the market
    Bakery at the station
    Weekly market, Saturday
```

**Fact grids:** `columns:` and `labels: above` together set short facts as a grid, e.g. the facts of the day along the bottom of a photo. With `labels: above` an item splits at its first colon followed by a space: `Wind: 4 Bft` shows "Wind" small above "4 Bft". A time like `07:21` has no space after its colon, so it stays in the value. In a grid every item must have a label. In one column only the first one must: an item without a label continues the item above it, as a further line of its value with no item gap between, so a value can run over several lines (an address and the week's opening hours, below). Inline markup works in both parts (`Wind: **4 Bft**`).

```yaml
slot detail
  label: Facts
  typography: body
  type: list
    maxItems: 4
    columns: 2
    labels: above
    divider: hairline

example
  detail:
    Today: **Saturday**
    Open: **8 to 14**
    Fresh: **Rye loaf**
    Sunset: **16:54**
```

```yaml
slot detail
  label: Visit
  typography: body
  type: list
    maxItems: 6
    labels: above

example
  detail:
    Address: Quay 3, Harbour Town
    Hours: Mon–Fri 8 AM–6 PM
    Sat 9 AM–2 PM
```

On a `.story` page the same slot can take the place's facts: `Hours: {week-hours}` gives one item per line of the week, and the lines after the first continue the `Hours` item.

`[ID]` prefixes and `defaultIcon:` require `marker: icon`. `columns:` needs a vertical list. Implementations warn when an `iconOnly` list has fewer brand icons than `maxItems`. `icons: true` is deprecated and reads as `marker: counter`.

#### `override:` Sub-Block (4-space indent)

Any typography property can be overridden: `weight`, `size`, `opsz`, `lineHeight`, `letterSpacing`, `italic`, `uppercase`, `autofit-min`, `autofit-max`, `autofit: none`, `textAlign`, `hyphenate`, `trim`, `wrap`, `balance-shrink`. `lineHeight` reads a multiplier or a percentage (`1.1` or `110%`), as in the brand's styles.

`hyphenate` sets how a slot may hyphenate (German syllables):

| Value | Meaning |
|-------|---------|
| `true` (or bare `hyphenate`) | Hyphenate freely: lines may end at any syllable. For body text, to even out the rag or justification. |
| `fit` | Last resort for autofit slots: shrink until the longest word fits, and hyphenate a word only if it still doesn't fit at `autofit-min`. For headlines. |
| `false` (default) | Never hyphenate. Implementations never break inside a word; an autofit slot shrinks below `autofit-min` if a word doesn't fit otherwise. |

### `example` Block

One example page: the texts of all slots, written together about one topic. A page always has one purpose, one goal and one topic, so its texts belong together. Implementations fill a new page from one example and swap whole examples, never single slot texts from different examples.

```yaml
example
  topic: The rye loaf that is back on Saturdays
  goal: regulars
  label: Fresh today
  primary: Rye loaf
  secondary: 750 g · €5.80
  detail:
    Rye 1150
    18 hours of fermentation

example
  topic: Christmas stollen, baked from late November
  when: christmas
  label: Advent only
  primary: Butter stollen
  secondary: 1 kg · €24
  detail:
    Butter from the region
    Matured for three weeks
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `topic:` | string | No | What the page is about, one sentence. Becomes the page topic, which people can change and which guides AI writing and review |
| `goal:` | string | No | Id of an identity [`goal`](#goal-name-block) block. Overrides the purpose `goal:` for this page |
| `when:` | string | No | Name of a [`.time`](#time-time) entry: a window or a season. The example is only picked [in season](#when-in-season) |
| `work:` | string | No | Id of a [`.work`](#work-work) the example is about. The example is only picked while the work is [in season](#in-season), and the page gets the work's variables |
| `SLOTID:` | string | Yes (1+) | Text for a declared slot. A bare `SLOTID:` takes the following 4-space lines: list items, or line breaks in a text slot. An empty line between two of them is a paragraph break in a text slot (several count as one); between list items it is only spacing |

**Rules:**
- Slot keys must be slots the purpose declares. A slot with `value:` takes no example text.
- An example may leave a slot out (the slot stays empty on that page), but every slot without `value:` or `write-in: true` must be filled by at least one example.
- `maxLength`, `words:` and `sentences:` apply to example texts as they apply to any text in the slot.
- An example text may contain [variables](#variables). They fill from the brand's only place, the `.time` and the example's `work:`; an example names no person and no group, so their variables have nothing to fill from. `checkFiles` reports a variable that cannot be filled.
- AI writing produces whole pages in this shape, never independent variants per slot.

#### Items in an example

A purpose with [`item`](#top-level-keys-2) lines lists a page's items in the example, in order: a bare `ID` line at 2 spaces, its slots' texts below it at 4 (a bare `SLOTID:` takes the following 6-space lines).

```yaml
item way: arrow destination time

example
  topic: Ways from the market square
  here: Market square
  way
    arrow: ←
    destination: Harbour
    time: 3 min
  way
    arrow: →
    destination: Museum
    time: 5 min
```

An item's slots are written only in its blocks, every other slot only outside them. A slot counts as filled when an item of some example fills it.

In a story's example an item block may also name the item's photo, `photo: ID`, one `.brand` photo. It is no slot: the purpose declares nothing for it, and a region that says [`photo: item`](#items-down-columns) shows it above the item.

**Deprecated: slot `samples:`.** Files written before `example` blocks list texts per slot (`samples: A | B` or multi-line `- ` entries, with a trailing ` @name` window marker). Parsers still read them, pair the samples by position into examples (`@name` becomes `when:`) and warn. Implementations should show the warning to the people editing the brand. A purpose with `example` blocks must not also have slot `samples:`.

### Icon References

`defaultIcon:` values and `[ID]` list prefixes reference icons:

| Form | Resolves to |
|------|-------------|
| `quote` | The brand set's `quote`; if the set has none, the Phosphor icon `quote` |
| `phosphor:quotes [WEIGHT]` | The Phosphor icon `quotes`, skipping the brand set |
| `map-pin bold` | Weight applies when the reference resolves to Phosphor |

Ids are kebab-case. Implementations warn when a reference resolves nowhere.

### `scope` Block

Selects a relevant subset of the composed upstream (`.identity` + `.brand` resolved together) for this content type. It narrows, but does not add.

| Key | Type | Description |
|-----|------|-------------|
| `audience:` | list | Audience IDs to include from `.identity` |
| `pillars:` | enum | `primary` \| `secondary` \| `all` (pillar scope) |

Voice rules (`always`, `never`) from `.identity` are always included. Purpose-specific voice overrides live in the `voice` block on the purpose.

### `context` Block

Adds only what is genuinely specific to this content type, what cannot be derived from identity or brand. Written as free-form text, indented under the block header.

**The test for what belongs here:**
- Sounds like voice guidance → belongs in `.identity`
- Sounds like a production parameter → belongs in `.brand`
- Appears across 3+ purpose files → belongs upstream
- Is genuinely slot-level and content-type-specific → belongs here

```yaml
context
  primary is the bread name, 1-3 words.
  secondary is the weight ("750 g") or slice count.
  meta is one sentence: what makes this bread specific.
```

### `voice` Block

Purpose-specific writing rules as key-value pairs (2-space indent). These are operationalized constraints for AI text generation — not voice strategy (that lives in `.identity`), but concrete rules for this content type.

```yaml
voice
  number-format: digit
  headline-pattern: noun-first
  sentence-max: 8
```

Common keys: `number-format` (digit | word), `headline-pattern` (noun-first | verb-first | any), `sentence-max` (max words per sentence). Keys are not fixed — any key-value pair is valid. The AI agent receives them as-is.

### `palette:` Field

Determines which color palette to use for this purpose. The brand defines available themes (in `.brand` theme blocks); the purpose decides which one to use.

| Value | Behaviour |
|-------|-----------|
| `dynamic` | Derive colors from photo analysis (default when omitted) |
| `<ThemeName>` | Always use this named theme (e.g. `palette: Basic`) |
| `rotate <T1>, <T2>, ...` | Cycle through named themes on shuffle |
| `family <Name>` | Use a color family: its curated pairs, or pairs generated within its reach when the brand is guided |
| `strong` | The strong pair (`strong:`) of the color family: the family in season, or the one chosen for the page or story (v0.70). A page whose purpose asks for it takes it wherever it stands in a story, not the colours the story starts with; a page's `theme:` wins over it. `checkFiles` warns when no family, or a family with a `season:`, names none |

```yaml
palette: dynamic          # photo-derived colors (default)
palette: Basic            # always use the Basic theme
palette: rotate Basic, Warm   # alternate between two themes
palette: family Winter    # pairs of the Winter color family
palette: strong           # the family's strong pair
```

When `palette` is absent, behaviour is `dynamic` — colors are derived from the photo when one is present, or randomized when no photo is set.

### Exclusion Rule

A `.purpose` file must NOT contain: color values (only named theme slots), absolute positions, canvas dimensions, or full voice/strategy (only filtered references).

---

## Layer 5: Composition (`.composition`)

**Cardinality:** Multiple. The most reusable layer, with no brand-specific information beyond format ids in `on FORMAT:` lines (see [Distances per format](#distances-per-format) and [Width of an anchored flow](#width-of-an-anchored-flow)).
**File extension:** `.composition`
**Filename convention:** descriptive kebab-case (e.g., `editorial.composition`, `panel.composition`)

The composition file describes how slots are arranged on the canvas. It knows slot names and their spatial relationships. Nothing else, with one exception: an anchored flow may name format ids in `on FORMAT:` lines, for its distance or width on that format only.

### Top-Level Keys

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Composition identifier |
| `name:` | string | No | Display name (derived from id if omitted) |
| `mode:` | enum | No | `grid` \| `flow` \| `regions` (inferred from structure if omitted) |
| `image:` | string | No | Background image placement (default: `full`) |
| `logo:` | string | No | Logo placement |
| `icon:` | string | No | Icon placement |
| `illustration:` | string | No | Illustration placement (anchor, fit, scale) |
| `sticky: POSITION [SIZE]` | block | No | Sticky bar (flow mode, repeatable) |
| `flow: [TYPE] [PROPS]` | block | No | Flow region (flow mode); one plain flow, or several anchored flows |
| Slot placement lines | - | Yes (grid mode) | Grid slot placements |

### Grid Mode

Explicit row/column placement. Each slot is a single line:

```
SLOTID  row N  cols N--M  ALIGN [VALIGN]
```

- **SLOTID:** `primary`, `secondary`, `detail`, `meta`, `cta`, `label`, `credit`
- **Row:** numeric (1-based) or keyword (`top`, `center`, `bottom`)
- **Cols:** range `N--M` (1-based)
- **Align:** `left` \| `center` \| `right`
- **Valign** (optional): `top` \| `center` \| `bottom`

```yaml
# editorial.composition - grid mode
id:    editorial
mode:  grid
image: full
logo:  top left

label      row 1  cols 3--3  left
secondary  row 2  cols 1--4  left center
primary    row 3  cols 1--4  left
meta       row 6  cols 1--2  left center
cta        row 6  cols 3--4  right bottom
```

### Regions Mode

A printed piece: regions on the format's grid. The format's `grid: R C` gives R fields (equal heights) and C columns; the brand's `print` block gives the margin, the gutter (between fields and between columns) and the unit x. The format must be in mm and the brand must name `x:`. On a [spread](#spreads) the composition counts 2 × C columns across two pages of the format, each between its own margins.

```
id: direction-sign
name: Direction sign
mode: regions
image: none

region head
  fields: rest
  logo: top left
  place: sender top 7-12
  group: kicker word
  stack: field 2
  fit: word

region foot
  fields: content
  place: note top 1-5
  place: code bottom 1-5
  place: arrow bottom right 6-12
  group: note
  stack: neighbour 1.5x
  baseline: arrow
  size: code 2.8x
  size: arrow 13.7x
```

| Key | Description |
|-----|-------------|
| `region ID` | Opens a block (lowercase-hyphen id). Regions stand top to bottom in the order written |
| `fields: content` | As many whole fields as what the region holds needs, at least one. Decided when the piece is laid out: its slots in the sizes they are given, nothing reaching past the region |
| `fields: rest` | The fields the other regions leave. A composition with `content` regions has exactly one `rest` region |
| `fields: A-B` | The format's fields the region spans (or `A`), 1-based. Ascending, contiguous, from 1, no overlap; the last region ends on the format's last field. Binds the composition to formats with that many fields; numbers and `content`/`rest` don't mix |
| `line: Nx` | Instead of `fields:`: a line without fields of its own, N x tall (a sender, a foot line). It stands on the edge of the fields of the region above it (the first region: below it), the last line on the bottom margin, and takes its height from that region, a gutter apart. Not with `stack: field` |
| `box: A-B Nmm Nx` | The region's slots in an outlined box across columns A to B: its line in mm, the space between line and text in x. As tall as what it holds, on the region's bottom edge |
| `photo: A-B` | The page's photo across columns A to B and the region's full height, inside the margins, on one side of the region (from column 1 or to the last). The slots stand on the other columns |
| `photo: item` | With `columns:`: each item's own photo stands above its slots, as wide as its column, in the photo's ratio: see [items down columns](#items-down-columns) |
| `logo: top\|bottom left\|right` | The brand's print logo in that corner of the region. At most one region per composition |
| `place: SLOT top\|bottom [left\|right] A-B` | The slot stands on the region's top or bottom edge, aligned left (default) or right, across columns A to B (1-based). Repeatable; a slot is placed once |
| `group: SLOT ...` | Lines that belong together; the distances between them follow the brand's spacers. A grouped slot no `place:` names stands across the region's columns. Needs `stack:` |
| `gap: Nx` | With `group:`: the distance between every two neighbours of the group, from the upper one's baseline to the capitals of the lower one: one of the print spacers, in place of the spacers rule. Not with distances in `group:` itself, nor with `columns:` |
| `stack: field N` | The group's first capitals stand on the top edge of the region's field N, counted from its first. Not in a `content` region |
| `stack: neighbour [Nx]` | The group's last baseline stands above what stands below it in its columns, at the distance the spacers rule gives, or at the named print spacer N x |
| `baseline: SLOT ...` | The slot's last baseline stands on the region's bottom edge |
| `fit: SLOT ...` | The slot's type as large as its longest line fills its columns |
| `size: SLOT Nx` | The height of the slot's capitals in x, whatever its role says. Like a role, it counts capitals, not the em |
| `size: SLOT like OTHER` | The slot's type as large as OTHER's, a slot of the same region (an arrow as large as the word beside it, which `fit:` sizes). OTHER takes no size from a third slot this way |
| `repeat: ITEM` | The region stands once per item of the page's list (an [`item`](#top-level-keys-2) of the purpose), in order, each time with that item's texts and in its own fields: `fields: content`, no `logo:`. Its slots are that item's; no other region places them. A `fit:` slot is one size in every item, the smallest any of them needs. With `columns:` it may name several items (`repeat: text checklist facts`): the page's items of those kinds flow down the columns together, in the order the page writes them, each with its own slots |
| `columns: A-B C-D ...` | With `repeat:`: the region's columns, side by side, two or more. The items flow down them instead of each taking fields of its own: see [items down columns](#items-down-columns). The region fills its fields (`rest` or `A-B`) and groups nothing. A slot it places stands at the foot of the columns it covers (`place: qr bottom right 11-12`), inside one or across whole ones: those columns' items end above it |
| `break: entries` | With `columns:`: an item breaks between its list's entries where a column is full, instead of moving on whole: see [items down columns](#items-down-columns) |
| `break: lines` | With `columns:`: as `break: entries`, and an item's running text, its last slot, breaks between its lines: see [items down columns](#items-down-columns) |
| `balance: columns` | With `columns:`: the items are shared out so the columns end about level, instead of each column filled before the next starts: see [items down columns](#items-down-columns) |
| `rule: Nmm Nx` | A line across the region above what it holds: its thickness in mm, and the space between the line and the capitals below in x. In a region with columns a line above each item, across its column, the same space between the item above and the line |

#### Elements on cells

Beside the regions, or without any, a composition places elements on rectangles of cells: columns by fields.

```
id: shelf-page
name: Shelf page
mode: regions
image: none

on 1-7 / 1-6: photo shelf
on 8-12 / 3-6: photo detail
on 1-12 / 8-11: color sand
on 2-6 / 9-11: text title 2l lead inset 1l
on 7-11 / 7-11: cutout jar center
on 1-12 / 1-12: mark frame borderless
on 1-4 / 12: logo bottom left
```

`on A-B / C-D: ELEMENT [RELATION ...] [breaks RULE ...] [as NAME]` puts one element on columns A to B and fields C to D (or one of either, `A`), 1-based; on a [spread](#spreads) the columns count across both pages, and an element may lie across the fold. Its edges are the cells': left and right on the columns', top and foot on the fields' (with [type edges](#line-grid) a capital line and a baseline).

| Element | Description |
|---------|-------------|
| `photo KEY` | The story's photo `KEY` ([`photo KEY:`](#page-block-1)) cropped to fill the cells |
| `cutout KEY [left\|center\|right]` | The story's photo `KEY`, one with a transparent ground, placed by what is drawn on it, not by the file's edges: as large as fits the cells, its lowest ink on their foot, its ink on the left column edge (default), centred, or on the right one |
| `color NAME` | The brand colour `NAME` filling the cells. A text or logo element whose cells lie within a colour block written before it stands on that colour: the brand's contrast rule gives it its colours, as on a page's plain `background:` |
| `items NAME ... [down\|across] [...]` | The page's items of these kinds, flowing in the cells: see [items on cells](#items-on-cells) |
| `text SLOT [Nl] SLOT ... [top\|middle\|bottom] [left\|center\|right] [inset Nl]` | The slots one below the other, the first one's capitals on the cells' top (default) or the last one's baseline on their foot; with `middle` the slots that have text stand as one block, from the first one's capitals to the last one's baseline, halfway between top and foot (on the nearest line of a line grid); between two slots the distance named in lines, else the brand's spacers. `inset Nl`: N lines in from the cells' top and foot; in from a side is a column. After a slot's name: a [part](#a-marked-part-of-a-text) of its text (`SLOT.mark`), `role NAME`, a [`size`](#size-from-the-grid) |
| `mark NAME [top\|bottom] [left\|center\|right] [color NAME] [size Nx]` | The brand's drawing `NAME`, an SVG (a frame, a stamp, an ornament), as large as fits the cells, centred in them unless a side or an end is named; with `size Nx` at that height in the piece's x, which has to fit the cells. Drawn in the page's text colour, or with `color NAME` in that brand colour. `borderless` runs its cells on the sheet's edge to the trim, so a drawing made at the page's size frames it |
| `text SLOT field [color NAME] [ink NAME] [radius Nmm]` | The cells are a **write-in field** of that one slot: a box in the brand colour (none: no box), its corners rounded by `radius`, its text written in the brand colour `ink` names (none: the text colour the brand's contrast rule gives on the box). The slot's text stands in it, on one line, in the middle of its height, on the side the element names; without text the field stays blank, to be written in by hand |
| `text SLOT … field OTHER Wmm Hmm [color NAME] [ink NAME] [radius Nmm]` | An **inline field**: where `SLOT`'s text says `{field OTHER}`, a field `W` wide and `H` high stands in the line, holding slot `OTHER` in the sentence's type. The line breaks around it as around one word |
| `logo [top\|bottom] [left\|center\|right] [color NAME] [size Nx\|logo]` | The brand's print logo as large as fits the cells, or at a height of its own (`size 4x`, in the piece's x; `size logo`: the logo height of the piece's kind), in that corner of them; a height that doesn't fit the cells is an error (`center`: in the middle of that edge). `color NAME`: drawn in that brand colour instead of the one the brand's contrast rule gives it (on a colour block, the rule's choice). The logo stands once in a composition, in an element or a region |

```yaml
on 2-11 / 10-12: text member center field color sand radius 1mm
on 2-11 / 14-15: text joined center field date 40mm 10mm color sand   # joined: Member since {field date}
on 2-4 / 30: text number field
```

Elements lie over the regions, in the order written: a later one covers an earlier one. They avoid nothing, neither each other nor a region's content, and cells nobody takes stay empty. A slot is placed once, by an element or by a region, whole or each part of it once. An element is known by its name, which is unique in the composition: its photo key, its colour, its mark, its first slot, or `logo`; `as NAME` names it otherwise. Implementations expose where each element stands by that name. [Relations](#relations-between-elements) and [declared breaks](#rules-and-declared-breaks) are below.

##### Items on cells

```
on 1-12 / 7-12: items coffee across columns 1-4 5-8 9-12 gap 0l 4l cutout item 3 fields
on 1-12 / 1-4: items step columns 1-4 5-8 9-12 balance rows rule 0.5mm 1l
```

`items NAME ...` sets the page's items of these kinds (an [`item`](#top-level-keys-2) of the purpose; several kinds in the order the page writes them) in the element's cells. It is an element like any other: it stands in the order written, takes [relations](#relations-between-elements) and [declared breaks](#rules-and-declared-breaks), is checked against the grid, and each item that stands within a colour block written before it takes that colour's contrast, item by item. The items flow as in a region with [`columns:`](#items-down-columns), with the same meaning of a column, a rule, a break, a balance and `continues: true`; the words stand on the element's line, after the names:

| Word | Description |
|------|-------------|
| `down` | Default: the items stand one below the other, a column filled before the next |
| `across` | The items run along a row, the first to the last column, then along the next row. The items of a row start on shared lines, slot by slot, and no item breaks |
| `columns A-B C-D ...` | Two or more columns side by side, counted as the sheet's, within the cells. Without: one column, the cells' width |
| `gap Nl Nl` | The distance inside an item between its slots, and between two items (or rows) |
| `rule Nmm Nl\|Nx` | A line above each item across its column, and the space below it |
| `balance rows\|columns` | As [`balance:`](#items-down-columns); not with `across`, which is rows |
| `break entries\|lines` | As [`break:`](#items-down-columns); not in rows |
| `photo item` | Each item's own photo (`photo:` in its block) above its slots, as wide as its column, uncropped |
| `cutout item N fields [left\|center\|right]` | Each item's own photo, one with a transparent ground, on N fields at its head, placed by its ink: its lowest ink on their foot, on the column's left edge (default), centred, or on the right one. The slots start on the next field; every item and row starts on a field. An item without a photo leaves the fields empty |

What doesn't fit goes on to a page that continues this one, else the composition doesn't hold. The element is named by its first item; a kind of item flows in one element or region. Nothing else is placed at the foot of its columns: a slot that stands there is a text element of its own.

A [region](#regions-mode) that repeats with `columns:` flows items the same way. What sets the two apart is the rectangle: a region takes its fields from what it holds (`content`, `rest`) and so travels between formats, and it lies under the elements, without contrast or relations; an element stands on the cells written. A piece on fixed fields says `on ...`.

##### Relations between elements

Cells say most of it: what starts with another element takes its first field, what ends on its foot its last, a text split around a picture is its [parts](#a-marked-part-of-a-text) on the cells above and below it. For what cells can't say, an element names a line or an element written before it:

```
on 3-6 / 3-8: cutout jar left
on mirror jar: cutout cup
on 9-12 / 3-6: cutout lid center center-x sand right breaks overlap
on 1-4 / 9: text title
on 5-8 / 9: text lead baseline title
```

| Relation | Description |
|----------|-------------|
| `on mirror NAME: ELEMENT` | In place of the cells: those of `NAME`, reflected at the sheet's middle (on a spread the fold): its fields, its columns counted from the other side. A cutout, text or logo without a side of its own takes the other side of `NAME`'s, so a cutout hangs from its other edge and a text is set from the other side. A text or logo without an end of its own (`top`, `bottom`) keeps `NAME`'s. A picture is never flipped. `NAME` is not centred across |
| `center-x LINE`, `center-y LINE` | A photo, cutout or color (`center-y` a mark too) is moved off its cells, keeping their size, until the middle of what it shows (a cutout: of what is drawn) lies on the line: `page` (the sheet's middle), `fold` (`center-x` only, on a spread), or `NAME left\|right\|center\|focus` across, `NAME top\|foot\|center\|focus` down; `center-y` also `between A B`: halfway between the foot of A and the top of B, each an element written before or a slot a region places (its capitals to its last baseline) |
| `focus-x LINE`, `focus-y LINE` | A photo stays on its cells and its picture is placed in them so that its focus lies on the line, one of the same lines. Where filling the cells (with the story's `zoom`) doesn't leave room for that, the picture is drawn as much larger as it needs, never smaller. On the axis it doesn't name, the focus comes to the cells' middle as near as the picture still fills them. The line lies within the cells, and a focus on the picture's own edge reaches no line inside them: both don't hold. Not with `center-x` / `center-y` of the same axis |
| `on turn NAME: ELEMENT` | As `on mirror`, turned half round about the sheet's middle: the columns counted from the other side and the fields from the other end. A text or logo without a side or end of its own takes the other ones, a cutout the other side. Nothing it shows is turned |
| `borderless` | A photo, color or mark runs on to the trim at each side whose cells lie on the sheet's outermost column or field (on a spread: the outer columns); the other sides stay on its cells. At least one side lies on the edge. Whatever reaches the trim prints on into the format's `bleed:`. Not with `center-x` / `center-y`, and not on a format with a print area, where no ink comes near the trim |
| `baseline NAME` | The first baseline of a text or items element stands on the first baseline of the text or items element `NAME`; its cells give its columns. A text takes no `top` or `bottom` with it |

The focus is the story's, the point of a photo that carries its subject (`photo KEY: ID focus X% Y%`; without it the photo's middle). `NAME focus` makes it a line: of a photo, where that point of its picture lies as laid out; of a cutout, that point of its file. The story says where the subject is in the picture, the composition where it lies on the page:

```
on 1-12 / 5-9: photo cover focus-x page
on 9-12 / 3-8: photo detail
on 1-4 / 6: color sand center-y detail focus
```

###### Across facing pages

In a document folded on its pages' inside edge (`fold: inside`), pages 2 and 3, 4 and 5 and so on lie open side by side without being a [spread](#spreads): each its own page with its own composition. An element of the **second** of the two (the right page) may relate to an element of the first, written in the composition of the page before:

```
on turn facing scene: photo scene
on mirror facing roaster: color sand
on 1-6 / 6: text title baseline facing title
on 1-12 / 8-12: items step across columns 1-4 5-8 9-12 rows facing area
```

| Relation | Description |
|----------|-------------|
| `on mirror facing NAME: ELEMENT` | The cells of the facing page's element `NAME`, reflected about the fold: the same fields, the columns counted from the other side of the page. Sides as with `on mirror` |
| `on turn facing NAME: ELEMENT` | Those cells turned half round about the fold's middle: columns from the other side, fields from the other end. Sides and ends as with `on turn` |
| `baseline facing NAME` | The first baseline on the first baseline of the facing page's text or items `NAME` |
| `rows facing NAME` | Items that set rows (`across`, `balance rows`): each row starts where the same row of the facing page's items `NAME` starts, as far as both have rows. A row that would have to start higher than the items above it end doesn't hold |

The facing page's composition is the one its story page names. `checkFiles` reports a relation on a page that faces no page, or only the one after it; a format without `fold: inside`; and a name the facing composition doesn't have. A spread faces no page. An implementation checks every facing relation on the pair as laid out and reports one that doesn't hold (`facing`); like the print area it can't be declared away.

##### Rules and declared breaks

On a format with a line grid every piece keeps these rules; an implementation reports what breaks them:

| Rule | What it asks |
|------|--------------|
| `columns` | An edge that is set (a photo's or block's sides, the side a text is set on, the side a cutout or logo hangs from) lies on a column edge, the fold or the sheet's edge |
| `lines` | A top lies on a capital line or a field's top, a foot or a baseline on a line (a cutout: its lowest ink). A text whose leading is a number of lines and a half meets the grid with every second baseline |
| `cells` | What an element shows stays inside its cells |
| `overlap` | No element crosses another's bounds. Lying wholly on a photo or block below it is no crossing |
| `fold` | Nothing lies across a spread's fold |

An element that breaks a rule on purpose says so: `breaks RULE ...`, after its relations (`on 1-24 / 2-5: photo wide breaks fold`). What it says is reported as a break, what breaks a rule undeclared as an error, and so is a declared break that doesn't happen. For `overlap` either of the two elements may declare it. The one rule outside this list can't be declared away: nothing prints outside the format's [print area](#line-grid). A relation moves an element, it declares nothing: an edge on the axis it moves is its relation's to place, whatever else it crosses is a break of its own.

#### Size from the grid

A display text can take its size from the grid instead of from its style: on an element's text line after the slot's name (`text title size caps 1 field`), or in a region as `size: SLOT ...`.

| Size | Description |
|------|-------------|
| `size caps N field(s)` | The capitals as high as N fields: from a field's capital line to the Nth field's foot. Lines as written (a word that doesn't fit moves on), one baseline per N fields: the line pitch is the capitals plus the distance between two fields |
| `size caps Nl` | The same by lines of the [line grid](#line-grid): the capitals from a capital line to the Nth baseline; line pitch the capitals plus the distance between two fields |
| `size fit` | The ink of the widest written line spans the columns exactly, from the first letter's ink to the last's, without side bearings. The text stands alone in its element, set left; a region fits the columns its slot is placed on |
| `size fit fold gap` | As `fit`, on a [spread](#spreads) and across its fold: the spacing of the letters on each side of one gap between two letters is evened out so that the fold lies in the middle of that gap. Elements only |

The size snaps to the grid. With `caps` it is the size whose capitals have exactly that height. With `fit` on a line grid it is the nearest size whose capitals are a whole number of lines high (from a capital line to a baseline), and what that leaves to the width goes evenly between the letters, so capitals, baseline and both ink edges all lie on the grid; a line of a single letter, and a format without a line grid, keep the exact size and stand with the baseline on a line. Letters are never stretched. Without `fold gap`, an implementation reports where a text across a fold is crossed by it.

Text sized from the grid stands with its ink on the alignment edge, as `trim: cap side` sets it: side bearings are taken out, so a line set left starts exactly on its column's edge. A grid size doesn't shrink to fit: where it doesn't hold, the composition doesn't hold.

#### A marked part of a text

A story marks one part of a slot's text between `==`: `We sell very, ==very== good bread`. An element places a part of that text apart from the rest, by the part's name:

```
on 1-6 / 6: text lead.before bottom
on 1-12 / 7-9: text lead.mark role statement size fit bottom
on 1-6 / 10: text lead.after
```

`SLOT.before`, `SLOT.mark` and `SLOT.after` are what stands before the mark, the marked words and what follows. Each is set in the slot's role unless the line says `role NAME`, another role of the purpose's kind of use, for it; a part takes `size` like a whole slot. A composition that places any part places all the page's text has: a part with text and no element is an error, and so is a page that marks nothing. Wherever a text is shown without a composition that places its parts (another composition, a caption, a list), the signs are gone and it reads as one text. `==` marks a part only where it opens and closes on a character that is no space; a text marks one part at most, and `maxLength` counts it without the signs.

#### Distances in lines

On a format with a [line grid](#line-grid):

| Key | Description |
|-----|-------------|
| `group: SLOT Nl SLOT ...` | The distance between two neighbours of the group, where the composition names it; the others follow the spacers |
| `stack: neighbour Nl` | The group stands N lines above what stands below it |
| `rule: Nmm Nl` | The distance from the line to the capitals below |
| `gap: Nl Nl` | With `columns:`: the distance inside an item between its slots, and between two items |
| `line: Nl` | A line region N lines high on the edge of its neighbour's fields, without a gap: a caption directly under a photo that ends where it starts |
| `logo: top\|bottom left\|right Nl` | The logo N lines high instead of the brand's `logo-height:` |

`balance: rows` (with `columns:`, in any format) sets the items in rows across the columns: they flow down the columns in order, each column taking as many (the last may take fewer), and the items of a row start on shared lines, slot by slot, so their rules run as pairs. An item's own photos stand on one foot. No item breaks; rows that don't fit the region don't hold.

#### Items down columns

```
region months
  fields: rest
  repeat: month
  columns: 1-4 5-8 9-12
  rule: 0.8mm 0.5x
```

A region with `columns:` sets the page's items one below the other down its first column, and when the column is full, on down the next: a column is filled before the next starts. Inside an item its slots stand in the order the purpose's `item` line names them, a line apart by the brand's spacers; two items stand the distance between groups apart. A region that repeats several kinds of item sets them in the order the page writes them, whatever their kind: a text, then a checklist, then facts, each in its own slots' sizes and forms.

An item breaks where its list does: a list slot between two of its entries, never inside one (with `labels: above` or `below`, a line without a label belongs to the entry above), and only when the item is longer than a column: an item that doesn't fit what is left of a column moves on whole to the next. With `break: entries` it breaks wherever a column is full, which fills the columns closer: a long list of many short items. Where it breaks, two entries at least stand on either side of the break, so no entry stands alone in a column. What stands before the list, a month's name, stays with the list's first entries and is not repeated where the list goes on: the next column starts with the next entry. An item without a list, or one whose first entry doesn't fit what is left of a column, starts the next column whole.

With `break: lines` an item's running text breaks between its lines wherever a column is full. The running text is the item's last slot, the one its `item` line names last, where that is a text, not a list: of `item article: headline lead body` the `body`. What stands above it, headline and lead, stays together with its first lines and is not repeated: the next column goes on with the text. Two lines at least stand on either side of a break, and a break inside a paragraph (paragraphs are parted by an empty line) leaves two of its lines at least on either side, so no line stands alone at a column's foot or head: a paragraph of three lines is not broken. A break between two paragraphs drops the empty line there. An item whose text can't break where the column is full moves on whole to the next; one that doesn't fit an empty column even so doesn't hold. Lists break between their entries as with `break: entries`. A `break:` is one of the two.

```
region story
  fields: rest
  repeat: article
  columns: 1-4 5-8 9-12
  break: lines
```

With `photo: item` an item may show a photo of its own, the one its block in the story's example names (`photo: ID`). It stands above the item's slots, below its rule where the region has one, as wide as the item's column and in the photo's own ratio, nothing cropped; the slots start the gutter below it. An item without a photo has none: no placeholder, no gap. The photo is part of the item: it counts for the room the item takes, it never stands alone at a column's or page's foot but moves with at least what stays of the item's first slot, and where an item breaks it stands with the first part only. A photo too tall for a column together with that doesn't hold.

```
region story
  fields: rest
  repeat: article
  columns: 1-4 5-8 9-12
  photo: item
  break: lines

example
  page 1
    article
      photo: loaves
      headline: The rye week
      body: Three breads from mild to dark.
```

With `balance: columns` the columns are as short as they can be while every item still fits in them: the items flow as above, down columns of that height, so the columns end about level and the last one isn't left half empty. Items and breaks follow the same rules. What doesn't fit in the region's full height is the page's rest as before; balancing never leaves out an item the columns could take.

A slot the region places (`place: SLOT bottom ...`) stands at the foot of the columns it covers, inside one or across whole ones; slots on the same columns stand one below the other in the order written, a line apart, the last one's last baseline on the region's bottom edge. Those columns end above them, the distance between groups apart; the other columns run down to the region's foot. A code with its web address under the last column's months, a note under the first two, not a foot across the page.

What doesn't fit the last column goes on to the next page of the story when that page says [`continues: true`](#page-block-1); there it flows down the same columns. Without such a page, laying the page out fails with the reason: nothing is cut, made smaller or left out.

A line counts in no field. A composition in `content` and `rest` travels: it holds on every format where the content regions find their fields and the `rest` region keeps enough for its stack. Where it doesn't, laying it out fails with the reason; nothing is squeezed or overlaps.

In regions mode the top-level `logo:`, `icon:`, `sticky:`, `flow:` and grid slot lines are errors, and `region` is an error in any other mode. `mode: regions` is inferred when a file has `region` blocks and no `mode:` line. Every slot a composition names is a slot of the page's purpose.

### Flow Mode

Content-driven arrangement using sticky bars and flow regions.

#### `sticky: POSITION [SIZE]` Block

Position: `top` \| `bottom` \| `left` \| `right`
Size (optional, default `m`): `s` \| `m` \| `l`

Items use 2-space indent + `|` prefix:

```yaml
sticky: bottom s
  | logo right
  | meta left bottom
```

#### `flow: [TYPE] [PROPERTIES]` Block

**Types:**
- `flow:` default fill
- `flow: panel POSITION WIDTH HEIGHT [inset]` floating panel (e.g., `panel bottom-left 2/3 1/1`). Without `inset` the panel sits on the canvas edges. With `inset` the box keeps its size, its outer edges sit on the safe-area lines (aligned with a logo in the same corner), and the padding inside is equal on all sides.
- `flow: split EDGE FRACTION` split layout (e.g., `split bottom 1/2`)
- `flow: width FRACTION [SIDE]` narrower text (e.g., `width 3/4`, `width 7/8 center`). The flow's content takes this share of the flow's width. `SIDE` (`left` \| `center` \| `right`, since v0.73) says where that column stands; without it, on the side its first slot's text is aligned to. It moves the column only: each item keeps its own alignment inside it. No surface is drawn behind it. An anchored flow takes a width too, see [Width of an anchored flow](#width-of-an-anchored-flow).
- `flow: top [DISTANCE]`, `flow: bottom [DISTANCE]`, `flow: center [OFFSET]` anchored flow, see below.

**Properties** (indented, no pipe):
- `direction: vertical | horizontal`
- `columns: N` (1-6)
- `column-gap: TOKEN`
- `width: FRACTION [SIDE]` (anchored flows only, since v0.73)

**Items** (2-space indent + `|` prefix):
- `| spacer-TOKEN` spacing (TOKEN: `auto`, `xs`, `s`, `m`, `l`, `xl`, `2xl`, `3xl`)
- `| divider-VARIANT` divider (VARIANT: `ruler`, `hairline`)
- `| SLOTID ALIGN [VALIGN] [columns:N] [gap:TOKEN]` text slot with alignment. `columns:N` (1-6) sets this slot's running text in N columns, `gap:TOKEN` the space between them (a spacing token of the `.brand`; `m` without one). A `type: list` slot keeps the `columns:` of its own block
- `| logo ALIGN [SIZE]` logo
- `| icon ALIGN [SIZE]` icon
- `| photo ALIGN [SIZE]` the page photo inside the flow, uncropped (ALIGN default `center`, SIZE default `m`). Its width is a share of the flow width (`s` 1/3, `m` 1/2, `l` 2/3), its height follows the photo's aspect; an app may shrink it when the flow runs out of room. The flow photo is the page's image: there is no background photo, so `image:` must not be written, and only a plain `flow:` (no panel or split) takes one. One per flow. Suits cut-outs (packshots) on the ground colour.

```yaml
# panel.composition - flow mode
id:    panel
mode:  flow
image: full

sticky: bottom s
  | logo right

flow: panel bottom-left 2/3 1/1
  | spacer-auto
  | detail left
  | divider-ruler
  | primary left
  | spacer-auto
  | meta left
```

#### Anchored flows

A plain `flow:` is one stack: its items follow each other from the top, and `spacer-auto` takes the room that is left. An anchored flow is a block pinned to a place on the canvas instead. A composition has either one plain flow or several anchored flows, never both.

- `flow: top [DISTANCE]` the block's top edge sits on the top line of the safe area, or `DISTANCE` below it.
- `flow: bottom [DISTANCE]` the block's bottom edge sits on the bottom line of the safe area, or `DISTANCE` above it.
- `flow: center [OFFSET]` the block's centre sits on the centre of the safe area, or `OFFSET` from it: `+` down, `-` up.

`DISTANCE` is a spacing token of the `.brand` (`xs` to `xl`, `2xl`, `3xl`) or a number in cqmin (see [Distances per format](#distances-per-format)). `OFFSET` is the same with a sign, `+m`, `-m`, `+4.44`, `-4.44`; without a sign it is an error. A token is the brand's distance and the same share of the page on every format. An anchored block is as tall as its items and as wide as the safe area (or a [share of it](#width-of-an-anchored-flow)); it grows away from its anchor (a bottom block upwards, a centre block both ways). The items are the plain flow's, with `direction:`, `columns:` and `column-gap:`, without `spacer-auto` (there is no room to fill) and without `| photo`.

Anchored flows don't push each other, and sticky bars don't push them: each block is placed from its anchor. Two blocks on one anchor, or an anchored block on the edge of a sticky bar, lie on top of each other; `brand-intent check` warns about both. If text makes blocks meet, top and bottom blocks keep their place and a centre block moves away from the one it would touch, keeping at least `m` between them; with an offset, it moves from its offset place. If top and bottom blocks would meet, the page overflows, as a plain flow does when its text is too long.

```yaml
# statement.composition: a title block on the bottom, a name at the top
id:    statement
mode:  flow
image: none
logo:  none

flow: top xl
  | credit right

flow: bottom 3xl
  | primary left
  | spacer-2xl
  | secondary left
```

The same composition serves every format: the distances are tokens, so the title sits the same distance from the bottom on a square, a portrait and a story.

#### Distances per format

A brand whose compositions are drawn by hand for each format, the feed post with other margins than the story, writes those margins as they are. An `on FORMAT:` line under an anchored flow gives one format its own distance; the value on the `flow:` line is the default for every format without one. `FORMAT` is a format's `id:`.

```yaml
flow: top 6.85
  on 4:5:  12.04
  | credit left

flow: center
  on 4:5:  +4.44
  | primary center
  | spacer-2xl
  | secondary center

flow: bottom 10.19
  on 4:5:  18.52
  | primary left
```

Here the credit sits 6.85 below the safe area's top line on every format, 12.04 on the feed post; the centre block sits on the centre, 4.44 below it on the feed post. An `on` line takes what the `flow:` line takes: a token or a number for `top` and `bottom`, a signed offset for `center`. It may name a format the `flow:` line gives no value; then the others sit on the anchor. A format has one distance and one [width](#width-of-an-anchored-flow) per flow; `on` lines belong to anchored flows only.

#### Width of an anchored flow

Since v0.73 an anchored block can be narrower than the safe area. `width: FRACTION [SIDE]`, a property of the flow, sets it on every format; `on FORMAT: width FRACTION [SIDE]` sets it on one, and replaces both the share and the side there. `FRACTION` is `N/M`, above 0 and at most `1/1`, of the safe area's width. `SIDE` (`left` \| `center` \| `right`) says where the column stands; without it, on the side the first slot's text is aligned to. The side moves the column, not the text in it. The block's anchor and distance are unchanged.

```yaml
flow: center
  on 4:5: width 7/8 center
  | primary left
```

On the feed post the sentence runs in a column of seven eighths with the same room left and right, its lines flush left; every other format uses the full width. A format can have a distance and a width, each on its own `on` line.

**A number is cqmin**, % of the canvas's shorter side, like every number in the language (type sizes, spacing, padding, grain). It is the same share of the page on every format, screen or print. To translate a design tool's px, divide by a hundredth of the frame's shorter side: on a 1080 px frame, 130 px is 130 / 10.8 = `12.04`, 74 px is `6.85`. Two decimals are enough: a hundredth of a cqmin is a tenth of a px on a 1080 px frame.

**Distances are measured from the safe area**, as tokens are: from the line inside `danger`, `crop` and `comfort` (see [Safe Zone Model](#safe-zone-model)). A distance read off a frame's edge in a design tool is that value minus the format's safe inset on that edge: the feed post's `crop:` and `comfort:` take 40 px from the top, so a credit 170 px below the frame's top edge is 130 px from the safe area, `12.04`. Measuring from the canvas edge would save that subtraction, but it would give one flow two references (tokens from the safe area, numbers from the edge) and let a default distance that suits one format fall into another format's crop zone. From the safe area, a distance can't put text where the platform covers it.

**Best practice stays one distance.** Tokens make a brand coherent: the same margin on every format, written once. `on` lines and numbers are there so that a composition drawn per format translates without compromise; a brand that starts in the language writes tokens.

`brand-intent check` warns about an `on` line whose format the brand doesn't declare (when the brand declares formats).

**Direction (not part of the language yet):** a sticky bar is an anchored flow on an edge that reserves its room, and a panel is an anchored flow with a surface. Both may later be written as anchored flows.

### `image:` Values

- `full` full-bleed background image
- `none` no background image
- Grid region, e.g., `top--center cols 1--2`

### `logo:` / `icon:` Placement

```
logo: POSITION ALIGN [SIZE]
```

- **Position:** `top` \| `center` \| `bottom` or `row N` (1-based)
- **Align:** `left` \| `center` \| `right`
- **Size** (optional, default `m`): `s` \| `m` \| `l`
- **Special:** `logo: none` disables the logo

### `illustration:` Placement

Decorative illustration asset anchored to a canvas edge. Grid mode only. The illustration overflows the canvas intentionally — it is not clipped.

```
illustration: ANCHOR FIT SCALE
```

- **Anchor:** `top-left` \| `top-center` \| `top-right` \| `center-left` \| `center` \| `center-right` \| `bottom-left` \| `bottom-center` \| `bottom-right`
- **Fit:** `fit-width` \| `fit-height` — which canvas dimension the scale is relative to
- **Scale:** percentage, e.g. `90%` (1%–200%)

```yaml
illustration: bottom-center fit-width 90%
```

SVG illustrations are colorized at runtime using the `illustration` theme color slot (single color, all fills replaced). PNG illustrations render as-is.

### Exclusion Rule

A `.composition` file must NOT contain: color values, typography values, slot content definitions, brand/voice/identity information, or platform constraints. Format ids appear only in `on FORMAT:` lines, for an anchored flow's distance and width; nothing else is written per format.

---

## Story (`.story`)

**Cardinality:** Multiple per brand.
**File extension:** `.story`
**Filename convention:** descriptive kebab-case (e.g., `breads-of-the-week.story`)

A story is an ordered set of pages, posted or shared together: a carousel, a sequence of 9:16 stories, a short article. It is not a sixth layer of the context stack: each page is still a purpose placed by a composition, and the story only says which pages come in which order, which texts are fixed, and what the whole story is about.

### Top-Level Keys

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Unique story identifier |
| `name:` | string | No | Display name (derived from id if omitted) |
| `format:` | string | Yes | Format id every page renders at |
| `topic:` | string | No | Story topic: what the whole story is about, one sentence. People can change it per story; it guides AI writing and review on every page |
| `scrim:` | `none` | No | No [scrim](#photo-look-block) on any page of the story, whatever the brand and the pages' purposes declare |
| `place:` | string | No | [Place](#place-place) id the story speaks for. When omitted and the brand has exactly one place, the story speaks for that one; with several places, it speaks for the brand in general (sky and weather use the `.brand` `location`, place variables are not available) |
| `story NAME:` | string | No | What the document says of itself: an issue, its date, a running title (repeatable, a name each). A text reads it as [`{story NAME}`](#document-variables). Fixed text, no variables |
| `when:` | string | No | Name of a [`.time`](#time-time) entry the story fits: a window or a season. Implementations offer the story as a template only [in season](#when-in-season). Absent: all year |
| `person:` | string | No | [Person](#person-person) id the story speaks about. Person variables resolve from it on every page that doesn't name its own |
| `group:` | string | No | [Group](#group-group) id the story speaks about. Group variables resolve from it on every page that doesn't name its own |
| `work:` | string | No | [Work](#work-work) id the story is about. Work variables resolve from it on every page that doesn't name its own, and the story is offered only while the work is [in season](#in-season) |
| `page` | block | Yes (1+) | One page (repeatable). Order in the file = order in the story |
| `example` | block | No | Texts for the open slots of the pages, about one story topic (repeatable) |
| `prompt` | block | No | The brief for writing the open slots anew for every date the story is posted on (at most one). See [`prompt` Block](#prompt-block) |

### `page` Block

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `purpose:` | string | Yes | Purpose id of the page |
| `composition:` | string | No | Composition id; must be one of the purpose's `compositions:`. When omitted, implementations pick one as for a new page |
| `illustration:` | string list | No | Illustration ids from the `.brand`, comma-separated. One id always shows that illustration; with several, implementations pick one per story date, the same one every time for that date, so a preview and the posted page match. When omitted, the purpose's `illustration:` applies |
| `photo:` | comma list or `camera` | No | Photo ids from the `.brand`. This page starts with one of them instead of the purpose's `photo:` list; with several, implementations pick one per story date, the same one every time for that date (like `illustration:`). `checkStory` reports an unknown id. `photo: camera` instead: the page starts without a photo and asks for one taken now (today's light, today's place); implementations offer the camera in its photo region. It stands alone, and `checkStory` reports it on a purpose with `camera: false` |
| `video:` | comma list | No | Video ids from the `.brand`. The page's ground is a video instead of a photo. With several, or beside `photo:`, they are one pool, the photos first, then the videos: implementations pick one per story date, the same one every time for that date, so a recurring post shows a photo on one day and a video on another. Implementations that post the story post a page whose pick is a video as a video where the format takes one, and show a frame of it elsewhere. Not beside `photo: camera`. `checkStory` reports an unknown id. Since v0.53; a list, and beside `photo:`, since v0.56 |
| `placeholder:` | bool | No | `true`: the page's `photo:` or `video:` ids only hold the place. A person replaces them before the page goes out, by camera or upload, with a photo or a video; implementations refuse to publish the page until then, and a post that goes out on its own asks for the photo first. Needs a `photo:` or `video:` on the page, and not `photo: camera`, which has no placeholder and takes the camera only. `checkStory` reports it on a purpose with `camera: false`. Default: `false`. Since v0.58 |
| `theme:` | string | No | Theme name from the `.brand`. This page uses that theme instead of the colours the story starts with (the first page's purpose `palette:`), or of its own purpose's `palette: strong`. `checkStory` reports an unknown theme |
| `background:` | `#RRGGBB`, `{item}` or a background name | No | The page's background: a plain colour or a [`background` block](#background-name-block). A plain colour (`#RRGGBB`, or `{item}`, the day's [item](#items) of the page's work: a colour of the day) is the page's ground, instead of the theme's `background`, and the page stays plain: no gradient or pattern of its theme lies on it. Text and logo follow the brand's contrast rule against it. A name is the `background NAME` block of the `.brand` that lies under the page, instead of the one its theme would get; it must lie under the page's theme. Without `background:` the page takes its theme's ground and one of its theme's backgrounds. Names since v0.68. `checkStory` reports `{item}` without a work, without `items:`, or with an item that is not `#RRGGBB`, and a name the `.brand` doesn't declare or whose `themes:` leave out the page's `theme:` |
| `topic:` | string | No | Page topic: what this page adds to the story |
| `place:` | string | No | [Place](#place-place) id this page speaks for, instead of the story's: its [place variables](#variables) resolve from it, and the sky and weather where it has coordinates. One page names one place. `checkStory` reports an unknown id |
| `person:` | string | No | [Person](#person-person) id this page speaks about, instead of the story's. One page can name one person; a carousel of three regulars is three pages |
| `group:` | string | No | [Group](#group-group) id this page speaks about, instead of the story's |
| `work:` | string | No | [Work](#work-work) id this page is about, instead of the story's. One page names one work; the breads of the week are a page list with one work per copy |
| `repeat:` | `MIN-MAX` | No | The page is a [page list](#page-lists): between MIN and MAX copies of it in a row, e.g. `2-6`. 1 ≤ MIN ≤ MAX. At most one page per story |
| `continues:` | bool | No | `true`: the page takes the items that didn't fit on the page before it (a region with [`columns:`](#items-down-columns) or an [`items`](#items-on-cells) element), in that page's purpose. It may leave out `purpose:` and `composition:`: the purpose is the page before's, and so is the composition unless the page names another one of that purpose, as a right page continues a left page (the items go on in the first element or region of their kind there, `items NAME ...` in an element). A purpose it names is that of the page before. Its example lists no items, its other slots are its own (a back page's title). Not on the first page, nor on or after a page list |
| `section:` | name | No | The page belongs to the section `NAME` (lowercase letters, digits, hyphens). A [contents list](#document-variables) names a section once, at its first page that writes the slot, so a run of pages that belong together (the five coffees of a paper) is one line |
| `spread:` | bool | No | `true`: the page is a [spread](#spreads), across two pages of the format. Only on the two middle pages of the story. Not with `repeat:` or `continues:`, nor before a page that continues it |
| `photo KEY:` | `ID [focus X% Y% [zoom Z%]]` | No | The photo of the page's composition's [elements](#elements-on-cells) of key `KEY`. `focus`: the point of the photo (in % of its width and height) that carries its subject. A crop puts it in the middle of the element's cells, as near as the photo still fills them, or on the line the composition names ([`focus-x`, `focus-y`](#relations-between-elements)), and other elements may take it as a line (`NAME focus`); without it the photo's middle. `zoom`: the photo that much larger than it needs to be to fill them, at least 100%. An example page's `photo KEY:` wins over the page's. `checkStory` reports an unknown photo id; `checkFiles` a key the composition shows and the page doesn't name |
| `SLOTID:` | string | No | Fixed text for a slot the purpose declares. A bare `SLOTID:` takes the following 4-space lines, as in purpose examples: an empty line between two of them is a paragraph break |

Every slot of the purpose is one of three kinds on a page:

| Kind | Written as | Meaning |
|------|------------|---------|
| Fixed | `primary: Open today` | Always this text |
| Variable | `label: From {date}` | Fixed text with placeholders, resolved for the story's date |
| Open | slot not named | Filled from the story's examples, by the person, by AI writing, or by the story's [prompt](#prompt-block) |

A slot with `value:` in the purpose is fixed there and is never named on a page.

Where the story's format has [`pages:`](#layer-3-format-format), the pages the story starts with are a count it allows: its pages as written and, with a [page list](#page-lists), as many copies as each example fills (MIN copies without an example). `checkStory` reports another count. A [spread](#spreads) counts two pages.

### Spreads

A page with `spread: true` lies across two pages of the format, side by side: one page of the story, two pages of the document.

```
page
  purpose: range
  composition: range-spread
  spread: true
```

It is laid out as one: its composition, in [regions](#regions-mode), counts twice the format's columns, 24 on a grid of 12, with columns 1–12 on the left page and 13–24 on the right. Each half stands between the page's own margins, so the two inner margins lie side by side at the fold and a column on either side is where it is on a single page; x, type and every measure are the single page's. The fields run across both. A span that reaches from one half into the other takes the two inner margins with it: `photo: 1-24` runs from the left page's outer margin to the right one's, over the fold. A `box:` stands on one of the two pages.

Where the document goes out as pages (print, one PDF in reading order), a spread is two of them, left then right, each cut at its own trim: what lies across the fold ends at the one page's trim and goes on at the other's. With a bleed, each page's bleed beyond the fold shows what lies there; with `bleed: 0` there is none.

A spread lies on the two middle pages of the story, counted in pages of the format: of N pages, pages N/2 and N/2 + 1, which face each other on one sheet only where N is a multiple of 4. So a story has at most one, and pages added or removed move the middle: of 8 pages the spread is pages 4 and 5, the story's fourth page, with three before it and three after. With a [page list](#page-lists) this holds for every count the story starts with. `checkStory` reports a spread anywhere else.

### Document variables

A story of several pages is a document, and a page's text may say what only the document knows. These variables resolve from the story, not from a date:

| Variable | Resolves to |
|----------|-------------|
| `{folio}` | The number of the page, counted in pages of the format from 1: a [spread](#spreads) takes two. On a spread it is the number of the half the text stands on. A composition places a slot once, so a spread with a folio on both pages takes two such slots |
| `{story NAME}` | The story's `story NAME:` line |
| `{contents SLOT}` | A contents list: a line for every other page of the story that writes the slot `SLOT` (its own text, else the example's), in order: the page's number in strong, an en space, the text. The slot is the one that holds a page's title; a title on several lines is one line, a mark's signs go. A page without it isn't listed; pages of one [`section:`](#page-block-1) are one line, at the first of them |

```
story issue: Issue 1
story title: The Paper

page
  purpose: paper
  composition: cover
  dateline: {story issue}
  contents: {contents title}
```

What a document says on every page, a folio or a running title, is written once: as the `value:` of a slot of the pages' purpose. The compositions that show it place the slot; on the others it isn't there.

```
slot folio
  value: {folio}

slot running
  value: {story title}
```

`checkStory` reports a `{story NAME}` the story has no line for, a `{contents SLOT}` no page writes, and `{folio}` or `{contents SLOT}` in a story with a [page list](#page-lists), whose numbers aren't fixed; `checkFiles` the same in a purpose's `value:`, for the slots a page's composition places. `maxLength` counts them as what they say, a page number as three characters.

### Page lists

A page with `repeat: MIN-MAX` stands for a run of item pages: the spots of a listicle, the breads of the week. A story starts with MIN copies of it, or with as many as its example fills. People can add copies up to MAX, remove them down to MIN and reorder them within the list; every other page of the story stays where the file puts it.

```yaml
page
  purpose: listicle-cover
  primary: {count} spots for a rainy day

page
  purpose: listicle-item
  repeat:  3-8
  label:   {n}
```

`{n}` is a copy's position in the list, `{count}` the number of copies; implementations update both as copies are added, removed or moved. A slot that holds `{n}` or `{count}` is fixed like any page text, so the number can't be typed over.

### Variables

A page text may contain `{name}` placeholders. Implementations resolve them for the story's date (the day it is posted or the day a person picks), in the brand's language:

| Variable | Resolves to | Example | Longest |
|----------|-------------|---------|---------|
| `{weekday}` | Full weekday name | `Mittwoch`, `Wednesday` | 10 |
| `{date}` | Day and month, no year | `30. Oktober`, `30 October` | 13 |
| `{sunrise}` | Sunrise, local time | `07:21`, `7:21 AM` | 8 |
| `{sunset}` | Sunset, local time | `16:48`, `4:48 PM` | 8 |
| `{day-length}` | Time from sunrise to sunset | `9 Std. 27 Min.`, `9 h 27 min` | 15 |
| `{moon}` | Moon phase, one of eight (below) | `Vollmond`, `full moon` | 20 |
| `{temperature}` | Highest air temperature of the day | `14 °C` | 6 |
| `{wind}` | Strongest hourly mean wind between sunrise and sunset, Beaufort | `4 Bft` | 6 |
| `{wind-direction}` | Where that wind comes from, one of eight compass points (below); since v0.74 | `aus Nordwest`, `from the northwest` | 18 |
| `{weather}` | The day's condition, one of nine (below) | `teils bewölkt`, `partly cloudy` | 13 |
| `{place}` | The place's `name:` | `Harbour Café` | its length |
| `{address}` | The place's `address:` | `Quay 3, Harbour Town` | its length |
| `{street}` | The address up to its first comma: street and number | `Quay 3` | its length |
| `{hours}` | The day's opening hours, one range per line (below) | `Lunch, 12–2 PM` | per line, below |
| `{week-hours}` | The week's opening hours, one line per group of days (below) | `Mon–Fri 8 AM–6 PM` | per line, below |
| `{opens}` | When the place opens that day | `08:00`, `8:00 AM` | 8 |
| `{closes}` | When it closes that day | `18:00`, `6:00 PM` | 8 |
| `{opening}` | The day the place opens: its `opening:`, day and month | `28. November`, `28 November` | 13 |
| `{hours NAME}` | A set of special days of the place, one line per date or run of dates (below) | `Thu 24 Dec 8 AM–12 PM` | per line, below |
| `{new-week-hours}` | The place's next regular week, like `{week-hours}` (below) | `Tue–Fri 2–10 PM` | per line, below |
| `{new-hours-from}` | The day that week starts, day and month | `2. März`, `2 March` | 13 |
| `{season}` | The current season's `label:` | `Frühling`, `Spring` | its length |
| `{founded}` | The year the brand started | `2019` | 4 |
| `{years}` | Whole years since the brand started | `7` | 3 |
| `{daily NAME}` | The time of that moment of the brand's day | `04:00`, `4:00 AM` | 8 |
| `{person}` | The person's `name:`, or their `role:` without a name | `Thomas`, `the baker` | its length |
| `{role}` | The person's `role:` | `Regular in Lemkenhafen` | its length |
| `{since}` | The year the person has been with the brand | `2006` | 4 |
| `{since-years}` | Whole years since then | `20` | 3 |
| `{reason}` | The person's `reason:` | `Holiday without a programme` | its length |
| `{group}` | The group's `name:` | `Giardini di Mirò` | its length |
| `{where}` | The group's `where:` | `Reggio Emilia` | its length |
| `{group-since}` | The year the group has been with the brand | `2001` | 4 |
| `{group-years}` | Whole years since then | `25` | 3 |
| `{work}` | The work's `title:` | `Quasi Casa` | its length |
| `{kind}` | The work's `kind:` | `album`, `bread` | its length |
| `{by}` | Who the work is by: the names of its `by:` persons and groups, or the brand's name | `Giardini di Mirò` | its length |
| `{price}` | The work's `price:` | `750 g · €5.80` | its length |
| `{on}` | The work's next `on:` day, day and month | `24. Oktober`, `24 October` | 13 |
| `{time}` | The work's `time:`, formatted like hours | `14–18 Uhr`, `2–6 PM` | 17 |
| `{days-until}` | Days from the story's date to the work's next `on:` day; `0` on the day | `12` | 3 |
| `{item}` | The value of the day's [item](#items) of the work | `#1F3A5F` | its length |
| `{item-name}` | That item's name | `Harbour Night` | its length |
| `{item-note}` | That item's note | `The colour of the quay after dark.` | its length |
| `{n}` | The page's position in its [page list](#page-lists); only on the page with `repeat:` | `3` | 2 |
| `{count}` | How many pages the page list has; on any page of a story with a page list | `5` | 2 |

**Calendar** variables (`{weekday}`, `{date}`) and **list** variables (`{n}`, `{count}`) need nothing. **Sky** variables (`{sunrise}`, `{sunset}`, `{day-length}`, `{moon}`) are computed from coordinates: the story's [place](#place-place)'s when it has them, else the brand's [`location`](#location-block). **Weather** variables (`{temperature}`, `{wind}`, `{wind-direction}`, `{weather}`) come from a forecast for the same coordinates. `checkStory` reports a sky or weather variable without either.

**Place** variables (`{place}`, `{address}`, `{street}`, `{hours}`, `{week-hours}`, `{opens}`, `{closes}`, `{opening}`, `{hours NAME}`, `{new-week-hours}`, `{new-hours-from}`) come from the page's place: the one the page's `place:` names, else the story's `place:`, else the brand's only place. `{address}` and `{street}` need the place's `address:`, the hours variables its `hours` block, `{opening}` its `opening:`, `{hours NAME}` that [set of special days](#special-days-hours-name), `{new-week-hours}` and `{new-hours-from}` an [`hours from`](#a-new-week-hours-from-date) block.

**Time** variables come from the brand's [`.time`](#time-time): `{season}` needs `season` blocks, `{founded}` and `{years}` need `founded:`, `{daily NAME}` needs that `daily` entry.

**Person** variables (`{person}`, `{role}`, `{since}`, `{since-years}`, `{reason}`) come from the page's person: the one its `person:` names, else the story's. `{since}` and `{since-years}` need the person's `since:`, `{reason}` its `reason:`. `{person}` gives the name only with `name:`; otherwise the role, so a page never names someone who didn't agree.

**Consent is not guessed.** A person file holds what the person agreed to and nothing else: a name, photos, quotes. From the person's `until:` day on, a page that names them is not posted: the preview says why.

**Group** variables (`{group}`, `{where}`, `{group-since}`, `{group-years}`) come from the page's group: the one its `group:` names, else the story's, else the group of the page's person (`group:` in the person file). `{where}` needs the group's `where:`, the since variables its `since:`.

**Work** variables (`{work}`, `{kind}`, `{by}`, `{price}`, `{on}`, `{time}`, `{days-until}`) come from the page's work: the one its `work:` names, else the story's. `{price}` needs `price:`, `{time}` needs `time:`, `{on}` and `{days-until}` need `on:`. `{days-until}` counts to the work's next `on:` day on or after the story's date; after a one-off date it has no value. `{by}` joins several names with the brand's language's "and"; without `by:` it is the brand's name. `{item}`, `{item-name}` and `{item-note}` need `items:` and show the day's [item](#items); on a day without one (before the start, after `until:`, the list used up) the page is not posted. `checkStory` reports `{item-name}` or `{item-note}` when an item has no name or note.

**`{hours}`** writes each range of the day on its own line, the label first when it has one: `Lunch, 12–2 PM`. Times drop `:00` on the hour (`17–22 Uhr`, `17:30–22 Uhr`; `5–10 PM`, `5:30–10 PM`). A closed day gives `geschlossen` / `closed`. On a special day it writes that day's times, else the weekday's of the week that holds. For `maxLength`, every line counts as its label plus 17 characters, and the text as many lines as the place's longest day has ranges, special days included.

**`{week-hours}`** writes the place's whole week, the one that holds on the story's date, Monday first, one line per run of consecutive days with the same times: `Mo–Fr 8–18 Uhr`, `Sa 9–14 Uhr` / `Mon–Fri 8 AM–6 PM`, `Sat 9 AM–2 PM`. A run of one day names that day; several ranges on a line are comma-separated (`Do–Fr 12–14 Uhr, 17–22 Uhr`). Range labels are left out. Closed days are left out, so a page doesn't state them by hand and can't contradict the `hours` block. For `maxLength`, every line counts as 8 characters for its days plus 17 per range and 2 per comma; a place with an `hours from` block counts at the longest of its weeks.

**Closed is not guessed either.** On a day the place is closed, `{opens}` and `{closes}` have no value: a preview shows the placeholder, a scheduled post doesn't go out. Before a place's `opening:` it is closed every day: `{hours}` gives `geschlossen` / `closed`, `{opens}` and `{closes}` have no value. `{week-hours}` still shows the regular week, so a page can announce the hours it will have.

**Announcing hours.** Three variables say what is coming, on any day before it comes: a week ahead or a month ahead is the story's schedule, not the file's.

- **`{hours NAME}`** writes the place's set of special days of that name, one line per line of the block: the weekday and the date in their [short forms](#variables), then the times as `{week-hours}` writes them, range labels left out. A run of dates names its first and last day. Closed days are written, because that is what the page announces: `Do 24. Dez 8–12 Uhr`, `Fr 25. Dez – Sa 26. Dez geschlossen` / `Thu 24 Dec 8 AM–12 PM`, `Fri 25 Dec – Sat 26 Dec closed`. For `maxLength`, a line counts as 12 characters for a date or 26 for a run, plus 17 per range and 2 per comma, or 11 when closed.
- **`{new-week-hours}`** writes the week of the next `hours from` block that has not started on the story's date, as `{week-hours}` writes a week. **`{new-hours-from}`** is the day it starts, with a short form.

**What is over is not announced.** After the last day of a set, `{hours NAME}` has no value; from the day an `hours from` block starts, `{new-week-hours}` and `{new-hours-from}` have none, unless a later block follows. A preview shows the placeholder, a scheduled post doesn't go out.

Times are local time in the time zone the story is posted in. Moon phases: new moon, waxing crescent, first quarter, waxing gibbous, full moon, waning gibbous, last quarter, waning crescent. Conditions: clear, partly cloudy, cloudy, fog, rain, sleet, snow, hail, thunderstorm. Wind directions: north, northeast, east, southeast, south, southwest, west, northwest, written as where the wind comes from (`aus Nordwest`, `from the northwest`); `{wind-direction}` is the direction of the wind `{wind}` reports, and on a calm day (0 Bft), which has none, it says so in a word (`wechselnd`, `variable`). Implementations translate all three into the brand's language.

**Weather is not guessed.** When no forecast exists for the date (too far ahead, or the service doesn't answer), implementations don't fill in a value: a preview shows a placeholder, a scheduled post doesn't go out. A page that shows a weather value credits its source; implementations add the credit themselves, as the source's terms require it.

**Short forms.** Five variables have a short form, written with the word `short` after the name. It is for lines that hold several facts and must not break:

| Variable | Resolves to | Example | Longest |
|----------|-------------|---------|---------|
| `{weekday short}` | Abbreviated weekday name, no period | `Mi`, `Wed` | 3 |
| `{date short}` | Day and abbreviated month, no year | `30. Okt`, `30 Oct` | 7 |
| `{opening short}` | The place's `opening:`, likewise | `28. Nov`, `28 Nov` | 7 |
| `{new-hours-from short}` | The day the place's next regular week starts, likewise | `2. Mär`, `2 Mar` | 7 |
| `{on short}` | The work's day, likewise | `28. Nov`, `28 Nov` | 7 |

Month abbreviations are the first three letters of the month's name in the brand's language and never end in a period, so a comma can follow (`Mi, 30. Okt, 14 °C`). German weekdays are two letters, English three. A short form needs what its variable needs. `short` after any other variable is an error, and so is any other word; `{daily NAME}` and `{hours NAME}` are the only variables whose second word is a name.

An unknown name is an error. Braces that don't form a lowercase `{name}` or `{name word}` stay plain text. Variables appear in page texts and in a purpose's example texts, never in topics or a story's examples. For `maxLength`, a variable counts at its longest form (column "Longest").

### `example` Block

One example fills the open slots of several pages together, about one story topic, so item pages match the story and don't repeat each other. Implementations fill a new story from one example and swap whole examples.

```yaml
page
  purpose:     daily-bread
  composition: editorial
  label:       Ab {date}

page
  purpose: daily-bread

example
  topic: A rye week: three rye breads from mild to dark
  page 1
    topic:   Light rye, the mild start
    primary: Hellroggen
  page 2
    topic:   The classic rye loaf
    label:   Der Klassiker
    primary: Roggenlaib
```

| Key | Indent | Description |
|-----|--------|-------------|
| `topic:` | 2 | Story topic for this example |
| `when:` | 2 | Name of a [`.time`](#time-time) window or season (v0.70.1). The example is only picked [in season](#when-in-season): for a new story and for each date it is posted on; all of them when none is |
| `page N` | 2 | Texts for page N (1-based) |
| `topic:` | 4 | Page topic for page N |
| `photo KEY:` | 4 | `ID [focus X% Y% [zoom Z%]]`, the photo of an [element](#elements-on-cells), over the page's `photo KEY:` |
| `photo:` | 4 | One photo id from the `.brand` that belongs to this example's texts (the coffee bag its name is about). It overrides the page's `photo:` while the story is filled from this example |
| `SLOTID:` | 4 | Text for an open slot of page N; a bare `SLOTID:` takes the following 6-space lines |
| `ITEM` | 4 | One item of page N's list, in order, when the page's purpose has [items](#items-in-an-example): its slots' texts below it at 6 spaces (a bare `SLOTID:` takes the following 8-space lines) |
| `photo:` | 6 | In an item block: the item's own photo, one photo id from the `.brand`. A region that says [`photo: item`](#items-down-columns) shows it |

**Rules:**
- `page N` must exist in the story; each page appears at most once per example. A [page list](#page-lists)'s page may appear several times, once per copy in order, up to its MAX; the example then starts the story with that many copies.
- An example fills only open slots: a slot fixed on the page takes no example text.
- An example may leave pages or slots out; they stay open.
- The purpose's slot limits (`maxLength`, list `maxItems`) apply to page and example texts alike; `words:` and `sentences:` are guidance as for any text in the slot.

### `prompt` Block

A story that is posted again and again can have its open slots written anew each time. The `prompt` block is the brief for that: what to look at and what to say about it. It is free text on 2-space lines, kept as written.

```yaml
page
  purpose: note
  label:   {weekday}

example
  page 1
    primary: Rain is good news for the sourdough.
    credit:  Rain all day in the valley

prompt
  model: haiku
  Look at today's weather and the season.
  Say in one sentence what it means for the bread,
  and name in the credit what the sentence refers to.
```

**The prompt is only the brief.** Who the brand is and how it speaks is in the `.identity`; what the page is for, its slots and their limits are in the `.purpose`. Implementations give a model those files together with the prompt, the story's date, the story's examples and the texts written for earlier dates, so the block doesn't repeat any of it.

| Key | Indent | Description |
|-----|--------|-------------|
| `model:` | 2 | Optional, only as the block's first line: the name of the model that writes, lowercase kebab-case. The names belong to the implementation, which reports one it doesn't know. Absent: the implementation's default |
| text | 2 | The brief, every further line |

**Rules:**
- A story has at most one `prompt`, and it has text.
- The prompt writes open slots only, as an example does: a slot fixed on the page keeps its text. `checkStory` reports a prompt in a story without an open slot.
- The purpose's slot limits (`maxLength`, list `maxItems`) bind what is written. Implementations check the result and don't post a text that breaks them.
- The examples stay: they are what a preview shows, and they show the model what a good text looks like.
- Braces in a prompt are plain text. Variables belong in page texts.

**Written text is not posted unseen.** Implementations show a person what was written for a date before it goes out, with what it refers to, and that person can stop it.

### Exclusion Rule

A `.story` file must NOT contain: color values, typography values, slot definitions, layout values, schedules or posting times. When a story is posted belongs to the implementation, not to the brand files.

---

## Fact Files

The five layers describe; a story orchestrates. To orchestrate it needs to know when, where, who and what, and each answer has a file of the same kind: [`.time`](#time-time) says when, [`.place`](#place-place) says where, [`.person`](#person-person) and [`.group`](#group-group) say who (one human, or more than one), [`.work`](#work-work) says what the brand puts out or puts on. They hold facts, never voice or colour; a story pulls them in with `when:`, `place:`, `person:`, `group:` and `work:`, and their facts reach the page as [variables](#variables). What a fact file doesn't say is not guessed: a closed day has no closing time, a date that passed has no countdown, a person without a name in the file has no name.

A fact file exists only if posts speak about its subject. Each thing carries its own dates: a place its `opening:` and the dates of its hours, a person their `since:` and `until:`, a work its `on:` or its `days:`. The `.time` holds only what belongs to the brand as a whole.

## Time (`.time`)

**Cardinality:** Zero or one per brand.
**File extension:** `.time`
**Filename convention:** the brand id (e.g., `krume.time`), next to the `.identity` and `.brand`

The brand's rhythm: when it started, its seasons and windows, its day. Facts, not voice: the identity says what the early morning means to the brand, the `.time` says the oven is on at four. Every block is optional. A brand without a `.time` has no seasons and no windows, and everything it posts fits all year.

Nothing in the file is an occasion. A Saturday bread, a baking class, a mill day, a tasting evening have a day or a date of their own and are [works](#work-work); a place's hours are the place's. The `.time` says what is true of the brand as a whole, which is why there is one.

```yaml
# krume.time
# The brand's rhythm: when it started, its seasons and windows, its day.

founded: 2019-05-04

season spring
  label: Spring
  from:  03-01

season summer
  label: Summer
  from:  06-01

season autumn
  label: Autumn
  from:  09-01

season winter
  label: Winter
  from:  12-01

windows
  rhubarb: 04-15..06-24
  advent:  11-27..12-24

daily
  oven:     04:00  Oven on
  shelf:    06:00  Everything on the shelf
  regulars: 07:00  The regulars at the door
  gone:     12:00  Mostly sold out
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `founded:` | date or year | No | `YYYY-MM-DD` or `YYYY`: when the brand started. `{founded}` and `{years}` show it; a bare year counts from January 1 |
| `season NAME` | block | No | A season of the brand's year (repeatable, below). At least two when any |
| `windows` | block | No | Named yearly date windows (below) |
| `daily` | block | No | Named moments of the brand's day (below) |

Names (`NAME`, window names, daily names) are lowercase kebab-case and unique across the file. `when:` names a window or a season; a daily moment is a time of day, not a season, and is reached with `{daily NAME}`.

### `season NAME` Block

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `label:` | string | Yes | The season's name as people say it. `{season}` shows it |
| `from:` | `MM-DD` | Yes | The day the season starts |

A season runs until the next season starts, in date order, wrapping over the year end. Start dates are unique. A `.brand` colour family names its season with `season: NAME`.

### `windows` Block

Named yearly date windows for content that only fits part of the year.

```yaml
windows
  strawberries: 06-01..07-31
  plums:        08-01..09-15, 10-01..10-15
  christmas:    11-27..01-06    # wraps over the year end
```

Each entry is `name: MM-DD..MM-DD`, with further ranges separated by commas. Ends are inclusive. A range whose start is after its end wraps over the year end.

### `daily` Block

The brand's own clock: named moments of the day, in order.

```yaml
daily
  oven:  04:00  Oven on
  shelf: 06:00  Everything on the shelf
```

Each line is `name: HH:MM` followed by an optional label. `{daily NAME}` shows the time; AI writing gets the label as a fact, so "on the shelf since six" comes from the file and the identity keeps the sentence as voice.

### `when:` and in season

A `when:` on a purpose example, a brand photo, a story or a story page names one `.time` entry, a window or a season. The content is **in season** on a day inside one of the window's ranges, or inside the season. Content about a work names the work with `work:` instead and is in season when the [work is](#in-season).

Implementations pick and suggest only in-season content, but never remove what a person has already placed. Content without `when:` or `work:` fits all year. An unknown name is an error.

### Exclusion Rule

A `.time` never contains: voice or tone (→ `.identity`), visual parameters (→ `.brand`), a place's opening hours (→ `.place`), events, classes and the days a product is sold (→ `.work`), post texts (→ `.purpose`, `.story`), posting schedules (→ the implementation).

---

## Place (`.place`)

**Cardinality:** Zero or more per brand.
**File extension:** `.place`
**Filename convention:** the place id (e.g., `harbour.place`), in `places/`

A place is a site the brand's posts speak about: a café, a shop, a bar, an information office. It holds facts, not voice or design: where it is, how many people it holds and when it's open, in a regular week and on the days that differ. The area the brand is in as a whole stays the `.brand`'s [`location`](#location-block).

A site matters only if posts speak about it. A place without `hours` is one people don't walk in at set times: an office, a storage whose occasional events give their date and time on the event page.

```yaml
# The café on the quay
id:        harbour
name:      Harbour Café
address:   Quay 3, Harbour Town
latitude:  54.32
longitude: 10.14
maps:      https://maps.example.com/harbour
context:   On the quay. Ferry crowd in the morning, locals in the afternoon.

hours
  mon-wed: 08:00-18:00
  thu-fri: Lunch 12:00-14:00, Evening 17:00-22:00
  sat:     09:00-14:00
  sun:     closed

capacity
  indoor:  40
  outdoor: 16
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Place identifier; stories name it with `place:` |
| `name:` | string | Yes | Name, as people say it. `{place}` shows it |
| `address:` | string | No | Postal address, as on the sign. `{address}` shows it |
| `latitude:` / `longitude:` | number | No | Decimal degrees, both or neither. Sky and weather of the place's stories use them instead of the brand's `location` |
| `maps:` | URL | No | Link to the place on a map (`https://`) |
| `context:` | string | No | Facts for AI writing: what the place is like, who comes, what it offers. Not voice, which belongs to `.identity` |
| `opening:` | date | No | `YYYY-MM-DD`: the day a new place opens. Before it the place is closed every day (see [Variables](#variables)), and AI writing treats it as not open yet. `{opening}` shows it |
| `hours` | block | No | Regular opening hours (below) |
| `hours from DATE` | block | No | A new regular week from a day on (repeatable, below) |
| `hours NAME` | block | No | A named set of special days (repeatable, below) |
| `capacity` | block | No | How many people the place holds (below) |

### `hours` Block

One line per day or range of days: `DAYS: RANGES`.

- **Days:** `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`, or a range such as `mon-fri`. A range may wrap over the week end (`fri-mon`). A day appears at most once.
- **Ranges:** `HH:MM-HH:MM`, 24-hour, comma-separated, optionally after a label (`Lunch 12:00-14:00`). An end before the start runs past midnight and belongs to the day it starts; `24:00` is midnight.
- **`closed`**, or a day not named: the place is closed that day.

The `hours` block is the regular week. A week that changes and the days that differ from it have blocks of their own, each with its dates.

### A new week: `hours from DATE`

The regular week changes on a day: the shop also opens on Tuesdays from March on. The block is a whole week, written like `hours`, and replaces the week before it from `DATE` (`YYYY-MM-DD`) on.

```yaml
hours
  wed-fri: 14:00-22:00
  sat:     12:00-22:00

hours from 2027-03-02
  tue-fri: 14:00-22:00
  sat:     12:00-22:00
```

- The file can say it as soon as it is decided: until the day, `{hours}`, `{week-hours}`, `{opens}` and `{closes}` keep the old week, and `{new-week-hours}` and `{new-hours-from}` announce the new one.
- From the day on the new week holds. Once it does, the file is tidied: the new week becomes the `hours` block and the dated one goes.
- Several blocks follow each other by date, each date once. An `hours from` block needs the `hours` block it replaces.

### Special days: `hours NAME`

The days around a holiday, a fair, the company holidays: days whose hours differ from the regular week, known by their dates. `NAME` is a lowercase identifier, unique in the file, and never `from`.

```yaml
hours christmas
  2026-12-24:             08:00-12:00
  2026-12-25..2026-12-26: closed
  2026-12-31:             Morning 08:00-14:00
```

- One line per date or run of dates: `DATE: RANGES` or `DATE..DATE: RANGES`, dates `YYYY-MM-DD`, the end inclusive. Ranges as in `hours`, or `closed`. At least one line.
- A date has special hours once, across all sets of the place.
- On its dates a set comes before the regular week. A day it doesn't list keeps the regular hours.
- The dates carry their year. Christmas hours are decided each year, so a set is written each year, not repeated: nothing in the file recurs by itself and turns wrong.
- `{hours NAME}` announces the set (see [Variables](#variables)). After its last day there is nothing to announce, and the block goes.

Public holidays are not known to the language: a holiday on which the place is closed is a date in a set.

### `capacity` Block

How many people the place holds: seats, or standing room where people stand. One line per side, a whole number; at least one.

| Key | Type | Description |
|-----|------|-------------|
| `indoor:` | int | People inside |
| `outdoor:` | int | People outside: a terrace, tables on the street |

A side that isn't named is not stated, not zero. AI writing gets the capacity as a fact and never states a number the block doesn't give.

### Exclusion Rule

A `.place` never contains: voice or tone (→ `.identity`), visual parameters (→ `.brand`), post texts (→ `.purpose`, `.story`).

---

## Person (`.person`)

**Cardinality:** Zero or more per brand.
**File extension:** `.person`
**Filename convention:** the person id (e.g., `thomas.person`), in `people/`

Someone the brand's posts name, quote or show: the founder, the baker, a regular, a guest, a winemaker, a speaker. Facts, not voice: what the person said is theirs and stays verbatim. One file per person, so that withdrawing a person is deleting one file.

The file is the consent. A person who agreed to nothing has no file, and the file holds only what the person agreed to: a `name:` because it may be written, `photos:` because they may be shown, `quote` blocks because they may be quoted. `consent:` records when they agreed, `until:` when that ends.

```yaml
# people/thomas.person
# A regular from Lemkenhafen.

id:      thomas
name:    Thomas
role:    Regular in Lemkenhafen
since:   2006
place:   lemkenhafen
reason:  Holiday without a programme
context: Comes every May for two weeks, cycles to the dyke every morning. Recommends the jetty at seven.
photos:  thomas-jetty, thomas-bike
consent: 2026-05-02
until:   2028-05-02

quote
  I don't need a programme here. The dyke is enough.

quote
  Seven in the morning at the jetty, nobody there yet.
```

A person without a name:

```yaml
# people/baker.person
id:      baker
role:    Baker
since:   2019
reason:  Quit her agency job and turned the copy shop into a bakery.
consent: 2019-05-04

quote
  What's gone is gone. Tomorrow there's more.
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Person identifier; stories, pages and photos name it with `person:` |
| `name:` | string | No | The name as a post may write it, usually a first name. Omitted: the person is their role, in every post |
| `role:` | string | Yes | Who they are to the brand, in the brand's language, as a post would say it: `Baker`, `Regular in Lemkenhafen`, `Winemaker of the house wine` |
| `since:` | date or year | No | `YYYY-MM-DD` or `YYYY`: since when. `{since}` and `{since-years}` show it; a bare year counts from January 1 |
| `place:` | string | No | The [place](#place-place) they belong to |
| `group:` | string | No | The [group](#group-group) they belong to: the band, the estate. The group's `members:` lists them |
| `reason:` | string | No | Why they come, what they do: the fact a goal like "a person with their reason to come" asks for. `{reason}` shows it |
| `context:` | string | No | Facts for AI writing. Not voice |
| `photos:` | string list | No | Photo ids from the `.brand` that show them, and may be shown. Each of those photos names this person with `person:` |
| `consent:` | date | No | `YYYY-MM-DD`: when the person agreed to what the file holds |
| `until:` | date | No | `YYYY-MM-DD`: when the consent ends. From that day the person is withdrawn: a page that names them is not posted |
| `quote` | block | No | Their words, verbatim, one quote per block on the following 2-space lines (repeatable) |

### Quotes

A `quote` block holds the person's own words. Implementations offer a person's quotes for the open slots of a page that names the person, the way they offer examples; AI writing never writes, extends or rewrites a quote. A quote in a slot is attributed with `{person}`. A purpose with `person: required` needs a person with at least one quote or one photo: something of theirs the page can show.

### Exclusion Rule

A `.person` never contains: voice or tone (→ `.identity`), visual parameters (→ `.brand`), post texts other than the person's quotes (→ `.purpose`, `.story`), an address (→ `.place`), a group's facts (→ `.group`), a critic's review (→ `.work`), what the person did not agree to.

---

## Group (`.group`)

**Cardinality:** Zero or more per brand.
**File extension:** `.group`
**Filename convention:** the group id (e.g., `giardini-di-miro.group`), in `groups/`

More than one person the brand's posts speak about as one: a band, an estate, a family farm, a mill, a club, a distributor, a label. Facts, not voice. One human is a [person](#person-person), whatever their role; a group is a group however small.

A group is public, and the file is not a consent: it has a region and links, no `consent:` and no `until:`. The humans in it who are named, quoted or shown have their own person files and name the group with `group:`. A group that the brand stops speaking about changes its `role:` ("Former artist") or loses its file.

```yaml
# groups/giardini-di-miro.group
# The band. What its members say is in their person files; what the band published as one is here.

id:      giardini-di-miro
name:    Giardini di Mirò
role:    Band on the label
since:   2001
where:   Reggio Emilia
members: luca
links:   https://giardinidimiro.com
photos:  gdm-stage
context: Six people, post-rock, on the label from the first record to the last show.
```

A group with its own published words:

```yaml
# groups/drax-mill.group
id:      drax-mill
name:    Drax mill
role:    The mill
where:   Dachau
links:   https://example.com/drax

quote
  Stone-ground, nothing taken out, nothing put in.
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Group identifier; stories, pages, persons and photos name it with `group:`, works with `by:` |
| `name:` | string | Yes | The name as posts write it. `{group}` shows it |
| `role:` | string | Yes | What the group is to the brand, in the brand's language, as a post would say it: `Band on the label`, `Estate of the house wine`, `The mill` |
| `since:` | date or year | No | `YYYY-MM-DD` or `YYYY`: since when. `{group-since}` and `{group-years}` show it; a bare year counts from January 1 |
| `where:` | string | No | Region or town, as a post says it. A fact, not a [place](#place-place): a group has no hours. `{where}` shows it |
| `members:` | string list | No | [Person](#person-person) ids. Each of them names this group with `group:` |
| `links:` | URL list | No | The group's own pages (`https://`) |
| `photos:` | string list | No | Photo ids from the `.brand` that show the group. Each of those photos names this group with `group:` |
| `context:` | string | No | Facts for AI writing. Not voice |
| `quote` | block | No | Words the group published as one: a statement, liner notes, a back label. Verbatim, one quote per block (repeatable). Attributed with `{group}` |

### Quotes

A group's `quote` blocks follow the [person's](#quotes): offered for the open slots of a page that names the group, never written, extended or rewritten by AI. A remark by a member is the member's quote, in the member's file, even when the group is the subject. A purpose with `group: required` needs a group with at least one quote or one photo.

### Exclusion Rule

A `.group` never contains: voice or tone (→ `.identity`), visual parameters (→ `.brand`), post texts other than the group's quotes (→ `.purpose`, `.story`), an address with hours (→ `.place`), a member's words or consent (→ `.person`), what the group sells or puts on and what critics wrote about it (→ `.work`).

---

## Work (`.work`)

**Cardinality:** Zero or more per brand.
**File extension:** `.work`
**Filename convention:** the work id (e.g., `rye-loaf.work`), in `works/`

A thing the brand puts out or puts on, that posts return to: a bread, a wine, a record, a book, an exhibition, a class, a tasting evening, a show, a mill day. Facts, not voice: what it is, who it is by, what it costs, when it is out or when it takes place. `kind:` is the brand's own word for it. The work carries its own date: a one-off or yearly `on:`, or the `days:` it comes round on. That is why an event is a work and not an entry in the `.time`.

```yaml
# works/rye-loaf.work
# The classic. The facts a daily-bread page states come from here.

id:     rye-loaf
title:  Rye loaf
kind:   bread
place:  weserstrasse
price:  750 g · €5.80
photos: rye-loaf-cut
facts:
  Rye 1150 from the mill in Dachau, 18 hours of fermentation, caraway from the Wendland.
```

A work with its own days, and one with a date:

```yaml
# works/baking-class.work
id:     baking-class
title:  Baking class
kind:   class
days:   sat
time:   14:00-18:00
place:  weserstrasse
price:  €85, flour and bread included
facts:
  Four hours, six people, two doughs. Everyone leaves with a loaf and a starter.
```

```yaml
# works/mill-day.work
id:     mill-day
title:  Mill day
kind:   event
on:     05-02
time:   10:00-16:00
lead:   21
place:  weserstrasse
by:     drax-mill
facts:
  The mill from Dachau sets up its stones in the yard, bread and cake at the long table.
```

A release:

```yaml
# works/quasi-casa.work
id:     quasi-casa
title:  Quasi Casa
kind:   album
by:     giardini-di-miro
on:     2025-10-24
lead:   42
price:  from €15
links:  https://www.2ndrec.com/products/quasi-casa
photos: quasi-casa-sleeve
facts:
  A live recording of their final show. 2xLP with download code and a 20-page booklet.

review
  by:   Jane Roe, Field Notes
  on:   2025-11-02
  link: https://example.com/field-notes/quasi-casa
  A farewell that never raises its voice.
```

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `id:` | string | Yes | Work identifier; stories, pages, examples and photos name it with `work:` |
| `title:` | string | Yes | The title as posts write it. `{work}` shows it |
| `kind:` | string | Yes | What it is, in the brand's own word: `bread`, `wine`, `album`, `class`, `event`, `show`. `{kind}` shows it |
| `by:` | string list | No | [Person](#person-person) or [group](#group-group) ids the work is by. Absent: the brand's own. `{by}` shows the names |
| `on:` | date or range | No | `MM-DD` for a yearly date, `MM-DD..MM-DD` for a yearly run of days, `YYYY-MM-DD` or `YYYY-MM-DD..YYYY-MM-DD` for a one-off. The day it comes out, takes place or is on the shelf. `{on}` and `{days-until}` show it |
| `days:` | days | No | Weekdays as in [`hours`](#hours-block): `sat`, `thu-fri`, `mon, wed`. The days a work comes round on: a Saturday bread, a Thursday tasting |
| `time:` | `HH:MM-HH:MM` or `HH:MM` | No | When on those days or on that date. `{time}` shows it |
| `lead:` | int | No | Days before `on` during which the work is in season. Default `14` |
| `until:` | date | No | `YYYY-MM-DD`: the day after which the work is no longer posted about. A page that names it is not posted |
| `when:` | string | No | A [`.time`](#time-time) window or season the work fits: a stollen in Advent |
| `place:` | string | No | The [place](#place-place) it is sold, shown or held at |
| `price:` | string | No | As a post writes it, with the unit when there is one: `750 g · €5.80`, `from €15`. `{price}` shows it; implementations never compute with it |
| `links:` | URL list | No | Where to buy, listen, book (`https://`) |
| `photos:` | string list | No | Photo ids from the `.brand` that show the work. Each of those photos names this work with `work:` |
| `facts:` | block | No | Facts for AI writing, on the following 2-space lines: ingredients, duration, edition, vintage, line-up. Not voice |
| `items:` | block | No | A series' items, one per time the work comes round: see [Items](#items). A bare `items:`, or `items: cycle` to start over after the last |
| `review` | block | No | What a critic wrote about the work, verbatim: see [Reviews](#reviews) (repeatable) |

### In season

A work's dates say when content about it fits. A page, a story or an example that names the work is **in season** on a day when every one of these that the work has says so:

| Key | In season |
|-----|-----------|
| yearly `on:` | from `lead` days before its start to its end, inclusive; out of season in between |
| one-off `on:` | from `lead` days before its start, and from then on: the work is out. Before it `{days-until}` counts down |
| `days:` | the day is one of them |
| `when:` | the window or season is, as in the [`.time`](#when-and-in-season) |
| `until:` | the day is not after it |

A work with none of them fits all year. A one-off `on:` is a launch, not an expiry: a record stays in season after its release day. An event that is over is withdrawn with `until:` on its day, or by a yearly `on:` that comes round again.

### Items

A work that is a series lists what each time brings: a colour of the day, a word of the week. One item per 2-space line, `VALUE  Name` (two spaces before the optional name), its optional note on the 4-space lines below. The list's order is the posting order.

```yaml
# works/colour-of-the-day.work
id:     colour-of-the-day
title:  Colour of the day
kind:   series
on:     2026-12-01
until:  2026-12-31
items:
  #1F3A5F  Harbour Night
    The colour of the quay after dark.
  #F2C14E  Mustard
    The awning of the corner shop.
```

```yaml
# works/word-of-the-week.work
id:     word-of-the-week
title:  Word of the week
kind:   series
on:     2026-01-05
days:   mon
items:  cycle
  Fernweh  Far-sickness
  Feierabend  The hour work ends
```

- **Which item a day gets:** the work comes round on its `on:` date and then on each of its `days:` (every day without `days:`), and each time takes the next item. Between two times the last one's item holds: the word of the week all week.
- **No item:** before `on:`, after `until:`, and after the last item. Each item is used once, so nothing repeats; `items: cycle` starts over instead.
- **Needs a one-off `on:`** (`YYYY-MM-DD`): items count from it.
- **A value is plain text.** Where it is used decides what it must be: in a slot anything goes, a story page's `background: {item}` needs `#RRGGBB`.
- **Errors:** an empty list, a value listed twice (case ignored), two `#RRGGBB` values closer than 0.03 in OKLab (they look the same). A `#` line inside the list is an item; only `# …` with a space is a comment.

An item's value is a fact about the work, what this time brings, not the brand's look: a colour of the day is the subject of its post, not a brand colour.

### Reviews

A `review` block holds what a critic wrote about the work: a record review, a restaurant critic's line, a jury's words. Its 2-space lines start with the keys, then the words:

| Key | Required | Description |
|-----|----------|-------------|
| `by:` | Yes | Who wrote it where, as a post credits it: `Jane Roe, Field Notes` |
| `on:` | No | `YYYY-MM-DD`: when it appeared |
| `link:` | No | Where to read it (`https://`) |

The words follow on the next 2-space lines, as published; a `#` line among them is part of the words. Once the words have started, a line that begins with `by:` is a word, not a key.

Reviews follow the [person's quotes](#quotes): implementations offer them for the open slots of a page that names the work, verbatim, in quotation marks and credited with the review's `by:`. AI writing never writes, extends, shortens or rewrites a review. A critic is not a person of the brand: a review never goes into a `.person` or a `.group`, and needs no consent, because it was published.

**Errors:** a review without `by:`, or without words; a key twice; `on:` that is not a date; `link:` that is not `https://`.

### Exclusion Rule

A `.work` never contains: voice or tone (→ `.identity`), visual parameters (→ `.brand`), post texts (→ `.purpose`, `.story`), the brand's seasons (→ `.time`), a place's hours (→ `.place`), who made it beyond their id (→ `.person`, `.group`).

---

## Context Composition

When an AI agent generates content, the five layers compose into a single context. The composition order is:

```
.identity (reasoning)
    ↓
.brand (derived expression intent)
    ↓
composed upstream
    ↓
.purpose (scope narrows, context adds)
    ↓
.format + .composition (condition the specific act of expression)
```

A story adds the fact files to the context of each page: the [place](#place-place) its `place:` names, the [time](#time-time) entry its `when:` names, the [person](#person-person), [group](#group-group) and [work](#work-work) its `person:`, `group:` and `work:` name. They add facts and variables, never voice.

The purpose does not filter `.identity` and `.brand` separately. It filters the **composed upstream**, which includes both the strategic reasoning from `.identity` and the operationalized parameters from `.brand`. The parser resolves which layer each key originates from.

### Composition Rules

1. `voice.always` and `voice.never` from `.identity` are **always included** unless explicitly excluded by `scope`.
2. `scope.audience` selects which audience blocks to include from `.identity`.
3. `scope.pillars` restricts the pillar scope.
4. `voice` on the purpose adds or overrides writing rules for this content type.
5. `context` adds text that is not present in any upstream layer.
6. If the same key appears in `context` and an upstream layer, the upstream value takes precedence (the context should not restate upstream).

### Validation

[`brand-intent check`](#file-organization) reports the following. A problem fails the check, a warning doesn't.

Problems:

- A file that doesn't parse. This includes a `.time` with a `weekly` or `date` block (they are works since v0.44), a `.brand` asset with a library `group:`, and two colour families naming the same season
- A `slot` references a `typography` style not defined in `.brand`, or a `color` not defined as a theme slot
- A purpose's `framing:` or `palette:` names a framing, theme or colour family the `.brand` doesn't have
- A purpose's, example's or framing's goal is not defined in `.identity`; a `scope.audience` is not in it
- A `purposes` entry in `.format` references a non-existent `.purpose` file; a purpose's `compositions:` a non-existent `.composition` file
- Two purposes, compositions or formats share an id
- A colour family's `season:`, or an example, photo, story, page or work `when:`, names an entry the `.time` doesn't declare
- A story, page or photo names a person that doesn't exist; a page of a purpose with `person: required` has no person; a person's `photos:` lists a photo whose `person:` is someone else, or a photo's `person:` isn't in that person's `photos:`; a page of a purpose with `person: required` names a person with neither a quote nor a photo
- A story, page, person or photo names a group that doesn't exist; a group's `members:` lists a person whose `group:` is another group, or a person's `group:` isn't in that group's `members:`; a group's `photos:` and a photo's `group:` disagree; a page of a purpose with `group: required` has no group, or one with neither a quote nor a photo
- A story, page, example or photo names a work that doesn't exist; a work's `by:` names an id that is neither a person nor a group; a work's `when:` names an entry the `.time` doesn't declare; a work's `photos:` and a photo's `work:` disagree; a page of a purpose with `work: required` has no work
- A `.story` references a format, purpose or composition that doesn't exist, a composition its purpose doesn't list, or a slot its purpose doesn't declare or fixes with `value:`
- A fixed or example text in a `.story` exceeds the slot's limits
- A `.story` names a place that doesn't exist, or uses a place variable without a place (several places and no `place:`), `{address}` without `address:` or an hours variable without `hours`, `{hours NAME}` without that set, `{new-week-hours}` or `{new-hours-from}` without an `hours from` block
- A `.story` uses a time variable the `.time` can't give (no `founded:`, no `season`, no such `daily` entry), a person variable without a person, a group variable without a group, or a work variable without a work or one the work can't give (`{price}` without `price:`, `{on}` or `{days-until}` without `on:`, `{time}` without `time:`)

Warnings:

- A purpose has no `compositions:`, or a composition is listed by no purpose
- A composition has `sticky:` in grid mode, two flows that would overlap, or a distance or width for a format the brand doesn't declare
- Three or more purposes have the same `context` text: it belongs upstream
- `palette: strong` without a family that names a `strong:` pair, or a `combine:` pair that is left out for its contrast
- Keys that are deprecated or ignored: slot `samples:`, `icon:` in a purpose, a `windows` block or a colour family's `from:` date in `.brand`
- What the `.brand` parser warns about, such as a family's `strong:` pair below the `color-rules` minimum
- A file in `media/photos/` or `media/videos/` that is no photo or video

Not checked:

- Whether a `context` restates `.identity` or `.brand` in other words. Rules 5 and 6 above are for whoever writes it
- Whether a person's or a work's `until:` has passed. That depends on the day: implementations don't post such a page
- Whether the ids in a purpose's `logo:`, `photo:`, `video:` and `illustration:` exist, since an implementation may hold assets the `.brand` doesn't declare

---

## File Organization

### Your Brand

A brand lives in its own folder, named after the brand. The folder contains the brand's `.identity`, `.brand` and `.time` files alongside its formats, purposes, compositions, stories, places, people, groups and works:

```
project/
└── brandname/
    ├── brandname.identity
    ├── brandname.brand
    ├── brandname.time
    ├── formats/
    │   └── instagram-4-5-feed-portrait.format
    ├── purposes/
    │   └── daily-bread.purpose
    ├── compositions/
    │   └── editorial.composition
    ├── stories/
    │   └── breads-of-the-week.story
    ├── places/
    │   └── harbour.place
    ├── people/
    │   └── thomas.person
    ├── groups/
    │   └── drax-mill.group
    └── works/
        └── rye-loaf.work
```

Every brand is fully self-contained. Formats, purposes, compositions, stories and fact files are specific to one brand — there are no shared files between brands.

### Examples

Reference brands for learning and inspiration live under `examples/`. They mirror the "your brand" structure but are clearly labeled as reference material — not production, not something to build on directly:

```
project/
└── examples/
    └── krume/
        ├── krume.identity
        ├── krume.brand
        ├── krume.time
        ├── formats/
        ├── purposes/
        ├── compositions/
        ├── stories/
        ├── places/
        ├── people/
        ├── groups/
        └── works/
```

The `brand-intent` npm package ships example brands under `examples/`. Run `brand-intent init` to copy them into your own project.

**Checking a brand folder.** `brand-intent check <brand folder>` parses every file and checks the files against each other, with the same checks a consumer runs: a story's purpose, composition, format, theme, photo, time entry, person, group and work exist; goals and `palette:` names are defined; a format's `purposes:` and a purpose's `compositions:` name files that exist; a purpose's typography, slot `color:` and framing are in the `.brand`, its `scope` audiences in the `.identity`; the variables in a purpose's examples can be filled; people, groups and works name each other correctly; no two purposes, compositions or formats share an id; `media/photos/index.json` and `media/videos/index.json` are current, both libraries resolve, and no `photos/` or `videos/` folder is left beside the `.brand` file. A composition no purpose lists, a purpose without compositions and `sticky:` in a grid-mode composition are warnings. Everything but the media indexes is one function over parsed files, `checkFiles(files)`, which returns each issue with its severity, file and message, and with the line where it has one (given the files' text), so an application that has already loaded a brand runs the same check without a folder. It prints `✗` for each problem and `!` for each warning, as `file:line: message`, and exits 1 on any problem, so it runs as a CI step. A file that doesn't parse is listed with every problem in it, not only the first; `diagnose(files)` returns the same list for the text of single files, as the VS Code extension shows it. A problem that only follows from another, such as a missing key whose line didn't parse, is left out, so fixing what is listed can bring up more. Warnings (an ignored key, a file in `media/photos/` that is no image) never fail it. A subfolder with a `.brand` of its own, such as a draft or an experiment in `lab/`, is a brand folder of its own: it is left out with a warning, and you check it by naming it. A second `.brand` in one of the brand's own folders (`purposes/`, `compositions/` …) is a problem. [Validation](#validation) lists what is checked.

