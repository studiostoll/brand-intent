// @ts-check
const vscode = require('vscode');
const { registerDiagnostics } = require('./diagnostics');
// Built from the package's parsers: `npm run build:ext` (vsce publish runs it)
const { diagnose } = require('./diagnose');

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  registerDiagnostics(vscode, context, diagnose);

  // ── Composition file completions ─────────────────────────────────────────
  const compositionProvider = vscode.languages.registerCompletionItemProvider(
    [{ language: 'brand-intent-composition' }],
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position).text;
        const prefix = line.substring(0, position.character);
        const items = [];

        // image: line — suggest region keywords
        if (prefix.match(/^image:\s*/)) {
          for (const [v, detail] of [
            ['full', 'Full canvas'],
            ['none', 'No image'],
            ['top--center', 'Top half'],
            ['center--bottom', 'Bottom half'],
            ['top--bottom', 'Full height split'],
            ['top--center cols 1--2', 'Top half, left columns'],
            ['top--center cols 3--4', 'Top half, right columns'],
            ['center--bottom cols 1--2', 'Bottom half, left columns'],
            ['center--bottom cols 3--4', 'Bottom half, right columns'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // logo: line — suggest keyword positions
        if (prefix.match(/^logo:\s*$/)) {
          for (const [v, detail] of [
            ['none', 'No logo'],
            ['top col left', 'Top-left'],
            ['top col right', 'Top-right'],
            ['top col center', 'Top-center'],
            ['bottom col left', 'Bottom-left'],
            ['bottom col right', 'Bottom-right'],
            ['center col center', 'Center-center'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // icon: line — suggest keyword positions
        if (prefix.match(/^icon:\s*$/)) {
          for (const [v, detail] of [
            ['top col right m', 'Top-right, medium'],
            ['top col left m', 'Top-left, medium'],
            ['top col center m', 'Top-center, medium'],
            ['center col right m', 'Center-right, medium'],
            ['center col left m', 'Center-left, medium'],
            ['center col center m', 'Center, medium'],
            ['bottom col right m', 'Bottom-right, medium'],
            ['bottom col left m', 'Bottom-left, medium'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // mode: — suggest layout modes
        if (prefix.match(/^mode:\s*$/)) {
          for (const [v, detail] of [
            ['grid', 'Grid-based positioning'],
            ['flow', 'Content-driven reflow'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
            item.detail = detail;
            items.push(item);
          }
        }

        // flow: split — suggest edge and fraction
        if (prefix.match(/^flow:\s+split\s*$/)) {
          for (const [v, detail] of [
            ['bottom 1/2', 'Text bottom half, image top'],
            ['top 1/2', 'Text top half, image bottom'],
            ['bottom 1/3', 'Text bottom third, image top 2/3'],
            ['top 1/3', 'Text top third, image bottom 2/3'],
            ['left 1/2', 'Text left half, image right'],
            ['right 1/2', 'Text right half, image left'],
            ['left 2/3', 'Text left 2/3, image right 1/3'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // row number after "row "
        if (prefix.match(/\brow\s+$/)) {
          for (const [n, detail] of [
            ['1', 'Top row (A)'], ['2', 'Row 2 (B)'], ['3', 'Row 3 (C)'],
            ['4', 'Row 4 (D)'], ['5', 'Row 5 (E)'], ['6', 'Bottom row (F)'],
          ]) {
            const item = new vscode.CompletionItem(n, vscode.CompletionItemKind.Enum);
            item.detail = detail;
            items.push(item);
          }
        }

        // col keyword after "col " (for logo/icon)
        if (prefix.match(/\bcol\s+$/)) {
          for (const [c, detail] of [
            ['left', 'Left column'],
            ['right', 'Right column'],
            ['center', 'Center column'],
          ]) {
            const item = new vscode.CompletionItem(c, vscode.CompletionItemKind.Enum);
            item.detail = detail;
            items.push(item);
          }
        }

        // logo/icon size after "col X " — s/m/l
        if (prefix.match(/^(?:logo|icon):\s+\S+\s+col\s+\S+\s+$/)) {
          for (const [sz, detail] of [['s', 'Small'], ['m', 'Medium (default)'], ['l', 'Large']]) {
            const item = new vscode.CompletionItem(sz, vscode.CompletionItemKind.Enum);
            item.detail = detail;
            items.push(item);
          }
        }

        // cols range after "cols "
        if (prefix.match(/\bcols\s+$/)) {
          for (const [v, detail] of [
            ['1--4', 'Full width (4 cols)'],
            ['1--3', 'Three-quarter left'],
            ['2--4', 'Three-quarter right'],
            ['1--2', 'Left half'],
            ['3--4', 'Right half'],
            ['2--3', 'Center two'],
            ['1--1', 'Column 1 only'],
            ['4--4', 'Column 4 only'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Enum);
            item.detail = detail;
            items.push(item);
          }
        }

        // alignment after "cols N--M " or "col X "
        if (prefix.match(/--\d\s+$/) || prefix.match(/\bcol\s+\S+\s+(?:row\s+\d+\s+)?cols\s+\S+\s+$/)) {
          for (const a of ['left', 'center', 'right']) {
            const item = new vscode.CompletionItem(a, vscode.CompletionItemKind.Enum);
            item.detail = 'Text alignment';
            items.push(item);
          }
        }

        // slot names at start of line or after |
        if (prefix.match(/^\s*\|\s*$/) || prefix.match(/^\s*$/)) {
          for (const [s, detail] of [
            ['primary left', 'Primary text slot, left-aligned'],
            ['primary center', 'Primary text slot, centered'],
            ['primary right', 'Primary text slot, right-aligned'],
            ['secondary left', 'Secondary text slot, left-aligned'],
            ['secondary center', 'Secondary text slot, centered'],
            ['detail left', 'Detail text slot, left-aligned'],
            ['meta left', 'Meta text slot, left-aligned'],
            ['cta left', 'Call-to-action slot, left-aligned'],
            ['label left', 'Label badge slot, left-aligned'],
            ['photo center m', 'Page photo in the flow, uncropped (no image: line)'],
          ]) {
            const item = new vscode.CompletionItem(s, vscode.CompletionItemKind.Field);
            item.detail = detail;
            items.push(item);
          }
          for (const sp of ['spacer-xs', 'spacer-s', 'spacer-m', 'spacer-l', 'spacer-xl', 'spacer-auto']) {
            const item = new vscode.CompletionItem(sp, vscode.CompletionItemKind.Constant);
            item.detail = sp === 'spacer-auto' ? 'Fill remaining space' : `Fixed spacer: ${sp.slice(7)}`;
            items.push(item);
          }
        }

        // spacer- size suffix
        if (prefix.match(/\bspacer-$/)) {
          for (const [s, detail] of [
            ['xs', 'Extra small'], ['s', 'Small'], ['m', 'Medium'],
            ['l', 'Large'], ['xl', 'Extra large'], ['auto', 'Fill remaining space'],
          ]) {
            const item = new vscode.CompletionItem(s, vscode.CompletionItemKind.Constant);
            item.detail = detail;
            items.push(item);
          }
        }

        // Top-level composition keywords at start of line
        if (prefix.match(/^\s*$/) || prefix.match(/^\s*[\w-]*$/)) {
          for (const [kw, detail] of [
            ['id:', 'Composition identifier (e.g. bottom-left)'],
            ['name:', 'Display name (e.g. Bottom Left)'],
            ['grid:', 'Native grid declaration -- rows cols (e.g. 1 8)'],
            ['image:', 'Image region -- full, none, or top--center etc.'],
            ['logo:', 'Logo placement -- position col side [size]'],
            ['icon:', 'Icon slot placement -- position col side size'],
            ['mode:', 'Layout mode -- grid or flow'],
            ['flow:', 'Flow region -- plain, panel, or split'],
            ['sticky:', 'Sticky header/footer bar'],
          ]) {
            const item = new vscode.CompletionItem(kw, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        }

        return items;
      }
    },
    ' ', ':', '-'  // trigger characters
  );

  // ── Purpose file completions ─────────────────────────────────────────────
  const purposeProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-purpose',
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position).text;
        const prefix = line.substring(0, position.character);
        const items = [];

        // compositions: line — all known composition names
        if (prefix.match(/^compositions:\s*/)) {
          for (const [a, detail] of [
            ['bottom-stack', 'Text stacked at bottom'],
            ['center-stage', 'Text centered'],
            ['top-anchor', 'Text at top'],
            ['editorial', 'Secondary above primary'],
            ['bottom-left', 'Text bottom-left, logo top-right'],
            ['bottom-right', 'Text bottom-right, logo top-left'],
            ['center-left', 'Text centered, left-aligned'],
            ['center-right', 'Text centered, right-aligned'],
            ['top-right', 'Text top-right, logo bottom'],
            ['bottom-bar', 'Text in bottom row'],
            ['split-horizontal', 'Primary offset from logo'],
            ['diagonal-top-left', 'Primary top-left, secondary bottom-right'],
            ['diagonal-top-right', 'Primary top-right, secondary bottom-left'],
            ['info-list', 'Headline top, list in columns'],
            ['half-stack-top', 'Text top half, photo bottom (flow+split)'],
            ['half-stack-bottom', 'Photo top half, text bottom (flow+split)'],
            ['ruled-split', 'Kicker + divider + headline, image top half'],
            ['caption-ruled', 'Headline + divider + caption over full image'],
            ['quote-ruled', 'Quote + divider + attribution over full image'],
            ['longread', 'Flow: sticky header, body columns, divider'],
            ['panel', 'Flow: floating panel over full image'],
            ['caption', 'Flow: sticky logo, small caption at bottom'],
            ['sign', 'Flow: horizontal signage, sticky logo left'],
            ['sign-icons', 'Flow: horizontal icon row'],
            ['sign-text-only', 'Signage: text only (grid)'],
            ['sign-icon-text', 'Signage: icon + text (grid)'],
            ['sign-icon-only', 'Signage: single icon (grid)'],
          ]) {
            const item = new vscode.CompletionItem(a, vscode.CompletionItemKind.Reference);
            item.detail = detail;
            items.push(item);
          }
        }

        // density: values
        if (prefix.match(/^density:\s*$/)) {
          for (const [v, detail] of [
            ['light', 'Minimal content density'],
            ['medium', 'Standard content density'],
            ['full', 'Maximum content density'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
            item.detail = detail;
            items.push(item);
          }
        }

        // defaultIcon: icon name (Phosphor kebab-case)
        if (prefix.match(/^defaultIcon:\s*/)) {
          for (const [name, detail] of [
            ['arrow-right', 'Arrow right'], ['arrow-left', 'Arrow left'],
            ['arrow-up', 'Arrow up'], ['arrow-down', 'Arrow down'],
            ['map-pin', 'Map pin'], ['map-pin-line', 'Map pin (outline)'],
            ['info', 'Info circle'], ['warning', 'Warning triangle'],
            ['warning-circle', 'Warning circle'], ['check', 'Checkmark'],
            ['check-circle', 'Checkmark circle'], ['x-circle', 'X circle'],
            ['phone', 'Phone'], ['envelope', 'Envelope / email'],
            ['globe', 'Globe / website'], ['house', 'House'],
            ['calendar', 'Calendar'], ['clock', 'Clock'],
            ['star', 'Star'], ['heart', 'Heart'],
            ['lighthouse', 'Lighthouse'], ['anchor', 'Anchor'],
            ['fish', 'Fish'], ['compass', 'Compass'],
            ['parking', 'Parking'], ['wheelchair', 'Wheelchair / accessible'],
            ['fork-knife', 'Restaurant'], ['bed', 'Accommodation'],
            ['number-circle-one', 'Number 1'], ['number-circle-two', 'Number 2'],
            ['number-circle-three', 'Number 3'], ['number-circle-four', 'Number 4'],
          ]) {
            const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // defaultIcon weight after icon name
        if (prefix.match(/^defaultIcon:\s+[\w-]+\s+$/)) {
          for (const [w, detail] of [
            ['thin', 'Thinnest weight'], ['light', 'Light weight'],
            ['regular', 'Regular weight (default)'], ['bold', 'Bold weight'],
            ['fill', 'Filled variant'], ['duotone', 'Duotone variant'],
          ]) {
            const item = new vscode.CompletionItem(w, vscode.CompletionItemKind.Enum);
            item.detail = detail;
            items.push(item);
          }
        }

        // slot X line
        if (prefix.match(/^slot\s+$/)) {
          for (const [s, detail] of [
            ['primary', 'Primary text slot'], ['secondary', 'Secondary text slot'],
            ['detail', 'Detail text slot'], ['meta', 'Meta text slot'],
            ['cta', 'Call-to-action slot'], ['label', 'Label badge slot'],
          ]) {
            const item = new vscode.CompletionItem(s, vscode.CompletionItemKind.Field);
            item.detail = detail;
            items.push(item);
          }
        }

        // Indented slot property names
        if (prefix.match(/^\s+$/) || prefix.match(/^\s+[\w]*$/)) {
          for (const [p, detail] of [
            ['label:', 'Display name shown in UI'],
            ['topic:', 'Example: what the page is about'],
            ['goal:', 'Example: identity goal for this page'],
            ['when:', 'Example: .time entry it fits (window or season)'],
            ['work:', 'Example: the .work it is about (picked while the work is in season)'],
            ['maxLength:', 'Character limit'],
            ['font:', 'Font family + weight'],
            ['size:', 'Base font size (% of canvas height)'],
            ['opsz:', 'Optical size axis value'],
            ['lineHeight:', 'Line height: a multiplier or a percentage'],
            ['letterSpacing:', 'Letter spacing in em units'],
            ['typography:', 'Typography style reference ($name)'],
            ['color:', 'Color token reference ($name)'],
            ['type:', 'Slot type (text or list)'],
          ]) {
            const item = new vscode.CompletionItem(p, vscode.CompletionItemKind.Property);
            item.detail = detail;
            items.push(item);
          }
        }

        // scope block properties
        if (prefix.match(/^\s+(audience|pillars):\s*$/)) {
          // Just trigger — values are brand-specific
        }

        // voice block properties (2-space indent)
        if (prefix.match(/^\s{2}[\w-]*$/)) {
          for (const [p, detail] of [
            ['sentence-max:', 'Maximum words per sentence'],
            ['headline-pattern:', 'Headline pattern -- noun-first, verb-first, any'],
            ['number-format:', 'Number format -- digit, cardinal, ordinal'],
          ]) {
            const item = new vscode.CompletionItem(p, vscode.CompletionItemKind.Property);
            item.detail = detail;
            items.push(item);
          }
        }

        // Top-level purpose keywords at start of line
        if (prefix.match(/^\s*$/) || prefix.match(/^\s*[\w-]*$/)) {
          for (const [kw, detail] of [
            ['id:', 'Purpose identifier (e.g. outdoor-sign)'],
            ['name:', 'Display name (e.g. Outdoor Sign)'],
            ['compositions:', 'Preferred compositions (comma-separated)'],
            ['density:', 'Content density -- light, medium, or full'],
            ['defaultIcon:', 'Default icon name (Phosphor kebab-case) + weight'],
            ['person: required', 'Every page speaks about a .person'],
            ['group: required', 'Every page speaks about a .group'],
            ['work: required', 'Every page speaks about a .work'],
            ['scope', 'Narrow the composed upstream for this purpose'],
            ['voice', 'Purpose-specific writing rules for AI text generation'],
            ['context', 'Add purpose-specific slot guidance'],
            ['slot primary', 'Define primary text slot'],
            ['slot secondary', 'Define secondary text slot'],
            ['slot detail', 'Define detail text slot'],
            ['slot meta', 'Define meta text slot'],
            ['slot cta', 'Define call-to-action slot'],
            ['slot label', 'Define label badge slot'],
            ['example', 'One example page: texts of all slots together'],
          ]) {
            const item = new vscode.CompletionItem(kw, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        }

        return items;
      }
    },
    ' ', ':'  // trigger characters
  );

  // ── Format file completions ──────────────────────────────────────────────
  const formatProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-format',
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position).text;
        const prefix = line.substring(0, position.character);
        const items = [];

        // category: value
        if (prefix.match(/^category:\s*/)) {
          for (const [v, detail] of [
            ['instagram', 'Instagram -- px dimensions'],
            ['facebook', 'Facebook Page -- px dimensions'],
            ['linkedin', 'LinkedIn -- px dimensions'],
            ['print', 'Print -- mm dimensions, 300 dpi'],
            ['signage', 'Signage/banners -- mm dimensions, 300 dpi'],
            ['digital-signage', 'A screen in a place (info screen) -- px dimensions, not posted'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
            item.detail = detail;
            items.push(item);
          }
        }

        // post: value
        if (prefix.match(/^post:\s*/)) {
          for (const [v, detail] of [
            ['feed', 'Posted to the feed'],
            ['story', 'Posted as a story'],
            ['reel', 'Posted as a Reel (a video: the page has to move)'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
            item.detail = detail;
            items.push(item);
          }
        }

        // size: value — common presets
        if (prefix.match(/^size:\s*/)) {
          for (const [v, detail] of [
            ['1080 1080', 'Square (1:1) -- Instagram'],
            ['1080 1350', 'Portrait 4:5 -- Instagram feed'],
            ['1080 1920', 'Story/Reel (9:16)'],
            ['1080 566', 'Landscape 1.91:1 -- LinkedIn'],
            ['1200 628', 'Landscape -- LinkedIn/Facebook'],
            ['594mm 297mm', 'A4 Landscape -- print'],
            ['210mm 297mm', 'A4 Portrait -- print'],
            ['600mm 300mm', '2:1 Sign -- signage'],
            ['600mm 200mm', '3:1 Sign -- signage'],
            ['1200mm 200mm', '6:1 Sign -- signage'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // dpi: value
        if (prefix.match(/^dpi:\s*/)) {
          for (const [v, detail] of [
            ['300', 'Standard print/signage resolution'],
            ['150', 'Screen-quality print'],
            ['72', 'Screen only'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // bleed: value
        if (prefix.match(/^bleed:\s*/)) {
          for (const [v, detail] of [
            ['3mm', 'Standard bleed (3mm)'],
            ['5mm', 'Extended bleed (5mm)'],
            ['0', 'No bleed'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // comfort: value
        if (prefix.match(/^comfort:\s*/)) {
          for (const [v, detail] of [
            ['40', 'Standard inner margin (px)'],
            ['10mm', 'Standard inner margin (mm)'],
            ['20mm', 'Generous inner margin (mm)'],
            ['0', 'No comfort margin'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // danger: and crop: values — shorthand hint
        if (prefix.match(/^(?:danger|crop):\s*$/)) {
          for (const [v, detail] of [
            ['0', 'No safe zone (all sides)'],
            ['0 0 0 0', 'No safe zone (T R B L)'],
            ['none', 'No crop zone (crop: only)'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // crop: none shorthand
        if (prefix.match(/^crop:\s*/)) {
          const item = new vscode.CompletionItem('none', vscode.CompletionItemKind.Value);
          item.detail = 'No crop zone';
          items.push(item);
        }

        // Top-level format keywords at start of line
        if (prefix.match(/^\s*$/) || prefix.match(/^\s*[\w-]*$/)) {
          for (const [kw, detail] of [
            ['id:', 'Format identifier (e.g. sign-6:1)'],
            ['label:', 'Short display label (e.g. 6:1)'],
            ['sublabel:', 'Format type label (e.g. Sign)'],
            ['category:', 'Format category -- instagram|facebook|linkedin|print|signage|presentation|digital-signage'],
            ['post:', 'How a page is posted -- feed|story|reel (absent = not posted)'],
            ['size:', 'Canvas dimensions -- px (e.g. 1080 1080) or mm (e.g. 594mm 297mm)'],
            ['dpi:', 'Resolution -- print/signage only (default: 300)'],
            ['bleed:', 'Bleed margin -- mm (e.g. 3mm)'],
            ['grid:', 'Custom grid override -- rows cols (e.g. 1 8)'],
            ['danger:', 'Danger zone insets -- 1, 2, or 4 values (T R B L)'],
            ['crop:', 'Crop zone insets -- T R B L, or none'],
            ['comfort:', 'Inner margin -- px or mm (e.g. 10mm)'],
            ['purposes:', 'Allowed purpose IDs (comma-separated)'],
          ]) {
            const item = new vscode.CompletionItem(kw, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        }

        return items;
      }
    },
    ' ', ':'
  );

  // ── Brand file completions ───────────────────────────────────────────────
  const brandProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-brand',
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position).text;
        const prefix = line.substring(0, position.character);
        const items = [];

        // language: values
        if (prefix.match(/^language:\s*/)) {
          for (const [v, detail] of [['de', 'German'], ['en', 'English'], ['fr', 'French'], ['es', 'Spanish']]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // locale: values
        if (prefix.match(/^locale:\s*/)) {
          for (const [v, detail] of [
            ['de-DE', 'German (Germany)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'],
            ['fr-FR', 'French (France)'], ['es-ES', 'Spanish (Spain)'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.Value);
            item.detail = detail;
            items.push(item);
          }
        }

        // theme ThemeName — generic prompt (no brand-specific names)
        if (prefix.match(/^theme\s+$/)) {
          for (const [v, detail] of [
            ['Primary', 'Primary brand theme'],
            ['Secondary', 'Secondary/alternate theme'],
            ['Dark', 'Dark mode theme'],
            ['Light', 'Light mode theme'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
            item.detail = detail;
            items.push(item);
          }
        }

        if (prefix.match(/^\s{2,}$/) || prefix.match(/^\s{2,}[\w-]*$/)) {
          {
            // Generic indented properties (theme slots, spacing, font, typography, divider)
            for (const [slot, detail] of [
              ['background:', 'Canvas background color'],
              ['text-primary:', 'Primary text color'],
              ['headline:', 'Headline color (default: text-primary)'],
              ['text-secondary:', 'Secondary text color'],
              ['text-tertiary:', 'Tertiary text color'],
              ['text-subtle:', 'Subtle text color'],
              ['text-muted:', 'Muted text color'],
              ['logo:', 'Logo tint color'],
              ['sticker-bg:', 'Sticker background color'],
              ['sticker-fg:', 'Sticker foreground color'],
              ['cta:', 'Call-to-action accent color'],
              ['icon:', 'Icon color'],
              ['unit:', 'Spacing unit (e.g. cqmin)'],
              ['xs:', 'Extra-small spacing value'],
              ['s:', 'Small spacing value'],
              ['m:', 'Medium spacing value'],
              ['l:', 'Large spacing value'],
              ['xl:', 'Extra-large spacing value'],
              ['name:', 'Font family name'],
              ['fallback:', 'Fallback font family'],
              ['source:', 'Font source path or URL'],
              ['thickness:', 'Divider thickness'],
              ['width:', 'Divider width'],
              ['color:', 'Divider color'],
              ['spacing:', 'Divider spacing'],
              ['align:', 'Divider alignment'],
            ]) {
              const item = new vscode.CompletionItem(slot, vscode.CompletionItemKind.Property);
              item.detail = detail;
              items.push(item);
            }
          }
        }

        // Top-level brand keywords at start of line
        if (prefix.match(/^\s*$/) || prefix.match(/^\s*[\w-]*$/)) {
          for (const [kw, detail] of [
            ['id:', 'Brand identifier'],
            ['name:', 'Display name'],
            ['language:', 'Primary language code (e.g. de, en)'],
            ['locale:', 'Locale (e.g. de-DE, en-US)'],
            ['theme ', 'Inline color theme block'],
            ['spacing:', 'Spacing scale block'],
            ['brand-colors', 'Brand color definitions block'],
            ['font ', 'Named font definition block'],
            ['typography ', 'Named typography style block'],
            ['divider ', 'Named divider style block'],
          ]) {
            const item = new vscode.CompletionItem(kw, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        }

        return items;
      }
    },
    ' ', ':'
  );

  // ── Identity file completions ────────────────────────────────────────────
  const identityProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-identity',
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position).text;
        const prefix = line.substring(0, position.character);
        const items = [];

        // Detect which block we're in
        let currentBlock = null;
        for (let i = position.line - 1; i >= 0; i--) {
          const prevLine = document.lineAt(i).text;
          if (prevLine.match(/^voice\s*$/)) { currentBlock = 'voice'; break; }
          if (prevLine.match(/^pillars\s*$/)) { currentBlock = 'pillars'; break; }
          if (prevLine.match(/^narrative\s*$/)) { currentBlock = 'narrative'; break; }
          if (prevLine.match(/^values\s*$/)) { currentBlock = 'values'; break; }
          if (prevLine.match(/^audience\s+/)) { currentBlock = 'audience'; break; }
          if (prevLine.match(/^anti-audience\s+/)) { currentBlock = 'anti-audience'; break; }
          if (!prevLine.match(/^\s/) && prevLine.trim() !== '') break;
        }

        // Indented properties inside blocks
        if (prefix.match(/^\s+$/) || prefix.match(/^\s+[\w]*$/)) {
          if (currentBlock === 'voice') {
            for (const [p, detail] of [
              ['register:', 'Voice register (e.g. warm, authoritative, playful)'],
              ['persona:', 'Brand persona description'],
              ['rhythm:', 'Writing rhythm (e.g. short-punchy, flowing)'],
              ['always:', 'Voice traits to always use'],
              ['never:', 'Voice traits to never use'],
            ]) {
              const item = new vscode.CompletionItem(p, vscode.CompletionItemKind.Property);
              item.detail = detail;
              items.push(item);
            }
          } else if (currentBlock === 'pillars') {
            for (const [p, detail] of [
              ['primary:', 'Primary brand pillar'],
              ['secondary:', 'Secondary brand pillar'],
              ['avoid:', 'Anti-pillar -- what the brand avoids'],
            ]) {
              const item = new vscode.CompletionItem(p, vscode.CompletionItemKind.Property);
              item.detail = detail;
              items.push(item);
            }
          } else if (currentBlock === 'audience') {
            for (const [p, detail] of [
              ['label:', 'Audience segment label'],
              ['profile:', 'Audience profile description'],
              ['motivation:', 'What motivates this audience'],
              ['language:', 'Language preferences for this audience'],
            ]) {
              const item = new vscode.CompletionItem(p, vscode.CompletionItemKind.Property);
              item.detail = detail;
              items.push(item);
            }
          } else if (currentBlock === 'anti-audience') {
            for (const [p, detail] of [
              ['label:', 'Anti-audience segment label'],
              ['description:', 'Why this audience is excluded'],
            ]) {
              const item = new vscode.CompletionItem(p, vscode.CompletionItemKind.Property);
              item.detail = detail;
              items.push(item);
            }
          }
        }

        // archetype: value completions
        if (prefix.match(/^archetype:\s*/)) {
          for (const [v, detail] of [
            ['craftsman', 'The Craftsman -- mastery and quality'],
            ['sage', 'The Sage -- wisdom and knowledge'],
            ['explorer', 'The Explorer -- freedom and discovery'],
            ['hero', 'The Hero -- courage and achievement'],
            ['outlaw', 'The Outlaw -- rebellion and disruption'],
            ['magician', 'The Magician -- transformation and vision'],
            ['innocent', 'The Innocent -- optimism and simplicity'],
            ['ruler', 'The Ruler -- control and authority'],
            ['caregiver', 'The Caregiver -- nurture and protection'],
            ['creator', 'The Creator -- imagination and expression'],
            ['jester', 'The Jester -- humor and spontaneity'],
            ['everyman', 'The Everyman -- belonging and authenticity'],
          ]) {
            const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
            item.detail = detail;
            items.push(item);
          }
        }

        // Top-level identity keywords at start of line
        if (prefix.match(/^\s*$/) || prefix.match(/^\s*[\w-]*$/)) {
          for (const [kw, detail] of [
            ['essence:', 'Core brand essence -- one-line distillation'],
            ['promise:', 'Brand promise to the audience'],
            ['tagline:', 'Brand tagline -- short memorable phrase'],
            ['positioning:', 'Brand positioning statement'],
            ['mission:', 'Brand mission -- purpose and reason for being'],
            ['vision:', 'Brand vision -- aspirational future state'],
            ['archetype:', 'Brand archetype (e.g. craftsman, sage, explorer)'],
            ['voice', 'Voice characteristics block'],
            ['pillars', 'Brand pillars block'],
            ['narrative', 'Brand narrative block -- long-form brand story'],
            ['values', 'Brand values block -- core value names'],
            ['audience ', 'Audience segment block (followed by segment name)'],
            ['anti-audience ', 'Anti-audience segment block (followed by segment name)'],
          ]) {
            const item = new vscode.CompletionItem(kw, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        }

        return items;
      }
    },
    ' ', ':'
  );

  // ── Hover documentation ──────────────────────────────────────────────────

  /** @type {Record<string, string>} */
  const COMPOSITION_HOVER_DOCS = {
    'image:': '**`image:`** -- Photo region.\n\n`full` fills the canvas. `none` disables the image. Region keywords like `top--center` define partial fills.\nOptional `cols 1--2` restricts the photo to specific columns.',
    'logo:': '**`logo:`** -- Logo position.\n\n`row N col X` places the logo at grid row N (1-6), column X.\n`top/center/bottom col X` uses grid keywords.\n\n**col values:** `left`, `right`, `center`.\n\n**size (optional):** `s` (65%), `m` (default, 100%), `l` (140%) of base logo size.',
    'icon:': '**`icon:`** -- Icon slot position.\n\nSame syntax as `logo:` but for a decorative icon.\n\nIcons are always decorative -- set the icon in the `.purpose` file with `defaultIcon:`.',
    'grid:': '**`grid:`** -- Native grid declaration.\n\n`grid: rows cols` declares that this composition was designed for a specific grid.\nWhen the format\'s grid matches, column indices are used directly (no proportional mapping).',
    'mode:': '**`mode:`** -- Layout mode.\n\n`grid` = grid-based positioning. `flow` = content-driven reflow.',
    'flow:': '**`flow:`** -- Flow region.\n\nBare `flow:` fills remaining space.\n`flow: panel bottom-left 2/3 1/1` creates a floating panel; add `inset` to set it on the safe-area lines with equal padding.\n`flow: split bottom 1/2` splits canvas -- text in specified fraction, image fills the rest.\n`flow: width 3/4` sets the content narrower -- that share of the flow\'s width, on the side the first slot\'s text is aligned to.\n\nWith `image: full` + `split`, photo covers entire canvas and text overlays the split region.',
    'sticky:': '**`sticky:`** -- Sticky bar.\n\n`sticky: top s` creates a small bar at the top.\nContains `| logo` and `| label` items.\n\nPositions: `top`, `bottom`, `left`, `right`. Sizes: `s`, `m`, `l`.',
    'primary': '**`primary`** -- Primary text slot.\n\nThe headline or main message. Usually largest and most prominent.',
    'secondary': '**`secondary`** -- Secondary text slot.\n\nSupporting text. Smaller than primary.',
    'detail': '**`detail`** -- Detail text slot.\n\nSmall supporting text for dates, locations, or context.',
    'meta': '**`meta`** -- Meta text slot.\n\nMetadata like author, date, or category.',
    'cta': '**`cta`** -- Call-to-action slot.\n\nAction prompt or button label.',
    'label': '**`label`** -- Label badge slot.\n\nSmall label or tag, often used for categories or badges.',
  };

  /** @type {Record<string, string>} */
  const PURPOSE_HOVER_DOCS = {
    'compositions:': '**`compositions:`** -- Preferred compositions.\n\nComma-separated list of `.composition` file IDs. The layout engine randomly picks from this list.\n\nExample: `compositions: bottom-left, center-left, editorial`',
    'density:': '**`density:`** -- Content density.\n\n`light` = minimal content, `medium` = standard, `full` = maximum content density.',
    'defaultIcon:': '**`defaultIcon:`** -- Default Phosphor icon.\n\nKebab-case Phosphor icon name, optionally followed by a weight.\n\nExample: `defaultIcon: calendar regular`\n\nWeights: `thin`, `light`, `regular`, `bold`, `fill`, `duotone`',
    'slot': '**`slot`** -- Text slot definition.\n\nFollowed by `primary`, `secondary`, `detail`, `meta`, `cta`, or `label`.\nIndented properties below define the slot\'s typography and content.',
    'scope': '**`scope`** -- Narrow the composed upstream for this purpose.\n\nIndented properties specify which audience segments or pillars to include when composing AI context for this purpose.',
    'voice': '**`voice`** -- Purpose-specific writing rules.\n\nIndented key: value pairs for AI text generation hints.\n\nCommon properties: `sentence-max`, `headline-pattern`, `number-format`.',
    'context': '**`context`** -- Add purpose-specific slot guidance.\n\nIndented text adds only what is genuinely specific to this content type — slot-level instructions that cannot be derived from identity or brand.',
    'label:': '**`label:`** -- Display name for this slot in the UI.',
    'samples:': '**`samples:`** -- Deprecated.\n\nWrite whole pages as `example` blocks instead. Parsers still read slot samples and pair them by position.',
    'example': '**`example`** -- One example page.\n\nIndented `SLOTID: text` lines fill the slots together, about one topic. A bare `SLOTID:` takes the following 4-space lines (list items).\nOptional: `topic:`, `goal:`, `when:`, `work:`.',
    'topic:': '**`topic:`** -- What this example page is about, one sentence.\n\nBecomes the page topic for AI writing and review.',
    'when:': '**`when:`** -- In season.\n\nName of a `.time` entry: a window or a season. The example is only picked in season. Content about a work names the work with `work:` instead.',
    'work:': '**`work:`** -- On an example: the `.work` it is about, picked while the work is in season. At the top: `work: required`, every page of this purpose speaks about a `.work`.',
    'person:': '**`person:`** -- `person: required`.\n\nEvery page of this purpose speaks about a `.person`: a quote, a portrait, a recommendation. A page without one is not posted.',
    'group:': '**`group:`** -- `group: required`.\n\nEvery page of this purpose speaks about a `.group`: the band, the estate. A page without one is not posted.',
    'maxLength:': '**`maxLength:`** -- Maximum character count for this slot.',
    'font:': '**`font:`** -- Font family name and weight.',
    'size:': '**`size:`** -- Base font size.\n\nScaled proportionally to the canvas.',
    'lineHeight:': '**`lineHeight:`** -- Line height as a multiplier or a percentage (`1.1` or `110%`).',
    'letterSpacing:': '**`letterSpacing:`** -- Letter spacing in em (e.g. `0.02`).',
    'opsz:': '**`opsz:`** -- Optical size axis value for variable fonts.',
    'typography:': '**`typography:`** -- Typography style reference.\n\nReferences a named typography style from the `.brand` file (e.g. `$heading`).',
    'color:': '**`color:`** -- Color token reference.\n\nReferences a color token from the `.brand` file (e.g. `$text-primary`).',
  };

  /** @type {Record<string, string>} */
  const BRAND_HOVER_DOCS = {
    'id:': '**`id:`** -- Brand identifier.\n\nUsed as the key in multi-brand setups and as the brand file name.',
    'name:': '**`name:`** -- Display name for this brand.',
    'language:': '**`language:`** -- Primary language code.\n\nUsed for AI context and text direction hints.\n\nExample: `language: de`',
    'locale:': '**`locale:`** -- Full locale code.\n\nUsed for date/number formatting.\n\nExample: `locale: de-DE`',
    'theme': '**`theme ThemeName`** -- Inline color theme block.\n\nOnly used when `tokens: inline`. Each theme defines color slots.\nIndented lines: `slot-name: #HEX  # optional annotation`',
    'spacing:': '**`spacing:`** -- Spacing scale block.\n\nOnly used when `tokens: inline`. Indented key-value pairs define the spacing unit and named sizes.\n\n```\nspacing:\n  unit: cqmin\n  xs: 1.5\n  s: 2\n  m: 3\n  l: 5\n  xl: 6.5\n```',
    'brand-colors': '**`brand-colors`** -- Brand color definitions.\n\nDefines named brand colors with optional print specifications (Pantone, HKS, CMYK).',
    'font': '**`font Name`** -- Named font definition block.\n\nDefines a font family with name, fallback, and source.',
    'typography': '**`typography Name`** -- Named typography style block.\n\nDefines reusable typography settings (font ref, weight, size, line height, etc.).',
    'divider': '**`divider Name`** -- Named divider style block.\n\nDefines a reusable divider style (thickness, width, color, spacing, alignment).',
  };

  /** @type {Record<string, string>} */
  const FORMAT_HOVER_DOCS = {
    'category:': '**`category:`** -- Output category.\n\n`instagram` -- Square/portrait social\n`facebook` -- Facebook Page posts and stories\n`linkedin` -- Landscape social\n`print` -- Physical print (uses mm + dpi)\n`signage` -- Large-format display (uses mm + dpi)',
    'post:': '**`post:`** -- How a page in this format is posted.\n\n`feed` -- Feed post\n`story` -- Story\n`reel` -- Reel (a video: the page has to move)\n\nAbsent = the format is not posted.',
    'size:': '**`size:`** -- Canvas dimensions.\n\n`size: width height` in px (social) or mm (print/signage).\n\nExample: `size: 1080 1350` or `size: 594mm 841mm`',
    'dpi:': '**`dpi:`** -- Resolution for print/signage formats.\n\nCommon values: `72` (screen), `150` (large-format), `300` (standard print).',
    'bleed:': '**`bleed:`** -- Bleed margin in mm.\n\nExtra area beyond the trim edge for print. Typically `3` or `5` mm.',
    'comfort:': '**`comfort:`** -- Comfort margin in px (or mm for print).\n\nInner padding from the danger zone edge. Keeps text visually clear of the boundary.',
    'danger:': '**`danger:`** -- Danger zone insets.\n\nCSS-style shorthand: 1, 2, or 4 values.\n`danger: 0` -- all sides 0\n`danger: 10 20` -- top/bottom 10, left/right 20\n`danger: 10 20 30 40` -- top right bottom left',
    'crop:': '**`crop:`** -- Crop/trim insets.\n\nSame shorthand as `danger:`. Marks the physical trim line for print.',
    'grid:': '**`grid:`** -- Custom grid for this format.\n\n`grid: rows cols` -- overrides the default portrait/landscape grid.',
    'purposes:': '**`purposes:`** -- Allowed purpose IDs.\n\nComma-separated list. When set, only these purposes are available for this format.\n\nAbsent = all purposes allowed.',
  };

  /** @type {Record<string, string>} */
  const IDENTITY_HOVER_DOCS = {
    'essence:': '**`essence:`** -- Core brand essence.\n\nA one-line distillation of what the brand fundamentally is.',
    'promise:': '**`promise:`** -- Brand promise.\n\nThe commitment the brand makes to its audience.',
    'tagline:': '**`tagline:`** -- Brand tagline.\n\nA short, memorable phrase that captures the brand spirit.',
    'positioning:': '**`positioning:`** -- Brand positioning.\n\nHow the brand positions itself relative to competitors and in the minds of its audience.',
    'mission:': '**`mission:`** -- Brand mission.\n\nThe brand\'s purpose and reason for being -- what it does and for whom.',
    'vision:': '**`vision:`** -- Brand vision.\n\nThe aspirational future state the brand is working toward.',
    'archetype:': '**`archetype:`** -- Brand archetype.\n\nOne of twelve Jungian brand archetypes: craftsman, sage, explorer, hero, outlaw, magician, innocent, ruler, caregiver, creator, jester, everyman.',
    'voice': '**`voice`** -- Voice characteristics block.\n\nDefines the brand\'s voice traits: register, persona, rhythm, and behavioral guidelines (always/never).',
    'pillars': '**`pillars`** -- Brand pillars block.\n\nDefines primary and secondary brand pillars, plus anti-pillars (what the brand avoids).',
    'narrative': '**`narrative`** -- Brand narrative block.\n\nA long-form brand story. Indented continuation lines form the narrative text.',
    'values': '**`values`** -- Brand values block.\n\nCore brand values listed as indented names (one per line, no colon).',
    'audience': '**`audience Name`** -- Audience segment block.\n\nDefines a target audience segment with label, profile, motivation, and language preferences.',
    'anti-audience': '**`anti-audience Name`** -- Anti-audience segment block.\n\nDefines an audience the brand deliberately does not target, with label and description.',
    'register:': '**`register:`** -- Voice register.\n\nThe tonal register of the brand voice (e.g. warm, authoritative, playful, professional).',
    'persona:': '**`persona:`** -- Brand persona.\n\nA description of the brand as if it were a person.',
    'rhythm:': '**`rhythm:`** -- Writing rhythm.\n\nThe cadence and flow of brand copy (e.g. short-punchy, flowing, staccato).',
    'always:': '**`always:`** -- Voice traits to always use.\n\nGuidelines for what the brand voice should consistently do.',
    'never:': '**`never:`** -- Voice traits to never use.\n\nGuidelines for what the brand voice should avoid.',
    'primary:': '**`primary:`** -- Primary brand pillar.\n\nThe most important brand value or attribute.',
    'secondary:': '**`secondary:`** -- Secondary brand pillar.\n\nA supporting brand value or attribute.',
    'avoid:': '**`avoid:`** -- Anti-pillar.\n\nWhat the brand deliberately avoids or stands against.',
    'label:': '**`label:`** -- Segment label.\n\nShort name for this audience or anti-audience segment.',
    'description:': '**`description:`** -- Anti-audience description.\n\nExplains why this audience segment is excluded from targeting.',
    'profile:': '**`profile:`** -- Audience profile.\n\nDescription of who this audience is.',
    'motivation:': '**`motivation:`** -- Audience motivation.\n\nWhat drives this audience to engage with the brand.',
    'language:': '**`language:`** -- Audience language preferences.\n\nHow this audience prefers to be spoken to.',
  };

  /** @type {Record<string, string>} */
  const STORY_HOVER_DOCS = {
    'id:': '**`id:`** -- Story identifier.',
    'name:': '**`name:`** -- Display name (derived from id if omitted).',
    'format:': '**`format:`** -- Format id every page renders at.',
    'topic:': '**`topic:`** -- Topic, one sentence.\n\nAt the top: what the whole story is about. In a page: what this page adds.',
    'page': '**`page`** -- One page of the story (top level), or `page N` inside an example.\n\n`purpose:` (required), `composition:`, `topic:`, `person:`, `group:`, `work:`, and fixed slot texts. A slot the page does not name is open.',
    'when:': '**`when:`** -- Name of a `.time` window or season the story fits. Content about an occasion names its work with `work:` instead.',
    'person:': '**`person:`** -- Person id the story or the page speaks about. Person variables resolve from it.',
    'group:': '**`group:`** -- Group id the story or the page speaks about. Group variables resolve from it; without one, from the page\'s person\'s group.',
    'work:': '**`work:`** -- Work id the story or the page is about. Work variables resolve from it, and the content is offered while the work is in season.',
    'example': '**`example`** -- Texts for the open slots, about one story topic.\n\n`topic:` and `page N` blocks (2 spaces) with `topic:` and slot texts (4 spaces).',
    'purpose:': '**`purpose:`** -- Purpose id of this page.',
    'place:': '**`place:`** -- Place id the story speaks for.\n\nOmitted with exactly one place: that one. With several: the brand in general, and place variables are not available.',
    'scrim:': '**`scrim:`** -- `none`: no scrim on any page of the story.',
    'prompt': '**`prompt`** -- The brief for writing the open slots anew for every date the story is posted on.\n\nFree text on 2-space lines; an optional `model:` as the first line. At most one per story. Braces in a prompt are plain text.',
    'model:': '**`model:`** -- Name of the model that writes, lowercase kebab-case.\n\nOnly as the first line of `prompt`. The names belong to the implementation. Absent = its default.',
    'illustration:': '**`illustration:`** -- Illustration ids from the `.brand`, comma-separated.\n\nWith several, one is picked per story date.',
    'photo:': '**`photo:`** -- Photo ids from the `.brand`, or `camera`.\n\nWith several, one is picked per story date.',
    'video:': '**`video:`** -- Video ids from the `.brand`.\n\nThe page\'s ground is a video instead of a photo. With several, or beside `photo:`, one is picked per story date.',
    'placeholder:': '**`placeholder:`** -- `true`: the page\'s `photo:` or `video:` ids only hold the place.\n\nA person replaces them before the page goes out, by camera or upload, with a photo or a video. Needs a `photo:` or `video:` on the page, and not `photo: camera`. Default: `false`.',
    'theme:': '**`theme:`** -- Theme name from the `.brand` for this page.',
    'background:': '**`background:`** -- The page\'s ground: `#RRGGBB`, or `{item}` for the day\'s item of the page\'s work.',
    'repeat:': '**`repeat:`** -- `MIN-MAX`: the page is a page list, between MIN and MAX copies in a row. At most one per story.',
    'composition:': '**`composition:`** -- Composition id; one of the purpose\'s `compositions:`.\n\nOmitted = the implementation picks one.',
  };

  /** @type {Record<string, string>} */
  const PLACE_HOVER_DOCS = {
    'id:': '**`id:`** -- Place identifier.',
    'name:': '**`name:`** -- The place\'s name, as people say it.',
    'address:': '**`address:`** -- Postal address. `{street}` is the part up to its first comma.',
    'latitude:': '**`latitude:`** -- Decimal degrees, north positive. Sky and weather variables need it.',
    'longitude:': '**`longitude:`** -- Decimal degrees, east positive. Sky and weather variables need it.',
    'maps:': '**`maps:`** -- Link to the place on a map.',
    'context:': '**`context:`** -- Facts for AI writing.',
    'opening:': '**`opening:`** -- `YYYY-MM-DD`: the day the place opens. `{opening}` shows it.',
    'hours': '**`hours`** -- Regular opening hours.\n\nOne line per day or range of days: `mon-fri: 07:00-18:00`, with optional labelled ranges.\n\n`hours from YYYY-MM-DD` is a new regular week from that day on. `hours NAME` is a set of special days, one line per date: `2026-12-24: 08:00-12:00`, `2026-12-25..2026-12-26: closed`. `{hours NAME}` shows it.',
    'capacity': '**`capacity`** -- People the place holds: `indoor:` and `outdoor:`.',
    'indoor:': '**`indoor:`** -- People inside.',
    'outdoor:': '**`outdoor:`** -- People outside.',
  };

  /** @type {Record<string, string>} */
  const TIME_HOVER_DOCS = {
    'founded:': '**`founded:`** -- `YYYY-MM-DD` or `YYYY`: when the brand started. `{founded}` and `{years}` need it.',
    'season': '**`season NAME`** -- A season of the brand\'s year, with `label:` and `from:`. A `when:` can name it.',
    'label:': '**`label:`** -- The season\'s name as people say it. `{season}` shows it.',
    'from:': '**`from:`** -- `MM-DD`: the day the season starts.',
    'windows': '**`windows`** -- Named yearly date windows, one per 2-space line. A `when:` can name one.',
    'daily': '**`daily`** -- Named moments of the day, one per 2-space line. `{daily NAME}` shows its time.',
  };

  /** @type {Record<string, string>} */
  const PERSON_HOVER_DOCS = {
    'id:': '**`id:`** -- Person identifier.',
    'name:': '**`name:`** -- The name as a post may write it. Omitted = the person is their role.',
    'role:': '**`role:`** -- Who they are to the brand, as a post would say it.',
    'since:': '**`since:`** -- `YYYY-MM-DD` or `YYYY`: since when they have been with the brand.',
    'place:': '**`place:`** -- The place they belong to.',
    'group:': '**`group:`** -- The group they belong to; its `members:` lists them.',
    'reason:': '**`reason:`** -- Why they come, what they do.',
    'context:': '**`context:`** -- Facts for AI writing.',
    'photos:': '**`photos:`** -- Photo ids from the `.brand` that show them, and may be shown.',
    'consent:': '**`consent:`** -- `YYYY-MM-DD`: when the person agreed.',
    'until:': '**`until:`** -- `YYYY-MM-DD`: when the consent ends.',
    'quote': '**`quote`** -- Their words, verbatim, on the following 2-space lines.',
  };

  /** @type {Record<string, string>} */
  const GROUP_HOVER_DOCS = {
    'id:': '**`id:`** -- Group identifier.',
    'name:': '**`name:`** -- The name as posts write it.',
    'role:': '**`role:`** -- What the group is to the brand, as a post would say it.',
    'since:': '**`since:`** -- `YYYY-MM-DD` or `YYYY`: since when.',
    'where:': '**`where:`** -- Region or town, as a post says it. A fact, not a place.',
    'members:': '**`members:`** -- Person ids; each names this group with `group:`.',
    'links:': '**`links:`** -- The group\'s own pages (`https://`).',
    'photos:': '**`photos:`** -- Photo ids from the `.brand` that show the group.',
    'context:': '**`context:`** -- Facts for AI writing.',
    'quote': '**`quote`** -- Words the group published as one, verbatim, on the following 2-space lines.',
  };

  /** @type {Record<string, string>} */
  const WORK_HOVER_DOCS = {
    'id:': '**`id:`** -- Work identifier.',
    'title:': '**`title:`** -- The title as posts write it.',
    'kind:': '**`kind:`** -- What it is, in the brand\'s own word: bread, album, class, event.',
    'by:': '**`by:`** -- Person or group ids the work is by; absent = the brand\'s own.\n\nIn a `review`: who wrote it where, as a post credits it.',
    'on:': '**`on:`** -- The day it comes out or takes place: `MM-DD`, `MM-DD..MM-DD`, `YYYY-MM-DD` or `YYYY-MM-DD..YYYY-MM-DD`.\n\nIn a `review`: `YYYY-MM-DD`, when it appeared.',
    'days:': '**`days:`** -- Weekdays it comes round on: `sat`, `thu-fri`, `mon, wed`.',
    'time:': '**`time:`** -- `HH:MM-HH:MM` or `HH:MM`.',
    'lead:': '**`lead:`** -- Days before `on:` it is in season (default 14).',
    'until:': '**`until:`** -- `YYYY-MM-DD`: the day after which it is no longer posted about.',
    'when:': '**`when:`** -- A `.time` window or season it fits.',
    'place:': '**`place:`** -- The place it is sold, shown or held at.',
    'price:': '**`price:`** -- As a post writes it, with the unit.',
    'links:': '**`links:`** -- Where to buy, listen, book (`https://`).',
    'photos:': '**`photos:`** -- Photo ids from the `.brand` that show the work.',
    'facts:': '**`facts:`** -- Facts for AI writing, on the following 2-space lines.',
    'items:': '**`items:`** -- A series\' items, one per time the work comes round.\n\nOne per 2-space line, `VALUE  Name` (two spaces before the optional name), its note on 4-space lines. `items: cycle` starts over after the last. Needs a one-off `on:`.',
    'review': '**`review`** -- What a critic wrote about the work, verbatim.\n\n`by:` (required), `on:` and `link:` first, then the words on the following 2-space lines.',
    'link:': '**`link:`** -- Where to read the review (`https://`).',
  };

  /**
   * @param {Record<string, string>} docs
   * @returns {vscode.HoverProvider}
   */
  function makeHoverProvider(docs) {
    return {
      /** @param {vscode.TextDocument} document @param {vscode.Position} position */
      provideHover(document, position) {
        const line = document.lineAt(position).text.trim();
        for (const [keyword, md] of Object.entries(docs)) {
          // Match keyword at start of (trimmed) line, or as a bare word
          const pattern = keyword.endsWith(':')
            ? new RegExp(`^${keyword.replace(':', '\\:')}`)
            : new RegExp(`^${keyword}(?:\\s|$)`);
          if (pattern.test(line)) {
            return new vscode.Hover(new vscode.MarkdownString(md));
          }
        }
        return null;
      }
    };
  }

  const compositionHover = vscode.languages.registerHoverProvider(
    [{ language: 'brand-intent-composition' }],
    makeHoverProvider(COMPOSITION_HOVER_DOCS)
  );

  const purposeHover = vscode.languages.registerHoverProvider(
    'brand-intent-purpose',
    makeHoverProvider(PURPOSE_HOVER_DOCS)
  );

  const formatHover = vscode.languages.registerHoverProvider(
    'brand-intent-format',
    makeHoverProvider(FORMAT_HOVER_DOCS)
  );

  const brandHover = vscode.languages.registerHoverProvider(
    'brand-intent-brand',
    makeHoverProvider(BRAND_HOVER_DOCS)
  );

  const identityHover = vscode.languages.registerHoverProvider(
    'brand-intent-identity',
    makeHoverProvider(IDENTITY_HOVER_DOCS)
  );

  const storyHover = vscode.languages.registerHoverProvider(
    'brand-intent-story',
    makeHoverProvider(STORY_HOVER_DOCS)
  );

  const factHovers = [
    ['brand-intent-place', PLACE_HOVER_DOCS], ['brand-intent-time', TIME_HOVER_DOCS], ['brand-intent-person', PERSON_HOVER_DOCS],
    ['brand-intent-group', GROUP_HOVER_DOCS], ['brand-intent-work', WORK_HOVER_DOCS],
  ].map(([language, docs]) => vscode.languages.registerHoverProvider(/** @type {string} */ (language), makeHoverProvider(/** @type {Record<string, string>} */ (docs))));

  const storyProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-story',
    {
      provideCompletionItems(document, position) {
        const prefix = document.lineAt(position).text.substring(0, position.character);
        const items = [];
        const add = (/** @type {[string, string][]} */ list, kind) => {
          for (const [label, detail] of list) {
            const item = new vscode.CompletionItem(label, kind);
            item.detail = detail;
            items.push(item);
          }
        };
        if (/^\w*$/.test(prefix)) {
          add([['id: ', 'Story identifier'], ['name: ', 'Display name'], ['format: ', 'Format id'], ['topic: ', 'Story topic'], ['place: ', 'Place id the story speaks for'], ['when: ', '.time window or season the story fits'], ['person: ', 'Person id the story speaks about'], ['group: ', 'Group id the story speaks about'], ['work: ', 'Work id the story is about'], ['scrim: ', 'none: no scrim on any page'], ['page', 'One page'], ['example', 'Texts for the open slots'], ['prompt', 'The brief for writing the open slots anew for every date']], vscode.CompletionItemKind.Keyword);
        } else if (/^ {2}\w*$/.test(prefix)) {
          const block = [...Array(position.line).keys()].reverse().map(i => document.lineAt(i).text).find(l => /^\S/.test(l) && !l.startsWith('#'));
          if (block?.trim() === 'prompt') {
            // model: is only valid as the block's first line; everything else is the brief
            if (document.lineAt(position.line - 1).text.trim() === 'prompt') add([['model: ', 'Name of the model that writes (optional, first line only)']], vscode.CompletionItemKind.Property);
            return items;
          }
          add([['purpose: ', 'Purpose id'], ['composition: ', 'Composition id'], ['illustration: ', 'Illustration ids from the .brand'], ['photo: ', 'Photo ids from the .brand, or camera'], ['video: ', 'One video id from the .brand, instead of a photo'], ['placeholder: true', 'A person replaces the page\'s photo or video before it goes out'], ['theme: ', 'Theme name from the .brand'], ['background: ', '#RRGGBB or {item}'], ['repeat: ', 'MIN-MAX: a page list'], ['topic: ', 'Topic'], ['person: ', 'Person this page speaks about'], ['group: ', 'Group this page speaks about'], ['work: ', 'Work this page is about'], ['page ', 'Example page N'],
            ['primary: ', 'Slot text'], ['secondary: ', 'Slot text'], ['detail: ', 'Slot text'], ['meta: ', 'Slot text'], ['cta: ', 'Slot text'], ['label: ', 'Slot text']], vscode.CompletionItemKind.Property);
        } else if (/\{[\w-]*$/.test(prefix)) {
          add([['weekday}', 'Full weekday name'], ['weekday short}', 'Abbreviated weekday name, no period'], ['date}', 'Day and month, no year'], ['date short}', 'Day and abbreviated month, no year'],
            ['sunrise}', 'Sunrise, local time (needs location)'], ['sunset}', 'Sunset, local time (needs location)'],
            ['day-length}', 'Sunrise to sunset (needs location)'], ['moon}', 'Moon phase (needs location)'],
            ['temperature}', 'Highest temperature of the day (needs location)'], ['wind}', 'Strongest daytime wind, Beaufort (needs location)'],
            ['weather}', 'The day\'s condition (needs location)'],
            ['place}', 'The place\'s name'], ['address}', 'The place\'s address'], ['street}', 'Street and number: the address up to its first comma'], ['hours}', 'The day\'s opening hours, one range per line'],
            ['week-hours}', 'The week\'s opening hours, one line per group of days'],
            ['hours ', 'A set of special days of the place, one line per date: {hours christmas}'],
            ['new-week-hours}', 'The place\'s next regular week (needs an hours from block)'], ['new-hours-from}', 'The day that week starts (needs an hours from block)'], ['new-hours-from short}', 'That day with the abbreviated month (needs an hours from block)'],
            ['opens}', 'When the place opens that day'], ['closes}', 'When the place closes that day'], ['opening}', 'The day the place opens (needs opening:)'], ['opening short}', 'That day with the abbreviated month (needs opening:)'],
            ['season}', 'The current season\'s label (needs season blocks in .time)'], ['founded}', 'The year the brand started (needs founded:)'], ['years}', 'Whole years since the brand started (needs founded:)'],
            ['daily ', 'The time of a daily moment: {daily oven}'],
            ['person}', 'The person\'s name, or their role without a name (needs person:)'], ['role}', 'The person\'s role'], ['since}', 'The year the person has been with the brand (needs since:)'], ['since-years}', 'Whole years since then (needs since:)'], ['reason}', 'The person\'s reason: (needs reason:)'],
            ['group}', 'The group\'s name (needs group:, or a person with one)'], ['where}', 'The group\'s where: (needs where:)'], ['group-since}', 'The year the group has been with the brand (needs since:)'], ['group-years}', 'Whole years since then (needs since:)'],
            ['work}', 'The work\'s title (needs work:)'], ['kind}', 'The work\'s kind'], ['by}', 'Who the work is by, or the brand\'s name'], ['price}', 'The work\'s price: (needs price:)'],
            ['on}', 'The work\'s next on: day, day and month (needs on:)'], ['on short}', 'That day with the abbreviated month (needs on:)'], ['time}', 'The work\'s time: (needs time:)'], ['days-until}', 'Days to the work\'s next on: day; 0 on the day (needs on:)'],
            ['item}', 'The value of the day\'s item of the work (needs items:)'], ['item-name}', 'That item\'s name'], ['item-note}', 'That item\'s note']], vscode.CompletionItemKind.Variable);
        }
        return items;
      }
    },
    ' ', '{'
  );

  const placeProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-place',
    {
      provideCompletionItems(document, position) {
        const prefix = document.lineAt(position).text.substring(0, position.character);
        const items = [];
        const add = (/** @type {[string, string][]} */ list, kind) => {
          for (const [label, detail] of list) {
            const item = new vscode.CompletionItem(label, kind);
            item.detail = detail;
            items.push(item);
          }
        };
        if (/^\w*$/.test(prefix)) {
          add([['id: ', 'Place identifier'], ['name: ', 'Name, as people say it'], ['address: ', 'Postal address'],
            ['latitude: ', 'Decimal degrees, north positive'], ['longitude: ', 'Decimal degrees, east positive'],
            ['maps: ', 'Link to the place on a map'], ['context: ', 'Facts for AI writing'], ['opening: ', 'YYYY-MM-DD: the day the place opens'], ['hours', 'Regular opening hours'], ['hours from ', 'A new regular week from YYYY-MM-DD on'], ['hours ', 'A named set of special days: hours christmas'], ['capacity', 'People the place holds']], vscode.CompletionItemKind.Keyword);
        } else if (/^ {2}\w*$/.test(prefix)) {
          const block = [...Array(position.line).keys()].reverse().map(i => document.lineAt(i).text).find(l => /^\S/.test(l));
          if (block?.trim() === 'capacity') {
            add([['indoor: ', 'People inside'], ['outdoor: ', 'People outside']], vscode.CompletionItemKind.Property);
            return items;
          }
          add([['mon-fri: ', 'Days: HH:MM-HH:MM, Label HH:MM-HH:MM'], ['mon: ', 'Monday'], ['tue: ', 'Tuesday'], ['wed: ', 'Wednesday'],
            ['thu: ', 'Thursday'], ['fri: ', 'Friday'], ['sat: ', 'Saturday'], ['sun: ', 'Sunday']], vscode.CompletionItemKind.Property);
        }
        return items;
      }
    },
    ' '
  );

  const timeProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-time',
    {
      provideCompletionItems(document, position) {
        const prefix = document.lineAt(position).text.substring(0, position.character);
        const items = [];
        const add = (/** @type {[string, string][]} */ list, kind) => {
          for (const [label, detail] of list) {
            const item = new vscode.CompletionItem(label, kind);
            item.detail = detail;
            items.push(item);
          }
        };
        if (/^\w*$/.test(prefix)) {
          add([['founded: ', 'YYYY-MM-DD or YYYY: when the brand started'], ['season ', 'A season of the brand\'s year (label:, from:)'],
            ['windows', 'Named yearly date windows'], ['daily', 'Named moments of the day']], vscode.CompletionItemKind.Keyword);
        } else if (/^ {2}\w*$/.test(prefix)) {
          const block = [...Array(position.line).keys()].reverse().map(i => document.lineAt(i).text).find(l => /^\S/.test(l)) ?? '';
          if (/^season /.test(block)) add([['label: ', 'The season\'s name as people say it'], ['from: ', 'MM-DD: the day the season starts']], vscode.CompletionItemKind.Property);
        }
        return items;
      }
    },
    ' '
  );

  const personProvider = vscode.languages.registerCompletionItemProvider(
    'brand-intent-person',
    {
      provideCompletionItems(document, position) {
        const prefix = document.lineAt(position).text.substring(0, position.character);
        const items = [];
        if (/^\w*$/.test(prefix)) {
          for (const [label, detail] of [['id: ', 'Person identifier'], ['name: ', 'The name as a post may write it (omit: the person is their role)'], ['role: ', 'Who they are to the brand, as a post would say it'],
            ['since: ', 'YYYY-MM-DD or YYYY: since when'], ['place: ', 'The place they belong to'], ['group: ', 'The group they belong to (its members: lists them)'], ['reason: ', 'Why they come, what they do'], ['context: ', 'Facts for AI writing'],
            ['photos: ', 'Photo ids from the .brand that show them, and may be shown'], ['consent: ', 'YYYY-MM-DD: when the person agreed'], ['until: ', 'YYYY-MM-DD: when the consent ends'], ['quote', 'Their words, verbatim, on the following 2-space lines']]) {
            const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        }
        return items;
      }
    },
    ' '
  );

  /** Top-level keyword completion for a flat fact file (.group, .work); `blocks` names the keys inside a block. */
  const flatProvider = (/** @type {string} */ language, /** @type {[string, string][]} */ keys, /** @type {Record<string, [string, string][]>} */ blocks = {}) => vscode.languages.registerCompletionItemProvider(
    language,
    {
      provideCompletionItems(document, position) {
        const prefix = document.lineAt(position).text.substring(0, position.character);
        const items = [];
        if (/^\w*$/.test(prefix)) {
          for (const [label, detail] of keys) {
            const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Keyword);
            item.detail = detail;
            items.push(item);
          }
        } else if (/^ {2}\w*$/.test(prefix)) {
          const block = [...Array(position.line).keys()].reverse().map(i => document.lineAt(i).text).find(l => /^\S/.test(l))?.trim() ?? '';
          for (const [label, detail] of blocks[block] ?? []) {
            const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Property);
            item.detail = detail;
            items.push(item);
          }
        }
        return items;
      }
    },
    ' '
  );

  const groupProvider = flatProvider('brand-intent-group', [
    ['id: ', 'Group identifier'], ['name: ', 'The name as posts write it'], ['role: ', 'What the group is to the brand, as a post would say it'],
    ['since: ', 'YYYY-MM-DD or YYYY: since when'], ['where: ', 'Region or town, as a post says it (a fact, not a place)'], ['members: ', 'Person ids; each names this group with group:'],
    ['links: ', 'The group\'s own pages (https)'], ['photos: ', 'Photo ids from the .brand that show the group'], ['context: ', 'Facts for AI writing'],
    ['quote', 'Words the group published as one, verbatim, on the following 2-space lines'],
  ]);

  const workProvider = flatProvider('brand-intent-work', [
    ['id: ', 'Work identifier'], ['title: ', 'The title as posts write it'], ['kind: ', 'What it is, in the brand\'s own word: bread, album, class, event'],
    ['by: ', 'Person or group ids the work is by (absent: the brand\'s own)'], ['on: ', 'MM-DD, MM-DD..MM-DD, YYYY-MM-DD or YYYY-MM-DD..YYYY-MM-DD: the day it comes out or takes place'],
    ['days: ', 'Weekdays it comes round on: sat, thu-fri, mon, wed'], ['time: ', 'HH:MM-HH:MM or HH:MM'], ['lead: ', 'Days before on: it is in season (default 14)'],
    ['until: ', 'YYYY-MM-DD: the day after which it is no longer posted about'], ['when: ', 'A .time window or season it fits'], ['place: ', 'The place it is sold, shown or held at'],
    ['price: ', 'As a post writes it, with the unit'], ['links: ', 'Where to buy, listen, book (https)'], ['photos: ', 'Photo ids from the .brand that show the work'],
    ['facts:', 'Facts for AI writing, on the following 2-space lines'],
    ['items:', 'A series\' items, one per 2-space line: VALUE  Name'], ['items: cycle', 'Items that start over after the last'],
    ['review', 'A critic\'s words, verbatim: by:, on:, link:, then the words'],
  ], {
    review: [['by: ', 'Who wrote it where, as a post credits it (required)'], ['on: ', 'YYYY-MM-DD: when it appeared'], ['link: ', 'Where to read it (https)']],
  });

  context.subscriptions.push(
    compositionProvider, purposeProvider, formatProvider, brandProvider, identityProvider, storyProvider, placeProvider, timeProvider, personProvider, groupProvider, workProvider,
    compositionHover, purposeHover, formatHover, brandHover, identityHover, storyHover, ...factHovers
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
