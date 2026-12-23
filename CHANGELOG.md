# Changelog

What the Brand Intent language gained in each release, by file type. The [specification](SPEC.md) is the source of truth; each key it lists names the version it arrived in.

## v0.80 · 23 Dec 2026

- **Story.** `{hours NAME}` and `{hours NAME short}` give the regular days between two special ones a line of their own: `27.–30.12.26 regulär geöffnet`, `27–30/12/26 open as usual`. Each such line counts for `maxLength` and `maxItems`. Days another set covers, or on which the place is closed anyway, get none.

## v0.79 · 21 Dec 2026

- **Brand.** `figures: tabular` in a `typography` style sets its text in the font's tabular figures, all of the same width; `proportional` in its proportional ones. Without the key, the font's own.
- **Purpose.** A slot's `override: figures:` takes the same values and wins over the style's.

## v0.78 · 21 Dec 2026

- **Purpose.** `divider: rows` draws a line between the rows of a vertical list, also with `columns: 1`, in the theme's `divider` color. `labels: beside` sets each `Label: value` item with the label in the left half and the value in the right; `{hours NAME}`, `{week-hours}` and `{new-week-hours}` alone on a line give the days as label and the times as value.
- **Story.** `place:` takes a comma-separated list of places, and a place variable names one with `of ID`: `{hours christmas of harbour}`. `{hours NAME short}` writes the days with numeric dates (`24.–26.12.26`, `24–26/12/26`).
- **Place.** `short:` is the name where the brand is already named, shown by `{place short}`. A set of special days can't be called `of`.

## v0.77 · 12 Dec 2026

- **All files.** `brand-intent check` reports every problem of every file with its line, not only the first; the package exports `diagnose(files)` for the same list. A slot with missing or conflicting properties is reported on its own line; an impossible date such as `2026-13-40` gets a message with its line instead of a crash.
- **Editor.** The VS Code extension underlines each problem on its line as you type.

## v0.76 · 12 Dec 2026

- **Purpose.** A `goal:` in a purpose or its examples, and a framing's goals, must name a `goal` block of the `.identity`; `palette:` must name a theme or color family of the `.brand`. `brand-intent check` fails otherwise, and warns when three purposes share the same `context`.
- **Brand.** A subfolder with a `.brand` of its own, such as `lab/`, is a brand folder of its own: `brand-intent check` leaves it out with a warning.
- **Reference.** Documents keys that already parsed: `illustration NAME` in the `.brand`; `logo:`, `video:` and `bg-prompt:` in a `.purpose`; `columns:` and `gap:` on a flow slot.

## v0.75 · 6 Dec 2026

- **Brand.** `combine: Theme, Theme, …` names themes whose grounds and text colors may be put together: the `background` slot of one with every other slot of another. A combination reading below the weakest declared theme of its line, or below the `text:` minimum of `color-rules`, does not exist; `brand-intent check` warns about it. A combination has no name: `palette:`, `theme:` and `themes:` can't name it. The key may repeat; a theme stands in one line.

## v0.74 · 5 Dec 2026

- **Story.** The variable `{wind-direction}`: where the wind of `{wind}` comes from, one of eight compass points in the brand's language (`from the northwest`), at most 18 characters; on a calm day a word for variable. It needs coordinates, as the other weather variables.

## v0.73 · 5 Dec 2026

- **Composition.** An anchored flow takes `width: N/M [left|center|right]`, its share of the safe area's width, and `on FORMAT: width N/M [SIDE]` for one format; a format has one distance and one width per flow.
- **Composition.** `flow: width N/M` takes a side, `left`, `center` or `right`, where the column stands; without it, on the side the first slot's text is aligned to. The items keep their own alignment.

## v0.72 · 3 Dec 2026

- **Brand.** `trim:` in a `typography` style also takes `side` and `cap side`: with `side` a left-aligned line stands with the ink of its first glyph on the edge, a right-aligned one with the ink of its last, measured per line; a centred line stays.
- **Purpose.** A slot's `override: trim:` takes the same values; it replaces the style's whole value.

## v0.71 · 3 Dec 2026

- **Brand.** A `typography` style takes `wrap: balance | none`: with `balance` the lines of a paragraph are of even length, in as many lines as without it. Default `none`.
- **Brand.** `balance-shrink: N%`, `0%`–`15%`, lets a balanced style with autofit be set up to N % smaller, never below `autofit-min`, when that saves a line. Default `0%`.
- **Purpose.** A slot's `override:` takes `wrap:` and `balance-shrink:`; the slot wins over its style.

## v0.70.1 · 3 Dec 2026

- **Brand.** The text of a family's `strong:` pair is its figure, not a derived text colour; below `color-rules.text` on the ground, the parser warns.
- **Story.** An `example` takes `when:`, a `.time` window or season it fits; `checkStory` reports an unknown name.

## v0.70 · 2 Dec 2026

- **Brand.** A colour family takes `strong: ground / figure` (`#HEX` or `$ref`), its strong pair. It must be one of the family's valid `pairs`; otherwise it is ignored with a warning.
- **Purpose.** `palette: strong` asks for the strong pair of the colour family in season, or of the family chosen for the page or story, also on a later page of a story.
- **Tooling.** `checkFiles` warns when a purpose asks for `palette: strong` and no family, or a family with a `season:`, names one.

## v0.69.1 · 24 Nov 2026

0.69.0 has the scrim keys; 0.69.1 adds the `brand-colors` comment fix.

- **Purpose.** A slot takes `scrim: none | paragraph | line`, which wins over the purpose's `scrim:` for that slot. Absent, the slot keeps the purpose's.
- **Brand.** `scrim-ground: figure | background` in the `photo-look` sets the ground of a paragraph or line scrim: `figure` (default) is the theme's figure with the theme's `background` as text, `background` the theme's `background` with its text colour. *Breaking:* the ground was the theme's `background` before; a brand that wants it keeps it with `scrim-ground: background`.
- **Brand.** `scrim-opacity: N%` in the `photo-look`, 1%–100%, how opaque that ground is. Default `100%`; any other value is an error.
- **Brand.** In `brand-colors`, an indented line that starts with `#` and a space is a comment, in the flat and the grouped form, also when it holds a colon. Before, such a line could be read as a colour.

## v0.68 · 21 Nov 2026

- **Story.** A page's `background:` is its background: a plain colour (`#RRGGBB` or `{item}`, as before) or the name of a `background NAME` block, which must lie under the page's `theme:`. A plain colour now also means no gradient or pattern of the theme lies on the page. Without the key the page takes its theme's ground and one of its theme's backgrounds.
- **Brand.** A gradient's colours are free (an image's own, or those `points` and `mesh` write); each theme it names keeps its ground as the colour it stands for.
- **Tooling.** `checkStory` reports a background name the `.brand` doesn't declare, or whose `themes:` leave out the page's theme.

## v0.67 · 21 Nov 2026

- **Brand.** A `kind: gradient` background takes `points` or `mesh` instead of `src:`. `points` holds one colour point per line, `#RRGGBB at X% Y% size S%` (places may lie off the sheet); `mesh` holds rows of colours `#RRGGBB #RRGGBB …`, at least two rows of two, all rows the same length. Both need `size:`, the side of the square sheet in px. One of `src:`, `points`, `mesh`; two are an error.
- **Brand.** `motion: drift Ns` on any gradient: it flows and is back where it started after `N` seconds. Absent, it stands still.

## v0.66 · 20 Nov 2026

- **Brand.** `trim: cap | none` in a `typography` block sets the text box: `cap` runs it from the first line's cap height to the last line's baseline, so spacers, padding and anchored-flow distances measure to the letters. Descenders and accents hang outside it. Default `none`; any other value is an error.
- **Purpose.** A slot's `override:` takes `trim:` too.

## v0.65 · 20 Nov 2026

- **Composition.** An anchored flow's distance is a spacing token or a number in cqmin (`flow: top 6.85`), and `flow: center` takes a signed offset (`+m`, `-4.44`; down is `+`). An indented `on FORMAT: VALUE` line gives one format its own distance (`on 4:5: 12.04`); the `flow:` line is the default. Distances are measured from the safe area. Format ids in `on` lines are the one per-format value a composition may hold.
- **Brand.** A finish's `blend:` takes the sixteen modes a browser and a PDF share: `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`. Default stays `overlay`.
- **Tooling.** `brand-intent check` warns about an `on` line naming a format the brand doesn't declare.

## v0.64 · 20 Nov 2026

- **Brand.** `finish NAME` declares the surface over the whole page, ground, photo, text and logo. `kind: grain` takes `amount:` (%) and `size:` (cqmin); `kind: image` takes `src:`, `fit: tile | cover` and, for a tile, `scale:` (cqmin). Both take `blend: multiply | overlay | soft-light | screen`, `opacity:` and `themes:`. A page has one finish: two finishes on one theme are an error.
- **Tooling.** `brand-intent check` reports a finish whose `src:` file is missing.

## v0.63 · 20 Nov 2026

- **Composition.** `flow: top [TOKEN]`, `flow: bottom [TOKEN]` and `flow: center` declare anchored flows: blocks pinned to the safe area's top, bottom or centre, `TOKEN` (a spacing token) away from the edge. A composition has one plain `flow:` or several anchored flows, never both; an anchored flow takes no `spacer-auto` and no `| photo`. When text makes blocks meet, a centre block moves away and keeps at least `m`; top and bottom blocks that meet overflow the page.
- **Tooling.** `brand-intent check` warns about two flows on one anchor and about an anchored flow on the edge of a sticky bar.

## v0.62 · 20 Nov 2026

- **Purpose.** A bare `value:` takes its fixed text on the 4-space lines below it, one line each, so a fixed text can hold line breaks.
- **Brand.** `2xl:` and `3xl:` in `spacing:` add two larger, optional steps above `xl`, for `spacer-2xl` and `spacer-3xl` in a flow.
- **Tooling.** `checkFolder` takes `{ skip }`, folder names it leaves out.

## v0.61 · 20 Nov 2026

- **Brand.** `background NAME` declares the layer between a theme's ground colour and the page's photo. `kind: gradient` takes `src:`, an image file; `kind: pattern` takes `generator:` and `tone: shade | tint`. `themes:` names the themes a background belongs to; a pattern without it fits any theme. It replaces `gradient:` in a theme (v0.59). *Breaking.*
- **Tooling.** The parser rejects `gradient:` in a theme and prints the `background` block that replaces it.

## v0.60 · 20 Nov 2026

- **Brand.** `size:`, `autofit-min:` and `autofit-max:` in a `typography` block are in cqmin, % of the canvas's shorter side, like spacing, instead of % of its height. So are `padding:` and `radius:` of `label` and `cta`, and `scrim-padding:` and `scrim-gap:` in `photo-look`. A value written against a 9:16 height is ×1.78 in cqmin; the defaults moved by that factor. *Breaking.*

## v0.59 · 20 Nov 2026

- ~~**Brand.** `gradient:` in a theme names an image file as the theme's ground.~~ Replaced in v0.61 by the `background` block.

## v0.58 · 12 Nov 2026

- **Story.** `placeholder: true` marks a page's photo or video as a stand-in. The page is not published until a person replaces it.

## v0.57 · 12 Nov 2026

- **Place.** Opening hours can carry dates: `hours from DATE` starts a new regular week on that day, `hours NAME` holds a set of special days with their dates.
- **Story.** `{hours NAME}`, `{new-week-hours}` and `{new-hours-from}` announce them ahead. In a list slot, `{week-hours}` and `{new-week-hours}` count at the longest week.

## v0.56 · 11 Nov 2026

- **Story.** A page can list photos and videos together, and they take turns by date.
- **Composition.** `flow: width 3/4` sets a flow's text narrower, on the side its first slot is aligned to, without a panel behind it.

## v0.55 · 11 Nov 2026

- **Purpose.** `scrim: paragraph` and `scrim: line` set text on a solid ground per paragraph or per line over a photo or video. An empty line in a text starts a new paragraph.
- **Brand.** `scrim-padding` and `scrim-gap` in `photo-look` set the measures.

## v0.54 · 11 Nov 2026

- **Purpose.** Slots are optional: a purpose without slots is its picture or video and the logo.

## v0.53 · 11 Nov 2026

- **Story.** `video:` names one of the brand's videos for a page, instead of a photo. `brand-intent check` reports an id the brand doesn't have.

## v0.52 · 11 Nov 2026

- **Brand.** Photos and videos live in two folders, `media/photos/` and `media/videos/`. A video's file name is its id, its folders are sections; `src:` on a video is gone. *Breaking.*
- **Tooling.** `brand-intent media` writes both indexes (was `brand-intent photos`).

## v0.51 · 11 Nov 2026

- **Format.** `post: reel` posts a page as a Reel.

## v0.50 · 10 Nov 2026

- **Tooling.** `checkFiles` is one cross-file check for the CLI and applications. `brand-intent check` now also checks a format's `purposes:`, a purpose's `compositions:`, scope audiences, slot `color:`, variables in purpose examples and duplicate ids, and warns about unused compositions.

## v0.49.1 · 10 Nov 2026

- No language change.

## v0.49 · 10 Nov 2026

- **Story.** `{NAME short}` gives the short form of `{weekday}`, `{date}`, `{opening}` and `{on}`.

## v0.48 · 10 Nov 2026

- **Story.** A `prompt` block holds the brief that writes the open slots for every date, with an optional `model:`.

## v0.47 · 9 Nov 2026

- **Work.** `review` blocks quote a critic verbatim, with `by:`, `on:` and `link:`.
- **Tooling.** `brand-intent check` parses a brand folder and checks its files against each other.

## v0.46 · 9 Nov 2026

- **Brand.** The photo library is the `photos/` folder: the file name is the id, a subfolder is the section, up to two levels. `src:` and `section:` are gone. *Breaking.*

## v0.45 · 8 Nov 2026

- **Work.** A series lists its items: one per time it comes round, used once or with `items: cycle`, ended by `until:`.
- **Story.** `{item}`, `{item-name}` and `{item-note}` show the day's item; a page's `background:` takes `#RRGGBB` or `{item}`.

## v0.44 · 7 Nov 2026

- **Group.** New fact file: more than one person under one name.
- **Work.** New fact file: what the brand puts out or puts on, with its own date.
- **Time.** `weekly` and `date` blocks leave; `when:` names a window or a season only. *Breaking.*
- **Story, Purpose.** Stories, pages and purposes take `group:` and `work:`; group and work variables replace the occasion variables.
- **Brand.** An asset's library `group:` is now `section:`. *Breaking.*

## v0.43 · 7 Nov 2026

- **Time.** New fact file: founding, seasons, windows and the moments of the day. Windows move here from the `.brand`. *Breaking.*
- **Person.** New fact file: name or role, since, photos, verbatim quotes. The file is the consent, with `consent:` and `until:` dates.
- **Brand.** Colour families name a `season:` instead of `from: MM-DD`; a photo's `person:` is a person id.
- **Story, Purpose.** `person:` and `when:` on stories and pages; time and person variables. A purpose can require a person.
- **All files.** A trailing `# comment` after a value is allowed.

## v0.42 · 6 Nov 2026

- **Brand.** `focus: X% Y%` and `horizon: N%` on a photo mark its subject and horizon line.
- **Story.** `photo: camera` asks for a photo taken now.

## v0.41 · 6 Nov 2026

- **Story.** `when:` sets the date window a story fits. Page lists with `repeat: MIN-MAX`, and `{n}` and `{count}`.

## v0.40 · 4 Nov 2026

- **Purpose, Composition, Story.** A `credit` slot holds the attribution a licence or source asks for. It is fixed or filled by the implementation, never written by AI.

## v0.39 · 4 Nov 2026

- **Story.** A theme per page, and an example photo.
- **Place.** `opening:` and the `{street}` variable.
- **Composition.** `flow:` takes a panel inset and a photo item.

## v0.38 · 4 Nov 2026

- **Place.** A `capacity` block (indoor, outdoor).
- **Story.** `{week-hours}` writes the week, one line per run of days with the same times.
- **Purpose.** In a one-column labelled list, a line without a label continues the item above.

## v0.37 · 4 Nov 2026

- **Place.** New file type: address, coordinates, maps link, context and weekly opening hours.
- **Story.** `place:` and the variables `{place}`, `{address}`, `{hours}`, `{opens}`, `{closes}`. Sky and weather use the place's coordinates.

## v0.36 · 4 Nov 2026

- **Purpose.** `photo:` takes a comma list; a new page starts with the first photo in season. A story page's `photo:` overrides it.

## v0.35 · 3 Nov 2026

- **Purpose, Story.** `scrim: none` takes the brand's scrim off.

## v0.34 · 3 Nov 2026

- **Brand.** `scrim` in `photo-look`: a dark gradient under light text on photos, at most this dark.

## v0.33 · 3 Nov 2026

- **Purpose.** List grids: `columns`, labels above, `labelSize`, `divider`.

## v0.32 · 3 Nov 2026

- **Brand.** A `location` block (name, latitude, longitude).
- **Story.** `{sunrise}`, `{sunset}`, `{day-length}` and `{moon}` from the location; `{temperature}`, `{wind}` and `{weather}` from a forecast, never guessed.

## v0.31 · 2 Nov 2026

- **Story.** A page's `photo:` takes a comma list, one per date.

## v0.30 · 2 Nov 2026

- **Format.** `post: feed | story` says how a page is posted. Without it, the format is not posted.

## v0.29 · 2 Nov 2026

- **Format.** Category `facebook`.

## v0.28 · 1 Nov 2026

- **Story.** A page can name its `photo:`, overriding the purpose's default.

## v0.27 · 30 Oct 2026

- **Brand.** App settings leave the language: `app-icon`, `favicon`, `og-image` and `tokens` describe an app, not a brand. *Breaking.*

## v0.26 · 30 Oct 2026

- **Purpose, Story.** Illustrations on purposes and story pages.

## v0.25 · 30 Oct 2026

- **Story.** New file type: ordered pages, each a purpose placed by a composition, with fixed, variable and open slots.

## v0.24 · 29 Oct 2026

- **Format, Brand.** `no:` on a format and `domain:` on a brand are gone: both were deployment decisions, not the brand. *Breaking.*

## v0.23 · 27 Oct 2026

- **Purpose.** `example` blocks hold whole pages (topic, goal, when, slot texts). Slots hold the form, examples the content; slot `samples:` are deprecated.

## v0.22 · 27 Oct 2026

- **Identity.** Voice `instead` pairs (phrase -> replacement), `say:` and `not:` on values, imagery `always`/`never`, image themes, goals, and `review` questions for copy and image.
- **Brand.** Framing `caption:` and `goals:`; a photo's `framing:`, `place:`, `person:` and `taken:`.
- **Purpose.** `goal:`, and `words:`/`sentences:` ranges on slots.

## v0.21 · 27 Oct 2026

- **Brand.** A `headline` theme slot (default `text-primary`; pair themes: text).

## v0.20.2 · 27 Oct 2026

- No language change.

## v0.20.1 · 27 Oct 2026

- **Brand.** A tone counts as its colour in the family reach check.

## v0.20 · 27 Oct 2026

- **Brand.** Tone ladders with `$name.step` references, family `$refs`, levels with family overrides, and undated families.

## v0.19 · 20 Oct 2026

- **Brand.** `photo-fallback:` in colour families: the colours, in order, for text over a photo no pair colour reads on.

## v0.18 · 20 Oct 2026

- **Brand.** Date windows (named yearly ranges) and `when:` on photos. **Purpose.** Samples can be bound to a window.

## v0.17 · 20 Oct 2026

- **Brand.** A `photo-look` block: saturation, contrast, warmth, fade, mono, duotone, fixed.

## v0.16 · 19 Oct 2026

- **Brand.** Colour families take a start date, `from: MM-DD`.

## v0.15 · 19 Oct 2026

- **Brand.** `camera` and `framing` blocks. **Purpose.** Camera facing and a framing module.

## v0.14 · 18 Oct 2026

- **Brand.** `hyphenate: fit` hyphenates a word only when it doesn't fit at the smallest size. Without the flag, words are never broken.

## v0.13 · 18 Oct 2026

- **Brand.** Icon sets (font glyphs, SVGs, Phosphor icons) and a `counter` block, with `counter-bg`/`counter-fg` theme slots.
- **Purpose.** List markers: `none`, `counter` or `icon`.

## v0.12.1 · 18 Oct 2026

- No language change.

## v0.12 · 18 Oct 2026

- **Brand.** `color-mode: brand`: new pages start from a declared theme.

## v0.11 · 17 Oct 2026

- **Brand.** Asset blocks take an optional `group:`.

## v0.10 · 17 Oct 2026

- **Brand.** Theme ground/figure pairs derive the remaining slots; `color-rules` (contrast minimums, avoided combinations); `color-families` (cyclic or sequential); logo variants per alignment.

## v0.9 · 22 Apr 2026

- **Identity.** `purpose:`, why the brand exists.
- **Brand.** Logos take `gltf:` for a 3D model, or `generator:` and `generator-params` for procedural artwork; `src` stays the 2D fallback.

## v0.8 · 21 Apr 2026

- **Brand.** Grouped `brand-colors` (primary, secondary, accent, neutral) with roles, meanings and weights; `state-colors`, `color-bounds`, and `color-mode`, `color-strategy`, `color-adherence`.

## v0.7 · 21 Apr 2026

- **Tooling.** The `/brief` skill exports a portable markdown brand brief.

## v0.6 · 21 Apr 2026

- **Brand.** Theme slots take alpha (`$ref 80%`); `brand-colors` stay solid. Divider `color:` is gone, the theme's `divider` slot decides. *Breaking.*
- **Purpose.** Slots are editable by default; `editable: false` locks one.

## v0.5.1 · 16 Apr 2026

- No language change.

## v0.5 · 16 Apr 2026

- **Purpose.** `editable:` on slots; `value:` sets fixed text AI never overwrites; `analyze: false` skips photo and video analysis.

## v0.4.4 · 15 Apr 2026

- **Purpose.** `bg-prompt:` describes the background for an empty placeholder.

## v0.4.3 · 14 Apr 2026

- No language change.

## v0.4.2 · 14 Apr 2026

- **Composition.** Illustrations take an `offset X Y` from their anchor.

## v0.4.1 · 14 Apr 2026

- **Brand.** `illustration` asset blocks, like logos, photos and videos.

## v0.4 · 13 Apr 2026

- **Composition.** `illustration:` places a decorative illustration: anchor, fit and scale.

## v0.3.2 · 12 Apr 2026

- **Format.** The grid's `band` terminology is gone; it is `rows` throughout. *Breaking.*

## v0.3.1 · 11 Apr 2026

- No language change.

## v0.3 · 11 Apr 2026

- **Brand.** Fonts take `variable:` and `static-*` files, for exports that can't embed variable fonts.
- **Tooling.** The parser ships as an npm export.

## v0.2 · 10 Apr 2026

- **Brand.** `label` and `cta` badge styles; logo, photo and video asset blocks. The `ai-context` block is gone, the `.identity` carries it. *Breaking.*
- **Purpose.** Default logo, photo and video; `camera:`.
- **Tooling.** Parser types follow the file names: `ParsedArchetype` is `ParsedComposition`, `parseLayoutFile` is `parseCompositionFile`. *Breaking for parser users.*
- **All files.** A brand is one self-contained folder.

## v0.1.5 – v0.1.8 · 9 Apr 2026

- **Tooling.** `npx brand-intent init` installs the skills and scaffolds the Krume example. No language change.

## v0.1.4 · 9 Apr 2026

- First release: the five layers, `.identity`, `.brand`, `.format`, `.purpose` and `.composition`.
