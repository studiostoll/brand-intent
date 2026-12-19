// cli/check.ts
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// parser/recover.ts
var collector = null;
var messageOf = (err) => err instanceof Error ? err.message : String(err);
function lineIn(message) {
  const m = /^[^:\n]*:(\d+): /.exec(message);
  return m ? Number(m[1]) : void 0;
}
function record(message, line) {
  if (collector.muted.some((m) => m.test(message))) return;
  const at = lineIn(message) ?? line;
  if (collector.problems.some((p) => p.message === message && p.line === at)) return;
  collector.problems.push({ message, ...at !== void 0 ? { line: at } : {} });
}
function report(message, line) {
  if (!collector) throw new Error(message);
  record(message, line);
}
function attempt(step, line) {
  if (!collector) {
    step();
    return true;
  }
  try {
    step();
    return true;
  } catch (err) {
    record(messageOf(err), line);
    return false;
  }
}
var indentOf = (line) => line.length - line.trimStart().length;
var orphan = (message) => /^[^:\n]*:\d+: unexpected (indent|")/.test(message);
function skipFrom(lines, index, err) {
  const message = messageOf(err);
  const failed = lines[index] ?? "";
  const blankOrComment = (line) => line.trim() === "" || line.trim().startsWith("#");
  let before = index - 1;
  while (before >= 0 && blankOrComment(lines[before])) before--;
  const inRun = orphan(message) && collector.failed.some((f) => f.orphan && f.until >= before + 1);
  if (!inRun) record(message, index + 1);
  let next = index + 1;
  while (next < lines.length && (blankOrComment(lines[next]) || indentOf(lines[next]) > indentOf(failed))) next++;
  collector.failed.push({ line: index + 1, text: failed.trim(), until: next, orphan: orphan(message) });
  return next;
}
function readLines(lines, at, resume, loop) {
  if (!collector) {
    loop();
    return;
  }
  for (; ; ) {
    try {
      loop();
      return;
    } catch (err) {
      resume(skipFrom(lines, at(), err));
    }
  }
}
function eachLine(content, read) {
  const lines = content.split("\n");
  if (!collector) {
    lines.forEach(read);
    return;
  }
  for (let i = 0; i < lines.length; ) {
    try {
      read(lines[i], i);
      i++;
    } catch (err) {
      i = skipFrom(lines, i, err);
    }
  }
}
function failedWithin(from, to = Infinity) {
  return !!collector?.failed.some((f) => f.line >= from && f.line <= to);
}
function failedKey(word) {
  return !!collector?.failed.some((f) => f.text === word || f.text.startsWith(`${word}:`) || f.text.startsWith(`${word} `));
}
function failedUnder(lines, header) {
  return !!collector?.failed.some(({ line }) => {
    let i = line - 1;
    while (i > 0 && !/^[^\s#]/.test(lines[i])) i--;
    return header.test(lines[i]);
  });
}
function problemCount() {
  return collector?.problems.length ?? 0;
}
function mute(pattern) {
  collector?.muted.push(pattern);
}
function collect(parse) {
  const outer = collector;
  const mine = { problems: [], failed: [], muted: [] };
  collector = mine;
  try {
    parse();
  } catch (err) {
    if (!(err instanceof TypeError) || mine.problems.length === 0) record(messageOf(err));
  } finally {
    collector = outer;
  }
  return mine.problems;
}

// parser/identityParser.ts
function parseIdentityFile(content, fileName) {
  const lines = content.split("\n");
  let essence = "";
  let promise = "";
  let tagline = "";
  let positioning = "";
  let purpose = "";
  let mission = "";
  let vision = "";
  let archetype = "";
  const narratives = [];
  let currentNarrative = null;
  const voice = { always: [], never: [] };
  const pillars = { primary: [], avoid: [] };
  const audiences = {};
  const antiAudiences = {};
  const values = [];
  const imagery = { always: [], never: [] };
  let imageryDeclared = false;
  const imageThemes = [];
  let currentImageTheme = null;
  const goals = {};
  let currentGoal = "";
  const review = {};
  let reviewDeclared = false;
  const blockLines = /* @__PURE__ */ new Map();
  let block2 = "top";
  let currentAudience = "";
  let currentAntiAudience = "";
  let currentValueName = "";
  let currentValueBehavior = "";
  let currentValueSay = [];
  let currentValueNot = [];
  let listTarget = null;
  let continuationKey = null;
  function flushNarrative() {
    if (currentNarrative && currentNarrative.text) {
      narratives.push({
        name: currentNarrative.name,
        primary: currentNarrative.primary,
        text: currentNarrative.text.trim()
      });
    }
    currentNarrative = null;
  }
  function flushValue() {
    if (currentValueName && currentValueBehavior) {
      const value = { name: currentValueName, behavior: currentValueBehavior.trim() };
      if (currentValueSay.length > 0) value.say = currentValueSay;
      if (currentValueNot.length > 0) value.not = currentValueNot;
      values.push(value);
    }
    currentValueName = "";
    currentValueBehavior = "";
    currentValueSay = [];
    currentValueNot = [];
  }
  function flushImageTheme() {
    if (currentImageTheme && currentImageTheme.text) {
      imageThemes.push({ ...currentImageTheme, text: currentImageTheme.text.trim() });
    }
    currentImageTheme = null;
  }
  function flushBlock() {
    if (block2 === "values") flushValue();
    if (block2 === "narrative") flushNarrative();
    if (block2 === "image-theme") flushImageTheme();
  }
  let i = 0;
  readLines(lines, () => i, (n) => {
    i = n;
  }, () => {
    for (; i < lines.length; i++) {
      const raw = lines[i];
      const lineNum = i + 1;
      const line = raw.replace(/\s+#.*$/, "");
      if (line.trim() === "" || line.trim().startsWith("#")) {
        if (line.trim() === "") continuationKey = null;
        continue;
      }
      if (block2 === "values" && /^\s{2,}/.test(raw) && !raw.trim().startsWith("#")) {
        const indent = raw.match(/^(\s*)/)?.[1].length ?? 0;
        const text = raw.trim();
        const example = text.match(/^(say|not):\s*(.+)$/);
        if (indent <= 2 && !text.includes(":")) {
          flushValue();
          currentValueName = text;
        } else if (currentValueName && example) {
          (example[1] === "say" ? currentValueSay : currentValueNot).push(example[2].trim());
        } else if (currentValueName) {
          currentValueBehavior += (currentValueBehavior ? " " : "") + text;
        }
        continue;
      }
      if (block2 === "narrative" && currentNarrative && /^\s{2,}/.test(raw) && !raw.trim().startsWith("#")) {
        const trimmed = raw.trim();
        if (trimmed === "primary") {
          currentNarrative.primary = true;
        } else {
          currentNarrative.text += (currentNarrative.text ? "\n" : "") + trimmed;
        }
        continue;
      }
      if (block2 === "image-theme" && currentImageTheme && /^\s{2,}/.test(raw) && !raw.trim().startsWith("#")) {
        const trimmed = raw.trim();
        const ref = trimmed.match(/^narrative:\s*(.+)$/);
        if (ref) currentImageTheme.narrative = ref[1].trim();
        else currentImageTheme.text += (currentImageTheme.text ? "\n" : "") + trimmed;
        continue;
      }
      if (/^\s{2,}/.test(raw) && !raw.trim().startsWith("-") && !raw.trim().includes(":")) {
        const continuation = raw.trim();
        if (continuationKey) {
          if (continuationKey === "essence") essence += " " + continuation;
          else if (continuationKey === "promise") promise += " " + continuation;
          else if (continuationKey === "positioning") positioning += " " + continuation;
          else if (continuationKey === "purpose") purpose += " " + continuation;
          else if (continuationKey === "mission") mission += " " + continuation;
          else if (continuationKey === "vision") vision += " " + continuation;
          continue;
        }
      }
      const listMatch = raw.match(/^\s{4,}-\s+(.+)/);
      if (listMatch && listTarget) {
        const value = listMatch[1].trim();
        switch (listTarget) {
          case "always":
            voice.always.push(value);
            break;
          case "never":
            voice.never.push(value);
            break;
          case "primary":
            pillars.primary.push(value);
            break;
          case "secondary":
            (pillars.secondary ??= []).push(value);
            break;
          case "avoid":
            pillars.avoid.push(value);
            break;
          case "instead": {
            const arrow = value.indexOf("->");
            if (arrow === -1) throw new Error(`${fileName}:${lineNum}: voice.instead item must be "PHRASE -> REPLACEMENT", got "${value}"`);
            const unquote = (s) => s.trim().replace(/^["„“](.*)["“”]$/, "$1");
            (voice.instead ??= []).push({ avoid: unquote(value.slice(0, arrow)), use: unquote(value.slice(arrow + 2)) });
            break;
          }
          case "imagery-always":
            imagery.always.push(value);
            break;
          case "imagery-never":
            imagery.never.push(value);
            break;
          case "goal-always":
            (goals[currentGoal].always ??= []).push(value);
            break;
          case "goal-never":
            (goals[currentGoal].never ??= []).push(value);
            break;
          case "review-copy":
            (review.copy ??= []).push(value);
            break;
          case "review-image":
            (review.image ??= []).push(value);
            break;
        }
        continuationKey = null;
        continue;
      }
      const propMatch = raw.match(/^\s{2,}([\w-]+):\s*(.*)/);
      if (propMatch) {
        const [, key, value] = propMatch;
        const val = value.trim();
        listTarget = null;
        continuationKey = null;
        if (block2 === "voice") {
          switch (key) {
            case "register":
              voice.register = val;
              break;
            case "persona":
              voice.persona = val;
              break;
            case "rhythm":
              voice.rhythm = val;
              break;
            case "always":
              listTarget = "always";
              break;
            case "never":
              listTarget = "never";
              break;
            case "instead":
              listTarget = "instead";
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown voice key "${key}"`);
          }
        } else if (block2 === "pillars") {
          switch (key) {
            case "primary":
              if (val) pillars.primary = val.split(",").map((s) => s.trim());
              else listTarget = "primary";
              break;
            case "secondary":
              if (val) pillars.secondary = val.split(",").map((s) => s.trim());
              else listTarget = "secondary";
              break;
            case "avoid":
              if (val) pillars.avoid = val.split(",").map((s) => s.trim());
              else listTarget = "avoid";
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown pillars key "${key}"`);
          }
        } else if (block2 === "audience" && currentAudience) {
          const aud = audiences[currentAudience] ??= {};
          switch (key) {
            case "label":
              aud.label = val;
              break;
            case "profile":
              aud.profile = val;
              break;
            case "motivation":
              aud.motivation = val;
              break;
            case "language":
              aud.language = val;
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown audience key "${key}"`);
          }
        } else if (block2 === "anti-audience" && currentAntiAudience) {
          const aa = antiAudiences[currentAntiAudience] ??= {};
          switch (key) {
            case "label":
              aa.label = val;
              break;
            case "description":
              aa.description = val;
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown anti-audience key "${key}"`);
          }
        } else if (block2 === "imagery") {
          switch (key) {
            case "always":
              listTarget = "imagery-always";
              break;
            case "never":
              listTarget = "imagery-never";
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown imagery key "${key}"`);
          }
        } else if (block2 === "goal" && currentGoal) {
          const goal = goals[currentGoal];
          switch (key) {
            case "label":
              goal.label = val;
              break;
            case "question":
              goal.question = val;
              break;
            case "share": {
              const m = val.match(/^(\d+(?:\.\d+)?)%$/);
              const n = m ? parseFloat(m[1]) : NaN;
              if (!(n >= 0 && n <= 100)) throw new Error(`${fileName}:${lineNum}: goal share must be a percentage between 0% and 100%, got "${val}"`);
              goal.share = n;
              break;
            }
            case "narratives":
              goal.narratives = val.split(",").map((s) => s.trim()).filter(Boolean);
              break;
            case "always":
              listTarget = "goal-always";
              break;
            case "never":
              listTarget = "goal-never";
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown goal key "${key}"`);
          }
        } else if (block2 === "review") {
          switch (key) {
            case "copy":
              listTarget = "review-copy";
              break;
            case "image":
              listTarget = "review-image";
              break;
            default:
              throw new Error(`${fileName}:${lineNum}: unknown review key "${key}"`);
          }
        }
        continue;
      }
      const topMatch = line.match(/^([\w-]+):\s*(.*)/);
      if (topMatch) {
        const [, key, value] = topMatch;
        const val = value.trim();
        flushBlock();
        block2 = "top";
        listTarget = null;
        continuationKey = null;
        switch (key) {
          case "essence":
            essence = val;
            continuationKey = "essence";
            break;
          case "promise":
            promise = val;
            continuationKey = "promise";
            break;
          case "tagline":
            tagline = val;
            break;
          case "positioning":
            positioning = val;
            continuationKey = "positioning";
            break;
          case "purpose":
            purpose = val;
            continuationKey = "purpose";
            break;
          case "mission":
            mission = val;
            continuationKey = "mission";
            break;
          case "vision":
            vision = val;
            continuationKey = "vision";
            break;
          case "archetype":
            archetype = val;
            break;
          default:
            throw new Error(`${fileName}:${lineNum}: unknown top-level key "${key}"`);
        }
        continue;
      }
      const header = /^(voice|pillars|audience|anti-audience|image-theme)(?:\s+(.+?))?\s*$/.exec(raw);
      if (header) blockLines.set(header[2] ? `${header[1]} ${header[2]}` : header[1], lineNum);
      if (raw.match(/^voice\s*$/)) {
        flushBlock();
        block2 = "voice";
        listTarget = null;
        continuationKey = null;
        continue;
      }
      if (raw.match(/^pillars\s*$/)) {
        flushBlock();
        block2 = "pillars";
        listTarget = null;
        continuationKey = null;
        continue;
      }
      if (raw.match(/^values\s*$/)) {
        flushBlock();
        block2 = "values";
        listTarget = null;
        continuationKey = null;
        continue;
      }
      const narrativeMatch = raw.match(/^narrative\s+(.+?)\s*$/);
      if (narrativeMatch) {
        flushBlock();
        block2 = "narrative";
        currentNarrative = { name: narrativeMatch[1].trim(), primary: false, text: "" };
        listTarget = null;
        continuationKey = null;
        continue;
      }
      if (raw.match(/^imagery\s*$/)) {
        flushBlock();
        block2 = "imagery";
        imageryDeclared = true;
        listTarget = null;
        continuationKey = null;
        continue;
      }
      if (raw.match(/^review\s*$/)) {
        flushBlock();
        block2 = "review";
        reviewDeclared = true;
        listTarget = null;
        continuationKey = null;
        continue;
      }
      const imageThemeMatch = raw.match(/^image-theme\s+(.+?)\s*$/);
      if (imageThemeMatch) {
        flushBlock();
        block2 = "image-theme";
        currentImageTheme = { name: imageThemeMatch[1].trim(), text: "" };
        listTarget = null;
        continuationKey = null;
        continue;
      }
      const goalMatch = raw.match(/^goal\s+(\S+)\s*$/);
      if (goalMatch) {
        flushBlock();
        block2 = "goal";
        currentGoal = goalMatch[1];
        if (goals[currentGoal]) throw new Error(`${fileName}:${lineNum}: duplicate goal "${currentGoal}"`);
        goals[currentGoal] = { line: lineNum };
        listTarget = null;
        continuationKey = null;
        continue;
      }
      const audienceMatch = raw.match(/^audience\s+(\S+)\s*$/);
      if (audienceMatch) {
        flushBlock();
        block2 = "audience";
        currentAudience = audienceMatch[1];
        audiences[currentAudience] ??= {};
        listTarget = null;
        continuationKey = null;
        continue;
      }
      const antiAudienceMatch = raw.match(/^anti-audience\s+(\S+)\s*$/);
      if (antiAudienceMatch) {
        flushBlock();
        block2 = "anti-audience";
        currentAntiAudience = antiAudienceMatch[1];
        antiAudiences[currentAntiAudience] ??= {};
        listTarget = null;
        continuationKey = null;
        continue;
      }
    }
  });
  flushBlock();
  if (!essence && !failedKey("essence")) report(`${fileName}: missing required field "essence:"`);
  if (!promise && !failedKey("promise")) report(`${fileName}: missing required field "promise:"`);
  if (!voice.register && !failedKey("register")) report(`${fileName}: missing required field "voice.register:"`);
  if (!voice.persona && !failedKey("persona")) report(`${fileName}: missing required field "voice.persona:"`);
  if (!voice.always?.length && !failedKey("always")) report(`${fileName}: voice.always must have at least one rule`, blockLines.get("voice"));
  if (!voice.never?.length && !failedKey("never")) report(`${fileName}: voice.never must have at least one rule`, blockLines.get("voice"));
  if (!pillars.primary?.length && !failedKey("primary")) report(`${fileName}: pillars.primary must have at least one topic`, blockLines.get("pillars"));
  if (!pillars.avoid?.length && !failedKey("avoid")) report(`${fileName}: pillars.avoid must have at least one topic`, blockLines.get("pillars"));
  if (Object.keys(audiences).length === 0 && !failedKey("audience")) report(`${fileName}: at least one audience block is required`);
  for (const [id, aud] of Object.entries(audiences)) {
    if (!aud.label && !failedKey("label")) report(`${fileName}: audience "${id}" missing required field "label:"`, blockLines.get(`audience ${id}`));
    if (!aud.motivation && !failedKey("motivation")) report(`${fileName}: audience "${id}" missing required field "motivation:"`, blockLines.get(`audience ${id}`));
    if (!aud.language && !failedKey("language")) report(`${fileName}: audience "${id}" missing required field "language:"`, blockLines.get(`audience ${id}`));
  }
  for (const [id, aa] of Object.entries(antiAudiences)) {
    if (!aa.label && !failedKey("label")) report(`${fileName}: anti-audience "${id}" missing required field "label:"`, blockLines.get(`anti-audience ${id}`));
    if (!aa.description && !failedKey("description")) report(`${fileName}: anti-audience "${id}" missing required field "description:"`, blockLines.get(`anti-audience ${id}`));
  }
  const narrativeNames = new Set(narratives.map((n) => n.name));
  for (const theme of imageThemes) {
    if (theme.narrative && !narrativeNames.has(theme.narrative)) {
      report(`${fileName}: image-theme "${theme.name}" references unknown narrative "${theme.narrative}"`, blockLines.get(`image-theme ${theme.name}`));
    }
  }
  let shareTotal = 0;
  for (const [id, goal] of Object.entries(goals)) {
    if (!goal.label && !failedKey("label")) report(`${fileName}:${goal.line}: goal "${id}" missing required field "label:"`);
    for (const name of goal.narratives ?? []) {
      if (!narrativeNames.has(name)) report(`${fileName}:${goal.line}: goal "${id}" references unknown narrative "${name}"`);
    }
    shareTotal += goal.share ?? 0;
  }
  if (shareTotal > 100) report(`${fileName}: goal shares add up to ${shareTotal}%, more than 100%`, goals[Object.keys(goals).filter((id) => goals[id].share).pop()]?.line);
  const hexPattern = /#[0-9A-Fa-f]{3,8}\b/;
  if (hexPattern.test(content.replace(/#.*$/gm, ""))) {
    report(`${fileName}: identity files must not contain hex color values`);
  }
  const result = {
    essence,
    promise,
    voice,
    pillars,
    audiences
  };
  if (tagline) result.tagline = tagline;
  if (positioning) result.positioning = positioning;
  if (purpose) result.purpose = purpose;
  if (mission) result.mission = mission;
  if (vision) result.vision = vision;
  if (archetype) result.archetype = archetype;
  if (narratives.length > 0) result.narratives = narratives;
  if (values.length > 0) result.values = values;
  if (Object.keys(antiAudiences).length > 0) {
    result.antiAudiences = antiAudiences;
  }
  if (imageryDeclared) result.imagery = imagery;
  if (imageThemes.length > 0) result.imageThemes = imageThemes;
  if (Object.keys(goals).length > 0) {
    result.goals = Object.fromEntries(
      Object.entries(goals).map(([id, { line: _line, ...goal }]) => [id, goal])
    );
  }
  if (reviewDeclared) result.review = review;
  return result;
}

// parser/dateWindows.ts
var DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function parseDateWindowRanges(value) {
  const parts = value.split(",").map((p) => p.trim());
  if (parts.length === 0 || parts.some((p) => !p)) throw new Error(`expected "MM-DD..MM-DD", got "${value}"`);
  return parts.map((part) => {
    const m = part.match(/^(\d{2}-\d{2})\.\.(\d{2}-\d{2})$/);
    if (!m) throw new Error(`expected "MM-DD..MM-DD", got "${part}"`);
    for (const md of [m[1], m[2]]) {
      const [month, day] = md.split("-").map(Number);
      if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) throw new Error(`invalid date "${md}"`);
    }
    return { from: m[1], to: m[2] };
  });
}
var SAMPLE_WINDOW_MARKER = /\s+@([a-z][a-z0-9-]*)\s*$/;

// parser/placeParser.ts
var WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
var KEYS = /* @__PURE__ */ new Set(["id", "name", "address", "latitude", "longitude", "maps", "context", "opening"]);
var CAPACITY_KEYS = /* @__PURE__ */ new Set(["indoor", "outdoor"]);
var TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
var RANGE = /^(?:(.+?)\s+)?(\d{2}:\d{2})-(\d{2}:\d{2})$/;
var SET_NAME = /^[a-z][a-z0-9-]*$/;
function parseDays(spec) {
  const m = /^([a-z]{3})(?:-([a-z]{3}))?$/.exec(spec);
  if (!m) return null;
  const from = WEEKDAYS.indexOf(m[1]);
  const to = m[2] ? WEEKDAYS.indexOf(m[2]) : from;
  if (from === -1 || to === -1) return null;
  const days = [];
  for (let i = from; ; i = (i + 1) % 7) {
    days.push(WEEKDAYS[i]);
    if (i === to) break;
  }
  return days;
}
function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = /* @__PURE__ */ new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function parsePlaceFile(content, fileName) {
  const raw = {};
  let description = "";
  let hours;
  const hoursFrom = [];
  const specialHours = [];
  let capacity;
  let block2 = null;
  const parseRanges = (value, lineNum) => {
    if (value === "closed") return [];
    return value.split(",").map((part) => {
      const m = RANGE.exec(part.trim());
      if (!m || !TIME.test(m[2]) || !TIME.test(m[3]) || m[2] === "24:00") {
        throw new Error(`${fileName}:${lineNum}: invalid opening range "${part.trim()}" (expected "HH:MM-HH:MM", optionally after a label, or closed)`);
      }
      if (m[2] === m[3]) throw new Error(`${fileName}:${lineNum}: opening range "${part.trim()}" starts and ends at the same time`);
      return { ...m[1] ? { label: m[1] } : {}, from: m[2], to: m[3] };
    });
  };
  eachLine(content, (rawLine, i) => {
    const lineNum = i + 1;
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();
    if (line === "") return;
    if (line.startsWith("#")) {
      if (indent === 0) description = description ? `${description} ${line.slice(1).trim()}` : line.slice(1).trim();
      return;
    }
    if (indent === 0) {
      block2 = null;
      if (line === "hours") {
        if (hours) throw new Error(`${fileName}:${lineNum}: duplicate hours block`);
        hours = {};
        block2 = { week: hours };
        return;
      }
      const head = /^hours\s+(.+)$/.exec(line.replace(/\s+#.*$/, ""));
      if (head) {
        const from = /^from\s+(.+)$/.exec(head[1]);
        if (from) {
          if (!isDate(from[1])) throw new Error(`${fileName}:${lineNum}: "hours from" needs a date YYYY-MM-DD, got "${from[1]}"`);
          if (hoursFrom.some((h) => h.from === from[1])) throw new Error(`${fileName}:${lineNum}: duplicate "hours from ${from[1]}"`);
          const week2 = {};
          hoursFrom.push({ from: from[1], hours: week2 });
          block2 = { week: week2 };
          return;
        }
        if (head[1] === "from" || !SET_NAME.test(head[1])) {
          throw new Error(`${fileName}:${lineNum}: expected "hours", "hours from YYYY-MM-DD" or "hours NAME" (lowercase, e.g. hours christmas), got "${line}"`);
        }
        if (specialHours.some((s) => s.name === head[1])) throw new Error(`${fileName}:${lineNum}: duplicate "hours ${head[1]}"`);
        const set = { name: head[1], days: [] };
        specialHours.push(set);
        block2 = { set };
        return;
      }
      if (line === "capacity") {
        if (capacity) throw new Error(`${fileName}:${lineNum}: duplicate capacity block`);
        capacity = {};
        block2 = "capacity";
        return;
      }
      const colonIdx2 = line.indexOf(":");
      if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value", got "${line}"`);
      const key = line.slice(0, colonIdx2).trim();
      const rest = line.slice(colonIdx2 + 1).trim();
      const value = key === "maps" ? rest : rest.replace(/\s+#.*$/, "");
      if (!KEYS.has(key)) throw new Error(`${fileName}:${lineNum}: unknown key "${key}" (expected ${[...KEYS].join(", ")}, an hours or a capacity block)`);
      if (raw[key]) throw new Error(`${fileName}:${lineNum}: duplicate "${key}"`);
      if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
      raw[key] = { value, line: lineNum };
      return;
    }
    if (!block2 || indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent (entries use 2 spaces under "hours" or "capacity")`);
    const entry = line.replace(/\s+#.*$/, "");
    if (block2 === "capacity") {
      const m = /^([a-z]+):\s*(.*)$/.exec(entry);
      if (!m || !CAPACITY_KEYS.has(m[1])) throw new Error(`${fileName}:${lineNum}: capacity entry must be "indoor: N" or "outdoor: N", got "${line}"`);
      const side = m[1];
      if (capacity[side] !== void 0) throw new Error(`${fileName}:${lineNum}: duplicate capacity "${side}"`);
      if (!/^[1-9]\d*$/.test(m[2])) throw new Error(`${fileName}:${lineNum}: capacity ${side} must be a whole number of people, got "${m[2]}"`);
      capacity[side] = Number(m[2]);
      return;
    }
    const colonIdx = entry.indexOf(":");
    if ("set" in block2) {
      const m = colonIdx === -1 ? null : /^(\S+?)(?:\.\.(\S+))?$/.exec(entry.slice(0, colonIdx).trim());
      if (!m) throw new Error(`${fileName}:${lineNum}: entry of "hours ${block2.set.name}" must be "DATE: RANGES" or "DATE..DATE: RANGES", got "${line}"`);
      const [from, to] = [m[1], m[2] ?? m[1]];
      for (const date of [from, to]) {
        if (!isDate(date)) throw new Error(`${fileName}:${lineNum}: "hours ${block2.set.name}" lists dates YYYY-MM-DD, got "${date}"`);
      }
      if (to < from) throw new Error(`${fileName}:${lineNum}: ${from}..${to} ends before it starts`);
      for (const set of specialHours) {
        const taken = set.days.find((d) => from <= d.to && d.from <= to);
        if (taken) throw new Error(`${fileName}:${lineNum}: ${taken.from > from ? taken.from : from} already has hours${set === block2.set ? "" : ` in "hours ${set.name}"`}`);
      }
      block2.set.days.push({ from, to, ranges: parseRanges(entry.slice(colonIdx + 1).trim(), lineNum) });
      return;
    }
    if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: hours entry must be "DAYS: RANGES", got "${line}"`);
    const daySpec = entry.slice(0, colonIdx).trim();
    const days2 = parseDays(daySpec);
    if (!days2) throw new Error(`${fileName}:${lineNum}: invalid days "${daySpec}" (expected a day like mon or a range like mon-fri)`);
    const ranges = parseRanges(entry.slice(colonIdx + 1).trim(), lineNum);
    for (const day of days2) {
      if (block2.week[day]) throw new Error(`${fileName}:${lineNum}: ${day} already has hours`);
      block2.week[day] = ranges;
    }
  });
  if (capacity && capacity.indoor === void 0 && capacity.outdoor === void 0 && !failedKey("indoor") && !failedKey("outdoor")) report(`${fileName}: empty capacity block (add "indoor:" or "outdoor:")`);
  if (!raw["id"] && !failedKey("id")) report(`${fileName}: missing place id (add "id:" line)`);
  if (!raw["name"] && !failedKey("name")) report(`${fileName}: place needs name:`);
  if (!raw["latitude"] !== !raw["longitude"] && !failedKey("latitude") && !failedKey("longitude")) report(`${fileName}: place needs both latitude: and longitude:, or neither`);
  const degrees = (key, limit) => {
    if (!raw[key]) return 0;
    const { value, line } = raw[key];
    const n = Number(value);
    if (!/^-?\d+(\.\d+)?$/.test(value) || Math.abs(n) > limit) {
      throw new Error(`${fileName}:${line}: ${key} must be decimal degrees (\u2212${limit} to ${limit}), got "${value}"`);
    }
    return n;
  };
  if (raw["latitude"]) attempt(() => degrees("latitude", 90));
  if (raw["longitude"]) attempt(() => degrees("longitude", 180));
  if (raw["maps"] && !/^https:\/\/\S+$/.test(raw["maps"].value)) report(`${fileName}:${raw["maps"].line}: maps must be an https link`);
  if (raw["opening"] && !isDate(raw["opening"].value)) report(`${fileName}:${raw["opening"].line}: opening must be a date YYYY-MM-DD, got "${raw["opening"].value}"`);
  if (hoursFrom.length && !hours && !failedKey("hours")) report(`${fileName}: "hours from ${hoursFrom[0].from}" needs the regular hours block it replaces`);
  for (const empty of specialHours.filter((s) => !s.days.length)) {
    if (!failedWithin(1)) report(`${fileName}: empty "hours ${empty.name}" block (add a line "YYYY-MM-DD: RANGES")`);
  }
  const week = (w) => Object.fromEntries(WEEKDAYS.filter((d) => w[d]?.length).map((d) => [d, w[d]]));
  const days = hours && week(hours);
  const byDate = (list) => [...list].sort((a, b) => a.from.localeCompare(b.from));
  return {
    id: raw["id"].value,
    name: raw["name"].value,
    description,
    ...raw["address"] ? { address: raw["address"].value } : {},
    ...raw["latitude"] ? { latitude: degrees("latitude", 90), longitude: degrees("longitude", 180) } : {},
    ...raw["maps"] ? { maps: raw["maps"].value } : {},
    ...raw["context"] ? { context: raw["context"].value } : {},
    ...raw["opening"] ? { opening: raw["opening"].value } : {},
    ...days ? { hours: days } : {},
    ...hoursFrom.length ? { hoursFrom: byDate(hoursFrom).map((h) => ({ from: h.from, hours: week(h.hours) })) } : {},
    ...specialHours.length ? { specialHours: specialHours.map((s) => ({ name: s.name, days: byDate(s.days) })) } : {},
    ...capacity ? { capacity } : {}
  };
}
function weekOpeningDays(hours) {
  const times = (ranges) => ranges.map((r) => `${r.from}-${r.to}`).join(",");
  const lines = [];
  let prev;
  for (const day of WEEKDAYS) {
    const ranges = hours[day];
    if (!ranges?.length) {
      prev = void 0;
      continue;
    }
    const last = lines[lines.length - 1];
    if (last && prev && times(last.ranges) === times(ranges)) last.days.push(day);
    else lines.push({ days: [day], ranges });
    prev = day;
  }
  return lines;
}
function addressStreet(address) {
  return address.split(",")[0].trim();
}

// parser/timeParser.ts
var NAME = /^[a-z][a-z0-9-]*$/;
var TIME2 = /^([01]\d|2[0-3]):[0-5]\d$/;
var DAYS_IN_MONTH2 = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
var SEASON_KEYS = /* @__PURE__ */ new Set(["label", "from"]);
function isMonthDay(value) {
  const m = /^(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const month = Number(m[1]), day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= DAYS_IN_MONTH2[month - 1];
}
function isDate2(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = /* @__PURE__ */ new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function isDateOrYear(value) {
  return /^\d{4}$/.test(value) || isDate2(value);
}
function parseTimeSpan(value) {
  const m = /^(\d{2}:\d{2})(?:-(\d{2}:\d{2}))?$/.exec(value);
  if (!m || !TIME2.test(m[1]) || m[2] && !TIME2.test(m[2])) return null;
  return m[2] ? { from: m[1], to: m[2] } : { from: m[1] };
}
function parseDayList(value) {
  const out = [];
  for (const part of value.split(",").map((p) => p.trim())) {
    const days = parseDays(part);
    if (!days) return null;
    for (const d of days) if (!out.includes(d)) out.push(d);
  }
  const order = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  return out.sort((a, b) => order.indexOf(a) - order.indexOf(b));
}
function parseTimeFile(content, fileName) {
  let description = "";
  let founded;
  const blocks = [];
  const windowsRaw = [];
  const dailyRaw = [];
  let block2 = null;
  const names = /* @__PURE__ */ new Map();
  const declare = (name, lineNum, what) => {
    if (!NAME.test(name)) throw new Error(`${fileName}:${lineNum}: ${what} name must be lowercase kebab-case, got "${name}"`);
    const prev = names.get(name);
    if (prev !== void 0) throw new Error(`${fileName}:${lineNum}: "${name}" is already declared on line ${prev} (names are unique across the file)`);
    names.set(name, lineNum);
  };
  eachLine(content, (rawLine, i) => {
    const lineNum = i + 1;
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();
    if (line === "") return;
    if (line.startsWith("#")) {
      if (indent === 0) description = description ? `${description} ${line.slice(1).trim()}` : line.slice(1).trim();
      return;
    }
    if (indent === 0) {
      block2 = null;
      const header = /^(season|weekly|date)\s+(\S+)\s*$/.exec(line);
      if (header && header[1] !== "season") {
        const key3 = header[1] === "weekly" ? "days:" : "on:";
        throw new Error(`${fileName}:${lineNum}: ${header[1]} "${header[2]}" is not part of the .time: an event is a work. Write works/${header[2]}.work with ${key3}, and name it with work: instead of when:`);
      }
      if (header) {
        declare(header[2], lineNum, "season");
        const named = { kind: "season", name: header[2], line: lineNum, props: {} };
        block2 = named;
        blocks.push(named);
        return;
      }
      if (line === "windows" || line === "daily") {
        if (blocks.some((b) => b.kind === line)) throw new Error(`${fileName}:${lineNum}: duplicate ${line} block`);
        const plain = { kind: line, line: lineNum };
        block2 = plain;
        blocks.push(plain);
        return;
      }
      const colonIdx2 = line.indexOf(":");
      if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: expected "founded: DATE", a "season NAME" block, "windows" or "daily", got "${line}"`);
      const key2 = line.slice(0, colonIdx2).trim();
      const value2 = line.slice(colonIdx2 + 1).trim().replace(/\s+#.*$/, "");
      if (key2 !== "founded") throw new Error(`${fileName}:${lineNum}: unknown key "${key2}" (expected founded, or a season, windows or daily block)`);
      if (founded) throw new Error(`${fileName}:${lineNum}: duplicate "founded"`);
      if (!isDateOrYear(value2)) throw new Error(`${fileName}:${lineNum}: founded must be a date YYYY-MM-DD or a year YYYY, got "${value2}"`);
      founded = { value: value2, line: lineNum };
      return;
    }
    if (!block2 || indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent (entries use 2 spaces under their block)`);
    const entry = line.replace(/\s+#.*$/, "");
    const colonIdx = entry.indexOf(":");
    if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value", got "${line}"`);
    const key = entry.slice(0, colonIdx).trim();
    const value = entry.slice(colonIdx + 1).trim();
    if (block2.kind === "windows") {
      declare(key, lineNum, "window");
      windowsRaw.push({ name: key, value, line: lineNum });
      return;
    }
    if (block2.kind === "daily") {
      declare(key, lineNum, "daily");
      dailyRaw.push({ name: key, value, line: lineNum });
      return;
    }
    if (!SEASON_KEYS.has(key)) throw new Error(`${fileName}:${lineNum}: unknown key "${key}" in season "${block2.name}" (expected ${[...SEASON_KEYS].join(", ")})`);
    if (block2.props[key]) throw new Error(`${fileName}:${lineNum}: duplicate "${key}" in season "${block2.name}"`);
    if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
    block2.props[key] = { value, line: lineNum };
  });
  const seasons = [];
  for (const b of blocks) {
    if (b.kind !== "season") continue;
    attempt(() => {
      const at = (key) => `${fileName}:${key && b.props[key] ? b.props[key].line : b.line}`;
      const need = (key) => {
        if (!b.props[key] && !failedKey(key)) throw new Error(`${at()}: season "${b.name}" needs ${key}:`);
        return b.props[key]?.value ?? "";
      };
      const from = need("from");
      if (!from) return;
      if (!isMonthDay(from)) throw new Error(`${at("from")}: season "${b.name}" from must be "MM-DD" (e.g. 03-01), got "${from}"`);
      const twin = seasons.find((s) => s.from === from);
      if (twin) throw new Error(`${at("from")}: seasons "${twin.name}" and "${b.name}" both start on ${from}`);
      seasons.push({ name: b.name, label: need("label"), from });
    }, b.line);
  }
  if (seasons.length === 1 && !failedWithin(1)) report(`${fileName}: one season is no season (declare at least two, or none)`);
  const windows = {};
  for (const w of windowsRaw) {
    try {
      windows[w.name] = parseDateWindowRanges(w.value);
    } catch (e) {
      report(`${fileName}:${w.line}: window "${w.name}": ${e.message}`);
    }
  }
  const daily = [];
  for (const d of dailyRaw) {
    attempt(() => {
      const m = /^(\d{2}:\d{2})(?:\s+(.+))?$/.exec(d.value);
      if (!m || !TIME2.test(m[1])) throw new Error(`${fileName}:${d.line}: daily "${d.name}" must be "HH:MM" followed by an optional label, got "${d.value}"`);
      const prev = daily[daily.length - 1];
      if (prev && m[1] < prev.time) throw new Error(`${fileName}:${d.line}: daily "${d.name}" at ${m[1]} comes before "${prev.name}" at ${prev.time} (moments are in order of the day)`);
      daily.push({ name: d.name, time: m[1], ...m[2] ? { label: m[2].trim() } : {} });
    }, d.line);
  }
  return {
    description,
    ...founded ? { founded: founded.value } : {},
    seasons,
    windows,
    daily
  };
}
function timeEntry(time, name) {
  if (time.windows[name]) return { kind: "window", name, ranges: time.windows[name] };
  const season = time.seasons.find((s) => s.name === name);
  if (season) return { kind: "season", name, season };
  return void 0;
}
function timeEntryNames(time) {
  return [...Object.keys(time.windows), ...time.seasons.map((s) => s.name)];
}

// parser/colorSystem.ts
var HEX6 = /^#[0-9a-fA-F]{6}$/;
function isHex6(value) {
  return HEX6.test(value);
}
function relativeLuminance(hex) {
  const channel = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
var DEFAULT_COLOR_RULES = {
  text: 4.5,
  figure: 3,
  avoid: [],
  tones: [1.8, 4.5]
};
function toneClass(hex, tones = DEFAULT_COLOR_RULES.tones) {
  const vsWhite = contrastRatio(hex, "#FFFFFF");
  if (vsWhite < tones[0]) return "light";
  if (vsWhite >= tones[1]) return "dark";
  return "mid";
}
function pairRuleViolations(ground, figure, rules) {
  const reasons = [];
  const ratio = contrastRatio(ground, figure);
  if (ratio < rules.figure) {
    reasons.push(`contrast ${ratio.toFixed(1)}:1 below ${rules.figure}:1`);
  }
  const tg = toneClass(ground, rules.tones);
  const tf = toneClass(figure, rules.tones);
  for (const [a, b] of rules.avoid) {
    if (tg === a && tf === b || tg === b && tf === a) {
      reasons.push(`${tg}+${tf} combination avoided`);
      break;
    }
  }
  return reasons;
}
var TEXT_TIERS = [
  ["text-secondary", 0.85],
  ["text-tertiary", 0.7],
  ["text-subtle", 0.55],
  ["text-muted", 0.4]
];
function withAlpha(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
function derivePairSlots(ground, figure, text) {
  const slots = {
    "background": ground,
    "text-primary": text,
    "headline": text
  };
  for (const [slot, alpha] of TEXT_TIERS) slots[slot] = withAlpha(text, alpha);
  for (const slot of ["logo", "cta", "divider", "icon", "illustration", "sticker-bg", "label-bg", "counter-bg"]) {
    slots[slot] = figure;
  }
  slots["sticker-fg"] = ground;
  slots["label-fg"] = ground;
  slots["counter-fg"] = ground;
  return slots;
}
function textContrast(ground, text) {
  const bg = ground["background"];
  const fg = text["text-primary"];
  return bg && fg && isHex6(bg) && isHex6(fg) ? contrastRatio(bg, fg) : void 0;
}
function combinations(brand) {
  const themes = brand.themes ?? {};
  return (brand.combine ?? []).flatMap((line) => {
    const declared = line.map((t) => textContrast(themes[t], themes[t])).filter((r) => r !== void 0);
    const floor = Math.max(declared.length ? Math.min(...declared) : 1, brand.colorRules?.text ?? 1);
    return line.flatMap((ground) => line.filter((text) => text !== ground).map((text) => {
      const ratio = textContrast(themes[ground], themes[text]);
      return { ground, text, ratio, floor, exists: ratio === void 0 || ratio >= floor };
    }));
  });
}
function resolveTextColor(ground, preferred, rules) {
  const candidates = preferred.filter(isHex6);
  const pool = candidates.length > 0 ? candidates : ["#000000", "#FFFFFF"];
  for (const c of pool) {
    const ratio = contrastRatio(ground, c);
    if (ratio >= rules.text) return { text: c, ratio, passes: true };
  }
  let best = pool[0];
  let bestRatio = contrastRatio(ground, best);
  for (const c of pool.slice(1)) {
    const ratio = contrastRatio(ground, c);
    if (ratio > bestRatio) {
      best = c;
      bestRatio = ratio;
    }
  }
  return { text: best, ratio: bestRatio, passes: false };
}
function cycleMembers(families) {
  const seasonal = families.flatMap((f, i) => f.season ? [i] : []);
  return seasonal.length > 0 ? seasonal : families.map((_, i) => i);
}
function reachableFamilies(count, index, config, members) {
  if (members) {
    const pos = members.indexOf(index);
    if (pos === -1) return /* @__PURE__ */ new Map();
    const inner = reachableFamilies(members.length, pos, config);
    return new Map([...inner].map(([j, dir]) => [members[j], dir]));
  }
  const reach = /* @__PURE__ */ new Map();
  if (config.borrow === "none") return reach;
  const wantPrev = config.borrow === "previous" || config.borrow === "both";
  const wantNext = config.borrow === "next" || config.borrow === "both";
  for (let d = 1; d <= config.distance; d++) {
    if (wantPrev) {
      const j = index - d;
      if (j >= 0) reach.set(j, "prev");
      else if (config.order === "cycle") reach.set((j % count + count) % count, "prev");
    }
    if (wantNext) {
      const j = index + d;
      if (j < count) {
        if (!reach.has(j)) reach.set(j, "next");
      } else if (config.order === "cycle") {
        const w = j % count;
        if (!reach.has(w)) reach.set(w, "next");
      }
    }
  }
  reach.delete(index);
  return reach;
}
function reachCoversAll(count, config) {
  if (count < 3) return false;
  for (let i = 0; i < count; i++) {
    if (reachableFamilies(count, i, config).size < count - 1) return false;
  }
  return true;
}
function colorOrigin(hex, index, system, config, toneAnchors = {}) {
  const families = system.families;
  const candidates = [hex, ...toneAnchors[hex] ?? []];
  const holds = (colors) => colors.some((c) => candidates.includes(c.hex));
  if (families[index] && holds(families[index].colors)) return "own";
  if (holds(system.shared)) return "shared";
  const reach = reachableFamilies(families.length, index, config, cycleMembers(families));
  for (const [j, dir] of reach) {
    if (holds(families[j].colors)) return dir;
  }
  return null;
}
function toneAnchorsFrom(ladders, colorHex) {
  const out = {};
  for (const [name, ladder] of Object.entries(ladders ?? {})) {
    const anchor = colorHex(name);
    if (!anchor) continue;
    for (const hex of Object.values(ladder)) {
      if (hex === anchor) continue;
      const list = out[hex] ?? [];
      if (!list.includes(anchor)) list.push(anchor);
      out[hex] = list;
    }
  }
  return out;
}
function owningFamily(hex, families, toneAnchors = {}) {
  const candidates = [hex, ...toneAnchors[hex] ?? []];
  return families.find((f) => f.colors.some((c) => candidates.includes(c.hex)))?.name;
}
function familyTextCandidates(family, shared, extra = []) {
  const out = [];
  for (const c of family.colors) if (c.role === "contrast") out.push(c.hex);
  for (const s of shared) out.push(s.hex);
  for (const e of extra) out.push(e);
  return [...new Set(out)];
}
function checkFamilyPair(ground, figure, index, system, config, rules, extraTextCandidates = [], toneAnchors = {}) {
  const reasons = [];
  const origins = [
    colorOrigin(ground, index, system, config, toneAnchors),
    colorOrigin(figure, index, system, config, toneAnchors)
  ];
  for (const [hex, origin] of [[ground, origins[0]], [figure, origins[1]]]) {
    if (origin === null) {
      const owner = owningFamily(hex, system.families, toneAnchors);
      reasons.push(owner ? `${hex} from ${owner} is out of reach` : `${hex} is not in any family or shared`);
    }
  }
  reasons.push(...pairRuleViolations(ground, figure, rules));
  const family = system.families[index];
  const text = resolveTextColor(ground, familyTextCandidates(family, system.shared, extraTextCandidates), rules);
  return {
    ground,
    figure,
    text: text.text,
    figureRatio: contrastRatio(ground, figure),
    textRatio: text.ratio,
    textPasses: text.passes,
    tones: [toneClass(ground, rules.tones), toneClass(figure, rules.tones)],
    origins: [origins[0] ?? "outside", origins[1] ?? "outside"],
    valid: reasons.length === 0,
    reasons
  };
}
var LEVEL_SLOTS = [
  "ground",
  "on-ground/headline",
  "on-ground/text",
  "on-ground/accent",
  "on-ground/line",
  "on-ground/divider",
  "contrast",
  "on-contrast",
  "inset",
  "on-inset/text",
  "on-inset/accent",
  "signal",
  "on-signal"
];
var LEVEL_PAIRS = [
  ["on-ground/headline", "ground", "text"],
  ["on-ground/text", "ground", "text"],
  ["on-ground/accent", "ground", "figure"],
  ["on-ground/line", "ground", "figure"],
  ["on-contrast", "contrast", "text"],
  ["on-inset/text", "inset", "text"],
  ["on-inset/accent", "inset", "figure"],
  ["on-signal", "signal", "text"]
];
function levelRuleViolations(family, level, cell, rules) {
  const out = [];
  for (const [fig, ground, rule] of LEVEL_PAIRS) {
    const ratio = contrastRatio(cell[fig], cell[ground]);
    if (ratio < rules[rule]) out.push(`${family} / ${level} / ${fig} on ${ground} ${ratio.toFixed(1)}:1 < ${rules[rule]}`);
  }
  return out;
}

// parser/icons.ts
var PHOSPHOR_WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone"];
var ICON_ID = /^[a-z][a-z0-9-]*$/;
function phosphorName(id) {
  return id.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
}
function parseWeight(value, where) {
  if (!PHOSPHOR_WEIGHTS.includes(value)) {
    throw new Error(`${where}: invalid icon weight "${value}" \u2014 expected ${PHOSPHOR_WEIGHTS.join(", ")}`);
  }
  return value;
}
function parseIconRef(value, where) {
  const parts = value.trim().split(/\s+/);
  if (parts.length === 0 || parts.length > 2 || !parts[0]) {
    throw new Error(`${where}: invalid icon reference "${value}" \u2014 expected "ID [WEIGHT]" or "phosphor:ID [WEIGHT]"`);
  }
  let id = parts[0];
  let library;
  if (id.startsWith("phosphor:")) {
    library = "phosphor";
    id = id.slice(9);
  }
  if (!ICON_ID.test(id)) {
    throw new Error(`${where}: invalid icon id "${id}" \u2014 use lowercase kebab-case (e.g. "map-pin")`);
  }
  const ref = { id };
  if (library) ref.library = library;
  if (parts[1]) ref.weight = parseWeight(parts[1], where);
  return ref;
}
function parseIconSource(value, where) {
  const parts = value.trim().split(/\s+/);
  if (parts[0] === "font") {
    const rest = parts.slice(1);
    if (rest.length === 0 || rest.length > 2) {
      throw new Error(`${where}: font icon must be "font [$FONT] U+XXXX" or "font [$FONT] GLYPHNAME"`);
    }
    let font = "";
    if (rest.length === 2) {
      if (!rest[0].startsWith("$")) throw new Error(`${where}: font reference must start with "$" (e.g. "$display"), got "${rest[0]}"`);
      font = rest[0].slice(1);
    }
    const glyphRef = rest[rest.length - 1];
    const cp = glyphRef.match(/^U\+([0-9A-Fa-f]{4,6})$/);
    if (cp) return { kind: "font", font, codepoint: parseInt(cp[1], 16) };
    if (/^U\+/i.test(glyphRef)) throw new Error(`${where}: invalid codepoint "${glyphRef}" \u2014 expected U+ and 4\u20136 hex digits`);
    return { kind: "font", font, glyph: glyphRef };
  }
  if (parts[0] === "phosphor") {
    if (parts.length < 2 || parts.length > 3) throw new Error(`${where}: phosphor icon must be "phosphor NAME [WEIGHT]"`);
    if (!ICON_ID.test(parts[1])) throw new Error(`${where}: invalid Phosphor name "${parts[1]}" \u2014 use kebab-case (e.g. "map-pin")`);
    const source = { kind: "phosphor", name: phosphorName(parts[1]) };
    if (parts[2]) source.weight = parseWeight(parts[2], where);
    return source;
  }
  if (parts.length === 1 && parts[0].toLowerCase().endsWith(".svg")) {
    return { kind: "svg", src: parts[0] };
  }
  throw new Error(`${where}: invalid icon source "${value}" \u2014 expected "font \u2026", "phosphor \u2026" or a path to an .svg file`);
}
function isIconId(id) {
  return ICON_ID.test(id);
}
function parseListItem(item) {
  const m = item.match(/^\[([^\]]+)\]\s*(.*)$/s);
  if (!m) return { text: item };
  return { icon: parseIconRef(m[1], `list item "${item}"`), text: m[2] };
}
function splitLabelledItem(text) {
  const at = text.indexOf(": ");
  if (at <= 0) return { value: text };
  return { label: text.slice(0, at).trim(), value: text.slice(at + 2).trim() };
}

// parser/brandParser.ts
var FINISH_BLENDS = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
function parseLineHeight(value) {
  const m = value.trim().match(/^(\d+(?:\.\d+)?)(%?)$/);
  return m ? m[2] ? parseFloat(m[1]) / 100 : parseFloat(m[1]) : NaN;
}
var TEXT_TRIMS = ["cap", "side", "cap side", "none"];
function parseTextTrim(value) {
  const v = value.trim().replace(/\s+/g, " ");
  return TEXT_TRIMS.includes(v) ? v : void 0;
}
var TEXT_WRAPS = ["balance", "none"];
var TEXT_FIGURES = ["tabular", "proportional"];
function parseBalanceShrink(value) {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(value);
  const n = m ? Number(m[1]) : NaN;
  return n <= 15 ? n : void 0;
}
var TYPOGRAPHY_EXTRA_KEYS = ["opsz", "italic", "uppercase", "figures", "strong", "cap", "trim", "wrap", "balance-shrink", "lineHeight"];
function checkTypographyKey(key, value, where) {
  if (key === "trim" && !parseTextTrim(value)) throw new Error(`${where} trim: must be cap, side, cap side or none, got "${value}"`);
  if (key === "wrap" && !TEXT_WRAPS.includes(value)) throw new Error(`${where} wrap: must be balance or none, got "${value}"`);
  if (key === "balance-shrink" && parseBalanceShrink(value) === void 0) throw new Error(`${where} balance-shrink: must be a percentage from 0% to 15%, got "${value}"`);
  if (key === "figures" && !TEXT_FIGURES.includes(value)) throw new Error(`${where} figures: must be tabular or proportional, got "${value}"`);
  if (key === "cap") {
    const m = value.match(/^(\d+(?:\.\d+)?)x$/);
    if (!m || parseFloat(m[1]) <= 0) throw new Error(`${where}: cap is the height of the capitals in x (e.g. "2x"), got "${value}"`);
  }
  if (key === "lineHeight" && isNaN(parseLineHeight(value))) throw new Error(`${where} lineHeight: must be a number or a percentage, got "${value}"`);
}
function typographyExtras(raw) {
  const def = {};
  if (raw["opsz"] !== void 0) def.opsz = parseFloat(raw["opsz"]);
  if (raw["italic"] === "true" || raw["italic"] === "") def.italic = true;
  if (raw["uppercase"] === "true" || raw["uppercase"] === "") def.uppercase = true;
  if (raw["figures"] !== void 0) def.figures = raw["figures"];
  if (raw["strong"] !== void 0) def.strong = parseInt(raw["strong"], 10);
  if (raw["cap"] !== void 0) def.cap = parseFloat(raw["cap"]);
  const trim = parseTextTrim(raw["trim"] ?? "");
  if (trim && trim !== "none") def.trim = trim;
  if (raw["wrap"] === "balance") def.wrap = "balance";
  const balanceShrink = parseBalanceShrink(raw["balance-shrink"] ?? "");
  if (balanceShrink) def.balanceShrink = balanceShrink;
  return def;
}
var GROUP_KEYWORDS = /* @__PURE__ */ new Set(["primary", "secondary", "accent", "neutral"]);
var NEUTRAL_ROLES = /* @__PURE__ */ new Set(["light", "subtle", "mid", "muted", "dark"]);
var STATE_KEYS = /* @__PURE__ */ new Set(["problem", "warning", "success", "info", "inactive"]);
var VALID_COLOR_MODES = /* @__PURE__ */ new Set(["static", "dynamic", "guided", "brand"]);
var VALID_STRATEGIES = /* @__PURE__ */ new Set(["monochrome", "duotone", "tricolor", "spectrum"]);
var VALID_ADHERENCES = /* @__PURE__ */ new Set(["strict", "on-brand", "flexible"]);
var TONE_CLASSES = /* @__PURE__ */ new Set(["light", "mid", "dark"]);
var FAMILY_ROLES = /* @__PURE__ */ new Set(["core", "accent", "contrast"]);
var FAMILY_ORDERS = /* @__PURE__ */ new Set(["cycle", "sequence"]);
var FAMILY_BORROWS = /* @__PURE__ */ new Set(["previous", "next", "both", "none"]);
var PAIR_KEYS = ["ground", "figure", "text"];
function colorKey(name) {
  return name.toLowerCase().replace(/\s+/g, "-");
}
function normalizeHex(hex) {
  const m = hex.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (!m) return null;
  const body = m[1];
  if (body.length === 3) {
    return "#" + body.split("").map((c) => c + c).join("").toUpperCase();
  }
  return "#" + body.toUpperCase();
}
function hexToRgb(hex6) {
  const body = hex6.slice(1);
  return [
    parseInt(body.slice(0, 2), 16),
    parseInt(body.slice(2, 4), 16),
    parseInt(body.slice(4, 6), 16)
  ];
}
function lookupColorRef(refName, brandColors, tones) {
  if (brandColors[refName]) return brandColors[refName];
  const m = refName.match(/^(.+)\.(\d+)$/);
  return m ? tones?.[m[1]]?.[Number(m[2])] : void 0;
}
function resolveThemeSlotValue(raw, brandColors, fileName, slot, tones) {
  const value = raw.trim();
  if (/^rgba?\s*\(/i.test(value)) return value;
  let base = value;
  let alpha = null;
  const alphaMatch = value.match(/^(\S+)\s+([0-9]+(?:\.[0-9]+)?)%$/);
  if (alphaMatch) {
    base = alphaMatch[1];
    alpha = parseFloat(alphaMatch[2]);
    if (alpha < 0 || alpha > 100) {
      throw new Error(
        `${fileName}: theme slot "${slot}" alpha must be between 0 and 100, got ${alpha}`
      );
    }
  } else if (value.includes("%")) {
    throw new Error(
      `${fileName}: theme slot "${slot}" alpha syntax is "<value> NN%" with a single space, got "${value}"`
    );
  }
  let hex = null;
  if (base.startsWith("$")) {
    const refName = base.slice(1);
    const resolved = lookupColorRef(refName, brandColors, tones);
    if (!resolved) {
      throw new Error(
        `${fileName}: theme slot "${slot}" references unknown brand color "$${refName}"`
      );
    }
    hex = normalizeHex(resolved);
    if (!hex) {
      throw new Error(
        `${fileName}: theme slot "${slot}" base "$${refName}" resolves to "${resolved}", which is not a valid hex color`
      );
    }
  } else {
    hex = normalizeHex(base);
    if (!hex) {
      if (alpha !== null) {
        throw new Error(
          `${fileName}: theme slot "${slot}" base "${base}" must be "$ref" or "#HEX" when using alpha`
        );
      }
      return value;
    }
  }
  if (alpha === null) return hex;
  if (alpha === 100) return hex;
  const [r, g, b] = hexToRgb(hex);
  const a = Number((alpha / 100).toFixed(4)).toString();
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
function each(line, parse) {
  let out = [];
  attempt(() => {
    out = [parse()];
  }, line);
  return out;
}
var muteUnknownColors = () => mute(/unknown brand color|unknown color|unknown theme|not a known|is not a brand color|is not set \(level|requires at least one theme|is not one of the family/);
function parseBrandFile(content, fileName) {
  const lines = content.split("\n");
  const parseSlotLine = (trimmed, lineNum, where) => {
    const colonIdx = trimmed.indexOf(":");
    const slot = colonIdx !== -1 ? trimmed.slice(0, colonIdx).trim() : "";
    if (!LEVEL_SLOTS.includes(slot)) {
      throw new Error(`${fileName}:${lineNum}: ${where}: unknown slot "${slot || trimmed}" (slots: ${LEVEL_SLOTS.join(", ")})`);
    }
    const value = trimmed.slice(colonIdx + 1).replace(/\s+#\s.*$/, "").trim();
    if (!value) throw new Error(`${fileName}:${lineNum}: ${where}: slot "${slot}" has no value`);
    return { slot, value, line: lineNum };
  };
  const result = {};
  let activeBlock = "none";
  let currentThemeName = "";
  let currentDividerName = "";
  let currentTypographyName = "";
  let currentFontName = "";
  let currentRolesKind = "";
  const kindSpacingRaw = [];
  const rolesRaw = [];
  const brandColors = {};
  const brandColorPrint = {};
  let currentBrandColorName = "";
  let brandColorsShape = "unknown";
  const colorGroups = [];
  let currentGroup = null;
  let currentGroupedEntry = null;
  const stateColorsRaw = {};
  const colorBoundsRaw = {};
  const adherenceOverridesRaw = {};
  const colorRulesRaw = {};
  let colorRulesDeclared = false;
  let tonesDeclared = false;
  let tonesStepsRaw = null;
  const tonesRaw = [];
  const levelsRaw = [];
  let levelsDeclared = false;
  let currentLevel = null;
  let currentFamilyLevel = null;
  let familyLevelIndent = 0;
  const familiesProps = {};
  const familiesRaw = [];
  let familiesDeclared = false;
  let currentFamily = null;
  let inPairs = false;
  const themes = {};
  const combineRaw = [];
  const themeDescriptions = {};
  const themeLines = /* @__PURE__ */ new Map();
  const slotLines = /* @__PURE__ */ new Map();
  const assetLines = /* @__PURE__ */ new Map();
  const spacingRaw = {};
  const dividersRaw = {};
  const typographiesRaw = {};
  const fontsRaw = [];
  const logosRaw = [];
  const photosRaw = [];
  const videosRaw = [];
  const illustrationsRaw = [];
  let currentAssetId = "";
  let currentSubBlock = null;
  const labelRaw = {};
  const ctaRaw = {};
  const icons = [];
  let iconsDeclared = false;
  const counterRaw = {};
  let counterDeclared = false;
  const cameraRaw = {};
  let cameraDeclared = false;
  const locationRaw = {};
  let locationDeclared = false;
  const printRaw = {};
  let printDeclared = false;
  const photoLookRaw = {};
  let photoLookDeclared = false;
  const warnings = [];
  const framingsRaw = [];
  const finishesRaw = [];
  const backgroundsRaw = [];
  let i = 0;
  readLines(lines, () => i, (n) => {
    i = n;
  }, () => {
    for (; i < lines.length; i++) {
      const raw = lines[i];
      const lineNum = i + 1;
      const isIndented = raw.startsWith("  ") || raw.startsWith("	");
      if (raw.startsWith("#")) {
        activeBlock = "none";
        continue;
      }
      if (isIndented) {
        if (activeBlock === "brand-colors") {
          const trimmed = raw.trimStart();
          if (trimmed === "") continue;
          if (/^#(\s|$)/.test(trimmed)) continue;
          const indentLen = raw.length - trimmed.length;
          if (brandColorsShape === "unknown") {
            if (GROUP_KEYWORDS.has(trimmed) && indentLen <= 2) {
              brandColorsShape = "grouped";
            } else {
              brandColorsShape = "flat";
            }
          }
          if (brandColorsShape === "grouped") {
            const groupKwMatch = GROUP_KEYWORDS.has(trimmed) && indentLen <= 2;
            if (groupKwMatch) {
              const key3 = trimmed;
              if (colorGroups.some((g) => g.key === key3)) {
                throw new Error(`${fileName}:${lineNum}: duplicate color group "${key3}"`);
              }
              currentGroup = { key: key3, entries: [] };
              colorGroups.push(currentGroup);
              currentGroupedEntry = null;
              continue;
            }
            if (!currentGroup) {
              throw new Error(
                `${fileName}:${lineNum}: grouped brand-colors entries must appear inside a group block (primary/secondary/accent/neutral)`
              );
            }
            if (trimmed.startsWith("#") || trimmed.startsWith("$")) {
              if (trimmed.startsWith("#")) {
                const headerMatch = trimmed.match(/^(#[0-9a-fA-F]{3,8})(?:\s+(.+))?$/);
                if (!headerMatch) {
                  throw new Error(
                    `${fileName}:${lineNum}: expected "#HEX  Name" entry header, got "${trimmed}"`
                  );
                }
                const hex = normalizeHex(headerMatch[1]);
                if (!hex) {
                  throw new Error(
                    `${fileName}:${lineNum}: invalid hex "${headerMatch[1]}"`
                  );
                }
                const name = (headerMatch[2] ?? "").trim();
                if (!name) {
                  throw new Error(
                    `${fileName}:${lineNum}: color entry needs a display name after the hex`
                  );
                }
                currentGroupedEntry = { hex, name };
                currentGroup.entries.push(currentGroupedEntry);
              } else {
                const refMatch = trimmed.match(/^\$([a-z]+)\.([a-z-]+)$/i);
                if (!refMatch) {
                  throw new Error(
                    `${fileName}:${lineNum}: expected "$group.role" reference, got "${trimmed}"`
                  );
                }
                currentGroupedEntry = {
                  hex: "",
                  name: "",
                  referencedFrom: `${refMatch[1]}.${refMatch[2]}`
                };
                currentGroup.entries.push(currentGroupedEntry);
              }
              continue;
            }
            const colonIdx3 = trimmed.indexOf(":");
            if (colonIdx3 === -1) continue;
            const key2 = trimmed.slice(0, colonIdx3).trim();
            const value2 = trimmed.slice(colonIdx3 + 1).trim();
            if (indentLen <= 4 && !currentGroupedEntry) {
              if (key2 === "meaning") {
                currentGroup.meaning = value2;
              } else if (key2 === "distribution") {
                if (currentGroup.key === "neutral") {
                  throw new Error(
                    `${fileName}:${lineNum}: neutral group cannot declare distribution \u2014 it's the scale, not a selection target`
                  );
                }
                const pct = parseFloat(value2.replace(/%$/, ""));
                if (isNaN(pct)) {
                  throw new Error(
                    `${fileName}:${lineNum}: distribution "${value2}" is not a number`
                  );
                }
                currentGroup.distribution = pct;
              }
              continue;
            }
            if (!currentGroupedEntry) continue;
            if (key2 === "role") {
              currentGroupedEntry.role = value2;
              if (value2 === "default") currentGroupedEntry.isDefault = true;
            } else if (key2 === "meaning") {
              currentGroupedEntry.meaning = value2;
            } else if (key2 === "pantone" || key2 === "hks" || key2 === "cmyk") {
              if (!currentGroupedEntry.print) currentGroupedEntry.print = {};
              currentGroupedEntry.print[key2] = value2;
            }
            continue;
          }
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = trimmed.slice(0, colonIdx2).trim();
            const value2 = trimmed.slice(colonIdx2 + 1).trim().replace(/\s+#.*$/, "");
            if (indentLen <= 2) {
              if (/%/.test(value2) || /rgba\s*\(/i.test(value2)) {
                throw new Error(
                  `${fileName}:${lineNum}: brand color "${key2}" must be a solid hex \u2014 alpha syntax (e.g. "$ref 75%" or rgba()) is only allowed in theme slots`
                );
              }
              brandColors[key2] = value2;
              currentBrandColorName = key2;
            } else if (currentBrandColorName) {
              if (!brandColorPrint[currentBrandColorName]) brandColorPrint[currentBrandColorName] = {};
              const spec = brandColorPrint[currentBrandColorName];
              if (key2 === "pantone") spec.pantone = value2;
              else if (key2 === "hks") spec.hks = value2;
              else if (key2 === "cmyk") spec.cmyk = value2;
            }
          }
          continue;
        }
        if (activeBlock === "state-colors") {
          const trimmed = raw.trimStart();
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = trimmed.slice(0, colonIdx2).trim();
            const value2 = trimmed.slice(colonIdx2 + 1).trim();
            stateColorsRaw[key2] = value2;
          }
          continue;
        }
        if (activeBlock === "color-bounds") {
          const trimmed = raw.trimStart();
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = trimmed.slice(0, colonIdx2).trim();
            const value2 = trimmed.slice(colonIdx2 + 1).trim();
            colorBoundsRaw[key2] = value2;
          }
          continue;
        }
        if (activeBlock === "color-adherence") {
          const trimmed = raw.trimStart();
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = trimmed.slice(0, colonIdx2).trim();
            const value2 = trimmed.slice(colonIdx2 + 1).trim();
            adherenceOverridesRaw[key2] = value2;
          }
          continue;
        }
        if (activeBlock === "color-rules") {
          const trimmed = raw.trim();
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 !== -1) {
            colorRulesRaw[trimmed.slice(0, colonIdx2).trim()] = trimmed.slice(colonIdx2 + 1).trim();
          }
          continue;
        }
        if (activeBlock === "tones") {
          const trimmed = raw.trim().replace(/\s+#\s.*$/, "");
          if (trimmed === "" || trimmed.startsWith("# ")) continue;
          const colonIdx2 = trimmed.indexOf(":");
          const key2 = colonIdx2 !== -1 ? trimmed.slice(0, colonIdx2).trim() : "";
          const value2 = trimmed.slice(colonIdx2 + 1).trim();
          if (key2 === "steps") {
            if (tonesStepsRaw) throw new Error(`${fileName}:${lineNum}: tones declares steps: twice`);
            tonesStepsRaw = { value: value2, line: lineNum };
          } else if (key2.startsWith("$") && key2.length > 1) {
            const name = key2.slice(1);
            if (tonesRaw.some((t) => t.name === name)) throw new Error(`${fileName}:${lineNum}: tones declares "${key2}" twice`);
            tonesRaw.push({ name, values: value2.split(/\s+/).filter(Boolean), line: lineNum });
          } else {
            throw new Error(`${fileName}:${lineNum}: expected "steps: \u2026" or "$color: #HEX \u2026" in tones, got "${trimmed}"`);
          }
          continue;
        }
        if (activeBlock === "levels") {
          const trimmed = raw.trim();
          if (trimmed === "" || trimmed.startsWith("#")) continue;
          const levelMatch = trimmed.match(/^level\s+(\S+)$/);
          if (levelMatch) {
            if (levelsRaw.some((l) => l.name === levelMatch[1])) throw new Error(`${fileName}:${lineNum}: duplicate level "${levelMatch[1]}"`);
            currentLevel = { name: levelMatch[1], line: lineNum, slots: [] };
            levelsRaw.push(currentLevel);
            continue;
          }
          if (!currentLevel) throw new Error(`${fileName}:${lineNum}: expected "level NAME" in levels, got "${trimmed}"`);
          currentLevel.slots.push(parseSlotLine(trimmed, lineNum, `level ${currentLevel.name}`));
          continue;
        }
        if (activeBlock === "color-families") {
          const trimmed = raw.trim();
          if (trimmed === "") continue;
          const familyMatch = trimmed.match(/^family\s+(\S+)$/);
          if (familyMatch) {
            if (familiesRaw.some((f) => f.name === familyMatch[1])) {
              throw new Error(`${fileName}:${lineNum}: duplicate family "${familyMatch[1]}"`);
            }
            currentFamily = { name: familyMatch[1], line: lineNum, colors: [], pairs: [], levels: [] };
            currentFamilyLevel = null;
            familiesRaw.push(currentFamily);
            inPairs = false;
            continue;
          }
          if (!currentFamily) {
            const colonIdx3 = trimmed.indexOf(":");
            if (colonIdx3 === -1) {
              throw new Error(`${fileName}:${lineNum}: expected "key: value" or "family NAME" in color-families, got "${trimmed}"`);
            }
            familiesProps[trimmed.slice(0, colonIdx3).trim()] = trimmed.slice(colonIdx3 + 1).trim();
            continue;
          }
          const indent = raw.length - raw.trimStart().length;
          if (currentFamilyLevel && indent > familyLevelIndent) {
            currentFamilyLevel.slots.push(parseSlotLine(trimmed, lineNum, `family "${currentFamily.name}" level ${currentFamilyLevel.name}`));
            continue;
          }
          currentFamilyLevel = null;
          const familyLevelMatch = trimmed.match(/^level\s+(\S+)$/);
          if (familyLevelMatch) {
            if (currentFamily.levels.some((l) => l.name === familyLevelMatch[1])) {
              throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares level ${familyLevelMatch[1]} twice`);
            }
            currentFamilyLevel = { name: familyLevelMatch[1], line: lineNum, slots: [] };
            familyLevelIndent = indent;
            currentFamily.levels.push(currentFamilyLevel);
            inPairs = false;
            continue;
          }
          if (trimmed === "pairs") {
            inPairs = true;
            continue;
          }
          if (inPairs && trimmed.includes("/")) {
            const parts = trimmed.split("/").map((p) => p.trim());
            if (parts.length !== 2 || !parts[0] || !parts[1]) {
              throw new Error(`${fileName}:${lineNum}: pair must be "ground / figure", got "${trimmed}"`);
            }
            currentFamily.pairs.push({ ground: parts[0], figure: parts[1], line: lineNum });
            continue;
          }
          const colonIdx2 = trimmed.indexOf(":");
          const key2 = colonIdx2 !== -1 ? trimmed.slice(0, colonIdx2).trim() : trimmed;
          if (key2 === "season" && colonIdx2 !== -1) {
            const value2 = trimmed.slice(colonIdx2 + 1).trim();
            if (currentFamily.season !== void 0) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares season: twice`);
            if (!/^[a-z][a-z0-9-]*$/.test(value2)) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" season: must name a .time season (lowercase kebab-case), got "${value2}"`);
            inPairs = false;
            currentFamily.season = value2;
            continue;
          }
          if (key2 === "from" && colonIdx2 !== -1) {
            warnings.push(`${fileName}:${lineNum}: family "${currentFamily.name}" from: is ignored \u2014 seasons live in the .time; name the family's season with "season: NAME"`);
            inPairs = false;
            continue;
          }
          if (key2 === "signal" && colonIdx2 !== -1) {
            if (currentFamily.signal) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares signal: twice`);
            currentFamily.signal = { value: trimmed.slice(colonIdx2 + 1).trim(), line: lineNum };
            inPairs = false;
            continue;
          }
          if (key2 === "strong") {
            if (currentFamily.strong) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares strong: twice`);
            currentFamily.strong = { value: trimmed.slice(colonIdx2 + 1).trim(), line: lineNum };
            inPairs = false;
            continue;
          }
          if (colonIdx2 === -1 || !FAMILY_ROLES.has(key2)) {
            throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}": expected season / core / accent / contrast / strong / signal / level / pairs, got "${trimmed}"`);
          }
          inPairs = false;
          currentFamily.colors.push({ role: key2, value: trimmed.slice(colonIdx2 + 1).trim(), line: lineNum });
          continue;
        }
        if (activeBlock === "theme" && currentThemeName) {
          const colonIdx2 = raw.indexOf(":");
          if (colonIdx2 !== -1) {
            const slot = raw.slice(0, colonIdx2).trim();
            const rest = raw.slice(colonIdx2 + 1).trim();
            const commentIdx = rest.search(/\s+#/);
            const value2 = commentIdx !== -1 ? rest.slice(0, commentIdx).trim() : rest.trim();
            const comment = commentIdx !== -1 ? rest.slice(commentIdx).replace(/^\s+#\s*/, "") : "";
            if (!themes[currentThemeName]) themes[currentThemeName] = {};
            themes[currentThemeName][slot] = value2;
            slotLines.set(`${currentThemeName} ${slot}`, lineNum);
            if (comment && !themeDescriptions[slot]) {
              themeDescriptions[slot] = comment;
            }
          }
          continue;
        }
        if (activeBlock === "spacing") {
          const colonIdx2 = raw.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = raw.slice(0, colonIdx2).trim();
            const value2 = raw.slice(colonIdx2 + 1).trim();
            spacingRaw[key2] = value2;
          }
          continue;
        }
        if (activeBlock === "divider" && currentDividerName) {
          const colonIdx2 = raw.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = raw.slice(0, colonIdx2).trim();
            const value2 = raw.slice(colonIdx2 + 1).trim();
            if (key2 === "color") {
              throw new Error(
                `${fileName}:${lineNum}: divider "${currentDividerName}": color is no longer configurable. Remove the "color:" line \u2014 divider color is sourced from the theme's "divider" slot.`
              );
            }
            if (!dividersRaw[currentDividerName]) dividersRaw[currentDividerName] = {};
            dividersRaw[currentDividerName][key2] = value2;
          }
          continue;
        }
        if (activeBlock === "typography" && currentTypographyName) {
          const trimmed = raw.trim();
          if (!typographiesRaw[currentTypographyName]) typographiesRaw[currentTypographyName] = {};
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = trimmed.slice(0, colonIdx2).trim();
            const value2 = trimmed.slice(colonIdx2 + 1).replace(/\s+#.*$/, "").trim();
            if (key2 !== "cap") checkTypographyKey(key2, value2, `${fileName}:${lineNum}: typography "${currentTypographyName}"`);
            typographiesRaw[currentTypographyName][key2] = value2;
          } else if (trimmed === "italic" || trimmed === "uppercase") {
            typographiesRaw[currentTypographyName][trimmed] = "true";
          }
          continue;
        }
        if (activeBlock === "roles" && currentRolesKind) {
          const trimmed = raw.trim();
          if (trimmed === "") continue;
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 === -1) {
            rolesRaw[rolesRaw.length - 1].problem ??= `${fileName}:${lineNum}: roles ${currentRolesKind}: expected "role: style", got "${trimmed}"`;
            continue;
          }
          rolesRaw[rolesRaw.length - 1].roles.push({ name: trimmed.slice(0, colonIdx2).trim(), value: trimmed.slice(colonIdx2 + 1).replace(/\s+#.*$/, "").trim(), line: lineNum });
          continue;
        }
        if (activeBlock === "kind-spacing" && kindSpacingRaw.length) {
          const trimmed = raw.trim();
          if (trimmed === "") continue;
          const kind = kindSpacingRaw[kindSpacingRaw.length - 1].kind, colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 === -1) {
            kindSpacingRaw[kindSpacingRaw.length - 1].problem ??= `${fileName}:${lineNum}: spacing ${kind}: expected "token: Nx", got "${trimmed}"`;
            continue;
          }
          kindSpacingRaw[kindSpacingRaw.length - 1].tokens.push({ name: trimmed.slice(0, colonIdx2).trim(), value: trimmed.slice(colonIdx2 + 1).replace(/\s+#.*$/, "").trim(), line: lineNum });
          continue;
        }
        if (activeBlock === "font" && currentFontName) {
          const colonIdx2 = raw.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = raw.slice(0, colonIdx2).trim();
            const value2 = raw.slice(colonIdx2 + 1).trim();
            const last = fontsRaw[fontsRaw.length - 1];
            if (last && last.name === currentFontName) last.props[key2] = value2;
          }
          continue;
        }
        if ((activeBlock === "logo" || activeBlock === "photo" || activeBlock === "video" || activeBlock === "illustration") && currentAssetId) {
          const indent = raw.match(/^(\s*)/)?.[1].length ?? 0;
          const colonIdx2 = raw.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = raw.slice(0, colonIdx2).trim();
            const value2 = raw.slice(colonIdx2 + 1).trim();
            const arr = activeBlock === "logo" ? logosRaw : activeBlock === "photo" ? photosRaw : activeBlock === "video" ? videosRaw : illustrationsRaw;
            const last = arr[arr.length - 1];
            if (last && last.id === currentAssetId) {
              if (indent >= 4 && currentSubBlock) {
                last.props[`${currentSubBlock}.${key2}`] = value2;
              } else {
                last.props[key2] = value2;
                currentSubBlock = null;
              }
            }
          } else {
            const trimmed = raw.trim();
            if (trimmed === "animated" || trimmed === "loop") {
              const arr = activeBlock === "logo" ? logosRaw : activeBlock === "photo" ? photosRaw : activeBlock === "video" ? videosRaw : illustrationsRaw;
              const last = arr[arr.length - 1];
              if (last && last.id === currentAssetId) last.props[trimmed] = "true";
              currentSubBlock = null;
            } else if (trimmed === "generator-params" || activeBlock === "logo" && /^align-(left|center|right)$/.test(trimmed)) {
              currentSubBlock = trimmed;
            }
          }
          continue;
        }
        if (activeBlock === "label" || activeBlock === "cta") {
          const colonIdx2 = raw.indexOf(":");
          if (colonIdx2 !== -1) {
            const key2 = raw.slice(0, colonIdx2).trim();
            const value2 = raw.slice(colonIdx2 + 1).trim();
            const target = activeBlock === "label" ? labelRaw : ctaRaw;
            target[key2] = value2;
          }
          continue;
        }
        if (activeBlock === "icons") {
          const trimmed = raw.trim();
          if (trimmed.startsWith("#")) continue;
          const commentIdx = trimmed.search(/\s+#/);
          const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
          const colonIdx2 = entry.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: icons entry must be "ID: SOURCE", got "${trimmed}"`);
          const id = entry.slice(0, colonIdx2).trim();
          if (!isIconId(id)) throw new Error(`${fileName}:${lineNum}: invalid icon id "${id}" \u2014 use lowercase kebab-case`);
          if (icons.some((ic) => ic.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate icon "${id}"`);
          icons.push({ id, source: parseIconSource(entry.slice(colonIdx2 + 1), `${fileName}:${lineNum}`) });
          continue;
        }
        if (activeBlock === "counter") {
          const trimmed = raw.trim();
          if (trimmed.startsWith("#")) continue;
          const commentIdx = trimmed.search(/\s+#/);
          const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
          const colonIdx2 = entry.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: counter property must be "KEY: VALUE", got "${trimmed}"`);
          counterRaw[entry.slice(0, colonIdx2).trim()] = { value: entry.slice(colonIdx2 + 1).trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "camera") {
          const trimmed = raw.trim();
          if (trimmed.startsWith("#")) continue;
          const commentIdx = trimmed.search(/\s+#/);
          const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
          const colonIdx2 = entry.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: camera property must be "KEY: VALUE", got "${trimmed}"`);
          cameraRaw[entry.slice(0, colonIdx2).trim()] = { value: entry.slice(colonIdx2 + 1).trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "location") {
          const trimmed = raw.trim();
          if (trimmed.startsWith("#")) continue;
          const entry = trimmed.replace(/\s+#.*$/, "");
          const colonIdx2 = entry.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: location property must be "KEY: VALUE", got "${trimmed}"`);
          locationRaw[entry.slice(0, colonIdx2).trim()] = { value: entry.slice(colonIdx2 + 1).trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "print") {
          const trimmed = raw.trim();
          if (trimmed === "" || trimmed.startsWith("#")) continue;
          const entry = trimmed.replace(/\s+#.*$/, "");
          const colonIdx2 = entry.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: print property must be "KEY: VALUE", got "${trimmed}"`);
          const key2 = entry.slice(0, colonIdx2).trim();
          if (printRaw[key2]) throw new Error(`${fileName}:${lineNum}: print names ${key2}: twice`);
          printRaw[key2] = { value: entry.slice(colonIdx2 + 1).trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "photo-look") {
          const trimmed = raw.trim();
          if (trimmed.startsWith("#")) continue;
          const commentIdx = trimmed.search(/\s+#(?![0-9a-f]{3}(?:[0-9a-f]{3}(?:[0-9a-f]{2})?)?(?:\s|$))/i);
          const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
          const colonIdx2 = entry.indexOf(":");
          if (colonIdx2 === -1) photoLookRaw[entry.trim()] = { value: "", line: lineNum };
          else photoLookRaw[entry.slice(0, colonIdx2).trim()] = { value: entry.slice(colonIdx2 + 1).trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "windows") continue;
        if (activeBlock === "framing") {
          const trimmed = raw.trim();
          if (trimmed.startsWith("#")) continue;
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: framing property must be "KEY: VALUE", got "${trimmed}"`);
          framingsRaw[framingsRaw.length - 1].props[trimmed.slice(0, colonIdx2).trim()] = { value: trimmed.slice(colonIdx2 + 1).trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "background") {
          const trimmed = raw.trim();
          if (trimmed === "" || trimmed.startsWith("# ")) continue;
          const bg = backgroundsRaw[backgroundsRaw.length - 1];
          const indent = raw.length - raw.trimStart().length;
          if (trimmed === "points" || trimmed === "mesh") {
            if (bg[trimmed]) throw new Error(`${fileName}:${lineNum}: background "${bg.id}" has ${trimmed} twice`);
            bg[trimmed] = [];
            bg.sub = trimmed;
            continue;
          }
          if (bg.sub && indent >= 4) {
            bg[bg.sub].push({ value: trimmed.replace(/\s+#\s.*$/, ""), line: lineNum });
            continue;
          }
          bg.sub = void 0;
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: background property must be "KEY: VALUE", got "${trimmed}"`);
          const key2 = trimmed.slice(0, colonIdx2).trim();
          if (bg.props[key2]) throw new Error(`${fileName}:${lineNum}: background "${bg.id}" has ${key2}: twice`);
          bg.props[key2] = { value: trimmed.slice(colonIdx2 + 1).replace(/\s+#\s.*$/, "").trim(), line: lineNum };
          continue;
        }
        if (activeBlock === "finish") {
          const trimmed = raw.trim();
          if (trimmed === "" || trimmed.startsWith("# ")) continue;
          const colonIdx2 = trimmed.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: finish property must be "KEY: VALUE", got "${trimmed}"`);
          const key2 = trimmed.slice(0, colonIdx2).trim();
          const fin = finishesRaw[finishesRaw.length - 1];
          if (fin.props[key2]) throw new Error(`${fileName}:${lineNum}: finish "${fin.id}" has ${key2}: twice`);
          fin.props[key2] = { value: trimmed.slice(colonIdx2 + 1).replace(/\s+#\s.*$/, "").trim(), line: lineNum };
          continue;
        }
        continue;
      }
      if (raw.trim() === "") continue;
      activeBlock = "none";
      if (raw.trim() === "brand-colors") {
        activeBlock = "brand-colors";
        currentGroup = null;
        currentGroupedEntry = null;
        continue;
      }
      if (raw.trim() === "state-colors") {
        activeBlock = "state-colors";
        continue;
      }
      if (raw.trim() === "color-bounds") {
        activeBlock = "color-bounds";
        continue;
      }
      if (raw.trim() === "color-rules") {
        activeBlock = "color-rules";
        colorRulesDeclared = true;
        continue;
      }
      if (/^tones(\s+#.*)?$/.test(raw.trim())) {
        if (tonesDeclared) throw new Error(`${fileName}:${lineNum}: duplicate tones block`);
        activeBlock = "tones";
        tonesDeclared = true;
        continue;
      }
      if (raw.trim() === "levels") {
        if (levelsDeclared) throw new Error(`${fileName}:${lineNum}: duplicate levels block`);
        activeBlock = "levels";
        levelsDeclared = true;
        currentLevel = null;
        continue;
      }
      if (raw.trim() === "color-families") {
        if (familiesDeclared) throw new Error(`${fileName}:${lineNum}: duplicate color-families block`);
        activeBlock = "color-families";
        familiesDeclared = true;
        currentFamily = null;
        inPairs = false;
        continue;
      }
      if (raw.trim() === "icons") {
        if (iconsDeclared) throw new Error(`${fileName}:${lineNum}: duplicate icons block`);
        iconsDeclared = true;
        activeBlock = "icons";
        continue;
      }
      if (raw.trim() === "counter") {
        if (counterDeclared) throw new Error(`${fileName}:${lineNum}: duplicate counter block`);
        counterDeclared = true;
        activeBlock = "counter";
        continue;
      }
      if (raw.trim() === "camera") {
        if (cameraDeclared) throw new Error(`${fileName}:${lineNum}: duplicate camera block`);
        cameraDeclared = true;
        activeBlock = "camera";
        continue;
      }
      if (raw.trim() === "location") {
        if (locationDeclared) throw new Error(`${fileName}:${lineNum}: duplicate location block`);
        locationDeclared = true;
        activeBlock = "location";
        continue;
      }
      if (raw.trim() === "print") {
        if (printDeclared) throw new Error(`${fileName}:${lineNum}: duplicate print block`);
        printDeclared = true;
        activeBlock = "print";
        continue;
      }
      if (raw.trim() === "photo-look") {
        if (photoLookDeclared) throw new Error(`${fileName}:${lineNum}: duplicate photo-look block`);
        photoLookDeclared = true;
        activeBlock = "photo-look";
        continue;
      }
      if (raw.trim() === "windows") {
        warnings.push(`${fileName}:${lineNum}: windows block is ignored \u2014 windows live in the .time now; move it to "${result.id || "brand"}.time"`);
        activeBlock = "windows";
        continue;
      }
      const framingMatch = raw.match(/^framing\s+(\S+)\s*$/);
      if (framingMatch) {
        const id = framingMatch[1];
        if (framingsRaw.some((f) => f.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate framing "${id}"`);
        framingsRaw.push({ id, line: lineNum, props: {} });
        activeBlock = "framing";
        continue;
      }
      const backgroundMatch = raw.match(/^background\s+(\S+)\s*(?:#\s.*)?$/);
      if (backgroundMatch) {
        const id = backgroundMatch[1];
        if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`${fileName}:${lineNum}: background name must be lowercase kebab-case, got "${id}"`);
        if (backgroundsRaw.some((b) => b.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate background "${id}"`);
        backgroundsRaw.push({ id, line: lineNum, props: {} });
        activeBlock = "background";
        continue;
      }
      const finishMatch = raw.match(/^finish\s+(\S+)\s*(?:#\s.*)?$/);
      if (finishMatch) {
        const id = finishMatch[1];
        if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`${fileName}:${lineNum}: finish name must be lowercase kebab-case, got "${id}"`);
        if (finishesRaw.some((f) => f.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate finish "${id}"`);
        finishesRaw.push({ id, line: lineNum, props: {} });
        activeBlock = "finish";
        continue;
      }
      const themeMatch = raw.match(/^theme\s+(\S+)/);
      if (themeMatch) {
        currentThemeName = themeMatch[1];
        themeLines.set(currentThemeName, lineNum);
        activeBlock = "theme";
        continue;
      }
      const dividerMatch = raw.match(/^divider\s+(\S+)/);
      if (dividerMatch) {
        currentDividerName = dividerMatch[1];
        activeBlock = "divider";
        continue;
      }
      const typographyMatch = raw.match(/^typography\s+(\S+)/);
      if (typographyMatch) {
        currentTypographyName = typographyMatch[1];
        activeBlock = "typography";
        continue;
      }
      const rolesMatch = raw.match(/^roles\s+(\S+)\s*$/);
      if (rolesMatch) {
        if (!/^[a-z][a-z0-9-]*$/.test(rolesMatch[1])) throw new Error(`${fileName}:${lineNum}: invalid kind "${rolesMatch[1]}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (rolesRaw.some((r) => r.kind === rolesMatch[1])) throw new Error(`${fileName}:${lineNum}: duplicate "roles ${rolesMatch[1]}"`);
        currentRolesKind = rolesMatch[1];
        rolesRaw.push({ kind: currentRolesKind, line: lineNum, roles: [] });
        activeBlock = "roles";
        continue;
      }
      const kindSpacingMatch = raw.match(/^spacing\s+(\S+)\s*$/);
      if (kindSpacingMatch) {
        if (!/^[a-z][a-z0-9-]*$/.test(kindSpacingMatch[1])) throw new Error(`${fileName}:${lineNum}: invalid kind "${kindSpacingMatch[1]}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (kindSpacingRaw.some((r) => r.kind === kindSpacingMatch[1])) throw new Error(`${fileName}:${lineNum}: duplicate "spacing ${kindSpacingMatch[1]}"`);
        kindSpacingRaw.push({ kind: kindSpacingMatch[1], line: lineNum, tokens: [] });
        activeBlock = "kind-spacing";
        continue;
      }
      const fontBlockMatch = raw.match(/^font(?:\s+(\S+))?$/);
      if (fontBlockMatch) {
        currentFontName = fontBlockMatch[1] ?? "_default";
        fontsRaw.push({ name: currentFontName, props: {} });
        activeBlock = "font";
        continue;
      }
      const assetMatch = raw.match(/^(logo|photo|video|illustration)\s+(\S+)/);
      if (assetMatch) {
        const [, type, id] = assetMatch;
        assetLines.set(`${type} ${id}`, lineNum);
        currentAssetId = id;
        activeBlock = type;
        const arr = type === "logo" ? logosRaw : type === "photo" ? photosRaw : type === "video" ? videosRaw : illustrationsRaw;
        arr.push({ id, props: {} });
        continue;
      }
      const colonIdx = raw.indexOf(":");
      if (colonIdx === -1) continue;
      const key = raw.slice(0, colonIdx).trim();
      const value = raw.slice(colonIdx + 1).trim();
      switch (key) {
        case "id":
          result.id = value;
          break;
        case "name":
          result.name = value;
          break;
        case "language":
          result.language = value;
          break;
        case "locale":
          result.locale = value;
          break;
        case "unbroken": {
          const words = value.split(",").map((w) => w.trim()).filter(Boolean);
          if (!words.length) throw new Error(`${fileName}:${lineNum}: unbroken: names no word (e.g. "unbroken: Moonwalker, Zima")`);
          result.unbroken = words;
          break;
        }
        case "spacing":
          activeBlock = "spacing";
          break;
        case "label":
          activeBlock = "label";
          break;
        case "cta":
          activeBlock = "cta";
          break;
        case "combine":
          combineRaw.push({ value, line: lineNum });
          break;
        case "color-mode":
          if (!VALID_COLOR_MODES.has(value)) {
            throw new Error(`${fileName}:${lineNum}: color-mode must be "static", "dynamic", "guided", or "brand", got "${value}"`);
          }
          result.colorMode = value;
          break;
        case "color-strategy":
          if (!VALID_STRATEGIES.has(value)) {
            throw new Error(`${fileName}:${lineNum}: color-strategy must be one of monochrome/duotone/tricolor/spectrum, got "${value}"`);
          }
          result.colorStrategy = value;
          break;
        case "color-adherence":
          if (!VALID_ADHERENCES.has(value)) {
            throw new Error(`${fileName}:${lineNum}: color-adherence must be "strict", "on-brand", or "flexible", got "${value}"`);
          }
          result.colorAdherence = value;
          activeBlock = "color-adherence";
          break;
        default:
          break;
      }
    }
  });
  const colorsFrom = problemCount();
  if (failedUnder(lines, /^(brand-colors|tones|color-families|levels)\b/)) muteUnknownColors();
  if (colorGroups.length > 0) {
    const resolvedNames = /* @__PURE__ */ new Set();
    for (let gi = 0; gi < colorGroups.length; gi++) {
      const group = colorGroups[gi];
      for (const entry of group.entries) attempt(() => {
        if (!entry.referencedFrom) {
          if (resolvedNames.has(entry.name)) {
            throw new Error(`${fileName}: duplicate color name "${entry.name}" in brand-colors`);
          }
          resolvedNames.add(entry.name);
          return;
        }
        const [refGroupKey, refRole] = entry.referencedFrom.split(".");
        const refGroupIdx = colorGroups.findIndex((g) => g.key === refGroupKey);
        if (refGroupIdx === -1) {
          throw new Error(`${fileName}: reference "$${entry.referencedFrom}" targets unknown group "${refGroupKey}"`);
        }
        if (refGroupIdx >= gi) {
          throw new Error(`${fileName}: reference "$${entry.referencedFrom}" must point to a group declared earlier (forward/self references forbidden)`);
        }
        const refGroup = colorGroups[refGroupIdx];
        let target;
        if (refRole === "default") {
          target = refGroup.entries.find((e) => e.isDefault) ?? refGroup.entries[0];
        } else {
          target = refGroup.entries.find((e) => e.role === refRole);
        }
        if (!target) {
          throw new Error(`${fileName}: reference "$${entry.referencedFrom}" \u2014 no entry with role "${refRole}" in group "${refGroupKey}"`);
        }
        entry.hex = target.hex;
        entry.name = target.name;
      });
      if (group.key !== "neutral" && group.entries.length > 0) {
        const explicit = group.entries.find((e) => e.isDefault);
        if (!explicit) {
          group.entries[0].isDefault = true;
        }
      }
      if (group.key === "neutral") {
        for (const entry of group.entries) {
          if (entry.role && !NEUTRAL_ROLES.has(entry.role)) {
            report(
              `${fileName}: neutral entry "${entry.name}" role "${entry.role}" is not in the fixed vocabulary (light | subtle | mid | muted | dark)`
            );
          }
        }
      }
    }
    result.colorGroups = colorGroups;
    for (const group of colorGroups) {
      for (const entry of group.entries) {
        const key = entry.name.toLowerCase().replace(/\s+/g, "-");
        if (!brandColors[key]) {
          brandColors[key] = entry.hex;
          if (entry.print) brandColorPrint[key] = entry.print;
        }
      }
    }
  }
  const colorWarnings = [];
  const rules = { ...DEFAULT_COLOR_RULES, avoid: [], tones: [...DEFAULT_COLOR_RULES.tones] };
  if (colorRulesDeclared) {
    const num = (key) => {
      const n = parseFloat(colorRulesRaw[key]);
      if (isNaN(n) || n < 1 || n > 21) {
        throw new Error(`${fileName}: color-rules "${key}" must be a contrast ratio between 1 and 21, got "${colorRulesRaw[key]}"`);
      }
      return n;
    };
    if (colorRulesRaw.text !== void 0) attempt(() => {
      rules.text = num("text");
    });
    if (colorRulesRaw.figure !== void 0) attempt(() => {
      rules.figure = num("figure");
    });
    if (colorRulesRaw.avoid !== void 0) {
      for (const combo of colorRulesRaw.avoid.split(",").map((c) => c.trim()).filter(Boolean)) {
        const parts = combo.split("+").map((c) => c.trim());
        if (parts.length !== 2 || !parts.every((t) => TONE_CLASSES.has(t))) {
          report(`${fileName}: color-rules avoid "${combo}" must be two of light / mid / dark joined by "+"`);
        }
        rules.avoid.push([parts[0], parts[1]]);
      }
    }
    if (colorRulesRaw.tones !== void 0) {
      const t = colorRulesRaw.tones.split(",").map((v) => parseFloat(v.trim()));
      if (t.length !== 2 || t.some(isNaN) || t[0] >= t[1]) {
        report(`${fileName}: color-rules tones must be two ascending contrast values, e.g. "1.8, 4.5"`);
      }
      rules.tones = [t[0], t[1]];
    }
    result.colorRules = rules;
  }
  let tones = void 0;
  if (tonesDeclared) attempt(() => {
    if (!tonesStepsRaw) throw new Error(`${fileName}: tones needs a "steps:" line`);
    const stepsLine = tonesStepsRaw.line;
    const steps = tonesStepsRaw.value.split(",").map((s) => s.trim()).map((s) => /^\d+$/.test(s) ? Number(s) : NaN);
    if (steps.length === 0 || steps.some(isNaN) || steps.some((s, i2) => i2 > 0 && s <= steps[i2 - 1])) {
      throw new Error(`${fileName}:${stepsLine}: tones steps must be ascending whole numbers, e.g. "10, 20, 30", got "${tonesStepsRaw.value}"`);
    }
    tones = { steps, colors: {} };
    for (const t of tonesRaw) attempt(() => {
      if (t.values.length !== steps.length) {
        throw new Error(`${fileName}:${t.line}: tones "$${t.name}" has ${t.values.length} values, steps declares ${steps.length}`);
      }
      const ladder = {};
      t.values.forEach((v, i2) => {
        const hex = normalizeHex(v);
        if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${t.line}: tones "$${t.name}" value "${v}" is not a 6-digit hex`);
        ladder[steps[i2]] = hex;
      });
      tones.colors[t.name] = ladder;
    });
  });
  let colorFamilies;
  if (familiesDeclared) {
    const order = familiesProps.order ?? "cycle";
    if (!FAMILY_ORDERS.has(order)) report(`${fileName}: color-families order must be "cycle" or "sequence", got "${order}"`);
    const borrow = familiesProps.borrow ?? "both";
    if (!FAMILY_BORROWS.has(borrow)) report(`${fileName}: color-families borrow must be previous / next / both / none, got "${borrow}"`);
    const distance = familiesProps.distance !== void 0 ? Number(familiesProps.distance) : 1;
    if (!Number.isInteger(distance) || distance < 1) report(`${fileName}: color-families distance must be a whole number \u2265 1, got "${familiesProps.distance}"`);
    if (familiesRaw.length === 0) report(`${fileName}: color-families declares no family`);
    const colorRefs = (key) => (familiesProps[key] ?? "").split(",").map((r) => r.trim()).filter(Boolean).map((ref) => {
      if (!ref.startsWith("$")) throw new Error(`${fileName}: color-families ${key} entries must be $refs to brand-colors, got "${ref}"`);
      const found = lookupColorRef(ref.slice(1), brandColors, tones?.colors);
      const hex = found ? normalizeHex(found) : null;
      if (!hex || !isHex6(hex)) throw new Error(`${fileName}: color-families ${key} "${ref}" is not a known 6-digit brand color`);
      return { name: ref.slice(1), hex };
    });
    let shared = [];
    let photoFallback = [];
    attempt(() => {
      shared = colorRefs("shared");
    });
    attempt(() => {
      photoFallback = colorRefs("photo-fallback");
    });
    const families = [];
    for (const raw of familiesRaw) attempt(() => {
      const counts = {};
      for (const c of raw.colors) counts[c.role] = (counts[c.role] ?? 0) + 1;
      if (counts.core !== 1) throw new Error(`${fileName}:${raw.line}: family "${raw.name}" needs exactly one core color`);
      if ((counts.contrast ?? 0) > 1) throw new Error(`${fileName}:${raw.line}: family "${raw.name}" declares more than one contrast color`);
      const seen = {};
      const refs = /* @__PURE__ */ new Set();
      const colors = raw.colors.map((c) => {
        if (c.value.startsWith("$")) {
          const ref = c.value.slice(1);
          const found = lookupColorRef(ref, brandColors, tones?.colors);
          const hex2 = found ? normalizeHex(found) : null;
          if (!hex2 || !isHex6(hex2)) throw new Error(`${fileName}:${c.line}: family "${raw.name}" ${c.role} "${c.value}" is not a known 6-digit color`);
          seen[c.role] = (seen[c.role] ?? 0) + 1;
          const color = { role: c.role, hex: hex2, name: ref, key: ref };
          refs.add(color);
          return color;
        }
        const m = c.value.match(/^(#[0-9a-fA-F]{3,6})(?:\s+(.+))?$/);
        const hex = m ? normalizeHex(m[1]) : null;
        if (!m || !hex || !isHex6(hex)) {
          throw new Error(`${fileName}:${c.line}: family "${raw.name}" ${c.role} must be "#HEX", "#HEX  Name" or "$ref", got "${c.value}"`);
        }
        seen[c.role] = (seen[c.role] ?? 0) + 1;
        const generated = `${raw.name.toLowerCase()}-${c.role}${counts[c.role] > 1 ? `-${seen[c.role]}` : ""}`;
        const name = m[2]?.trim() || generated;
        return { role: c.role, hex, name, key: colorKey(name) };
      });
      for (const c of colors) {
        if (refs.has(c)) continue;
        if (brandColors[c.key]) {
          throw new Error(`${fileName}: family "${raw.name}" color name "${c.name}" collides with an existing brand color`);
        }
        brandColors[c.key] = c.hex;
      }
      families.push({ name: raw.name, ...raw.season ? { season: raw.season } : {}, colors, pairs: [] });
    }, raw.line);
    const seasonal = familiesRaw.filter((f) => f.season !== void 0);
    for (const f of seasonal) {
      const twin = seasonal.find((o) => o !== f && o.season === f.season);
      if (twin) report(`${fileName}:${f.line}: families "${twin.name}" and "${f.name}" both name season "${f.season}"`);
    }
    colorFamilies = { order, borrow, distance, shared, ...photoFallback.length > 0 ? { photoFallback } : {}, families };
    if (borrow !== "none" && reachCoversAll(cycleMembers(families).length, { order, borrow, distance })) {
      colorWarnings.push(`color-families: borrow "${borrow}" with distance ${distance} reaches every family \u2014 the borrow rule has no effect`);
    }
    result.colorFamilies = colorFamilies;
  }
  if (tones) {
    for (const t of tonesRaw) attempt(() => {
      if (!tones.colors[t.name]) return;
      const own = brandColors[t.name] ? normalizeHex(brandColors[t.name]) : null;
      if (!own) throw new Error(`${fileName}:${t.line}: tones "$${t.name}" is not a brand color or family color`);
      if (!Object.values(tones.colors[t.name]).includes(own)) {
        throw new Error(`${fileName}:${t.line}: tones "$${t.name}" must contain its own hex ${own} on one of its steps`);
      }
    });
    result.tones = tones;
  }
  if (problemCount() > colorsFrom) muteUnknownColors();
  if (levelsDeclared) attempt(() => {
    if (!colorFamilies) throw new Error(`${fileName}: levels needs a color-families block`);
    if (levelsRaw.length === 0) throw new Error(`${fileName}: levels declares no level`);
    const names = levelsRaw.map((l) => l.name);
    const levelByKey = new Map(levelsRaw.map((l) => [l.name.toLowerCase(), l]));
    for (const l of levelsRaw) {
      if (/^(p|a1|a2)$/i.test(l.name)) throw new Error(`${fileName}:${l.line}: level name "${l.name}" is reserved (family shorthand)`);
    }
    const cells = {};
    colorFamilies.families.forEach((family) => attempt(() => {
      const raw = familiesRaw.find((f) => f.name === family.name);
      for (const o of raw.levels) {
        if (!levelByKey.has(o.name.toLowerCase())) throw new Error(`${fileName}:${o.line}: family "${family.name}" overrides unknown level "${o.name}"`);
      }
      let signal = {};
      if (raw.signal) {
        const parts = raw.signal.value.split("/").map((p) => p.trim());
        if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error(`${fileName}:${raw.signal.line}: family "${family.name}" signal must be "signal / on-signal", got "${raw.signal.value}"`);
        signal = { "signal": { slot: "signal", value: parts[0], line: raw.signal.line }, "on-signal": { slot: "on-signal", value: parts[1], line: raw.signal.line } };
      }
      const authored = (level, slot) => raw.levels.find((o) => o.name.toLowerCase() === level.name.toLowerCase())?.slots.find((s) => s.slot === slot) ?? signal[slot] ?? level.slots.find((s) => s.slot === slot);
      const role = (shorthand) => {
        const core = family.colors.find((c) => c.role === "core");
        const accents = family.colors.filter((c) => c.role === "accent");
        return shorthand === "p" ? core : shorthand === "a1" ? accents[0] ?? core : accents[1] ?? core;
      };
      const memo = /* @__PURE__ */ new Map();
      const resolve = (level, slot, stack) => {
        const id = `${level.name.toLowerCase()}.${slot}`;
        const cached = memo.get(id);
        if (cached) return cached;
        if (stack.includes(id)) throw new Error(`${fileName}: family "${family.name}": circular cell reference ${[...stack, id].join(" \u2192 ")}`);
        const a = authored(level, slot);
        const where = `family "${family.name}" level ${level.name} ${slot}`;
        if (!a) throw new Error(`${fileName}: ${where} is not set (level default or family override)`);
        if (a.value === "required") throw new Error(`${fileName}:${a.line}: ${where} is required: set it in family "${family.name}" (level ${level.name})`);
        const at = `${fileName}:${a.line}: ${where}`;
        let hex = null;
        const short = a.value.match(/^(p|a1|a2)(?:\.(\d+))?$/);
        const cellRef = a.value.match(/^([^$#.\s]+)\.(\S+)$/);
        if (short) {
          const color = role(short[1]);
          if (short[2] === void 0) hex = color.hex;
          else {
            hex = tones?.colors[color.key]?.[Number(short[2])] ?? null;
            if (!hex) throw new Error(`${at}: "${a.value}" \u2014 ${color.name} has no tone ${short[2]}`);
          }
        } else if (a.value.startsWith("$")) {
          const found = lookupColorRef(a.value.slice(1), brandColors, tones?.colors);
          hex = found ? normalizeHex(found) : null;
          if (!hex) throw new Error(`${at}: unknown color "${a.value}"`);
        } else if (a.value.startsWith("#")) {
          hex = normalizeHex(a.value);
        } else if (cellRef) {
          const target = levelByKey.get(cellRef[1].toLowerCase());
          if (!target || !LEVEL_SLOTS.includes(cellRef[2])) throw new Error(`${at}: "${a.value}" is not a cell (level.slot)`);
          hex = resolve(target, cellRef[2], [...stack, id]);
        }
        if (!hex || !isHex6(hex)) throw new Error(`${at}: value "${a.value}" must be p / a1 / a2 [.step], $ref [.step], #HEX or level.slot`);
        memo.set(id, hex);
        return hex;
      };
      cells[family.name] = {};
      for (const level of levelsRaw) attempt(() => {
        const cell = {};
        for (const slot of LEVEL_SLOTS) cell[slot] = resolve(level, slot, []);
        cells[family.name][level.name] = cell;
        if (colorRulesDeclared) colorWarnings.push(...levelRuleViolations(family.name, level.name, cell, rules));
      });
    }, familiesRaw.find((f) => f.name === family.name).line));
    result.levels = { names, cells };
  });
  else if (familiesRaw.some((f) => f.signal || f.levels.length > 0)) {
    report(`${fileName}: family signal: / level overrides need a levels block`);
  }
  if (Object.keys(brandColors).length > 0) {
    result.brandColors = brandColors;
    if (Object.keys(brandColorPrint).length > 0) result.brandColorPrint = brandColorPrint;
  }
  if (Object.keys(stateColorsRaw).length > 0) {
    const state = {};
    for (const [key, value] of Object.entries(stateColorsRaw)) {
      if (!STATE_KEYS.has(key)) continue;
      const hex = normalizeHex(value);
      if (!hex) {
        report(`${fileName}: state-colors "${key}" value "${value}" is not a valid hex`);
        continue;
      }
      state[key] = hex;
    }
    if (Object.keys(state).length > 0) result.stateColors = state;
  }
  if (Object.keys(colorBoundsRaw).length > 0) {
    const bounds = {};
    if (colorBoundsRaw.light !== void 0) bounds.light = parseFloat(colorBoundsRaw.light);
    if (colorBoundsRaw.dark !== void 0) bounds.dark = parseFloat(colorBoundsRaw.dark);
    if (colorBoundsRaw["saturation-floor"] !== void 0) {
      bounds.saturationFloor = parseFloat(colorBoundsRaw["saturation-floor"]);
    }
    result.colorBounds = bounds;
  }
  if (Object.keys(adherenceOverridesRaw).length > 0) {
    const overrides = {};
    if (adherenceOverridesRaw["hue-tolerance"] !== void 0) {
      overrides.hueTolerance = parseFloat(adherenceOverridesRaw["hue-tolerance"]);
    }
    if (adherenceOverridesRaw["sat-tolerance"] !== void 0) {
      overrides.satTolerance = parseFloat(adherenceOverridesRaw["sat-tolerance"]);
    }
    if (Object.keys(overrides).length > 0) result.colorAdherenceOverrides = overrides;
  }
  if (result.colorMode === "guided" && !(colorFamilies && colorFamilies.families.length >= 2)) attempt(() => {
    if (colorGroups.length === 0) {
      throw new Error(
        `${fileName}: color-mode: guided requires grouped brand-colors syntax or a color-families block with at least two families \u2014 flat syntax alone is not sufficient.`
      );
    }
    const primary = colorGroups.find((g) => g.key === "primary");
    const neutral2 = colorGroups.find((g) => g.key === "neutral");
    if (!primary) {
      throw new Error(`${fileName}: color-mode: guided requires a "primary" group`);
    }
    if (!neutral2) {
      throw new Error(`${fileName}: color-mode: guided requires a "neutral" group`);
    }
    const neutralRoles = new Set(neutral2.entries.map((e) => e.role).filter(Boolean));
    if (!neutralRoles.has("light")) {
      throw new Error(`${fileName}: color-mode: guided requires neutral group to declare at least role "light"`);
    }
    if (!neutralRoles.has("dark")) {
      throw new Error(`${fileName}: color-mode: guided requires neutral group to declare at least role "dark"`);
    }
    if (primary.entries.length === 0) {
      throw new Error(`${fileName}: color-mode: guided requires primary group to have at least one color`);
    }
  });
  const themePairs = {};
  const neutral = colorGroups.find((g) => g.key === "neutral");
  const neutralText = ["dark", "light"].map((role) => neutral?.entries.find((e) => e.role === role)?.hex).filter((h) => !!h);
  for (const [name, theme] of Object.entries(themes)) attempt(() => {
    if (theme["gradient"] !== void 0) {
      const id = theme["gradient"].split("/").pop()?.replace(/\.[a-z]+$/i, "").toLowerCase() || name.toLowerCase();
      throw new Error(`${fileName}: theme "${name}": gradient: is replaced by a background block (v0.61). Write:

background ${id}
  kind:   gradient
  src:    ${theme["gradient"]}
  themes: ${name}
`);
    }
    const pairRaw = {};
    for (const key of PAIR_KEYS) {
      if (theme[key] !== void 0) {
        pairRaw[key] = theme[key];
        delete theme[key];
      }
    }
    for (const [slot, value] of Object.entries(theme)) {
      attempt(() => {
        theme[slot] = resolveThemeSlotValue(value, brandColors, fileName, slot, tones?.colors);
      }, slotLines.get(`${name} ${slot}`));
    }
    if (Object.keys(pairRaw).length === 0) return;
    if (!pairRaw.ground || !pairRaw.figure) {
      throw new Error(`${fileName}: theme "${name}" needs both "ground:" and "figure:" (pair theme), or neither`);
    }
    const solid = (key, value) => {
      const hex = resolveThemeSlotValue(value, brandColors, fileName, key, tones?.colors);
      if (!isHex6(hex)) throw new Error(`${fileName}: theme "${name}" ${key} must be a solid 6-digit color, got "${value}"`);
      return hex;
    };
    const ground = solid("ground", pairRaw.ground);
    const figure = solid("figure", pairRaw.figure);
    let text;
    if (pairRaw.text) {
      text = solid("text", pairRaw.text);
    } else {
      const resolved = resolveTextColor(ground, neutralText, rules);
      text = resolved.text;
      if (!resolved.passes) {
        colorWarnings.push(`theme "${name}": no text color reaches ${rules.text}:1 on ${ground} \u2014 using ${text} (${resolved.ratio.toFixed(1)}:1)`);
      }
    }
    themes[name] = { ...derivePairSlots(ground, figure, text), ...theme };
    themePairs[name] = { ground, figure, text };
  }, themeLines.get(name));
  if (colorFamilies) {
    const config = { order: colorFamilies.order, borrow: colorFamilies.borrow, distance: colorFamilies.distance };
    const toneAnchors = toneAnchorsFrom(tones?.colors, (name) => {
      const raw = brandColors[name];
      return raw ? normalizeHex(raw) ?? void 0 : void 0;
    });
    colorFamilies.families.forEach((family, index) => {
      const raw = familiesRaw.find((f) => f.name === family.name);
      raw.pairs.forEach((p, n) => attempt(() => {
        const resolve = (value) => {
          const found = value.startsWith("$") ? lookupColorRef(value.slice(1), brandColors, tones?.colors) : value;
          const hex = found ? normalizeHex(found) : null;
          if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${p.line}: pair color "${value}" is not a known 6-digit color`);
          return hex;
        };
        const check = checkFamilyPair(resolve(p.ground), resolve(p.figure), index, colorFamilies, config, rules, neutralText, toneAnchors);
        const themeName = `${family.name}-${n + 1}`;
        if (check.valid) {
          if (themes[themeName]) throw new Error(`${fileName}: family pair theme "${themeName}" collides with an authored theme`);
          themes[themeName] = derivePairSlots(check.ground, check.figure, check.text);
          themePairs[themeName] = { ground: check.ground, figure: check.figure, text: check.text, family: family.name };
          family.pairs.push({ ...check, theme: themeName });
          if (!check.textPasses) {
            colorWarnings.push(`${themeName}: no text color reaches ${rules.text}:1 on ${check.ground} \u2014 using ${check.text} (${check.textRatio.toFixed(1)}:1)`);
          }
        } else {
          family.pairs.push(check);
          colorWarnings.push(`${themeName} (${check.ground} / ${check.figure}) rejected: ${check.reasons.join("; ")}`);
        }
      }, p.line));
      if (raw.strong) attempt(() => {
        const { value, line } = raw.strong;
        const parts = value.split("/").map((p) => p.trim());
        if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error(`${fileName}:${line}: family "${family.name}" strong must be "ground / figure", got "${value}"`);
        const [ground, figure] = parts.map((part) => {
          const found = part.startsWith("$") ? lookupColorRef(part.slice(1), brandColors, tones?.colors) : part;
          const hex = found ? normalizeHex(found) : null;
          if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${line}: strong color "${part}" is not a known 6-digit color`);
          return hex;
        });
        const pair = family.pairs.find((p) => p.theme && p.ground === ground && p.figure === figure);
        if (pair) {
          family.strong = pair.theme;
          const ratio = contrastRatio(ground, figure);
          themes[pair.theme] = derivePairSlots(ground, figure, figure);
          themePairs[pair.theme] = { ...themePairs[pair.theme], text: figure };
          const stale = colorWarnings.findIndex((w) => w.startsWith(`${pair.theme}: no text color`));
          if (stale >= 0) colorWarnings.splice(stale, 1);
          pair.text = figure;
          pair.textRatio = ratio;
          pair.textPasses = ratio >= rules.text;
          if (!pair.textPasses) colorWarnings.push(`${pair.theme}: strong pair text ${figure} on ${ground} is ${ratio.toFixed(2)}:1, below ${rules.text}:1`);
        } else colorWarnings.push(`${family.name}: strong: ${value} is not one of the family's valid pairs \u2014 ignored`);
      }, raw.strong.line);
    });
  }
  for (const theme of Object.values(themes)) {
    if (theme["headline"] === void 0 && theme["text-primary"] !== void 0) theme["headline"] = theme["text-primary"];
    if (theme["counter-bg"] === void 0 && theme["label-bg"] !== void 0) theme["counter-bg"] = theme["label-bg"];
    if (theme["counter-fg"] === void 0 && theme["label-fg"] !== void 0) theme["counter-fg"] = theme["label-fg"];
  }
  const backgrounds = backgroundsRaw.flatMap((entry) => each(entry.line, () => {
    const { id, line, props, points, mesh } = entry;
    const kind = props["kind"]?.value;
    if (kind !== "gradient" && kind !== "pattern") throw new Error(`${fileName}:${line}: background "${id}" needs "kind: gradient" or "kind: pattern"${kind ? `, got "${kind}"` : ""}`);
    const known = new Set(kind === "gradient" ? points || mesh ? ["label", "kind", "themes", "size", "motion"] : ["label", "kind", "themes", "src", "motion"] : ["label", "kind", "themes", "generator", "tone"]);
    if (points && kind !== "gradient") throw new Error(`${fileName}:${points[0]?.line ?? line}: background "${id}" (${kind}) has no points`);
    if (mesh && kind !== "gradient") throw new Error(`${fileName}:${mesh[0]?.line ?? line}: background "${id}" (${kind}) has no mesh`);
    if (points && mesh) throw new Error(`${fileName}:${mesh[0]?.line ?? line}: background "${id}" has points and a mesh, one of them`);
    for (const [key, { line: l }] of Object.entries(props)) {
      if (!known.has(key)) throw new Error(`${fileName}:${l}: background "${id}" (${kind}) has no "${key}:" (keys: ${[...known].join(", ")})`);
    }
    const def = { id, label: props["label"]?.value || id, kind };
    if (props["themes"]) {
      const names = props["themes"].value.split(",").map((t) => t.trim()).filter(Boolean);
      if (names.length === 0) throw new Error(`${fileName}:${props["themes"].line}: background "${id}" themes: names no theme`);
      for (const t of names) {
        if (!themes[t]) throw new Error(`${fileName}:${props["themes"].line}: background "${id}" names unknown theme "${t}"`);
      }
      def.themes = names;
    } else if (kind === "gradient") {
      throw new Error(`${fileName}:${line}: background "${id}" is a gradient and needs "themes:", the themes whose colours it carries`);
    }
    if (kind === "gradient" && mesh) {
      def.mesh = mesh.map(({ value, line: l }) => {
        const row = value.split(/\s+/);
        if (row.some((c) => !/^#[0-9a-fA-F]{6}$/.test(c))) throw new Error(`${fileName}:${l}: background "${id}" mesh row must be colours "#RRGGBB #RRGGBB \u2026", got "${value}"`);
        return row.map((c) => c.toUpperCase());
      });
      if (def.mesh.length < 2 || def.mesh[0].length < 2) throw new Error(`${fileName}:${mesh[0]?.line ?? line}: background "${id}" mesh needs at least two rows of at least two colours`);
      const bad = mesh.find((_, i2) => def.mesh[i2].length !== def.mesh[0].length);
      if (bad) throw new Error(`${fileName}:${bad.line}: background "${id}" mesh rows must have the same number of colours (${def.mesh[0].length})`);
    }
    if (kind === "gradient" && points) {
      if (points.length < 2) throw new Error(`${fileName}:${line}: background "${id}" points: a gradient needs at least two`);
      def.points = points.map(({ value, line: l }) => {
        const m = value.match(/^(#[0-9a-fA-F]{6})\s+at\s+(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%\s+size\s+(\d+(?:\.\d+)?)%$/);
        if (!m) throw new Error(`${fileName}:${l}: background "${id}" point must be "#RRGGBB at X% Y% size S%", got "${value}"`);
        const size = Number(m[4]);
        if (size <= 0) throw new Error(`${fileName}:${l}: background "${id}" point size must be more than 0%`);
        return { color: m[1].toUpperCase(), x: Number(m[2]), y: Number(m[3]), size };
      });
    }
    if (kind === "gradient" && (points || mesh)) {
      const size = props["size"];
      if (!size) throw new Error(`${fileName}:${line}: background "${id}" needs "size:", the side of its square sheet in px`);
      if (!/^\d+$/.test(size.value) || Number(size.value) <= 0) throw new Error(`${fileName}:${size.line}: background "${id}" size must be whole px, got "${size.value}"`);
      def.size = Number(size.value);
    }
    const motion = kind === "gradient" ? props["motion"] : void 0;
    if (motion) {
      const m = motion.value.match(/^drift\s+(\d+(?:\.\d+)?)s$/);
      if (!m || Number(m[1]) <= 0) throw new Error(`${fileName}:${motion.line}: background "${id}" motion must be "drift Ns" (seconds for one round), got "${motion.value}"`);
      def.motion = { kind: "drift", period: Number(m[1]) };
    }
    if (kind === "gradient" && !points && !mesh) {
      const src = props["src"];
      if (!src) throw new Error(`${fileName}:${line}: background "${id}" needs "src:", the gradient as an image in the brand folder, "points" or "mesh"`);
      if (!/^[^/.][^:]*\.(png|jpe?g|webp)$/i.test(src.value) || src.value.split("/").includes("..")) {
        throw new Error(`${fileName}:${src.line}: background "${id}" src must be a .png, .jpg or .webp path inside the brand folder, got "${src.value}"`);
      }
      def.src = src.value;
    } else if (kind === "pattern") {
      const gen = props["generator"]?.value;
      if (!gen) throw new Error(`${fileName}:${line}: background "${id}" is a pattern and needs "generator:" (e.g. ripples)`);
      if (!/^[a-z][a-z0-9-]*$/.test(gen)) throw new Error(`${fileName}:${props["generator"].line}: background "${id}" generator must be a lowercase id, got "${gen}"`);
      def.generator = gen;
      const tone = props["tone"]?.value;
      if (tone !== "shade" && tone !== "tint") throw new Error(`${fileName}:${props["tone"]?.line ?? line}: background "${id}" needs "tone: shade" or "tone: tint"${tone ? `, got "${tone}"` : ""}`);
      def.tone = tone;
    }
    return def;
  }));
  const finishes = finishesRaw.flatMap((entry) => each(entry.line, () => {
    const { id, line, props } = entry;
    const kind = props["kind"]?.value;
    if (kind !== "grain" && kind !== "image") throw new Error(`${fileName}:${line}: finish "${id}" needs "kind: grain" or "kind: image"${kind ? `, got "${kind}"` : ""}`);
    const common = ["label", "kind", "themes", "blend", "opacity"];
    const known = new Set(kind === "grain" ? [...common, "amount", "size"] : [...common, "src", "fit", "scale"]);
    for (const [key, { line: l }] of Object.entries(props)) {
      if (!known.has(key)) throw new Error(`${fileName}:${l}: finish "${id}" (${kind}) has no "${key}:" (keys: ${[...known].join(", ")})`);
    }
    const percent = (key, min) => {
      const p = props[key];
      const m = p.value.match(/^(\d+(?:\.\d+)?)%$/);
      const n = m ? parseFloat(m[1]) : NaN;
      if (!(n >= min && n <= 100)) throw new Error(`${fileName}:${p.line}: finish "${id}" ${key}: must be a percentage from ${min}% to 100%, got "${p.value}"`);
      return n;
    };
    const cqmin = (key) => {
      const p = props[key];
      const n = /^\d+(?:\.\d+)?$/.test(p.value) ? parseFloat(p.value) : NaN;
      if (!(n > 0)) throw new Error(`${fileName}:${p.line}: finish "${id}" ${key}: must be a number above 0, in cqmin (% of the canvas's shorter side; scale: also takes output pixels, e.g. 475px), got "${p.value}"`);
      return n;
    };
    const blend = props["blend"]?.value ?? "overlay";
    if (!FINISH_BLENDS.includes(blend)) throw new Error(`${fileName}:${props["blend"].line}: finish "${id}" blend: must be one of ${FINISH_BLENDS.join(", ")}, got "${blend}"`);
    const def = { id, label: props["label"]?.value || id, kind, blend, opacity: props["opacity"] ? percent("opacity", 1) : 100 };
    if (props["themes"]) {
      const names = props["themes"].value.split(",").map((t) => t.trim()).filter(Boolean);
      if (names.length === 0) throw new Error(`${fileName}:${props["themes"].line}: finish "${id}" themes: names no theme`);
      for (const t of names) {
        if (!themes[t]) throw new Error(`${fileName}:${props["themes"].line}: finish "${id}" names unknown theme "${t}"`);
      }
      def.themes = names;
    }
    if (kind === "grain") {
      if (!props["amount"]) throw new Error(`${fileName}:${line}: finish "${id}" is grain and needs "amount:", the share of the surface that carries a grain (e.g. 12%)`);
      if (!props["size"]) throw new Error(`${fileName}:${line}: finish "${id}" is grain and needs "size:", one grain in cqmin (e.g. 0.15)`);
      def.amount = percent("amount", 1);
      def.size = cqmin("size");
    } else {
      const src = props["src"];
      if (!src) throw new Error(`${fileName}:${line}: finish "${id}" is an image and needs "src:", the texture in the brand folder`);
      if (!/^[^/.][^:]*\.(png|jpe?g|webp)$/i.test(src.value) || src.value.split("/").includes("..")) {
        throw new Error(`${fileName}:${src.line}: finish "${id}" src must be a .png, .jpg or .webp path inside the brand folder, got "${src.value}"`);
      }
      def.src = src.value;
      const fit = props["fit"]?.value;
      if (fit !== "tile" && fit !== "cover") throw new Error(`${fileName}:${props["fit"]?.line ?? line}: finish "${id}" needs "fit: tile" or "fit: cover"${fit ? `, got "${fit}"` : ""}`);
      def.fit = fit;
      if (fit === "tile") {
        if (!props["scale"]) throw new Error(`${fileName}:${line}: finish "${id}" is tiled and needs "scale:", the width of one tile in cqmin`);
        const px = props["scale"].value.match(/^(\d+(?:\.\d+)?)px$/);
        if (px) {
          if (!(parseFloat(px[1]) > 0)) throw new Error(`${fileName}:${props["scale"].line}: finish "${id}" scale: must be above 0 px, got "${props["scale"].value}"`);
          def.scalePx = parseFloat(px[1]);
        } else def.scale = cqmin("scale");
      } else if (props["scale"]) {
        throw new Error(`${fileName}:${props["scale"].line}: finish "${id}" has scale:, but only a tiled image takes one (fit: cover fills the page)`);
      }
    }
    return def;
  }));
  for (let i2 = 0; i2 < finishes.length; i2++) {
    for (let j = 0; j < i2; j++) {
      const a = finishes[j], b = finishes[i2];
      const shared = !a.themes || !b.themes ? a.themes ?? b.themes ?? Object.keys(themes) : a.themes.filter((t) => b.themes.includes(t));
      if (!a.themes && !b.themes) report(`${fileName}:${finishesRaw.find((f) => f.id === b.id).line}: finishes "${a.id}" and "${b.id}" both lie on every page; a page has one finish, so give them themes:`);
      if (shared.length > 0) report(`${fileName}:${finishesRaw.find((f) => f.id === b.id).line}: finishes "${a.id}" and "${b.id}" both lie on theme "${shared[0]}"; a page has one finish`);
    }
  }
  if (colorRulesDeclared) {
    for (const [name, theme] of Object.entries(themes)) {
      const bg = theme["background"];
      if (!bg || !isHex6(bg)) continue;
      const txt = theme["text-primary"];
      if (txt && isHex6(txt) && contrastRatio(bg, txt) < rules.text && !themePairs[name]) {
        colorWarnings.push(`theme "${name}": text-primary ${txt} on ${bg} is ${contrastRatio(bg, txt).toFixed(1)}:1, below ${rules.text}:1`);
      }
      const fig = theme["logo"];
      if (fig && isHex6(fig) && contrastRatio(bg, fig) < rules.figure && !themePairs[name]?.family) {
        colorWarnings.push(`theme "${name}": logo ${fig} on ${bg} is ${contrastRatio(bg, fig).toFixed(1)}:1, below ${rules.figure}:1`);
      }
    }
  }
  const combined = /* @__PURE__ */ new Set();
  const combine = combineRaw.flatMap(({ value, line }) => each(line, () => {
    const names = value.split(",").map((t) => t.trim()).filter(Boolean);
    if (names.length < 2) throw new Error(`${fileName}:${line}: combine: needs two or more themes, got "${value}"`);
    for (const t of names) {
      if (!themes[t]) throw new Error(`${fileName}:${line}: combine: names unknown theme "${t}"`);
      if (!themes[t]["background"]) throw new Error(`${fileName}:${line}: combine: theme "${t}" has no background`);
      if (combined.has(t)) throw new Error(`${fileName}:${line}: combine: names theme "${t}" twice; a theme stands in one line`);
      combined.add(t);
    }
    return names;
  }));
  if (combine.length > 0) result.combine = combine;
  if (result.colorMode === "brand" && Object.keys(themes).length === 0 && !result.levels) {
    report(`${fileName}: color-mode: brand requires at least one theme (a theme block or a valid color-families pair)`);
  }
  if (Object.keys(themes).length > 0) {
    result.themes = themes;
    result.themeDescriptions = themeDescriptions;
  }
  if (Object.keys(themePairs).length > 0) result.themePairs = themePairs;
  if (backgrounds.length > 0) result.backgrounds = backgrounds;
  if (finishes.length > 0) result.finishes = finishes;
  if (colorWarnings.length > 0) result.colorWarnings = colorWarnings;
  if (Object.keys(spacingRaw).length > 0) {
    result.spacing = {
      unit: spacingRaw["unit"] ?? "cqmin",
      xs: parseFloat(spacingRaw["xs"] ?? "1.5"),
      s: parseFloat(spacingRaw["s"] ?? "2"),
      m: parseFloat(spacingRaw["m"] ?? "3"),
      l: parseFloat(spacingRaw["l"] ?? "5"),
      xl: parseFloat(spacingRaw["xl"] ?? "6.5"),
      ...spacingRaw["2xl"] !== void 0 ? { "2xl": parseFloat(spacingRaw["2xl"]) } : {},
      ...spacingRaw["3xl"] !== void 0 ? { "3xl": parseFloat(spacingRaw["3xl"]) } : {}
    };
  }
  if (Object.keys(dividersRaw).length > 0) {
    const dividers = {};
    for (const [name, raw] of Object.entries(dividersRaw)) {
      const alignRaw = raw["align"] ?? "left";
      const align = alignRaw === "center" ? "center" : alignRaw === "right" ? "right" : "left";
      dividers[name] = {
        thickness: parseFloat(raw["thickness"] ?? "0.2"),
        width: raw["width"] ?? "100%",
        spacing: raw["spacing"] ?? "xs",
        align
      };
    }
    result.dividers = dividers;
  }
  if (fontsRaw.length > 0) {
    const fonts = {};
    for (const { name, props } of fontsRaw) {
      const fontName = props["name"];
      if (!fontName) {
        console.warn(`${fileName}: font block "${name}" missing "name:" property \u2014 skipping`);
        continue;
      }
      const rawSource = props["source"];
      const source = rawSource === "system" ? "system" : rawSource === "google" ? "google" : "local";
      const fallback = props["fallback"] ?? "sans-serif";
      const def = { name: fontName, fallback, source };
      if (props["variable"]) def.variable = props["variable"];
      if (props["variable-italic"]) def.variableItalic = props["variable-italic"];
      const staticInstances = {};
      for (const [key, value] of Object.entries(props)) {
        const match = key.match(/^static-(\d{3})(i)?$/);
        if (match) staticInstances[match[1] + (match[2] ?? "")] = value;
      }
      if (Object.keys(staticInstances).length > 0) def.static = staticInstances;
      fonts[name] = def;
    }
    if (Object.keys(fonts).length > 0) result.fonts = fonts;
  }
  if (Object.keys(typographiesRaw).length > 0) {
    const typographies = {};
    for (const [name, raw] of Object.entries(typographiesRaw)) {
      const weight = parseInt(raw["weight"] ?? "400", 10);
      const size = parseFloat(raw["size"] ?? "3");
      const lineHeight = parseLineHeight(raw["lineHeight"] ?? "1.4");
      if (isNaN(weight) || isNaN(size) || isNaN(lineHeight)) {
        console.warn(`${fileName}: typography "${name}" has invalid numeric values \u2014 skipping`);
        continue;
      }
      const def = { weight, size, lineHeight };
      if (raw["font"] !== void 0) def.font = raw["font"].replace(/^\$/, "");
      if (raw["letterSpacing"] !== void 0) def.letterSpacing = parseFloat(raw["letterSpacing"]);
      if (raw["autofit-min"] !== void 0) def.autofitMin = parseFloat(raw["autofit-min"]);
      if (raw["autofit-max"] !== void 0) def.autofitMax = parseFloat(raw["autofit-max"]);
      if (raw["cap"] !== void 0) checkTypographyKey("cap", raw["cap"], `${fileName}: typography "${name}"`);
      Object.assign(def, typographyExtras(raw));
      if (raw["label"] !== void 0) {
        if (!raw["label"]) throw new Error(`${fileName}: typography "${name}": label: names the style, got nothing`);
        def.label = raw["label"];
      }
      if (raw["group"] !== void 0) {
        if (!raw["group"]) throw new Error(`${fileName}: typography "${name}": group: names a group of the scale, got nothing`);
        def.group = raw["group"];
      }
      typographies[name] = def;
    }
    result.typographies = typographies;
  }
  const kindProblem = (block2, kind, kindLine, err) => {
    const message = err instanceof Error ? err.message : String(err);
    const at = /^[^:\n]*:(\d+): /.exec(message);
    (result.kindProblems ??= []).push({ block: block2, kind, line: at ? Number(at[1]) : kindLine, message });
  };
  if (rolesRaw.length > 0) {
    const ID2 = /^[a-z][a-z0-9-]*$/;
    const num = (v, what, kind, name, line) => {
      const n = v === void 0 ? NaN : Number(v);
      if (!Number.isFinite(n)) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": ${what} is a number, got "${v ?? ""}"`);
      return n;
    };
    const roles = {};
    for (const { kind, roles: list, line: kindLine, problem } of rolesRaw) try {
      if (problem) throw new Error(problem);
      if (list.every((r) => r.name === "x" || r.name === "logo-height" || r.name === "letter-spacing")) throw new Error(`${fileName}:${kindLine}: roles ${kind} names no role`);
      roles[kind] = {};
      for (const { name, value, line } of list) {
        if (name === "x") {
          const m = value.match(/^short\/(\d+(?:\.\d+)?)$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: roles ${kind}: x is a share of the short side ("x: short/24"), got "${value}"`);
          (result.rolesX ??= {})[kind] = parseFloat(m[1]);
          continue;
        }
        if (name === "letter-spacing") {
          const m = value.match(/^(-?\d+(?:\.\d+)?)em$/);
          if (!m) throw new Error(`${fileName}:${line}: roles ${kind}: letter-spacing is a share of the type's size ("letter-spacing: 0.07em"), got "${value}"`);
          (result.rolesLetterSpacing ??= {})[kind] = parseFloat(m[1]);
          continue;
        }
        if (name === "logo-height") {
          const m = value.match(/^(\d+(?:\.\d+)?)x$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: roles ${kind}: logo-height is a count of x ("logo-height: 3x"), got "${value}"`);
          (result.rolesLogoHeight ??= {})[kind] = parseFloat(m[1]);
          continue;
        }
        if (!ID2.test(name)) throw new Error(`${fileName}:${line}: roles ${kind}: invalid role name "${name}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (roles[kind][name]) throw new Error(`${fileName}:${line}: roles ${kind}: duplicate role "${name}"`);
        const extraRaw = {};
        const rest = value.replace(/\[([^\]]*)\]/g, (_m, inner) => {
          for (const part of inner.split(";").map((x) => x.trim()).filter(Boolean)) {
            const ci = part.indexOf(":");
            const k = ci === -1 ? part : part.slice(0, ci).trim();
            const v = ci === -1 ? "true" : part.slice(ci + 1).trim();
            if (!TYPOGRAPHY_EXTRA_KEYS.includes(k)) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": "${k}" is no typography key a role takes (${TYPOGRAPHY_EXTRA_KEYS.join(", ")})`);
            if ((k === "italic" || k === "uppercase") && ci !== -1 && v !== "true") throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": ${k} is a flag`);
            checkTypographyKey(k, v, `${fileName}:${line}: roles ${kind}: "${name}"`);
            extraRaw[k] = v;
          }
          return " ";
        });
        const words = rest.split(/\s+/).filter(Boolean);
        const style = words.shift();
        if (!style) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}" names no style`);
        if (!result.typographies?.[style]) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": style "${style}" is no typography of the brand`);
        const role = { style };
        while (words.length) {
          const word = words.shift();
          if (word === "font") {
            const key = words.shift();
            if (!key || !(key in (result.fonts ?? {}))) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": font "${key ?? ""}" is not a font of the brand`);
            role.font = key.replace(/^\$/, "");
          } else if (word === "weight") {
            role.weight = num(words.shift(), "weight", kind, name, line);
          } else if (word === "spacing") {
            role.letterSpacing = num(words.shift(), "spacing", kind, name, line);
          } else if (word === "autofit") {
            const a = words.shift()?.match(/^(\d+(?:\.\d+)?)x$/);
            const b = words.shift()?.match(/^(\d+(?:\.\d+)?)x$/);
            if (!a || !b || parseFloat(a[1]) <= 0 || parseFloat(b[1]) < parseFloat(a[1])) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": autofit is two heights in x, the smaller first (e.g. "autofit 1.5x 3x")`);
            role.autofit = [parseFloat(a[1]), parseFloat(b[1])];
          } else {
            throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": unknown word "${word}" (expected font, weight, spacing or autofit)`);
          }
        }
        Object.assign(role, typographyExtras(extraRaw));
        if (extraRaw["lineHeight"] !== void 0) role.lineHeight = parseLineHeight(extraRaw["lineHeight"]);
        roles[kind][name] = role;
      }
    } catch (err) {
      delete roles[kind];
      for (const own of [result.rolesX, result.rolesLetterSpacing, result.rolesLogoHeight]) if (own) delete own[kind];
      kindProblem("roles", kind, kindLine, err);
    }
    result.roles = roles;
  }
  if (kindSpacingRaw.length > 0) {
    const byKind = {};
    for (const { kind, tokens, line: kindLine, problem } of kindSpacingRaw) try {
      if (problem) throw new Error(problem);
      if (!tokens.length) throw new Error(`${fileName}:${kindLine}: spacing ${kind} names no token`);
      byKind[kind] = {};
      for (const { name, value, line } of tokens) {
        if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`${fileName}:${line}: spacing ${kind}: invalid token "${name}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (name in byKind[kind]) throw new Error(`${fileName}:${line}: spacing ${kind}: duplicate token "${name}"`);
        const m = value.match(/^(\d+(?:\.\d+)?)x$/);
        if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: spacing ${kind}: "${name}" is a count of x ("${name}: 0.75x"), got "${value}"`);
        byKind[kind][name] = parseFloat(m[1]);
      }
    } catch (err) {
      delete byKind[kind];
      kindProblem("spacing", kind, kindLine, err);
    }
    result.spacingByKind = byKind;
  }
  const parsePercent = (v) => parseFloat(v);
  const toAssetDef = (raw) => {
    const def = { id: raw.id, label: raw.props["label"] ?? raw.id, src: raw.props["src"] ?? "" };
    if (raw.props["aspect"]) def.aspectRatio = parseFloat(raw.props["aspect"]);
    if (raw.props["scale"]) def.scale = parseFloat(raw.props["scale"]);
    if (raw.props["lottie"]) def.lottieSrc = raw.props["lottie"];
    if (raw.props["animated"] === "true") def.animated = true;
    if (raw.props["loop"] === "true") def.loop = true;
    if (raw.props["gltf"]) def.gltfSrc = raw.props["gltf"];
    if (raw.props["generator"]) def.generator = raw.props["generator"];
    const folders = def.src.split("/").slice(1, -1);
    if (folders.length === 1) def.section = folders[0].normalize("NFC");
    if (raw.props["when"]) def.when = raw.props["when"];
    for (const key of ["framing", "place", "person", "group", "work", "taken"]) {
      if (raw.props[key]) def[key] = raw.props[key];
    }
    const focus = raw.props["focus"];
    if (focus) def.focus = focus === "none" ? null : (() => {
      const [x, y] = focus.split(/\s+/).map(parsePercent);
      return { x, y };
    })();
    const horizon = raw.props["horizon"];
    if (horizon) def.horizon = horizon === "none" ? null : parsePercent(horizon);
    const paramEntries = [];
    for (const [k, v] of Object.entries(raw.props)) {
      if (k.startsWith("generator-params.")) {
        const paramKey = k.slice("generator-params.".length);
        const n = parseFloat(v);
        if (!Number.isNaN(n)) paramEntries.push([paramKey, n]);
      }
    }
    if (paramEntries.length > 0) def.generatorParams = Object.fromEntries(paramEntries);
    for (const align of ["left", "center", "right"]) {
      const src = raw.props[`align-${align}.src`];
      if (!src) continue;
      const aspect = raw.props[`align-${align}.aspect`];
      def.alignVariants = { ...def.alignVariants, [align]: { src, ...aspect ? { aspectRatio: parseFloat(aspect) } : {} } };
    }
    return def;
  };
  const photoOnly = ["when", "framing", "place", "person", "group", "work", "taken", "focus", "horizon"];
  for (const [kind, arr] of [["logo", logosRaw], ["video", videosRaw], ["illustration", illustrationsRaw]]) {
    for (const key of photoOnly) {
      const a = arr.find((r) => r.props[key]);
      if (a && key === "group") {
        report(`${fileName}: ${kind} "${a.id}": group: names a .group and is for photos only; a library section is the subfolder since v0.46`, assetLines.get(`${kind} ${a.id}`));
        continue;
      }
      if (a) report(`${fileName}: ${kind} "${a.id}": ${key}: is for photos only`, assetLines.get(`${kind} ${a.id}`));
    }
  }
  for (const [kind, arr, since, ext] of [["photo", photosRaw, "v0.46", "jpg"], ["video", videosRaw, "v0.52", "mp4"]]) {
    for (const p of arr) {
      if (p.props["src"] !== void 0) report(`${fileName}: ${kind} "${p.id}": src: is gone since ${since}; the file name is the id, put the file at media/${kind}s/${p.id}.${ext} or in a folder below media/${kind}s/`, assetLines.get(`${kind} ${p.id}`));
      if (!/^[a-z][a-z0-9-]*$/.test(p.id)) report(`${fileName}: ${kind} "${p.id}": the id is the file name and must be lowercase kebab-case`, assetLines.get(`${kind} ${p.id}`));
    }
  }
  for (const [kind, arr] of [["logo", logosRaw], ["photo", photosRaw], ["video", videosRaw], ["illustration", illustrationsRaw]]) {
    for (const a of arr) {
      if (a.props["section"] !== void 0) report(`${fileName}: ${kind} "${a.id}": section: is gone since v0.46; the section is the subfolder, put the file in ${kind === "illustration" ? "its folder" : kind === "logo" ? "logos" : `media/${kind}s`}/<section>/`, assetLines.get(`${kind} ${a.id}`));
      const src = a.props["src"] ?? "";
      if (src.split("/").length > 3) report(`${fileName}: ${kind} "${a.id}": src: "${src}" is nested too deep; one subfolder (the section) is the limit`, assetLines.get(`${kind} ${a.id}`));
    }
  }
  for (const p of photosRaw) attempt(() => {
    for (const key of ["when", "person", "group", "work"]) {
      const value = p.props[key];
      if (value && !/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}: photo "${p.id}": ${key}: must be an id (lowercase kebab-case), got "${value}"${key === "group" ? " (a library section is the subfolder since v0.46)" : ""}`);
    }
    const taken = p.props["taken"];
    if (taken && !/^\d{4}-\d{2}-\d{2}$/.test(taken)) throw new Error(`${fileName}: photo "${p.id}": taken: must be YYYY-MM-DD, got "${taken}"`);
    const framing = p.props["framing"];
    if (framing && !framingsRaw.some((f) => f.id === framing)) throw new Error(`${fileName}: photo "${p.id}" references unknown framing "${framing}"`);
    const focus = p.props["focus"];
    if (focus && focus !== "none" && !/^\d+(\.\d+)?%\s+\d+(\.\d+)?%$/.test(focus)) throw new Error(`${fileName}: photo "${p.id}": focus: must be "X% Y%" or "none", got "${focus}"`);
    const horizon = p.props["horizon"];
    if (horizon && horizon !== "none" && !/^\d+(\.\d+)?%$/.test(horizon)) throw new Error(`${fileName}: photo "${p.id}": horizon: must be "N%" or "none", got "${horizon}"`);
    for (const v of [...focus && focus !== "none" ? focus.split(/\s+/) : [], ...horizon && horizon !== "none" ? [horizon] : []]) {
      if (parsePercent(v) > 100) throw new Error(`${fileName}: photo "${p.id}": ${v} is above 100%`);
    }
  }, assetLines.get(`photo ${p.id}`));
  if (logosRaw.length > 0 || photosRaw.length > 0 || videosRaw.length > 0 || illustrationsRaw.length > 0) {
    result.assets = {};
    if (logosRaw.length > 0) result.assets.logos = logosRaw.map(toAssetDef);
    if (photosRaw.length > 0) result.assets.photos = photosRaw.map(toAssetDef);
    if (videosRaw.length > 0) result.assets.videos = videosRaw.map(toAssetDef);
    if (illustrationsRaw.length > 0) result.assets.illustrations = illustrationsRaw.map(toAssetDef);
  }
  const parseBadgeStyle = (raw, defaults) => {
    const padding = (() => {
      const p = raw["padding"];
      if (!p) return defaults.padding;
      const nums = p.split(/\s+/).map(parseFloat).filter((n) => !isNaN(n));
      if (nums.length === 1) return [nums[0], nums[0], nums[0], nums[0]];
      if (nums.length === 2) return [nums[0], nums[1], nums[0], nums[1]];
      if (nums.length === 3) return [nums[0], nums[1], nums[2], nums[1]];
      if (nums.length >= 4) return [nums[0], nums[1], nums[2], nums[3]];
      return defaults.padding;
    })();
    const radius = raw["radius"] !== void 0 ? parseFloat(raw["radius"]) : defaults.radius;
    return { padding, radius: isNaN(radius) ? defaults.radius : radius };
  };
  if (Object.keys(labelRaw).length > 0) {
    result.label = parseBadgeStyle(labelRaw, { padding: [0.89, 1.78, 1.24, 1.78], radius: 0 });
  }
  if (Object.keys(ctaRaw).length > 0) {
    result.cta = parseBadgeStyle(ctaRaw, { padding: [1.42, 4.44, 1.42, 4.44], radius: 999 });
  }
  if (iconsDeclared) {
    if (icons.length === 0 && !failedUnder(lines, /^icons\b/)) report(`${fileName}: icons block is empty`);
    const fontNames = Object.keys(result.fonts ?? {});
    for (const icon of icons) {
      if (icon.source.kind !== "font") continue;
      if (!icon.source.font) {
        if (fontNames.length === 0) report(`${fileName}: icon "${icon.id}" uses a font glyph, but no font block is declared`);
        icon.source.font = fontNames[0];
      } else if (!fontNames.includes(icon.source.font)) {
        report(`${fileName}: icon "${icon.id}" references unknown font "$${icon.source.font}"`);
      }
    }
    result.icons = icons;
  }
  if (counterDeclared) {
    const known = /* @__PURE__ */ new Set(["format", "typography", "shape", "size", "padding"]);
    for (const [key, { line }] of Object.entries(counterRaw)) {
      if (!known.has(key)) report(`${fileName}:${line}: unknown counter property "${key}"`);
    }
    const formats = ["1", "01", "1.", "(1)", "i"];
    const shapes = ["none", "circle", "square", "pill"];
    const em = (key, fallback) => {
      const entry = counterRaw[key];
      if (!entry) return fallback;
      const m = entry.value.match(/^(\d+(?:\.\d+)?)(?:em)?$/);
      if (!m) {
        report(`${fileName}:${entry.line}: counter ${key} must be a number in em (e.g. "1.2em"), got "${entry.value}"`);
        return fallback;
      }
      return parseFloat(m[1]);
    };
    const format = counterRaw["format"]?.value ?? "1";
    if (!formats.includes(format)) {
      report(`${fileName}:${counterRaw["format"].line}: counter format must be one of ${formats.join(" | ")}, got "${format}"`);
    }
    const shape = counterRaw["shape"]?.value ?? "circle";
    if (!shapes.includes(shape)) {
      report(`${fileName}:${counterRaw["shape"].line}: counter shape must be one of ${shapes.join(" | ")}, got "${shape}"`);
    }
    const counter = {
      format,
      shape,
      size: em("size", 1),
      padding: em("padding", 0.2)
    };
    const typo = counterRaw["typography"];
    if (typo) {
      if (!result.typographies?.[typo.value]) report(`${fileName}:${typo.line}: counter typography "${typo.value}" is not a declared typography`);
      counter.typography = typo.value;
    }
    result.counter = counter;
  }
  if (printDeclared) {
    const measures = { margin: "margin", gutter: "gutter", "logo-height": "logoHeight", "clear-space": "clearSpace" };
    const known = /* @__PURE__ */ new Set(["x", "logo", "spacers", "lines", ...Object.keys(measures)]);
    for (const [key, { line }] of Object.entries(printRaw)) {
      if (key === "roles" || key === "steps") throw new Error(`${fileName}:${line}: print takes no ${key}: a type size for print is "cap:" on a typography style`);
      if (!known.has(key)) throw new Error(`${fileName}:${line}: unknown print property "${key}"`);
    }
    const inX = (key, value, line) => {
      const m = value.match(/^(\d+(?:\.\d+)?)x$/);
      if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: print ${key} is a count of x (e.g. "1.5x"), got "${value}"`);
      return parseFloat(m[1]);
    };
    const print = {};
    const x = printRaw["x"];
    if (x) {
      const m = x.value.match(/^short\s*\/\s*(\d+(?:\.\d+)?)$/);
      if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${x.line}: print x is a share of the sheet's short side (e.g. "short/30"), got "${x.value}"`);
      print.unit = parseFloat(m[1]);
    }
    for (const [key, field] of Object.entries(measures)) {
      const entry = printRaw[key];
      if (!entry) continue;
      const floored = entry.value.match(/^max\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/);
      if (floored && key !== "margin") throw new Error(`${fileName}:${entry.line}: print ${key} takes no max(): only the margin has a floor`);
      print[field] = inX(key, floored ? floored[1] : entry.value, entry.line);
      if (floored) {
        const mm = floored[2].match(/^(\d+(?:\.\d+)?)mm$/);
        if (!mm || parseFloat(mm[1]) <= 0) throw new Error(`${fileName}:${entry.line}: print margin's floor is a length in mm (e.g. "max(2x, 6mm)"), got "${floored[2]}"`);
        print.marginMinMm = parseFloat(mm[1]);
      }
    }
    const spacers = printRaw["spacers"];
    if (spacers) {
      print.spacers = spacers.value.split(",").map((v) => inX("spacers", v.trim(), spacers.line));
      if (print.spacers.some((v, n, all) => n > 0 && v <= all[n - 1])) throw new Error(`${fileName}:${spacers.line}: print spacers must be ascending, got "${spacers.value}"`);
    }
    const lines2 = printRaw["lines"];
    if (lines2) {
      print.lines = lines2.value.split(",").map((v) => {
        const m = v.trim().match(/^(\d+)l$/);
        if (!m || Number(m[1]) < 1) throw new Error(`${fileName}:${lines2.line}: print lines is a count of lines (e.g. "1l, 2l, 4l"), got "${v.trim()}"`);
        return Number(m[1]);
      });
      if (print.lines.some((v, n, all) => n > 0 && v <= all[n - 1])) throw new Error(`${fileName}:${lines2.line}: print lines must be ascending, got "${lines2.value}"`);
    }
    const logo = printRaw["logo"];
    if (logo) {
      if (!result.assets?.logos?.some((l) => l.id === logo.value)) throw new Error(`${fileName}:${logo.line}: print logo "${logo.value}" is not a declared logo`);
      print.logo = logo.value;
    }
    if (print.unit === void 0) {
      const first = Object.entries(printRaw).find(([key]) => key in measures || key === "spacers");
      if (first) throw new Error(`${fileName}:${first[1].line}: print ${first[0]} is in x, the block names no x (e.g. "x: short/30")`);
    }
    result.print = print;
  }
  const capped = Object.entries(result.typographies ?? {}).find(([, t]) => t.cap !== void 0);
  if (capped && result.print?.unit === void 0) throw new Error(`${fileName}: typography "${capped[0]}": cap is in x, the brand has no print block with an x (e.g. "x: short/30")`);
  if (cameraDeclared) {
    const known = /* @__PURE__ */ new Set(["facing", "grid"]);
    for (const [key, { line }] of Object.entries(cameraRaw)) {
      if (!known.has(key)) report(`${fileName}:${line}: unknown camera property "${key}"`);
    }
    const facing = cameraRaw["facing"]?.value ?? "rear";
    if (facing !== "front" && facing !== "rear") {
      report(`${fileName}:${cameraRaw["facing"].line}: camera facing must be front | rear, got "${facing}"`);
    }
    const camera = { facing };
    const g = cameraRaw["grid"];
    if (g) {
      const nums = g.value.split(/\s+/).map(Number);
      const [rows, cols = rows] = nums;
      if (nums.length > 2 || ![rows, cols].every((n) => Number.isInteger(n) && n >= 2 && n <= 12)) {
        report(`${fileName}:${g.line}: camera grid must be "N" or "ROWS COLS" (2\u201312), got "${g.value}"`);
      }
      camera.grid = { rows, cols };
    }
    result.camera = camera;
  }
  if (locationDeclared) {
    const known = /* @__PURE__ */ new Set(["name", "latitude", "longitude"]);
    for (const [key, { line }] of Object.entries(locationRaw)) {
      if (!known.has(key)) report(`${fileName}:${line}: unknown location property "${key}"`);
    }
    for (const key of known) {
      if (!locationRaw[key]?.value && !failedKey(key)) report(`${fileName}: location needs ${key}:`);
    }
    const degrees = (key, limit) => {
      if (!locationRaw[key]?.value) return 0;
      const { value, line } = locationRaw[key];
      const n = Number(value);
      if (!/^-?\d+(\.\d+)?$/.test(value) || Math.abs(n) > limit) {
        report(`${fileName}:${line}: location ${key} must be decimal degrees (\u2212${limit} to ${limit}), got "${value}"`);
      }
      return n;
    };
    result.location = { name: locationRaw["name"]?.value, latitude: degrees("latitude", 90), longitude: degrees("longitude", 180) };
  }
  if (photoLookDeclared) {
    const keys = ["saturation", "contrast", "warmth", "fade", "mono", "duotone"];
    for (const [key, { line }] of Object.entries(photoLookRaw)) {
      if (key !== "fixed" && key !== "scrim" && key !== "scrim-padding" && key !== "scrim-gap" && key !== "scrim-ground" && key !== "scrim-opacity" && !keys.includes(key)) report(`${fileName}:${line}: unknown photo-look property "${key}"`);
    }
    const int = (key, min, max) => {
      const p = photoLookRaw[key];
      if (!p) return 0;
      const n = Number(p.value);
      if (!/^[+-]?\d+$/.test(p.value) || n < min || n > max) {
        report(`${fileName}:${p.line}: photo-look ${key} must be an integer from ${min} to ${max}, got "${p.value}"`);
      }
      return n;
    };
    const look = {
      saturation: int("saturation", -100, 100),
      contrast: int("contrast", -100, 100),
      warmth: int("warmth", -100, 100),
      fade: int("fade", 0, 100),
      mono: false,
      fixed: []
    };
    const mono = photoLookRaw["mono"];
    if (mono) {
      if (mono.value !== "") report(`${fileName}:${mono.line}: photo-look mono is a flag and takes no value`);
      look.mono = true;
    }
    const duo = photoLookRaw["duotone"];
    if (duo) {
      if (mono) report(`${fileName}:${duo.line}: photo-look cannot be both mono and duotone`);
      const refs = duo.value.split(/\s+/);
      if (refs.length !== 2) report(`${fileName}:${duo.line}: photo-look duotone must be "SHADOW HIGHLIGHT", got "${duo.value}"`);
      const [shadow, highlight] = refs.map((ref) => {
        const found = ref.startsWith("$") ? lookupColorRef(ref.slice(1), brandColors, tones?.colors) : ref;
        if (!found) {
          report(`${fileName}:${duo.line}: photo-look duotone references unknown brand color "${ref}"`);
          return ref;
        }
        const hex = normalizeHex(found);
        if (!hex) report(`${fileName}:${duo.line}: photo-look duotone colors must be $ref or #HEX, got "${ref}"`);
        return hex ?? ref;
      });
      look.duotone = { shadow, highlight };
    }
    const fixed = photoLookRaw["fixed"];
    if (fixed) {
      for (const key of fixed.value.split(/\s+/)) {
        if (!keys.includes(key)) report(`${fileName}:${fixed.line}: photo-look fixed lists unknown key "${key}"`);
        if (!photoLookRaw[key]) report(`${fileName}:${fixed.line}: photo-look fixed lists "${key}", which is not set`);
        look.fixed.push(key);
      }
    }
    const scrim = photoLookRaw["scrim"];
    if (scrim) {
      const m = /^(\d+)%$/.exec(scrim.value);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 100) {
        report(`${fileName}:${scrim.line}: photo-look scrim must be a percentage from 1% to 100%, got "${scrim.value}"`);
      }
      look.scrim = Number(m?.[1]);
    }
    const scrimPadding = photoLookRaw["scrim-padding"];
    if (scrimPadding) {
      const parts = scrimPadding.value.split(/\s+/);
      if (parts.length > 4 || !parts.every((p) => /^\d+(\.\d+)?$/.test(p))) {
        report(`${fileName}:${scrimPadding.line}: photo-look scrim-padding must be 1 to 4 numbers (top right bottom left, in cqmin), got "${scrimPadding.value}"`);
      }
      const n = parts.map(Number);
      look.scrimPadding = [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]];
    }
    const scrimGap = photoLookRaw["scrim-gap"];
    if (scrimGap) {
      if (!/^\d+(\.\d+)?$/.test(scrimGap.value)) report(`${fileName}:${scrimGap.line}: photo-look scrim-gap must be a number (cqmin), got "${scrimGap.value}"`);
      look.scrimGap = Number(scrimGap.value);
    }
    const scrimGround = photoLookRaw["scrim-ground"];
    if (scrimGround) {
      if (scrimGround.value !== "background" && scrimGround.value !== "figure") report(`${fileName}:${scrimGround.line}: photo-look scrim-ground must be background or figure, got "${scrimGround.value}"`);
      look.scrimGround = scrimGround.value;
    }
    const scrimOpacity = photoLookRaw["scrim-opacity"];
    if (scrimOpacity) {
      const m = /^(\d+)%$/.exec(scrimOpacity.value);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 100) {
        report(`${fileName}:${scrimOpacity.line}: photo-look scrim-opacity must be a percentage from 1% to 100%, got "${scrimOpacity.value}"`);
      }
      look.scrimOpacity = Number(m?.[1]);
    }
    result.photoLook = look;
  }
  if (framingsRaw.length > 0) {
    const known = /* @__PURE__ */ new Set(["label", "horizon", "description", "caption", "goals"]);
    result.framings = framingsRaw.map(({ id, line, props }) => {
      for (const [key, { line: l }] of Object.entries(props)) {
        if (!known.has(key)) report(`${fileName}:${l}: unknown framing property "${key}"`);
      }
      const h = props["horizon"];
      if (!h && !failedKey("horizon")) report(`${fileName}:${line}: framing "${id}" needs "horizon: N%" or "horizon: none"`);
      let horizon = null;
      if (h && h.value !== "none") {
        const m = h.value.match(/^(\d+(?:\.\d+)?)%$/);
        const n = m ? parseFloat(m[1]) : NaN;
        if (!(n > 0 && n < 100)) report(`${fileName}:${h.line}: framing horizon must be a percentage between 0% and 100% or "none", got "${h.value}"`);
        horizon = n;
      }
      const def = { id, label: props["label"]?.value || id, horizon };
      if (props["description"]?.value) def.description = props["description"].value;
      if (props["caption"]?.value) def.caption = props["caption"].value;
      if (props["goals"]?.value) def.goals = props["goals"].value.split(",").map((g) => g.trim()).filter(Boolean);
      return def;
    });
  }
  const required = ["id", "name", "language", "locale"];
  for (const field of required) {
    if (!result[field] && !failedKey(field)) {
      report(`${fileName}: missing required field "${field}"`);
    }
  }
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}
var PHOTO_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "avif", "gif"];
var VIDEO_EXTENSIONS = ["mp4", "mov", "webm"];
function mediaLibrary(kind, extensions, declared, files, fileName) {
  const folder = `media/${kind}s`;
  const byId = /* @__PURE__ */ new Map();
  for (const raw of files) {
    const path = raw.normalize("NFC");
    const parts = path.split("/");
    const name = parts[parts.length - 1];
    const dot = name.lastIndexOf(".");
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
    if (!extensions.includes(ext)) throw new Error(`${fileName}: ${folder}/${path}: not a ${kind} (${extensions.join(", ")})`);
    const id = name.slice(0, dot);
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`${fileName}: ${folder}/${path}: the file name is the ${kind}'s id and must be lowercase kebab-case (e.g. ${kind === "photo" ? "glas-am-fenster" : "in-the-woods"}.${ext})`);
    if (parts.length > 3) throw new Error(`${fileName}: ${folder}/${path}: nested too deep; two folders below ${folder}/ are the limit`);
    const other = byId.get(id);
    if (other) throw new Error(`${fileName}: ${folder}/${path} and ${other.src} have the same name; a ${kind}'s file name is its id and must be unique`);
    byId.set(id, { src: `${folder}/${path}`, ...parts.length > 1 ? { section: parts[0] } : {}, ...parts.length > 2 ? { subsection: parts[1] } : {} });
  }
  const out = [];
  for (const d of declared ?? []) {
    const file = byId.get(d.id);
    if (!file) throw new Error(`${fileName}: ${kind} "${d.id}" has no file; put ${kind === "photo" ? `${d.id}.jpg (or .png, .webp\u2026)` : `${d.id}.mp4 (or .mov, .webm)`} below ${folder}/`);
    const { section: _s, subsection: _ss, ...facts } = d;
    out.push({ ...facts, ...file });
    byId.delete(d.id);
  }
  for (const [id, file] of byId) out.push({ id, label: id, ...file });
  return out;
}
function photoLibrary(declared, files, fileName) {
  return mediaLibrary("photo", PHOTO_EXTENSIONS, declared, files, fileName);
}
function videoLibrary(declared, files, fileName) {
  return mediaLibrary("video", VIDEO_EXTENSIONS, declared, files, fileName);
}
function checkBrand(brand, facts, fileName) {
  const problems = [];
  const say = (msg) => problems.push(`${fileName}: ${msg}`);
  const photos = brand.assets?.photos ?? [];
  if (facts.time !== void 0) {
    const time = facts.time;
    const noTime = " (the brand has no .time)";
    for (const f of brand.colorFamilies?.families ?? []) {
      if (f.season && !time?.seasons.some((s) => s.name === f.season)) say(`family "${f.name}": season "${f.season}" is not in the .time${time ? "" : noTime}`);
    }
    for (const p of photos) {
      if (p.when && !(time && timeEntryNames(time).includes(p.when))) say(`photo "${p.id}": when "${p.when}" is not in the .time${time ? "" : noTime}`);
    }
  }
  if (facts.people !== void 0) {
    const people = new Map(facts.people.map((p) => [p.id, p]));
    for (const p of photos) {
      if (!p.person) continue;
      const person = people.get(p.person);
      if (!person) {
        say(`photo "${p.id}": person "${p.person}" does not exist`);
        continue;
      }
      if (!person.photos?.includes(p.id)) say(`photo "${p.id}" names person "${person.id}", but their photos: doesn't list it (the person agreed to the photos the file lists)`);
    }
    for (const person of facts.people) {
      for (const id of person.photos ?? []) {
        const photo = photos.find((p) => p.id === id);
        if (!photo) say(`person "${person.id}": photo "${id}" does not exist`);
        else if (photo.person !== person.id) say(`person "${person.id}": photo "${id}" ${photo.person ? `shows "${photo.person}"` : "names no person"} (add "person: ${person.id}" to the photo)`);
      }
    }
  }
  const mirror = (kind, files, hint) => {
    if (!files) return;
    const byId = new Map(files.map((f) => [f.id, f]));
    for (const p of photos) {
      const id = p[kind];
      if (!id) continue;
      const file = byId.get(id);
      if (!file) {
        say(`photo "${p.id}": ${kind} "${id}" does not exist${hint}`);
        continue;
      }
      if (!file.photos?.includes(p.id)) say(`photo "${p.id}" names ${kind} "${id}", but its photos: doesn't list it`);
    }
    for (const file of files) {
      for (const id of file.photos ?? []) {
        const photo = photos.find((p) => p.id === id);
        if (!photo) say(`${kind} "${file.id}": photo "${id}" does not exist`);
        else if (photo[kind] !== file.id) say(`${kind} "${file.id}": photo "${id}" ${photo[kind] ? `shows "${photo[kind]}"` : `names no ${kind}`} (add "${kind}: ${file.id}" to the photo)`);
      }
    }
  };
  mirror("group", facts.groups, " (a library section is the subfolder since v0.46)");
  mirror("work", facts.works, "");
  return problems;
}

// parser/formatParser.ts
var ZONE_NONE = { top: 0, bottom: 0, left: 0, right: 0 };
function parsePositiveInt(s, fileName, lineNum, field) {
  const n = parseInt(s, 10);
  if (isNaN(n) || n < 0) throw new Error(`${fileName}:${lineNum}: ${field} must be a non-negative integer, got "${s}"`);
  return n;
}
function parseInsets(parts, fileName, lineNum, field) {
  if (parts.length === 1) {
    const v = parsePositiveInt(parts[0], fileName, lineNum, field);
    return { top: v, right: v, bottom: v, left: v };
  }
  if (parts.length === 2) {
    const v = parsePositiveInt(parts[0], fileName, lineNum, `${field} top/bottom`);
    const h = parsePositiveInt(parts[1], fileName, lineNum, `${field} left/right`);
    return { top: v, right: h, bottom: v, left: h };
  }
  if (parts.length === 4) {
    return {
      top: parsePositiveInt(parts[0], fileName, lineNum, `${field} top`),
      right: parsePositiveInt(parts[1], fileName, lineNum, `${field} right`),
      bottom: parsePositiveInt(parts[2], fileName, lineNum, `${field} bottom`),
      left: parsePositiveInt(parts[3], fileName, lineNum, `${field} left`)
    };
  }
  throw new Error(`${fileName}:${lineNum}: ${field} requires 1, 2, or 4 values (got ${parts.length})`);
}
var inMm = (n, unit) => unit === "pt" ? parseFloat(n) * 25.4 / 72 : parseFloat(n);
function scaleInsets(insets, factor) {
  return {
    top: Math.round(insets.top * factor),
    right: Math.round(insets.right * factor),
    bottom: Math.round(insets.bottom * factor),
    left: Math.round(insets.left * factor)
  };
}
function parseFormatFile(content, fileName) {
  const lines = content.split("\n");
  let id;
  let name;
  let label;
  let sublabel;
  let category;
  let post;
  let widthPx;
  let heightPx;
  let widthMm;
  let heightMm;
  let dpi;
  let bleedMm;
  let pages;
  let pagesLine = 0;
  let grid;
  let ruled;
  let fieldLines;
  let edgeCap;
  let printArea;
  let fold;
  const sourceKeys = {};
  let danger = ZONE_NONE;
  let gridCrop = null;
  let comfortRaw;
  let comfortIsMm = false;
  let purposes;
  let i = 0;
  readLines(lines, () => i, (n) => {
    i = n;
  }, () => {
    for (; i < lines.length; i++) {
      const lineNum = i + 1;
      const line = lines[i].trim().replace(/\s+#.*$/, "");
      if (!line || line.startsWith("#")) continue;
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value", got "${line}"`);
      const key = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).trim();
      switch (key) {
        case "id":
          id = value;
          break;
        case "name":
          name = value;
          break;
        case "label":
          label = value;
          break;
        case "sublabel":
          sublabel = value;
          break;
        case "category":
          if (value !== "instagram" && value !== "facebook" && value !== "linkedin" && value !== "print" && value !== "signage" && value !== "presentation" && value !== "digital-signage")
            throw new Error(`${fileName}:${lineNum}: category must be instagram, facebook, linkedin, print, signage, presentation, or digital-signage, got "${value}"`);
          category = value;
          break;
        case "post":
          if (value !== "feed" && value !== "story" && value !== "reel")
            throw new Error(`${fileName}:${lineNum}: post must be feed, story or reel, got "${value}"`);
          post = value;
          break;
        case "size": {
          const parts = value.split(/\s+/);
          if (parts.length !== 2) throw new Error(`${fileName}:${lineNum}: size requires 2 values, got "${value}"`);
          const isMm = parts[0].endsWith("mm");
          if (isMm) {
            widthMm = parseFloat(parts[0]);
            heightMm = parseFloat(parts[1]);
            if (isNaN(widthMm) || isNaN(heightMm) || widthMm <= 0 || heightMm <= 0)
              throw new Error(`${fileName}:${lineNum}: invalid mm dimensions "${value}"`);
          } else {
            widthPx = parsePositiveInt(parts[0], fileName, lineNum, "width");
            heightPx = parsePositiveInt(parts[1], fileName, lineNum, "height");
            if (widthPx <= 0 || heightPx <= 0)
              throw new Error(`${fileName}:${lineNum}: size values must be positive`);
          }
          break;
        }
        case "dpi":
          dpi = parseInt(value, 10);
          if (isNaN(dpi) || dpi <= 0) throw new Error(`${fileName}:${lineNum}: dpi must be a positive integer, got "${value}"`);
          break;
        case "bleed": {
          const raw = value.endsWith("mm") ? parseFloat(value) : parseFloat(value);
          if (isNaN(raw) || raw < 0) throw new Error(`${fileName}:${lineNum}: bleed must be a non-negative number, got "${value}"`);
          bleedMm = raw;
          break;
        }
        case "pages": {
          const m = value.match(/^(\d+)-(\d+)(?:\s+by\s+(\d+))?$/);
          if (!m) throw new Error(`${fileName}:${lineNum}: pages must be "MIN-MAX" or "MIN-MAX by STEP", got "${value}"`);
          const [min, max, step] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 1)];
          if (min < 1 || max < min || step < 1) throw new Error(`${fileName}:${lineNum}: pages needs 1 \u2264 MIN \u2264 MAX and a STEP of 1 or more, got "${value}"`);
          if (min % step || max % step) throw new Error(`${fileName}:${lineNum}: pages: MIN and MAX are multiples of STEP, got "${value}"`);
          pages = { min, max, step };
          pagesLine = lineNum;
          break;
        }
        case "grid": {
          const parts = value.split(/\s+/);
          if (parts.length !== 2) throw new Error(`${fileName}:${lineNum}: grid requires "rows cols", got "${value}"`);
          const rows = parseInt(parts[0], 10);
          const cols = parseInt(parts[1], 10);
          if (isNaN(rows) || rows < 1 || isNaN(cols) || cols < 1)
            throw new Error(`${fileName}:${lineNum}: grid rows and cols must be positive integers`);
          grid = { rows, cols };
          break;
        }
        case "baseline": {
          const m = value.match(/^(\d+(?:\.\d+)?)(pt|mm)$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${lineNum}: baseline is the height of a line in pt or mm (e.g. "12pt"), got "${value}"`);
          ruled = { mm: inMm(m[1], m[2]), at: lineNum };
          break;
        }
        case "fields": {
          const m = value.match(/^(\d+)l\s+(\d+)l$/);
          if (!m || Number(m[1]) < 1) throw new Error(`${fileName}:${lineNum}: fields is a field's height and the distance between two fields in lines (e.g. "5l 2l"), got "${value}"`);
          fieldLines = { field: Number(m[1]), gap: Number(m[2]), at: lineNum };
          break;
        }
        case "edges": {
          const m = value.match(/^cap\s+(\d+(?:\.\d+)?)(pt|mm)$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${lineNum}: edges is "cap HEIGHT" in pt or mm, the height of the running text's capitals (e.g. "cap 2.35mm"), got "${value}"`);
          edgeCap = { mm: inMm(m[1], m[2]), at: lineNum };
          break;
        }
        case "print-area": {
          const m = value.match(/^(\d+(?:\.\d+)?)mm$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${lineNum}: print-area is how close to the trim anything may print, in mm (e.g. "15mm"), got "${value}"`);
          printArea = { mm: parseFloat(m[1]), at: lineNum };
          break;
        }
        case "fold": {
          if (value !== "inside") throw new Error(`${fileName}:${lineNum}: fold must be inside, got "${value}"`);
          fold = { at: lineNum };
          break;
        }
        case "source-name":
        case "source":
        case "source-date":
        case "source-note": {
          sourceKeys.at ??= lineNum;
          if (!value) throw new Error(`${fileName}:${lineNum}: ${key} is empty`);
          if (key === "source") {
            if (!/^https?:\/\/\S+$/.test(value)) throw new Error(`${fileName}:${lineNum}: source is the address of the page read (https://\u2026), got "${value}"`);
            sourceKeys.url = value;
          } else if (key === "source-date") {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw new Error(`${fileName}:${lineNum}: source-date is the day the source was read, YYYY-MM-DD, got "${value}"`);
            sourceKeys.date = value;
          } else if (key === "source-name") sourceKeys.name = value;
          else sourceKeys.note = value;
          break;
        }
        case "danger": {
          const parts = value.split(/\s+/);
          danger = parseInsets(parts, fileName, lineNum, "danger");
          break;
        }
        case "crop": {
          if (value === "none") {
            gridCrop = null;
          } else {
            const parts = value.split(/\s+/);
            gridCrop = parseInsets(parts, fileName, lineNum, "crop");
          }
          break;
        }
        case "comfort": {
          const isMm = value.endsWith("mm");
          comfortIsMm = isMm;
          comfortRaw = isMm ? parseFloat(value) : parseFloat(value);
          if (isNaN(comfortRaw) || comfortRaw < 0)
            throw new Error(`${fileName}:${lineNum}: comfort must be a non-negative number, got "${value}"`);
          break;
        }
        case "purposes": {
          purposes = value.split(/[\s,]+/).filter(Boolean);
          break;
        }
        default:
          throw new Error(`${fileName}:${lineNum}: unknown key "${key}"`);
      }
    }
  });
  if (!id && !failedKey("id")) report(`${fileName}: missing required field "id"`);
  if (!label && !failedKey("label")) report(`${fileName}: missing required field "label"`);
  if (!sublabel && !failedKey("sublabel")) report(`${fileName}: missing required field "sublabel"`);
  if (!category && !failedKey("category")) report(`${fileName}: missing required field "category"`);
  if (pages && category !== "print") throw new Error(`${fileName}:${pagesLine}: pages is for a print format, category is ${category}`);
  let baseline;
  if (ruled || fieldLines) {
    const at = (ruled ?? fieldLines).at;
    if (!ruled || !fieldLines) throw new Error(`${fileName}:${at}: a line grid needs both "baseline:" and "fields:"`);
    if (category !== "print" || widthMm === void 0 || heightMm === void 0) throw new Error(`${fileName}:${at}: a line grid is for a print format with a size in mm`);
    if (!grid) throw new Error(`${fileName}:${at}: a line grid counts the fields of "grid:", the format names none`);
    const lines2 = grid.rows * fieldLines.field + (grid.rows - 1) * fieldLines.gap;
    const gridMm = edgeCap ? edgeCap.mm + (lines2 - 1) * ruled.mm : lines2 * ruled.mm;
    const marginMm = (heightMm - gridMm) / 2;
    if (!(marginMm > 0)) throw new Error(`${fileName}:${at}: ${grid.rows} fields are ${lines2} lines, ${gridMm.toFixed(1)} mm: more than the page's ${heightMm} mm`);
    baseline = { lineMm: ruled.mm, field: fieldLines.field, gap: fieldLines.gap, marginMm };
    if (edgeCap) {
      if (!(edgeCap.mm < ruled.mm)) throw new Error(`${fileName}:${edgeCap.at}: edges: capitals of ${edgeCap.mm.toFixed(2)} mm don't fit a line of ${ruled.mm.toFixed(2)} mm`);
      baseline.capMm = edgeCap.mm;
      baseline.gutterMm = (fieldLines.gap + 1) * ruled.mm - edgeCap.mm;
      if (!(widthMm - 2 * marginMm - (grid.cols - 1) * baseline.gutterMm > 0)) throw new Error(`${fileName}:${edgeCap.at}: ${grid.cols} columns ${baseline.gutterMm.toFixed(1)} mm apart don't fit the page's ${widthMm} mm`);
    }
  }
  if (edgeCap && !baseline) throw new Error(`${fileName}:${edgeCap.at}: edges: type edges need a line grid ("baseline:" and "fields:")`);
  for (const [key, given] of [["print-area", printArea], ["fold", fold]]) {
    if (given && (category !== "print" || widthMm === void 0 || heightMm === void 0)) throw new Error(`${fileName}:${given.at}: ${key} is for a print format with a size in mm`);
  }
  if (printArea && baseline && baseline.marginMm < printArea.mm) throw new Error(`${fileName}:${printArea.at}: print-area: the grid's margin is ${baseline.marginMm.toFixed(2)} mm, it would print inside the ${printArea.mm} mm that stay blank`);
  if (sourceKeys.at !== void 0 && (!sourceKeys.url || !sourceKeys.date)) throw new Error(`${fileName}:${sourceKeys.at}: a source needs "source:" (the page's address) and "source-date:" (the day it was read)`);
  const source = sourceKeys.url && sourceKeys.date ? { ...sourceKeys.name ? { name: sourceKeys.name } : {}, url: sourceKeys.url, date: sourceKeys.date, ...sourceKeys.note ? { note: sourceKeys.note } : {} } : void 0;
  const effectiveDpi = dpi ?? 300;
  if (widthMm !== void 0 && heightMm !== void 0) {
    const pxPerMm = effectiveDpi / 25.4;
    const bleed = bleedMm ?? 0;
    widthPx = Math.round((widthMm + 2 * bleed) * pxPerMm);
    heightPx = Math.round((heightMm + 2 * bleed) * pxPerMm);
  }
  if ((widthPx === void 0 || heightPx === void 0) && !failedKey("size"))
    report(`${fileName}: missing required field "size"`);
  if (category === "print" || category === "signage") {
    const pxPerMm = effectiveDpi / 25.4;
    danger = scaleInsets(danger, pxPerMm);
    if (gridCrop) gridCrop = scaleInsets(gridCrop, pxPerMm);
  }
  let comfort = 0;
  let comfortMm;
  if (comfortRaw !== void 0) {
    if (comfortIsMm || category === "print" || category === "signage") {
      comfortMm = comfortRaw;
    } else {
      comfort = Math.round(comfortRaw);
    }
  }
  return {
    id,
    name,
    label,
    sublabel,
    category,
    post,
    widthPx,
    heightPx,
    widthMm,
    heightMm,
    dpi: dpi ?? (category === "print" || category === "signage" ? effectiveDpi : void 0),
    bleedMm,
    pages,
    ...baseline ? { baseline } : {},
    ...printArea ? { printAreaMm: printArea.mm } : {},
    ...fold ? { fold: "inside" } : {},
    ...source ? { source } : {},
    grid,
    danger,
    gridCrop,
    comfort,
    comfortMm,
    purposes
  };
}

// parser/types.ts
var SLOT_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
function isSlotIdShape(id) {
  return SLOT_ID_PATTERN.test(id);
}
var RESERVED_SLOT_WORDS = /* @__PURE__ */ new Set([
  "id",
  "name",
  "mode",
  "image",
  "illustration",
  "sticker",
  "grid",
  "logo",
  "icon",
  "sticky",
  "flow",
  "group",
  "photo",
  "spacer",
  "divider",
  "direction",
  "columns",
  "column-gap",
  "panel",
  "split",
  "width",
  "row",
  "cols"
]);
function isReservedSlotName(id) {
  return RESERVED_SLOT_WORDS.has(id) || /^(spacer|divider)-/.test(id);
}

// parser/purposeParser.ts
function resolveFontFamily(name) {
  return `'${name}', sans-serif`;
}
function parsePurposeFile(content, fileName) {
  const lines = content.split("\n");
  let id = "";
  let name = "";
  let description = "";
  let compositions = null;
  let use;
  const items = [];
  let scope;
  let context;
  let inScopeBlock = false;
  let inContextBlock = false;
  let inVoiceBlock = false;
  const contextLines = [];
  let voice;
  let palette;
  let density;
  let defaultLogo;
  let photos;
  let defaultVideo;
  let illustrations;
  let camera;
  let cameraFacing;
  let scrim;
  let framing;
  let goal;
  let person;
  let group;
  let work;
  let analyze;
  let defaultIcon;
  let bgPrompt;
  const slots = [];
  const warnings = [];
  const examples = [];
  let currentExample = null;
  let exampleMultiKey = null;
  let currentItem = null;
  let exampleMultiIndent = 4;
  let exampleBlank = false;
  let legacySamplesLine = 0;
  let firstHashText = "";
  let currentSlot = null;
  let slotLine = 0;
  const slotLines = /* @__PURE__ */ new Map();
  let inOverrideBlock = false;
  let inListBlock = false;
  let inMultiLineSamples = false;
  let inMultiLineValue = false;
  function finalizeSlot(lineNum) {
    if (!currentSlot) return;
    const s = currentSlot;
    if (!failedWithin(slotLine, lineNum - 1)) attempt(() => checkSlot(s, slotLine), slotLine);
    inOverrideBlock = false;
    inListBlock = false;
    inMultiLineSamples = false;
    inMultiLineValue = false;
    slots.push(s);
    currentSlot = null;
  }
  function checkSlot(s, lineNum) {
    if (s.value === "") throw new Error(`${fileName}:${lineNum}: slot "${s.id}": empty value`);
    if (!s.id) throw new Error(`${fileName}:${lineNum}: slot missing id`);
    if (!s.label) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing label`);
    if (!s.maxLength) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing maxLength`);
    if (s.iconOnly) {
      if (s.marker && s.marker !== "icon") throw new Error(`${fileName}:${lineNum}: slot "${s.id}": iconOnly needs "marker: icon", got "${s.marker}"`);
      s.marker = "icon";
    }
    if (s.listColumns && s.listColumns > 1 && s.listDirection === "horizontal") throw new Error(`${fileName}:${lineNum}: slot "${s.id}": columns needs a vertical list`);
    if (s.iconSize !== void 0 && s.marker !== "icon" && !s.iconOnly) throw new Error(`${fileName}:${lineNum}: slot "${s.id}": iconSize needs "marker: icon"`);
    if (s.labelSize !== void 0 && s.listLabels !== "above" && s.listLabels !== "below") throw new Error(`${fileName}:${lineNum}: slot "${s.id}": labelSize needs "labels: above" or "below"`);
    if (s.listDivider === "hairline" && !(s.listColumns && s.listColumns > 1)) throw new Error(`${fileName}:${lineNum}: slot "${s.id}": divider needs "columns:" 2 or more`);
    if (s.defaultIcon && s.marker !== "icon") throw new Error(`${fileName}:${lineNum}: slot "${s.id}": defaultIcon needs "marker: icon"`);
    if (!s.value && s.samples) {
      const windows = s.samples.map((sample, i2) => {
        const [first, ...rest] = sample.split("\n");
        if (rest.some((l) => SAMPLE_WINDOW_MARKER.test(l))) throw new Error(`${fileName}:${lineNum}: slot "${s.id}": window marker belongs on the sample's first line ("${rest.find((l) => SAMPLE_WINDOW_MARKER.test(l))}")`);
        const m = first.match(SAMPLE_WINDOW_MARKER);
        if (!m) return void 0;
        s.samples[i2] = [first.slice(0, m.index).trimEnd(), ...rest].join("\n");
        return m[1];
      });
      if (windows.some(Boolean)) s.sampleWindows = windows;
    }
    if (s.slotType === "list") {
      for (const sample of s.samples ?? []) {
        for (const item of sample.split("\n")) {
          const { icon } = parseListItem(item);
          if (icon && s.marker !== "icon") throw new Error(`${fileName}:${lineNum}: slot "${s.id}": sample item "${item}" names an icon, but the list has no "marker: icon"`);
        }
      }
    }
    const t = s.typography;
    if (!s.typographyRef) {
      if (!t?.fontFamily) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" must have either "font:" or "typography:" (neither found)`);
      if (!t.fontSizeBase) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing size`);
      if (!t.lineHeight) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing lineHeight`);
    }
  }
  function finalizeExample() {
    currentExample = null;
    exampleMultiKey = null;
    currentItem = null;
  }
  function closeBlocks(lineNum) {
    finalizeSlot(lineNum);
    finalizeExample();
  }
  let i = 0;
  readLines(lines, () => i, (n) => {
    i = n;
  }, () => {
    for (; i < lines.length; i++) {
      const lineNum = i + 1;
      const raw = lines[i];
      const text = raw.trim();
      const line = text.replace(/\s+#.*$/, "");
      if (line === "") {
        if (currentExample && exampleMultiKey && (currentItem ?? currentExample).texts[exampleMultiKey]) exampleBlank = true;
        continue;
      }
      if (line.startsWith("#")) {
        const text2 = line.slice(1).trim();
        if (!firstHashText) firstHashText = text2;
        description = description ? `${description} ${text2}` : text2;
        continue;
      }
      if (line.startsWith("id:")) {
        id = line.slice(3).trim();
        continue;
      }
      if (line.startsWith("name:")) {
        name = line.slice(5).trim();
        continue;
      }
      if (line === "scope" && !raw.startsWith(" ")) {
        closeBlocks(lineNum);
        inScopeBlock = true;
        inContextBlock = false;
        inVoiceBlock = false;
        scope = scope ?? {};
        continue;
      }
      if (line === "context" && !raw.startsWith(" ")) {
        closeBlocks(lineNum);
        inContextBlock = true;
        inScopeBlock = false;
        inVoiceBlock = false;
        continue;
      }
      if (line === "voice" && !raw.startsWith(" ")) {
        closeBlocks(lineNum);
        inVoiceBlock = true;
        inScopeBlock = false;
        inContextBlock = false;
        voice = voice ?? {};
        continue;
      }
      if (line === "example" && !raw.startsWith(" ")) {
        closeBlocks(lineNum);
        inScopeBlock = inContextBlock = inVoiceBlock = false;
        currentExample = { texts: {}, line: lineNum, keyLines: {} };
        examples.push(currentExample);
        continue;
      }
      if (currentExample && raw.startsWith("  ")) {
        const indent = raw.length - raw.trimStart().length;
        if (exampleMultiKey && indent >= exampleMultiIndent) {
          const target = currentItem ?? currentExample;
          const prev = target.texts[exampleMultiKey];
          target.texts[exampleMultiKey] = prev ? `${prev}${exampleBlank ? "\n\n" : "\n"}${text}` : text;
          exampleBlank = false;
          continue;
        }
        exampleMultiKey = null;
        if (indent >= 4) {
          if (!currentItem || indent !== 4) throw new Error(`${fileName}:${lineNum}: unexpected "${line}" in example (multi-line text follows a bare "slot:" line, an item's slots follow its name)`);
          const colonIdx2 = text.indexOf(":");
          if (colonIdx2 === -1) throw new Error(`${fileName}:${lineNum}: expected "slot: text" in item "${currentItem.item}", got "${text}"`);
          const key2 = text.slice(0, colonIdx2).trim(), value2 = text.slice(colonIdx2 + 1).trim();
          if (!isSlotIdShape(key2)) throw new Error(`${fileName}:${lineNum}: "${key2}" is no slot (an item's block holds its slots' texts)`);
          if (currentItem.keys.has(key2)) throw new Error(`${fileName}:${lineNum}: duplicate "${key2}" in item "${currentItem.item}"`);
          currentItem.keys.add(key2);
          if (value2) currentItem.texts[key2] = value2;
          else {
            exampleMultiKey = key2;
            exampleMultiIndent = 6;
          }
          continue;
        }
        currentItem = null;
        exampleMultiIndent = 4;
        if (/^[a-z][a-z0-9-]*$/.test(line)) {
          currentItem = { item: line, texts: {}, keys: /* @__PURE__ */ new Set() };
          (currentExample.items ??= []).push(currentItem);
          continue;
        }
        const colonIdx = text.indexOf(":");
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value" in example, got "${text}"`);
        const key = text.slice(0, colonIdx).trim();
        const value = (key === "topic" || key === "goal" || key === "when" || key === "work" ? line : text).slice(colonIdx + 1).trim();
        if (key in currentExample.keyLines) throw new Error(`${fileName}:${lineNum}: duplicate "${key}" in example`);
        currentExample.keyLines[key] = lineNum;
        if (key === "topic" || key === "goal" || key === "when" || key === "work") {
          if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
          if (key === "when" && !/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: invalid when "${value}" (the name of one .time window or season, lowercase kebab-case)`);
          if (key === "work" && !/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: invalid work "${value}" (the id of one .work, lowercase kebab-case)`);
          currentExample[key] = value;
          continue;
        }
        if (!isSlotIdShape(key)) throw new Error(`${fileName}:${lineNum}: unknown example key "${key}" (expected topic, goal, when, work, a slot the purpose declares or an item)`);
        if (value) currentExample.texts[key] = value;
        else exampleMultiKey = key;
        continue;
      } else if (currentExample && !raw.startsWith(" ")) {
        finalizeExample();
      }
      if (inScopeBlock && raw.startsWith("  ") && !raw.startsWith("    ")) {
        if (line.startsWith("audience:")) {
          scope = scope ?? {};
          scope.audience = line.slice(9).trim().split(/[\s,]+/).filter((s) => s.length > 0);
        } else if (line.startsWith("pillars:")) {
          scope = scope ?? {};
          scope.pillars = line.slice(8).trim();
        }
        continue;
      } else if (inScopeBlock && !raw.startsWith(" ")) {
        inScopeBlock = false;
      }
      if (inVoiceBlock && raw.startsWith("  ") && !raw.startsWith("    ")) {
        const colonIdx = line.indexOf(":");
        if (colonIdx !== -1) {
          voice = voice ?? {};
          voice[line.slice(0, colonIdx).trim()] = line.slice(colonIdx + 1).trim();
        }
        continue;
      } else if (inVoiceBlock && !raw.startsWith(" ")) {
        inVoiceBlock = false;
      }
      if (inContextBlock && raw.startsWith("  ")) {
        contextLines.push(text);
        continue;
      } else if (inContextBlock && !raw.startsWith(" ")) {
        inContextBlock = false;
      }
      if (line.startsWith("use:")) {
        const value = line.slice(4).trim();
        if (!/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: invalid use "${value}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (use !== void 0) throw new Error(`${fileName}:${lineNum}: duplicate "use:"`);
        use = value;
        continue;
      }
      const itemHead = !raw.startsWith(" ") ? /^item(?:\s+([^:]*))?:(.*)$/.exec(line) : null;
      if (itemHead) {
        closeBlocks(lineNum);
        const itemId = (itemHead[1] ?? "").trim(), itemSlots = itemHead[2].trim().split(/\s+/).filter(Boolean);
        if (!/^[a-z][a-z0-9-]*$/.test(itemId)) throw new Error(`${fileName}:${lineNum}: invalid item id "${itemId}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (items.some((it) => it.id === itemId)) throw new Error(`${fileName}:${lineNum}: more than one item "${itemId}"`);
        if (itemSlots.length === 0) throw new Error(`${fileName}:${lineNum}: item "${itemId}" names no slots (item ${itemId}: SLOT ...)`);
        items.push({ id: itemId, slots: itemSlots, line: lineNum });
        continue;
      }
      if (line.startsWith("compositions:")) {
        const colonIdx = line.indexOf(":");
        const value = line.slice(colonIdx + 1).trim();
        compositions = value.split(/[\s,]+/).map((s) => s.trim()).filter((s) => s.length > 0);
        if (compositions.length === 0) throw new Error(`${fileName}:${lineNum}: empty compositions list`);
        if (compositions.includes("none")) throw new Error(`${fileName}:${lineNum}: compositions: none is gone; a purpose names at least one composition`);
        continue;
      }
      if (line.startsWith("palette:")) {
        palette = line.slice(8).trim();
        continue;
      }
      if (line.startsWith("density:")) {
        const value = line.slice(8).trim();
        if (!["light", "medium", "full"].includes(value)) throw new Error(`${fileName}:${lineNum}: invalid density "${value}" \u2014 expected light, medium, or full`);
        density = value;
        continue;
      }
      if (line.startsWith("logo:")) {
        defaultLogo = line.slice(5).trim();
        continue;
      }
      if (line.startsWith("photo:")) {
        photos = line.slice(6).split(",").map((id2) => id2.trim()).filter(Boolean);
        continue;
      }
      if (line.startsWith("video:")) {
        defaultVideo = line.slice(6).trim();
        continue;
      }
      if (line.startsWith("illustration:")) {
        illustrations = line.slice(13).split(",").map((id2) => id2.trim()).filter(Boolean);
        continue;
      }
      if (line.startsWith("scrim:") && !raw.startsWith(" ")) {
        const value = line.slice(6).trim();
        if (value !== "none" && value !== "paragraph" && value !== "line") throw new Error(`${fileName}:${lineNum}: invalid scrim "${value}" (expected none, paragraph or line; how dark the gradient gets is the brand's photo-look scrim)`);
        scrim = value;
        continue;
      }
      if (line.startsWith("camera:")) {
        const value = line.slice(7).trim();
        camera = value !== "false";
        if (value === "front" || value === "rear") cameraFacing = value;
        continue;
      }
      if (line.startsWith("framing:")) {
        framing = line.slice(8).trim() || void 0;
        continue;
      }
      if (line.startsWith("goal:") && !raw.startsWith(" ")) {
        goal = line.slice(5).trim() || void 0;
        continue;
      }
      const subject = /^(person|group|work):\s*(.*)$/.exec(line);
      if (subject && !raw.startsWith(" ")) {
        const [, key, value] = subject;
        if (value.trim() !== "required") throw new Error(`${fileName}:${lineNum}: invalid ${key} "${value.trim()}" (expected required: every page names a .${key})`);
        if (key === "person") person = "required";
        else if (key === "group") group = "required";
        else work = "required";
        continue;
      }
      if (line.startsWith("analyze:")) {
        analyze = line.slice(8).trim() !== "false";
        continue;
      }
      if (line.startsWith("bg-prompt:")) {
        bgPrompt = text.slice(10).trim().replace(/^["']|["']$/g, "");
        continue;
      }
      if (line.startsWith("defaultIcon:") && !raw.startsWith(" ")) {
        defaultIcon = parseIconRef(line.slice(12), `${fileName}:${lineNum}`);
        continue;
      }
      if (line.startsWith("icon:") && !raw.startsWith(" ")) {
        warnings.push(`${fileName}:${lineNum}: deprecated "icon:" \u2014 use "defaultIcon:" instead`);
        defaultIcon = parseIconRef(line.slice(5), `${fileName}:${lineNum}`);
        continue;
      }
      if (line.startsWith("slot ")) {
        closeBlocks(lineNum);
        const slotId = line.slice(5).trim();
        if (!isSlotIdShape(slotId)) throw new Error(`${fileName}:${lineNum}: invalid slot id "${slotId}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (isReservedSlotName(slotId)) throw new Error(`${fileName}:${lineNum}: "${slotId}" can't name a slot, the composition language reads it as a keyword`);
        currentSlot = { id: slotId, samples: [], typography: {} };
        slotLine = lineNum;
        slotLines.set(slotId, lineNum);
        continue;
      }
      if (inMultiLineValue && currentSlot) {
        if (raw.startsWith("    ")) {
          currentSlot.value = currentSlot.value ? `${currentSlot.value}
${text}` : text;
          currentSlot.samples = [currentSlot.value];
          continue;
        }
        inMultiLineValue = false;
      }
      if (inMultiLineSamples && currentSlot) {
        const baseIndent = inMultiLineSamples === "list" ? 6 : 4;
        const contIndent = baseIndent + 2;
        const isVariantLine = raw.length >= baseIndent && raw.slice(0, baseIndent) === " ".repeat(baseIndent) && raw[baseIndent] === "-" && raw[baseIndent + 1] === " ";
        const isContLine = raw.length > contIndent && raw.slice(0, contIndent) === " ".repeat(contIndent) && raw[contIndent] !== "-";
        if (isVariantLine) {
          const text2 = raw.slice(baseIndent + 2).trim();
          if (!text2) throw new Error(`${fileName}:${lineNum}: empty sample variant`);
          currentSlot.samples.push(text2);
          continue;
        }
        if (isContLine && currentSlot.samples.length > 0) {
          const text2 = raw.slice(contIndent).trim();
          if (!text2) throw new Error(`${fileName}:${lineNum}: empty sample continuation line`);
          currentSlot.samples[currentSlot.samples.length - 1] += "\n" + text2;
          continue;
        }
        inMultiLineSamples = false;
      }
      if (raw.startsWith("    ") && currentSlot && (inOverrideBlock || inListBlock)) {
        const prop = line;
        if (inOverrideBlock) {
          if (!currentSlot.typographyRef) throw new Error(`${fileName}:${lineNum}: "override:" block requires "typography:" on the slot`);
          if (!currentSlot.typographyOverrides) currentSlot.typographyOverrides = {};
          if (prop.startsWith("weight:")) {
            const n = parseInt(prop.slice(7).trim(), 10);
            if (isNaN(n) || n < 1 || n > 999) throw new Error(`${fileName}:${lineNum}: invalid weight "${prop.slice(7).trim()}"`);
            currentSlot.typographyOverrides.weight = n;
            continue;
          }
          if (prop.startsWith("size:")) {
            const n = parseFloat(prop.slice(5).trim());
            if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid size "${prop.slice(5).trim()}"`);
            currentSlot.typographyOverrides.size = n;
            continue;
          }
          if (prop.startsWith("lineHeight:")) {
            const n = parseLineHeight(prop.slice(11).replace(/\s+#.*$/, ""));
            if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid lineHeight "${prop.slice(11).trim()}"`);
            currentSlot.typographyOverrides.lineHeight = n;
            continue;
          }
          if (prop.startsWith("letterSpacing:")) {
            const n = parseFloat(prop.slice(14).trim());
            if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid letterSpacing "${prop.slice(14).trim()}"`);
            currentSlot.typographyOverrides.letterSpacing = n;
            continue;
          }
          if (prop.startsWith("opsz:")) {
            const n = parseFloat(prop.slice(5).trim());
            if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid opsz "${prop.slice(5).trim()}"`);
            currentSlot.typographyOverrides.opsz = n;
            continue;
          }
          if (prop === "italic" || prop === "italic: true") {
            currentSlot.typographyOverrides.italic = true;
            continue;
          }
          if (prop === "italic: false") {
            currentSlot.typographyOverrides.italic = false;
            continue;
          }
          if (prop === "uppercase" || prop === "uppercase: true") {
            currentSlot.typographyOverrides.uppercase = true;
            continue;
          }
          if (prop === "uppercase: false") {
            currentSlot.typographyOverrides.uppercase = false;
            continue;
          }
          if (prop === "hyphenate" || prop === "hyphenate: true") {
            currentSlot.typographyOverrides.hyphenate = true;
            continue;
          }
          if (prop === "hyphenate: false") {
            currentSlot.typographyOverrides.hyphenate = false;
            continue;
          }
          if (prop === "hyphenate: fit") {
            currentSlot.typographyOverrides.hyphenate = "fit";
            continue;
          }
          if (prop === "autofit: none" || prop === "autofit:none") {
            currentSlot.typographyOverrides.autofitMin = -1;
            currentSlot.typographyOverrides.autofitMax = -1;
            continue;
          }
          if (prop.startsWith("autofit-min:")) {
            const n = parseFloat(prop.slice(12).trim());
            if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid autofit-min "${prop.slice(12).trim()}"`);
            currentSlot.typographyOverrides.autofitMin = n;
            continue;
          }
          if (prop.startsWith("autofit-max:")) {
            const n = parseFloat(prop.slice(12).trim());
            if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid autofit-max "${prop.slice(12).trim()}"`);
            currentSlot.typographyOverrides.autofitMax = n;
            continue;
          }
          if (prop.startsWith("trim:")) {
            const raw2 = prop.slice(5).trim(), v = parseTextTrim(raw2);
            if (!v) throw new Error(`${fileName}:${lineNum}: invalid trim "${raw2}" \u2014 expected cap, side, cap side or none`);
            currentSlot.typographyOverrides.trim = v;
            continue;
          }
          if (prop.startsWith("wrap:")) {
            const v = prop.slice(5).trim();
            if (v !== "balance" && v !== "none") throw new Error(`${fileName}:${lineNum}: invalid wrap "${v}" \u2014 expected balance or none`);
            currentSlot.typographyOverrides.wrap = v;
            continue;
          }
          if (prop.startsWith("balance-shrink:")) {
            const v = prop.slice(15).trim();
            const n = parseBalanceShrink(v);
            if (n === void 0) throw new Error(`${fileName}:${lineNum}: invalid balance-shrink "${v}" \u2014 expected a percentage from 0% to 15%`);
            currentSlot.typographyOverrides.balanceShrink = n;
            continue;
          }
          if (prop.startsWith("textAlign:")) {
            const v = prop.slice(10).trim();
            if (v !== "left" && v !== "center" && v !== "right" && v !== "justify") {
              throw new Error(`${fileName}:${lineNum}: invalid textAlign "${v}" \u2014 expected left, center, right, or justify`);
            }
            currentSlot.typographyOverrides.textAlign = v;
            continue;
          }
          throw new Error(`${fileName}:${lineNum}: unknown override property "${prop}"`);
        }
        if (inListBlock) {
          if (prop.startsWith("maxItems:")) {
            const n = parseInt(prop.slice(9).trim(), 10);
            if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid maxItems "${prop.slice(9).trim()}"`);
            currentSlot.maxItems = n;
            continue;
          }
          if (prop.startsWith("maxLength:")) {
            const n = parseInt(prop.slice(10).trim(), 10);
            if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid maxLength "${prop.slice(10).trim()}"`);
            currentSlot.maxLength = n;
            continue;
          }
          if (prop.startsWith("samples:")) {
            legacySamplesLine ||= lineNum;
            const raw2 = prop.slice(8).trim();
            if (!raw2) {
              currentSlot.samples = [];
              inMultiLineSamples = "list";
              continue;
            }
            currentSlot.samples = raw2.split("|").map((s) => s.trim().replace(/\\n/g, "\n"));
            continue;
          }
          if (prop.startsWith("marker:")) {
            const m = prop.slice(7).trim();
            if (m !== "none" && m !== "counter" && m !== "icon") throw new Error(`${fileName}:${lineNum}: invalid marker "${m}" \u2014 must be "none", "counter" or "icon"`);
            currentSlot.marker = m;
            continue;
          }
          if (prop.startsWith("defaultIcon:")) {
            currentSlot.defaultIcon = parseIconRef(prop.slice(12), `${fileName}:${lineNum}`);
            continue;
          }
          if (prop === "icons: true" || prop === "icons:true") {
            warnings.push(`${fileName}:${lineNum}: deprecated "icons: true" \u2014 use "marker: counter" or "marker: icon"`);
            currentSlot.marker = currentSlot.marker ?? "counter";
            continue;
          }
          if (prop === "icons: false" || prop === "icons:false") {
            warnings.push(`${fileName}:${lineNum}: deprecated "icons: false" \u2014 use "marker: none"`);
            currentSlot.marker = currentSlot.marker ?? "none";
            continue;
          }
          if (prop === "iconOnly: true" || prop === "iconOnly:true") {
            currentSlot.iconOnly = true;
            continue;
          }
          if (prop.startsWith("iconGap:")) {
            const n = parseFloat(prop.slice(8).trim());
            if (isNaN(n) || n < 0) throw new Error(`${fileName}:${lineNum}: invalid iconGap "${prop.slice(8).trim()}"`);
            currentSlot.iconGap = n;
            continue;
          }
          if (prop.startsWith("iconSize:")) {
            const n = parseFloat(prop.slice(9).trim());
            if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid iconSize "${prop.slice(9).trim()}"`);
            currentSlot.iconSize = n;
            continue;
          }
          if (prop.startsWith("itemGap:")) {
            const n = parseFloat(prop.slice(8).trim());
            if (isNaN(n) || n < 0) throw new Error(`${fileName}:${lineNum}: invalid itemGap "${prop.slice(8).trim()}"`);
            currentSlot.itemGap = n;
            continue;
          }
          if (prop.startsWith("direction:")) {
            const d = prop.slice(10).trim();
            if (d !== "vertical" && d !== "horizontal") throw new Error(`${fileName}:${lineNum}: invalid list direction "${d}" \u2014 must be "vertical" or "horizontal"`);
            currentSlot.listDirection = d;
            continue;
          }
          if (prop.startsWith("columns:")) {
            const n = Number(prop.slice(8).trim());
            if (!Number.isInteger(n) || n < 1 || n > 6) throw new Error(`${fileName}:${lineNum}: invalid columns "${prop.slice(8).trim()}" \u2014 must be 1 to 6`);
            currentSlot.listColumns = n;
            continue;
          }
          if (prop.startsWith("labels:")) {
            const l = prop.slice(7).trim();
            if (l !== "none" && l !== "above" && l !== "below") throw new Error(`${fileName}:${lineNum}: invalid labels "${l}" \u2014 must be "none", "above" or "below"`);
            currentSlot.listLabels = l;
            continue;
          }
          if (prop.startsWith("labelSize:")) {
            const n = parseFloat(prop.slice(10).trim());
            if (isNaN(n) || n <= 0 || n > 1) throw new Error(`${fileName}:${lineNum}: invalid labelSize "${prop.slice(10).trim()}" \u2014 must be above 0 and at most 1`);
            currentSlot.labelSize = n;
            continue;
          }
          if (prop.startsWith("divider:")) {
            const d = prop.slice(8).trim();
            if (d !== "none" && d !== "hairline") throw new Error(`${fileName}:${lineNum}: invalid list divider "${d}" \u2014 must be "none" or "hairline"`);
            currentSlot.listDivider = d;
            continue;
          }
          throw new Error(`${fileName}:${lineNum}: unknown list property "${prop}"`);
        }
      }
      if (raw.startsWith("  ") && currentSlot) {
        const prop = line;
        if (prop === "override:") {
          if (!currentSlot.typographyRef) throw new Error(`${fileName}:${lineNum}: "override:" block requires "typography:" on the slot`);
          inOverrideBlock = true;
          inListBlock = false;
          continue;
        }
        if (prop.startsWith("type:")) {
          const t = prop.slice(5).trim();
          if (t !== "text" && t !== "list") throw new Error(`${fileName}:${lineNum}: invalid slot type "${t}" \u2014 must be "text" or "list"`);
          currentSlot.slotType = t;
          inListBlock = t === "list";
          inOverrideBlock = false;
          continue;
        }
        inOverrideBlock = false;
        inListBlock = false;
        inMultiLineSamples = false;
        if (prop.startsWith("label:")) {
          currentSlot.label = prop.slice(6).trim();
          continue;
        }
        if (prop.startsWith("value:")) {
          const val = prop.slice(6).trim();
          if (!val) {
            currentSlot.value = "";
            inMultiLineValue = true;
            continue;
          }
          currentSlot.value = val;
          currentSlot.samples = [val];
          continue;
        }
        if (prop.startsWith("samples:")) {
          legacySamplesLine ||= lineNum;
          const raw2 = prop.slice(8).trim();
          if (!raw2) {
            currentSlot.samples = [];
            inMultiLineSamples = "slot";
            continue;
          }
          currentSlot.samples = raw2.split("|").map((s) => s.trim().replace(/\\n/g, "\n"));
          continue;
        }
        if (prop.startsWith("maxLength:")) {
          const n = parseInt(prop.slice(10).trim(), 10);
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid maxLength "${prop.slice(10).trim()}"`);
          currentSlot.maxLength = n;
          continue;
        }
        if (prop.startsWith("words:") || prop.startsWith("sentences:")) {
          const key = prop.startsWith("words:") ? "words" : "sentences";
          const v = prop.slice(key.length + 1).trim();
          const m = v.match(/^(\d+)(?:\.\.(\d+))?$/);
          const range = m ? { min: parseInt(m[1], 10), max: parseInt(m[2] ?? m[1], 10) } : null;
          if (!range || range.min <= 0 || range.max < range.min) throw new Error(`${fileName}:${lineNum}: invalid ${key} "${v}" \u2014 expected N or MIN..MAX`);
          currentSlot[key] = range;
          continue;
        }
        if (prop.startsWith("typography:")) {
          currentSlot.typographyRef = prop.slice(11).trim();
          continue;
        }
        if (prop.startsWith("color:")) {
          currentSlot.colorRef = prop.slice(6).trim();
          continue;
        }
        if (prop.startsWith("scrim:")) {
          const value = prop.slice(6).trim();
          if (value !== "none" && value !== "paragraph" && value !== "line") throw new Error(`${fileName}:${lineNum}: invalid slot scrim "${value}" (expected none, paragraph or line)`);
          currentSlot.scrim = value;
          continue;
        }
        if (prop === "editable" || prop === "editable: true" || prop === "editable:true") {
          currentSlot.editable = true;
          continue;
        }
        if (prop === "editable: false" || prop === "editable:false") {
          currentSlot.editable = false;
          continue;
        }
        if (prop === "write-in: true") {
          currentSlot.writeIn = true;
          continue;
        }
        if (prop.startsWith("fit:")) {
          const v = prop.slice(4).trim();
          if (!/^[a-z0-9-]+$/.test(v)) throw new Error(`${fileName}:${lineNum}: invalid slot fit "${v}" \u2014 expected the name of a role`);
          currentSlot.fit = v;
          continue;
        }
        if (prop.startsWith("breaks:")) {
          const v = prop.slice(7).trim();
          if (v !== "name" && v !== "text") throw new Error(`${fileName}:${lineNum}: invalid slot breaks "${v}" \u2014 expected name or text`);
          currentSlot.breaks = v;
          continue;
        }
        if (prop.startsWith("font:")) {
          const value = prop.slice(5).trim();
          const lastSpace = value.lastIndexOf(" ");
          if (lastSpace === -1) throw new Error(`${fileName}:${lineNum}: font must be "FAMILY WEIGHT" (e.g. "Die Grotesk 800")`);
          const familyName = value.slice(0, lastSpace);
          const weight = parseInt(value.slice(lastSpace + 1), 10);
          if (isNaN(weight) || weight < 1 || weight > 999) throw new Error(`${fileName}:${lineNum}: invalid font weight "${value.slice(lastSpace + 1)}"`);
          currentSlot.typography.fontFamily = resolveFontFamily(familyName);
          currentSlot.typography.fontWeight = weight;
          continue;
        }
        if (prop.startsWith("size:")) {
          const n = parseFloat(prop.slice(5).trim());
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid size "${prop.slice(5).trim()}"`);
          currentSlot.typography.fontSizeBase = n;
          continue;
        }
        if (prop.startsWith("align:")) {
          continue;
        }
        if (prop.startsWith("lineHeight:")) {
          const n = parseLineHeight(prop.slice(11).replace(/\s+#.*$/, ""));
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid lineHeight "${prop.slice(11).trim()}"`);
          currentSlot.typography.lineHeight = n;
          continue;
        }
        if (prop.startsWith("letterSpacing:")) {
          const n = parseFloat(prop.slice(14).trim());
          if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid letterSpacing "${prop.slice(14).trim()}"`);
          currentSlot.typography.letterSpacing = n;
          continue;
        }
        if (prop.startsWith("opsz:")) {
          const n = parseFloat(prop.slice(5).trim());
          if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid opsz "${prop.slice(5).trim()}"`);
          currentSlot.typography.opticalSize = n;
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: unknown slot property "${prop}"`);
      }
      throw new Error(`${fileName}:${lineNum}: unexpected "${line}"`);
    }
  });
  closeBlocks(lines.length);
  if (!id) {
    if (firstHashText) {
      warnings.push(`${fileName}: deprecated \u2014 add "id: ${firstHashText}" line (first # line used as fallback id)`);
      id = firstHashText;
    } else {
      if (!failedKey("id")) report(`${fileName}: missing purpose id (add "id:" line)`);
    }
  }
  if (!compositions && !failedKey("compositions")) report(`${fileName}: missing "compositions:" line`);
  if (!name) {
    name = id.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }
  if (contextLines.length > 0 && !context) {
    context = contextLines.join("\n").trim();
  }
  for (const it of items) {
    for (const slotId of it.slots) {
      if (!slots.some((s) => s.id === slotId)) throw new Error(`${fileName}:${it.line}: item "${it.id}" names slot "${slotId}", which the purpose does not declare`);
      const other = items.find((o) => o !== it && o.slots.includes(slotId));
      if (other || it.slots.indexOf(slotId) !== it.slots.lastIndexOf(slotId)) throw new Error(`${fileName}:${it.line}: slot "${slotId}" stands in more than one item`);
    }
  }
  const parsedItems = items.map(({ line: _line, ...it }) => it);
  const parsedExamples = resolveExamples(examples, slots, slotLines, legacySamplesLine, fileName, warnings, parsedItems);
  return { id, name, description, preferredCompositions: compositions, ...use ? { use } : {}, slots, ...parsedItems.length ? { items: parsedItems } : {}, density, palette, scope, context, voice, defaultLogo, photos, defaultVideo, illustrations, camera, cameraFacing, ...scrim ? { scrim } : {}, framing, goal, ...person ? { person } : {}, ...group ? { group } : {}, ...work ? { work } : {}, analyze, defaultIcon, bgPrompt, examples: parsedExamples, warnings };
}
function resolveExamples(examples, slots, slotLines, legacySamplesLine, fileName, warnings, items = []) {
  const byId = new Map(slots.map((s) => [s.id, s]));
  const itemOf = (slotId) => items.find((it) => it.slots.includes(slotId));
  const contentSlots = slots.filter((s) => !s.value && !s.iconOnly && !s.writeIn && s.id !== "credit");
  if (examples.length > 0) {
    if (legacySamplesLine) report(`${fileName}:${legacySamplesLine}: slot "samples:" next to "example" blocks \u2014 move the texts into the examples`);
    for (const ex of examples) attempt(() => {
      const at = (key) => `${fileName}:${ex.keyLines[key] ?? ex.line}`;
      const filled = Object.keys(ex.texts);
      if (filled.length === 0 && !ex.items?.length && !failedWithin(ex.line, ex.line + Object.keys(ex.keyLines).length + 1)) throw new Error(`${fileName}:${ex.line}: example without slot texts`);
      for (const slotId of filled) {
        const item = itemOf(slotId);
        if (item) throw new Error(`${at(slotId)}: slot "${slotId}" belongs to item "${item.id}": write it in a "${item.id}" block`);
      }
      for (const entry of ex.items ?? []) {
        const item = items.find((it) => it.id === entry.item);
        if (!item) throw new Error(`${fileName}:${ex.line}: example lists an item "${entry.item}", which the purpose does not declare${items.length ? ` (it has ${items.map((it) => it.id).join(", ")})` : ""}`);
        for (const slotId of Object.keys(entry.texts)) {
          if (!item.slots.includes(slotId)) throw new Error(`${fileName}:${ex.line}: item "${item.id}" has no slot "${slotId}" (its slots: ${item.slots.join(" ")})`);
        }
      }
      for (const [slotId, target] of [...filled.map((id) => [id, ex.texts]), ...(ex.items ?? []).flatMap((e) => Object.keys(e.texts).map((id) => [id, e.texts]))]) {
        const slot = byId.get(slotId);
        if (!slot) throw new Error(`${at(slotId)}: example fills slot "${slotId}", which the purpose does not declare`);
        if (slot.value) throw new Error(`${at(slotId)}: slot "${slotId}" has a fixed value and takes no example text`);
        if (slot.slotType === "list") target[slotId] = target[slotId].replace(/\n{2,}/g, "\n");
        const text = target[slotId];
        if (text.split("\n").some((l) => SAMPLE_WINDOW_MARKER.test(l))) throw new Error(`${at(slotId)}: window marker in example text \u2014 use "when:" on the example`);
        if (slot.slotType === "list") {
          text.split("\n").forEach((item, i) => {
            const { icon } = parseListItem(item);
            if (icon && slot.marker !== "icon") throw new Error(`${at(slotId)}: slot "${slotId}": item "${item}" names an icon, but the list has no "marker: icon"`);
            const continues = i > 0 && !(slot.listColumns && slot.listColumns > 1);
            if ((slot.listLabels === "above" || slot.listLabels === "below") && !continues && !splitLabelledItem(item).label) throw new Error(`${at(slotId)}: slot "${slotId}": item "${item}" needs a label ("Label: value") for "labels: ${slot.listLabels}"`);
          });
        }
      }
    }, ex.line);
    for (const slot of contentSlots) {
      if (!examples.some((ex) => ex.texts[slot.id] || ex.items?.some((e) => e.texts[slot.id])) && !failedKey(slot.id)) report(`${fileName}: slot "${slot.id}" is filled by no example`, slotLines.get(slot.id));
    }
    return examples.map(({ line: _line, keyLines: _keyLines, ...ex }) => ex.items ? { ...ex, items: ex.items.map(({ item, texts }) => ({ item, texts })) } : ex);
  }
  for (const slot of contentSlots) {
    if (slot.samples.length === 0 && !failedKey("value") && !failedKey("example")) report(`${fileName}: slot "${slot.id}" has no text \u2014 add "example" blocks or a "value:"`, slotLines.get(slot.id));
  }
  if (!legacySamplesLine) return [];
  warnings.push(`${fileName}:${legacySamplesLine}: deprecated slot "samples:" \u2014 write whole pages as "example" blocks`);
  const sampled = slots.filter((s) => !s.value && s.samples.length > 0);
  const count = Math.max(...sampled.map((s) => s.samples.length));
  return Array.from({ length: count }, (_, i) => {
    const texts = {};
    let when;
    for (const slot of sampled) {
      const idx = i % slot.samples.length;
      texts[slot.id] = slot.samples[idx];
      when ??= slot.sampleWindows?.[idx];
    }
    return { texts, ...when ? { when } : {}, legacy: true };
  });
}
function checkPurpose(purpose, facts, fileName) {
  const problems = [];
  const names = facts.time ? timeEntryNames(facts.time) : [];
  purpose.examples.forEach((ex, i) => {
    if (facts.time !== void 0 && ex.when && !names.includes(ex.when)) problems.push(`${fileName}: example ${i + 1}: when "${ex.when}" is not in the .time${facts.time ? "" : " (the brand has no .time)"}`);
    if (facts.works && ex.work && !facts.works.some((w) => w.id === ex.work)) problems.push(`${fileName}: example ${i + 1}: work "${ex.work}" does not exist`);
  });
  return problems;
}

// parser/textMark.ts
var TEXT_PARTS = ["before", "mark", "after"];
var MARK = /==(?=[^\s=])([^=]*?[^\s=])==/g;
function unmarkedText(text) {
  return text.replace(MARK, "$1");
}
function markCount(text) {
  return [...text.matchAll(MARK)].length;
}
function markedText(text) {
  const m = [...text.matchAll(MARK)][0];
  if (!m) return void 0;
  return { before: text.slice(0, m.index).trim(), mark: m[1], after: text.slice(m.index + m[0].length).trim() };
}

// parser/compositionParser.ts
var ILLUSTRATION_ANCHORS = /* @__PURE__ */ new Set([
  "top-left",
  "top-center",
  "top-right",
  "center-left",
  "center",
  "center-right",
  "bottom-left",
  "bottom-center",
  "bottom-right"
]);
var ITEMS_WORDS = /* @__PURE__ */ new Set(["across", "down", "columns", "gap", "balance", "rule", "break", "photo", "cutout"]);
function readItems(words, at) {
  const items = [];
  while (words.length && !ITEMS_WORDS.has(words[0])) {
    const w = words.shift();
    if (!/^[a-z][a-z0-9-]*$/.test(w)) throw new Error(`${at}: items needs the names of items of the purpose, got "${w}"`);
    if (items.includes(w)) throw new Error(`${at}: items names "${w}" twice`);
    items.push(w);
  }
  if (!items.length) throw new Error(`${at}: items needs the names of items of the purpose ("items step across columns 1-4 5-8")`);
  const out = { items, order: "down" };
  const said = /* @__PURE__ */ new Set();
  const lines = (w, what) => {
    const m = w?.match(/^(\d+)l$/);
    if (!m) throw new Error(`${at}: invalid ${what} "${w ?? ""}" (expected a count of lines, e.g. "1l")`);
    return Number(m[1]);
  };
  while (words.length) {
    const w = words.shift();
    const key = w === "down" || w === "across" ? "order" : w === "cutout" || w === "photo" ? "picture" : w;
    if (said.has(key)) throw new Error(`${at}: items: "${w}" says the ${key} a second time`);
    said.add(key);
    switch (w) {
      case "down":
      case "across":
        out.order = w;
        break;
      case "columns": {
        const cols = [];
        while (/^\d+(-\d+)?$/.test(words[0] ?? "")) {
          const [a, b = a] = words.shift().split("-").map(Number);
          if (a < 1 || b < a || cols.length && a <= cols[cols.length - 1][1]) throw new Error(`${at}: columns overlap or run backwards (counted from 1, each starts after the one before ends)`);
          cols.push([a, b]);
        }
        if (cols.length < 2) throw new Error(`${at}: columns needs two or more, side by side, e.g. "columns 1-4 5-8" (one column is the cells)`);
        out.columns = cols;
        break;
      }
      case "gap":
        out.gap = { within: lines(words.shift(), "gap"), between: lines(words.shift(), "gap") };
        break;
      case "balance": {
        const v = words.shift();
        if (v !== "rows" && v !== "columns") throw new Error(`${at}: invalid balance "${v ?? ""}" (expected "rows" or "columns")`);
        out.balance = v;
        break;
      }
      case "rule": {
        const mm = words.shift()?.match(/^(\d+(?:\.\d+)?)mm$/), space = words.shift();
        const l = space?.match(/^(\d+)l$/), x = space?.match(/^(\d+(?:\.\d+)?)x$/);
        if (!mm || !(Number(mm[1]) > 0) || !(l || x && Number(x[1]) > 0)) throw new Error(`${at}: invalid rule (expected its thickness and the space below it, e.g. "rule 0.8mm 0.5x" or "rule 0.5mm 1l")`);
        out.rule = l ? { mm: Number(mm[1]), spaceX: 0, spaceL: Number(l[1]) } : { mm: Number(mm[1]), spaceX: Number(x[1]) };
        break;
      }
      case "break": {
        const v = words.shift();
        if (v !== "entries" && v !== "lines") throw new Error(`${at}: invalid break "${v ?? ""}" (expected "entries" or "lines")`);
        out.break = v;
        break;
      }
      case "photo": {
        if (words.shift() !== "item") throw new Error(`${at}: in an items element "photo item" shows each item's own photo`);
        out.picture = { kind: "photo" };
        break;
      }
      case "cutout": {
        const item = words.shift(), n = words.shift(), unit = words.shift();
        if (item !== "item" || !/^\d+$/.test(n ?? "") || !(Number(n) >= 1) || !/^fields?$/.test(unit ?? "")) throw new Error(`${at}: invalid cut-out (expected "cutout item N fields [left|center|right]": each item's own photo, standing on N fields at its head)`);
        const h = ["left", "center", "right"].includes(words[0]) ? words.shift() : "left";
        out.picture = { kind: "cutout", fields: Number(n), h };
        break;
      }
      default:
        throw new Error(`${at}: items: unexpected "${w}"`);
    }
  }
  if (out.order === "across" && out.balance) throw new Error(`${at}: "across" sets the items in rows already, it takes no "balance"`);
  if ((out.order === "across" || out.balance === "rows") && out.break) throw new Error(`${at}: no item breaks in rows, drop "break ${out.break}"`);
  return out;
}
function itemsWithin(e, at) {
  if (e.kind !== "items" || !e.cols[0]) return;
  const out = e.columns?.find(([a, b]) => a < e.cols[0] || b > e.cols[1]);
  if (out) throw new Error(`${at}: items "${e.name}": column ${out.join("-")} lies outside its cells (columns ${e.cols.join("-")})`);
  if (e.picture?.kind === "cutout" && e.picture.fields >= e.fields[1] - e.fields[0] + 1) throw new Error(`${at}: items "${e.name}": a cut-out of ${e.picture.fields} fields leaves its text none of the ${e.fields[1] - e.fields[0] + 1}`);
}
var GRID_RULES = ["columns", "lines", "cells", "overlap", "fold"];
function readGridSize(words, at) {
  const bad = () => {
    throw new Error(`${at}: invalid size "${words.join(" ")}" (expected "fit", "fit fold gap", "caps N field(s)" or "caps Nl")`);
  };
  const first = words.shift();
  if (first === "fit") {
    if (words[0] !== "fold") return { kind: "fit" };
    if (words[1] !== "gap") {
      words.unshift("fit");
      bad();
    }
    words.splice(0, 2);
    return { kind: "fit", foldGap: true };
  }
  if (first !== "caps") {
    words.unshift(first ?? "");
    bad();
  }
  const lines = words[0]?.match(/^(\d+)l$/);
  if (lines && Number(lines[1]) >= 1) {
    words.shift();
    return { kind: "caps", n: Number(lines[1]), unit: "lines" };
  }
  if (/^\d+$/.test(words[0] ?? "") && Number(words[0]) >= 1 && /^fields?$/.test(words[1] ?? "")) {
    const n = Number(words[0]);
    words.splice(0, 2);
    return { kind: "caps", n, unit: "fields" };
  }
  words.unshift("caps");
  return bad();
}
var flipped = (side) => side === "left" ? "right" : side === "right" ? "left" : side === "top" ? "bottom" : side === "bottom" ? "top" : side;
function readElement(rest, at, before) {
  const form = 'expected "on A-B / C-D: photo KEY | cutout KEY | color NAME | mark NAME | text SLOT ... | items NAME ... | logo" or "on mirror|turn [facing] NAME: ..."';
  const mirrored = rest.match(/^(mirror|turn)\s+(facing\s+)?([^\s:]+)\s*:\s*(.+)$/);
  const m = mirrored ? void 0 : rest.match(/^(\d+(?:-\d+)?)\s*\/\s*(\d+(?:-\d+)?)\s*:\s*(.+)$/);
  if (!mirrored && !m) throw new Error(`${at}: invalid element "on ${rest}" (${form})`);
  const earlier = (name, what) => {
    const found = before.find((e) => e.name === name);
    if (!found) throw new Error(`${at}: ${what} names an element written before it, got "${name ?? ""}"`);
    return found;
  };
  const range = (v, what) => {
    const [a, b = a] = v.split("-").map(Number);
    if (a < 1 || b < a) throw new Error(`${at}: invalid ${what} "${v}" (counted from 1, ascending)`);
    return [a, b];
  };
  const how = mirrored?.[1], isFacing = !!mirrored?.[2];
  const of = mirrored && !isFacing ? earlier(mirrored[3], `"on ${how}"`) : void 0;
  if (of?.center?.x || of?.center?.y && how === "turn") throw new Error(`${at}: "on ${how} ${of.name}": it is centred on a line, it has no cells to ${how}`);
  const cells = mirrored ? { cols: [0, 0], fields: [0, 0], [how]: mirrored[3], ...isFacing ? { facing: true } : {} } : { cols: range(m[1], "columns"), fields: range(m[2], "fields") };
  const words = (mirrored ? mirrored[4] : m[3]).trim().split(/\s+/);
  const kind = words.shift();
  let as;
  const asAt = words.indexOf("as");
  if (asAt !== -1) {
    if (asAt !== words.length - 2) throw new Error(`${at}: "as NAME" stands last in an element's line`);
    as = words[asAt + 1];
    words.splice(asAt);
  }
  let breaks;
  const breaksAt = words.indexOf("breaks");
  if (breaksAt !== -1) {
    const named2 = words.splice(breaksAt).slice(1);
    const unknown = named2.find((w) => !GRID_RULES.includes(w));
    if (!named2.length || unknown !== void 0) throw new Error(`${at}: "breaks" names the rules an element breaks on purpose (${GRID_RULES.join(", ")}), got "${unknown ?? ""}"${unknown === "print-area" ? ": what the printer takes no ink on can't be declared away" : ""}`);
    if (new Set(named2).size !== named2.length) throw new Error(`${at}: "breaks" names a rule twice`);
    breaks = named2;
  }
  const center = {}, focusOn = {};
  for (const [word, into] of [["center", center], ["focus", focusOn]]) for (const axis of ["x", "y"]) {
    const key = `${word}-${axis}`, i = words.indexOf(key);
    if (i === -1) continue;
    const first = words[i + 1];
    if (first === "between" && key === "center-y") {
      const names = words.slice(i + 2, i + 4);
      if (names.length < 2 || !names.every((n) => /^[a-z][a-z0-9-]*$/.test(n))) throw new Error(`${at}: "center-y between A B" names two slots or elements`);
      center.y = { between: names };
      words.splice(i, 4);
      continue;
    }
    if (first === "page" || first === "fold" && axis === "x") {
      into[axis] = first;
      words.splice(i, 2);
      continue;
    }
    const sides = axis === "x" ? ["left", "right", "center", "focus"] : ["top", "foot", "center", "focus"], side = words[i + 2];
    const target = earlier(first, `"${key}"`);
    if (!sides.includes(side)) throw new Error(`${at}: "${key} ${first}" needs the line of it (${sides.join(", ")}), got "${side ?? ""}"`);
    if (side === "focus" && target.kind !== "photo" && target.kind !== "cutout") throw new Error(`${at}: "${key} ${first} focus": a ${target.kind} has no focus, a photo or a cutout has`);
    into[axis] = { element: target.name, at: side };
    words.splice(i, 3);
  }
  if ((focusOn.x || focusOn.y) && kind !== "photo") throw new Error(`${at}: "focus-x" and "focus-y" place a photo's picture in its cells, a ${kind} has none to place${kind === "cutout" ? ' ("center-x", "center-y" move it)' : ""}`);
  for (const axis of ["x", "y"]) if (center[axis] && focusOn[axis]) throw new Error(`${at}: "center-${axis}" moves the element, "focus-${axis}" its picture: say one of them`);
  const written = (k) => k === "text" || k === "items";
  let baseline, baselineFacing = false;
  const baselineAt = words.indexOf("baseline");
  if (baselineAt !== -1) {
    baselineFacing = words[baselineAt + 1] === "facing";
    const name = words[baselineAt + (baselineFacing ? 2 : 1)];
    const target = baselineFacing ? void 0 : earlier(name, '"baseline"');
    if (baselineFacing && !name) throw new Error(`${at}: "baseline facing" names an element of the facing page`);
    if (!written(kind) || target && !written(target.kind)) throw new Error(`${at}: "baseline" sets a text's first baseline, or items', on that of a text or items`);
    baseline = name;
    words.splice(baselineAt, baselineFacing ? 3 : 2);
  }
  let rows;
  const rowsAt = words.findIndex((w, i) => w === "rows" && words[i - 1] !== "balance");
  if (rowsAt !== -1) {
    if (words[rowsAt + 1] !== "facing" || !words[rowsAt + 2]) throw new Error(`${at}: expected "rows facing NAME": items whose rows start where those of the facing page's items NAME do`);
    if (kind !== "items") throw new Error(`${at}: "rows facing" sets the rows of items, a ${kind} has none`);
    rows = words[rowsAt + 2];
    words.splice(rowsAt, 3);
  }
  if ((center.x || center.y && kind !== "mark") && kind !== "photo" && kind !== "cutout" && kind !== "color") throw new Error(`${at}: "center-x" and "center-y" move a photo, a cutout or a color; a ${kind} stands on its cells`);
  const relations = { ...center.x || center.y ? { center } : {}, ...focusOn.x || focusOn.y ? { focusOn } : {}, ...baseline ? { baseline } : {}, ...baselineFacing ? { baselineFacing: true } : {}, ...rows ? { rows } : {}, ...breaks ? { breaks } : {} };
  const mirroredSide = () => {
    const h = of && "h" in of ? of.h : void 0;
    return h === void 0 ? void 0 : flipped(h);
  };
  const reflectedEnd = () => of && "v" in of && of.v && of.v !== "middle" ? how === "turn" ? flipped(of.v) : of.v : void 0;
  const sided = [];
  const said = (side) => {
    sided.push(side);
  };
  const id = (w, what) => {
    if (!w || !/^[a-z][a-z0-9-]*$/.test(w)) throw new Error(`${at}: ${kind} needs ${what} (lowercase letters, digits and hyphens), got "${w ?? ""}"`);
    return w;
  };
  const named = (name) => ({ name: as === void 0 ? name : id(as, 'a name after "as"'), ...cells, ...relations, ...isFacing && sided.length ? { sided: [...sided] } : {} });
  const done = () => {
    if (words.length) throw new Error(`${at}: ${kind}: unexpected "${words.join(" ")}"`);
  };
  const take = (...allowed) => {
    const i = words.findIndex((w) => allowed.includes(w));
    return i === -1 ? void 0 : words.splice(i, 1)[0];
  };
  if (words.includes("borderless") && kind !== "photo" && kind !== "color" && kind !== "mark") throw new Error(`${at}: "borderless" runs a photo, a color or a mark to the trim, a ${kind} stands on its cells`);
  const edgeless = () => {
    if (!take("borderless")) return {};
    if (center.x || center.y) throw new Error(`${at}: "borderless" runs the element's cells on the sheet's edge to the trim; "center-x" and "center-y" move it off them`);
    return { borderless: true };
  };
  const ownColor = () => {
    const i = words.indexOf("color");
    if (i === -1) return void 0;
    const color = id(words[i + 1], 'a brand colour after "color"');
    words.splice(i, 2);
    return color;
  };
  const ownSize = () => {
    const i = words.indexOf("size");
    if (i === -1) return {};
    const word = words[i + 1], n = word?.match(/^(\d+(?:\.\d+)?)x$/);
    if (!(n && Number(n[1]) > 0) && !(kind === "logo" && word === "logo")) throw new Error(`${at}: invalid size "${word ?? ""}" (expected a height in x, "size 4x"${kind === "logo" ? ', or "size logo"' : ""})`);
    words.splice(i, 2);
    return { size: n ? Number(n[1]) : "logo" };
  };
  switch (kind) {
    case "photo": {
      const photo = id(words.shift(), "a photo key");
      const borderless = edgeless();
      done();
      return { ...named(photo), kind, photo, ...borderless };
    }
    case "cutout": {
      const photo = id(words.shift(), "a photo key");
      const own = take("left", "center", "right");
      if (own) said("h");
      const h = own ?? mirroredSide() ?? "left";
      done();
      return { ...named(photo), kind, photo, h };
    }
    case "color": {
      const color = id(words.shift(), "a brand colour");
      const borderless = edgeless();
      done();
      return { ...named(color), kind, color, ...borderless };
    }
    case "logo": {
      const color = ownColor(), size = ownSize();
      const ownV = take("top", "bottom"), ownH = take("left", "center", "right");
      if (ownV) said("v");
      if (ownH) said("h");
      const v = ownV ?? reflectedEnd() ?? "top", h = ownH ?? mirroredSide() ?? "left";
      done();
      return { ...named("logo"), kind, v, h, ...color ? { color } : {}, ...size };
    }
    case "mark": {
      const mark = id(words.shift(), "a drawing of the brand");
      const color = ownColor(), size = ownSize(), borderless = edgeless();
      const ownV = take("top", "bottom"), ownH = take("left", "center", "right");
      if (ownV) said("v");
      if (ownH) said("h");
      if (size.size && borderless.borderless) throw new Error(`${at}: a mark is "borderless" or has its size, not both`);
      if (center.y && ownV) throw new Error(`${at}: "center-y" places the mark's middle, "${ownV}" its end: say one of them`);
      const v = ownV ?? reflectedEnd(), h = ownH ?? mirroredSide() ?? "center";
      done();
      return { ...named(mark), kind, mark, h, ...v ? { v } : {}, ...color ? { color } : {}, ...borderless, ...size };
    }
    case "text": {
      let inset;
      const i = words.indexOf("inset");
      if (i !== -1) {
        const n = words[i + 1]?.match(/^(\d+)l$/);
        if (!n || Number(n[1]) < 1) throw new Error(`${at}: invalid inset "${words[i + 1] ?? ""}" (expected a count of lines, e.g. "1l")`);
        inset = Number(n[1]);
        words.splice(i, 2);
      }
      let field;
      const inline = [];
      const mm = (w) => w?.match(/^(\d+(?:\.\d+)?)mm$/)?.[1];
      const nextField = () => words.findIndex((w, i2) => w === "field" && !/^\d/.test(words[i2 - 1] ?? ""));
      for (let f = nextField(); f !== -1; f = nextField()) {
        const own = mm(words[f + 2]) !== void 0, look = {};
        let n = 1;
        if (own) {
          if (!mm(words[f + 3])) throw new Error(`${at}: an inline field takes its width and height ("field date 40mm 10mm")`);
          n = 4;
        }
        for (; ; ) {
          const key = words[f + n], value = words[f + n + 1];
          if (key === "color" && look.color === void 0) look.color = id(value, 'a brand colour after "color"');
          else if (key === "ink" && look.ink === void 0) look.ink = id(value, 'a brand colour after "ink"');
          else if (key === "radius" && look.radiusMm === void 0) {
            if (!mm(value)) throw new Error(`${at}: invalid radius "${value ?? ""}" (expected millimetres, e.g. "1mm")`);
            look.radiusMm = Number(mm(value));
          } else break;
          n += 2;
        }
        if (own) {
          const slot = words[f + 1];
          if (!checkSlotName(slot, at)) throw new Error(`${at}: "${slot}" is no slot name (expected lowercase letters, digits and hyphens)`);
          if (inline.some((x) => x.slot === slot)) throw new Error(`${at}: field "${slot}" twice`);
          inline.push({ slot, widthMm: Number(mm(words[f + 2])), heightMm: Number(mm(words[f + 3])), ...look });
        } else {
          if (field) throw new Error(`${at}: "field" twice`);
          field = look;
        }
        words.splice(f, n);
      }
      const end = take("top", "middle", "bottom");
      if (end) said("v");
      if (field && end === "middle") throw new Error(`${at}: a field's text stands in its middle already, "field" takes no "middle"`);
      if (baseline && end) throw new Error(`${at}: "baseline" says where the text stands, it takes no "${end}"`);
      const v = end ?? (baseline ? void 0 : reflectedEnd()) ?? "top";
      const ownH = take("left", "center", "right");
      if (ownH) said("h");
      const h = ownH ?? (words.includes("fit") ? void 0 : mirroredSide()) ?? "left";
      const slots = [], gaps = [], set = [];
      let gap = null;
      while (words.length) {
        const w = words.shift();
        if (w === "role" || w === "size") {
          if (!slots.length || gap !== null) throw new Error(`${at}: "${w}" follows the slot it speaks of`);
          const of2 = set[slots.length - 1] ??= {};
          if (of2[w] !== void 0) throw new Error(`${at}: "${w}" twice for "${slots[slots.length - 1]}"`);
          if (w === "role") of2.role = id(words.shift(), 'a role after "role"');
          else of2.size = readGridSize(words, at);
          continue;
        }
        const n = w.match(/^(\d+)l$/);
        if (n) {
          if (!slots.length || gap !== null) throw new Error(`${at}: a distance stands between two slots, got "${w}"`);
          gap = Number(n[1]);
          continue;
        }
        const [slot, part, ...more] = w.split(".");
        if (more.length || part !== void 0 && !TEXT_PARTS.includes(part)) throw new Error(`${at}: invalid slot "${w}" (expected "SLOT" or "SLOT.${TEXT_PARTS.join("|")}")`);
        if (!checkSlotName(slot, at)) throw new Error(`${at}: "${w}" is no slot name (expected lowercase letters, digits and hyphens)`);
        if (slots.length) gaps.push(gap);
        if (slots.includes(slot)) throw new Error(`${at}: slot "${slot}" twice in one element`);
        slots.push(slot);
        set.push(part ? { part } : null);
        gap = null;
      }
      if (!slots.length || gap !== null) throw new Error(`${at}: text needs its slots, a distance only between two ("text title 2l lead")`);
      set.forEach((of2, i2) => {
        if (of2?.size?.kind !== "fit") return;
        if (slots.length > 1) throw new Error(`${at}: "size fit" fills the element's columns, "${slots[i2]}" stands alone in it`);
        if (h !== "left") throw new Error(`${at}: "size fit" spans the columns, it takes no side`);
      });
      if (field && (slots.length > 1 || set.some((x) => x) || inline.length)) throw new Error(`${at}: "field" makes the cells a field of one slot, written as it is: no second slot, part, size or inline field`);
      for (const x of inline) if (slots.includes(x.slot)) throw new Error(`${at}: slot "${x.slot}" is the element's text and a field in it`);
      const first = set[0]?.part ? `${slots[0]}-${set[0].part}` : slots[0];
      return { ...named(first), kind, slots, gaps, v, h, ...inset ? { inset } : {}, ...set.some((x) => x) ? { set } : {}, ...field ? { field } : {}, ...inline.length ? { inline } : {} };
    }
    case "items": {
      const flow = readItems(words, at);
      if (rows && !(flow.order === "across" || flow.balance === "rows")) throw new Error(`${at}: "rows facing" sets the rows of items that have rows ("across" or "balance rows")`);
      const element = { ...named(flow.items[0]), kind, ...flow };
      itemsWithin(element, at);
      return element;
    }
    default:
      throw new Error(`${at}: unknown element "${kind}" (${form})`);
  }
}
var SPACING_TOKENS = ["xs", "s", "m", "l", "xl", "2xl", "3xl"];
function readFlowDistance(raw, edge, where) {
  const fail = (msg) => {
    throw new Error(`${where}: ${msg}`);
  };
  if (edge === "center") {
    const m = raw.match(/^([+-])(.+)$/);
    if (!m) return fail(`a centre offset needs a sign: +${raw} moves it down, -${raw} up`);
    const [, sign, rest] = m;
    if (SPACING_TOKENS.includes(rest)) return sign === "-" ? `-${rest}` : rest;
    if (/^\d+(?:\.\d+)?$/.test(rest)) return (sign === "-" ? -1 : 1) * parseFloat(rest);
    return fail(`invalid centre offset "${raw}" (expected +/- a spacing token or a number)`);
  }
  if (SPACING_TOKENS.includes(raw)) return raw;
  if (/^\d+(?:\.\d+)?$/.test(raw)) return parseFloat(raw);
  return fail(`invalid flow distance "${raw}" (expected a spacing token: ${SPACING_TOKENS.join(", ")}, or a number in cqmin)`);
}
var GRID_Y_KEYWORDS = /* @__PURE__ */ new Set(["top", "center", "bottom"]);
function checkSlotName(id, where) {
  if (!isSlotIdShape(id)) return false;
  if (isReservedSlotName(id)) {
    throw new Error(`${where}: "${id}" can't name a slot, the composition language reads it as a keyword`);
  }
  return true;
}
function parseCol(value, fileName, lineNum, maxCol = 12) {
  const n = parseInt(value, 10);
  if (isNaN(n) || n < 1 || n > maxCol) {
    throw new Error(`${fileName}:${lineNum}: invalid column "${value}" (expected 1--${maxCol})`);
  }
  return n - 1;
}
function parseColRange(range, fileName, lineNum, maxCol = 12) {
  const parts = range.split("--");
  if (parts.length !== 2) {
    throw new Error(`${fileName}:${lineNum}: invalid column range "${range}" (expected "A--B")`);
  }
  const start = parseCol(parts[0].trim(), fileName, lineNum, maxCol);
  const end = parseCol(parts[1].trim(), fileName, lineNum, maxCol);
  return { start, end };
}
function resolveColKeyword(raw, fileName, lineNum) {
  if (raw === "left" || raw === "center" || raw === "right") return raw;
  throw new Error(`${fileName}:${lineNum}: invalid col keyword "${raw}" (expected left, center, or right)`);
}
function parseCompositionFile(content, fileName) {
  const lines = content.split("\n");
  let id = "";
  let name = "";
  let description = "";
  let mode = null;
  const regions = [];
  const elements = [];
  const elementLines = /* @__PURE__ */ new Map();
  let region = null;
  const regionLines = /* @__PURE__ */ new Map();
  const fieldsSet = /* @__PURE__ */ new Set();
  const stackLines = /* @__PURE__ */ new Map();
  const groupLines = /* @__PURE__ */ new Map();
  const placed = /* @__PURE__ */ new Set();
  let logoRegionLine = 0;
  let foreign = null;
  const noteForeign = (lineNum, what) => {
    if (!foreign) foreign = { line: lineNum, what };
  };
  let image = null;
  let imageExplicit = false;
  let logo = null;
  let logoNone = false;
  let icon = void 0;
  const slots = [];
  const sticky = [];
  let flow = null;
  const anchoredFlows = [];
  let illustration = void 0;
  function parseFraction(s, ctx) {
    const parts = s.split("/");
    if (parts.length !== 2) throw new Error(`${ctx}: invalid fraction "${s}" (expected "N/M")`);
    const num = parseInt(parts[0], 10);
    const den = parseInt(parts[1], 10);
    if (isNaN(num) || isNaN(den) || den === 0) throw new Error(`${ctx}: invalid fraction "${s}"`);
    return num / den;
  }
  function parseFlowWidth(parts, ctx) {
    const [fraction, side, ...rest] = parts;
    if (!fraction || rest.length) throw new Error(`${ctx}: invalid flow width (expected: width N/M [left|center|right])`);
    const width = parseFraction(fraction, ctx);
    if (width <= 0 || width > 1) throw new Error(`${ctx}: flow width "${fraction}" must be above 0 and at most 1/1`);
    if (side !== void 0 && side !== "left" && side !== "center" && side !== "right") throw new Error(`${ctx}: invalid flow width side "${side}" (expected left, center, right)`);
    return { width, ...side ? { side } : {} };
  }
  let firstHashText = "";
  let i = 0;
  readLines(lines, () => i, (n) => {
    i = n;
  }, () => {
    for (; i < lines.length; i++) {
      const lineNum = i + 1;
      const raw = lines[i];
      const fullLine = raw.trim();
      if (fullLine === "") continue;
      if (fullLine.startsWith("#")) {
        const text = fullLine.slice(1).trim();
        if (!firstHashText) firstHashText = text;
        description = description ? `${description} ${text}` : text;
        continue;
      }
      const line = fullLine.replace(/\s+#.*$/, "");
      if (line.startsWith("id:")) {
        id = line.slice(3).trim();
        continue;
      }
      if (line.startsWith("name:")) {
        name = line.slice(5).trim();
        continue;
      }
      if (line.startsWith("mode:")) {
        const raw2 = line.slice(5).trim();
        const value = raw2 === "compose" ? "grid" : raw2;
        if (value !== "flow" && value !== "grid" && value !== "regions") {
          throw new Error(`${fileName}:${lineNum}: invalid mode "${value}" (expected "flow", "grid" or "regions")`);
        }
        mode = value;
        continue;
      }
      const elementHead = line.match(/^on\s+(.*)$/);
      if (elementHead) {
        const at = `${fileName}:${lineNum}`;
        if (mode !== null && mode !== "regions") throw new Error(`${at}: "on" places an element on cells, it needs "mode: regions" (this composition is in ${mode} mode)`);
        const element = readElement(elementHead[1].trim(), at, elements);
        if (elements.some((e) => e.name === element.name)) throw new Error(`${at}: more than one element "${element.name}" (name one of them: "as NAME")`);
        if (element.kind === "logo") {
          if (logoRegionLine) throw new Error(`${at}: the logo stands once (line ${logoRegionLine})`);
          logoRegionLine = lineNum;
        }
        for (const [i2, slot] of (element.kind === "text" ? element.slots : []).entries()) {
          const part = element.kind === "text" ? element.set?.[i2]?.part : void 0, key = part ? `${slot}.${part}` : slot;
          const taken = part ? [key, slot] : [slot, ...TEXT_PARTS.map((p) => `${slot}.${p}`)];
          if (taken.some((k) => placed.has(k))) throw new Error(`${at}: slot "${key}" is placed twice`);
          placed.add(key);
        }
        for (const { slot } of element.kind === "text" ? element.inline ?? [] : []) {
          if (placed.has(slot)) throw new Error(`${at}: slot "${slot}" is placed twice`);
          placed.add(slot);
        }
        elements.push(element);
        elementLines.set(element, lineNum);
        region = null;
        continue;
      }
      const regionHead = line.match(/^region(?:\s+(.*))?$/);
      if (regionHead) {
        const at = `${fileName}:${lineNum}`;
        const rid = (regionHead[1] ?? "").trim();
        if (!/^[a-z][a-z0-9-]*$/.test(rid)) throw new Error(`${at}: invalid region id "${rid}" (expected lowercase letters, digits and hyphens)`);
        if (regions.some((r) => r.id === rid)) throw new Error(`${at}: more than one region "${rid}"`);
        if (mode !== null && mode !== "regions") throw new Error(`${at}: "region" needs "mode: regions" (this composition is in ${mode} mode)`);
        region = { id: rid, fields: [0, 0], places: [] };
        regionLines.set(region, lineNum);
        regions.push(region);
        continue;
      }
      if (region) {
        const key = line.match(/^([a-z][a-z-]*):\s*(.*)$/);
        const REGION_KEYS = ["fields", "line", "box", "photo", "logo", "repeat", "columns", "break", "balance", "gap", "rule", "place", "group", "stack", "baseline", "fit", "size"];
        if (key && !["id", "name", "mode", "image", "illustration", "grid", "icon", "sticky", "flow"].includes(key[1]) && !REGION_KEYS.includes(key[1])) {
          throw new Error(`${fileName}:${lineNum}: unknown region key "${key[1]}" in region "${region.id}" (expected ${REGION_KEYS.join(", ")})`);
        }
        if (key && REGION_KEYS.includes(key[1])) {
          const at = `${fileName}:${lineNum}`;
          const value = key[2].trim();
          const words = value ? value.split(/\s+/) : [];
          const slotName = (w) => {
            if (!checkSlotName(w, at)) throw new Error(`${at}: "${w}" is no slot name (expected lowercase letters, digits and hyphens)`);
            return w;
          };
          const slotList = () => {
            if (!words.length) throw new Error(`${at}: ${key[1]}: needs at least one slot`);
            return words.map(slotName);
          };
          const rangeOf = (v, what) => {
            const m = v.match(/^(\d+)(?:-(\d+))?$/);
            if (!m) throw new Error(`${at}: invalid ${what} "${v}" (expected "A-B" or "A")`);
            const a = parseInt(m[1], 10);
            const b = m[2] === void 0 ? a : parseInt(m[2], 10);
            if (a < 1 || b < a) throw new Error(`${at}: invalid ${what} "${v}" (counted from 1, ascending)`);
            return [a, b];
          };
          const xOf = (v, what) => {
            const m = v.match(/^(\d+(?:\.\d+)?)x$/);
            if (!m || parseFloat(m[1]) <= 0) throw new Error(`${at}: invalid ${what} "${v}" (expected a number of x, e.g. "4x" or "1.5x")`);
            return parseFloat(m[1]);
          };
          const linesOf = (v, what) => {
            const m = v?.match(/^(\d+)l$/);
            if (!m) throw new Error(`${at}: invalid ${what} "${v ?? ""}" (expected a count of lines, e.g. "2l")`);
            return Number(m[1]);
          };
          const isLines = (v) => /^\d+l$/.test(v ?? "");
          const once = (have) => {
            if (have) throw new Error(`${at}: "${key[1]}:" twice in region "${region.id}"`);
          };
          switch (key[1]) {
            case "fields": {
              if (region.fields === "line") throw new Error(`${at}: region "${region.id}" is a line, it has no fields`);
              once(fieldsSet.has(region));
              fieldsSet.add(region);
              if (words.length !== 1) throw new Error(`${at}: invalid fields "${value}" (expected "A-B", "A", "content" or "rest")`);
              region.fields = words[0] === "content" || words[0] === "rest" ? words[0] : rangeOf(words[0], "fields");
              break;
            }
            case "line": {
              if (fieldsSet.has(region)) throw new Error(`${at}: region "${region.id}" has its fields, a line has none ("fields:" or "line:")`);
              fieldsSet.add(region);
              if (words.length !== 1) throw new Error(`${at}: invalid line "${value}" (expected its height in x, e.g. "2x")`);
              region.fields = "line";
              if (isLines(words[0])) {
                region.lineL = linesOf(words[0], "line");
                if (!region.lineL) throw new Error(`${at}: invalid line "${value}" (a line is a line at least)`);
              } else region.lineX = xOf(words[0], "line");
              break;
            }
            case "box": {
              once(region.box);
              const mm = words[1]?.match(/^(\d+(?:\.\d+)?)mm$/);
              if (words.length !== 3 || !mm || parseFloat(mm[1]) <= 0) throw new Error(`${at}: invalid box "${value}" (expected its columns, its line and its padding, e.g. "7-12 0.5mm 0.75x")`);
              region.box = { cols: rangeOf(words[0], "box columns"), lineMm: parseFloat(mm[1]), padX: xOf(words[2], "box padding") };
              break;
            }
            case "photo": {
              once(region.photo ?? region.photoItem);
              if (words.length !== 1) throw new Error(`${at}: invalid photo "${value}" (expected its columns, e.g. "9-12", or "item": each item's own photo)`);
              if (words[0] === "item") region.photoItem = true;
              else region.photo = rangeOf(words[0], "photo columns");
              break;
            }
            case "logo": {
              once(region.logo);
              if (words.length < 2 || words.length > 3 || !["top", "bottom"].includes(words[0]) || !["left", "right"].includes(words[1]) || words.length === 3 && !(isLines(words[2]) && linesOf(words[2], "logo height") > 0)) {
                throw new Error(`${at}: invalid region logo "${value}" (expected "top|bottom left|right [Nl]")`);
              }
              if (words[2]) region.logoLines = linesOf(words[2], "logo height");
              if (logoRegionLine) throw new Error(`${at}: only one region may have a logo (see line ${logoRegionLine})`);
              logoRegionLine = lineNum;
              region.logo = { v: words[0], h: words[1] };
              break;
            }
            case "place": {
              const edgeAt = words.findIndex((w) => w === "top" || w === "bottom");
              const bad = `${at}: invalid place "${value}" (expected "SLOT top|bottom [left|right] A-B")`;
              if (edgeAt !== 1 || words.length < 3 || words.length > 4) throw new Error(bad);
              const side = words.length === 4 ? words[2] : "left";
              if (side !== "left" && side !== "right") throw new Error(bad);
              const slot = slotName(words[0]);
              if (placed.has(slot)) throw new Error(`${at}: slot "${slot}" is placed twice in this composition`);
              placed.add(slot);
              region.places.push({ slot, edge: words[1], side, cols: rangeOf(words[words.length - 1], "columns") });
              break;
            }
            case "group": {
              once(region.group);
              const ids = [], gaps = [];
              let pending = null;
              for (const w of words) {
                if (!isLines(w)) {
                  if (ids.length) gaps.push(pending);
                  pending = null;
                  ids.push(w);
                  continue;
                }
                if (!ids.length || pending !== null) throw new Error(`${at}: invalid group "${value}" (a distance in lines stands between two slots)`);
                pending = linesOf(w, "group distance");
              }
              if (pending !== null) throw new Error(`${at}: invalid group "${value}" (a distance in lines stands between two slots)`);
              if (!ids.length) throw new Error(`${at}: group: needs at least one slot`);
              region.group = ids.map(slotName);
              if (gaps.some((g) => g !== null)) region.groupGaps = gaps;
              groupLines.set(region, lineNum);
              break;
            }
            case "stack": {
              once(region.stack);
              stackLines.set(region, lineNum);
              if (words[0] === "field" && words.length === 2 && /^\d+$/.test(words[1]) && parseInt(words[1], 10) >= 1) {
                region.stack = { field: parseInt(words[1], 10) };
              } else if (words[0] === "neighbour" && words.length === 1) {
                region.stack = { neighbour: true };
              } else if (words[0] === "neighbour" && words.length === 2) {
                region.stack = isLines(words[1]) ? { neighbour: true, gapL: linesOf(words[1], "stack distance") } : { neighbour: true, gapX: xOf(words[1], "stack distance") };
              } else {
                throw new Error(`${at}: invalid stack "${value}" (expected "field N" or "neighbour [Nx|Nl]")`);
              }
              break;
            }
            case "baseline": {
              once(region.baseline);
              region.baseline = slotList();
              break;
            }
            case "fit": {
              once(region.fit);
              region.fit = slotList();
              break;
            }
            case "size": {
              if (words[1] === "fit" || words[1] === "caps") {
                const slot2 = slotName(words[0]), rest = words.slice(1), size = readGridSize(rest, at);
                if (rest.length) throw new Error(`${at}: invalid size "${value}"`);
                if (size.kind === "fit" && size.foldGap) throw new Error(`${at}: "fold gap" belongs to an element on cells ("on ...")`);
                if (slot2 in (region.sizes ?? {}) || slot2 in (region.sizesLike ?? {}) || slot2 in (region.sizesGrid ?? {})) throw new Error(`${at}: size of "${slot2}" twice in region "${region.id}"`);
                (region.sizesGrid ??= {})[slot2] = size;
                break;
              }
              if (words.length !== 2 && !(words.length === 3 && words[1] === "like")) throw new Error(`${at}: invalid size "${value}" (expected "SLOT Nx", "SLOT like SLOT", "SLOT fit" or "SLOT caps N field(s)|Nl")`);
              const slot = slotName(words[0]);
              if (slot in (region.sizesGrid ?? {})) throw new Error(`${at}: size of "${slot}" twice in region "${region.id}"`);
              region.sizes ??= {};
              region.sizesLike ??= {};
              if (slot in region.sizes || slot in region.sizesLike) throw new Error(`${at}: size of "${slot}" twice in region "${region.id}"`);
              if (words.length === 3) {
                const other = slotName(words[2]);
                if (other === slot) throw new Error(`${at}: "${slot}" can't take its own size`);
                region.sizesLike[slot] = other;
              } else region.sizes[slot] = xOf(words[1], "size");
              if (!Object.keys(region.sizes).length) delete region.sizes;
              if (!Object.keys(region.sizesLike).length) delete region.sizesLike;
              break;
            }
            case "repeat": {
              once(region.repeat);
              if (!words.every((w) => /^[a-z][a-z0-9-]*$/.test(w))) throw new Error(`${at}: invalid repeat "${value}" (expected the names of items of the purpose, e.g. "repeat: way")`);
              const twice = words.find((w, i2) => words.indexOf(w) !== i2);
              if (twice) throw new Error(`${at}: repeat names "${twice}" twice`);
              region.repeat = words;
              break;
            }
            case "columns": {
              once(region.columns);
              if (words.length < 2) throw new Error(`${at}: invalid columns "${value}" (expected two or more, side by side, e.g. "1-4 5-8 9-12")`);
              const cols = words.map((w) => rangeOf(w, "columns"));
              for (let i2 = 1; i2 < cols.length; i2++) if (cols[i2][0] <= cols[i2 - 1][1]) throw new Error(`${at}: columns "${value}" overlap or run backwards (each starts after the one before ends)`);
              region.columns = cols;
              break;
            }
            case "break": {
              once(region.breakEntries ?? region.breakLines);
              if (value !== "entries" && value !== "lines") throw new Error(`${at}: invalid break "${value}" (expected "entries": an item breaks between its list's entries, or "lines": its running text between its lines too)`);
              if (value === "entries") region.breakEntries = true;
              else region.breakLines = true;
              break;
            }
            case "balance": {
              once(region.balanceColumns ?? region.balanceRows);
              if (value !== "columns" && value !== "rows") throw new Error(`${at}: invalid balance "${value}" (expected "columns": the columns end about level, or "rows": the items start on shared lines across the columns)`);
              if (value === "rows") region.balanceRows = true;
              else region.balanceColumns = true;
              break;
            }
            case "gap": {
              once(region.gap ?? region.groupGapX);
              if (words.length === 1 && !isLines(words[0])) {
                region.groupGapX = xOf(words[0], "gap");
                break;
              }
              if (words.length !== 2) throw new Error(`${at}: invalid gap "${value}" (expected the distance between a group's slots, e.g. "1x", or the one inside an item and between two items, e.g. "1l 4l")`);
              region.gap = { within: linesOf(words[0], "gap"), between: linesOf(words[1], "gap") };
              break;
            }
            case "rule": {
              once(region.rule);
              const mm = words[0]?.match(/^(\d+(?:\.\d+)?)mm$/);
              if (words.length !== 2 || !mm || parseFloat(mm[1]) <= 0) throw new Error(`${at}: invalid rule "${value}" (expected its thickness and the space below it, e.g. "0.8mm 0.5x" or "0.5mm 1l")`);
              region.rule = isLines(words[1]) ? { mm: parseFloat(mm[1]), spaceX: 0, spaceL: linesOf(words[1], "rule space") } : { mm: parseFloat(mm[1]), spaceX: xOf(words[1], "rule space") };
              break;
            }
          }
          continue;
        }
      }
      if (line.startsWith("image:")) {
        const value = line.slice(6).trim();
        imageExplicit = true;
        if (value === "none") {
          image = "none";
          continue;
        }
        if (value === "full") {
          image = "full";
        } else {
          const match = value.match(/^(\w+)--(\w+)(?:\s+cols\s+(\S+))?$/);
          if (!match) throw new Error(`${fileName}:${lineNum}: invalid image region "${value}" (expected "full" or "keyword--keyword [cols N--M]")`);
          const [, yStartStr, yEndStr, colRangeStr] = match;
          if (!GRID_Y_KEYWORDS.has(yStartStr)) throw new Error(`${fileName}:${lineNum}: unknown grid keyword "${yStartStr}" (expected top, center, bottom)`);
          if (!GRID_Y_KEYWORDS.has(yEndStr)) throw new Error(`${fileName}:${lineNum}: unknown grid keyword "${yEndStr}" (expected top, center, bottom)`);
          const parsed = { yStart: yStartStr, yEnd: yEndStr };
          if (colRangeStr) {
            const cols = parseColRange(colRangeStr, fileName, lineNum);
            if (typeof cols.start !== "number") throw new Error(`${fileName}:${lineNum}: image cols cannot use dynamic expressions`);
            parsed.colStart = cols.start;
            parsed.colEnd = cols.end;
          }
          image = parsed;
        }
        continue;
      }
      if (line.startsWith("illustration:")) {
        const parts = line.slice(13).trim().split(/\s+/);
        if (parts.length < 3) throw new Error(`${fileName}:${lineNum}: invalid illustration line \u2014 expected "illustration: <anchor> <fit-width|fit-height> <N%>"`);
        const anchor = parts[0];
        if (!ILLUSTRATION_ANCHORS.has(anchor)) throw new Error(`${fileName}:${lineNum}: invalid illustration anchor "${anchor}" (expected ${[...ILLUSTRATION_ANCHORS].join(", ")})`);
        const fitStr = parts[1];
        if (fitStr !== "fit-width" && fitStr !== "fit-height") throw new Error(`${fileName}:${lineNum}: invalid illustration fit "${fitStr}" (expected fit-width or fit-height)`);
        const scaleStr = parts[2];
        const scaleMatch = scaleStr.match(/^(\d+(?:\.\d+)?)%$/);
        if (!scaleMatch) throw new Error(`${fileName}:${lineNum}: invalid illustration scale "${scaleStr}" (expected e.g. "90%")`);
        const scale = parseFloat(scaleMatch[1]) / 100;
        if (scale <= 0 || scale > 2) throw new Error(`${fileName}:${lineNum}: illustration scale out of range (expected 1%\u2013200%)`);
        const illu = { anchor, fit: fitStr === "fit-width" ? "width" : "height", scale };
        if (parts.length >= 5 && parts[3] === "offset") {
          const ox = parseFloat(parts[4]);
          const oy = parts.length >= 6 ? parseFloat(parts[5]) : 0;
          if (!isNaN(ox) && !isNaN(oy)) illu.offset = [ox, oy];
        }
        illustration = illu;
        continue;
      }
      if (line.startsWith("grid:")) {
        console.warn(`${fileName}:${lineNum}: "grid:" in layout files is no longer needed \u2014 format defines the grid`);
        continue;
      }
      if (line.startsWith("logo:")) {
        noteForeign(lineNum, "logo:");
        const logoValue = line.slice(5).trim();
        if (logoValue === "none") {
          logo = null;
          logoNone = true;
          continue;
        }
        const kwMatch = line.match(/^logo:\s+(top|center|bottom)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
        if (kwMatch) {
          const col = resolveColKeyword(kwMatch[2], fileName, lineNum);
          logo = { row: kwMatch[1], col, size: kwMatch[3] ?? void 0 };
          continue;
        }
        const rowMatch = line.match(/^logo:\s+row\s+(\d+)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
        if (rowMatch) {
          const col = resolveColKeyword(rowMatch[2], fileName, lineNum);
          logo = { row: parseInt(rowMatch[1], 10) - 1, col, size: rowMatch[3] ?? void 0 };
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: invalid logo line "${line}" (expected "logo: row N left|center|right" or "logo: top/center/bottom left|center|right")`);
      }
      if (line.startsWith("icon:")) {
        noteForeign(lineNum, "icon:");
        const kwMatch = line.match(/^icon:\s+(top|center|bottom)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
        if (kwMatch) {
          const col = resolveColKeyword(kwMatch[2], fileName, lineNum);
          icon = { row: kwMatch[1], col, size: kwMatch[3] ?? void 0 };
          continue;
        }
        const rowMatch = line.match(/^icon:\s+row\s+(\d+)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
        if (rowMatch) {
          const col = resolveColKeyword(rowMatch[2], fileName, lineNum);
          icon = { row: parseInt(rowMatch[1], 10) - 1, col, size: rowMatch[3] ?? void 0 };
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: invalid icon line "${line}"`);
      }
      if (line.startsWith("sticky:")) {
        noteForeign(lineNum, "sticky:");
        const stickyParts = line.slice(7).trim().split(/\s+/);
        const position = stickyParts[0];
        if (!["top", "bottom", "left", "right"].includes(position)) {
          throw new Error(`${fileName}:${lineNum}: invalid sticky position "${position}" (expected top, bottom, left, right)`);
        }
        const stickySize = stickyParts[1] ?? "m";
        if (!["s", "m", "l"].includes(stickySize)) {
          throw new Error(`${fileName}:${lineNum}: invalid sticky size "${stickyParts[1]}" (expected s, m, l)`);
        }
        const stickyItems = [];
        readLines(lines, () => i, (n) => {
          i = n - 1;
        }, () => {
          while (i + 1 < lines.length) {
            const nextLine = lines[i + 1].trim();
            if (nextLine === "") {
              i++;
              continue;
            }
            if (!nextLine.startsWith("|")) break;
            i++;
            const itemStr = nextLine.slice(1).trim();
            const parts = itemStr.split(/\s+/);
            const VALIGNS = ["top", "center", "bottom"];
            const parseVAlign = (p) => VALIGNS.includes(p ?? "") ? p : void 0;
            if (parts[0] === "logo") {
              const vAlign = parseVAlign(parts[2]);
              const sizeIdx = vAlign ? 3 : 2;
              stickyItems.push({
                type: "logo",
                align: parts[1] ?? "left",
                verticalAlign: vAlign,
                size: parts[sizeIdx]
              });
            } else if (parts[0] === "icon") {
              stickyItems.push({
                type: "icon",
                align: parts[1] ?? "left",
                verticalAlign: parseVAlign(parts[2])
              });
            } else if (checkSlotName(parts[0], `${fileName}:${i + 1}`)) {
              stickyItems.push({
                type: "slot",
                id: parts[0],
                align: parts[1] ?? "left",
                verticalAlign: parseVAlign(parts[2])
              });
            } else {
              throw new Error(`${fileName}:${i + 1}: unknown sticky item "${parts[0]}"`);
            }
          }
        });
        sticky.push({ position, size: stickySize, items: stickyItems });
        continue;
      }
      if (line.startsWith("flow:")) {
        noteForeign(lineNum, "flow:");
        const value = line.slice(5).trim();
        let panel = void 0;
        let direction = "vertical";
        let columns;
        let columnGap;
        let split2 = void 0;
        let flowWidth;
        let formatWidths;
        let anchor = void 0;
        const firstWord = value.split(/\s+/)[0];
        if (firstWord === "top" || firstWord === "center" || firstWord === "bottom") {
          const parts = value.split(/\s+/);
          if (parts.length > 2) throw new Error(`${fileName}:${lineNum}: unexpected "${parts.slice(2).join(" ")}" in anchored flow (expected: flow: top|bottom [DISTANCE] or flow: center [+/-OFFSET])`);
          anchor = { edge: firstWord };
          if (parts[1] !== void 0) {
            anchor.distance = readFlowDistance(parts[1], firstWord, `${fileName}:${lineNum}`);
          }
        } else if (value.startsWith("panel")) {
          const all = value.split(/\s+/);
          const inset = all.includes("inset");
          const parts = all.filter((p) => p !== "inset");
          const pos = parts[1] ?? "bottom-left";
          const wFrac = parts[2] ? parseFraction(parts[2], `${fileName}:${lineNum}`) : 2 / 3;
          const hFrac = parts[3] ? parseFraction(parts[3], `${fileName}:${lineNum}`) : wFrac;
          if (parts.length > 4) throw new Error(`${fileName}:${lineNum}: unexpected "${parts.slice(4).join(" ")}" in panel (expected: panel <position> [<width>] [<height>] [inset])`);
          panel = { position: pos, widthFraction: wFrac, heightFraction: hFrac, ...inset ? { inset: true } : {} };
        } else if (value.startsWith("split")) {
          const parts = value.split(/\s+/);
          const edge = parts[1];
          if (!["top", "bottom", "left", "right"].includes(edge)) {
            throw new Error(`${fileName}:${lineNum}: invalid split edge "${edge}" \u2014 expected top, bottom, left, right`);
          }
          const fraction = parts[2] ? parseFraction(parts[2], `${fileName}:${lineNum}`) : 0.5;
          split2 = { edge, fraction };
        } else if (value.startsWith("width")) {
          flowWidth = parseFlowWidth(value.split(/\s+/).slice(1), `${fileName}:${lineNum}`);
        } else if (value) {
          throw new Error(`${fileName}:${lineNum}: unknown flow type "${value}" (expected top, center, bottom, panel, split or width)`);
        }
        const flowItems = [];
        readLines(lines, () => i, (n) => {
          i = n - 1;
        }, () => {
          while (i + 1 < lines.length) {
            const nextLine = lines[i + 1].trim();
            if (nextLine === "") {
              i++;
              continue;
            }
            const onWidth = nextLine.match(/^on\s+(\S+?):\s+width(?:\s+(.*))?$/);
            if (onWidth) {
              i++;
              const ctx = `${fileName}:${i + 1}`;
              if (!anchor) throw new Error(`${ctx}: "on FORMAT:" is only allowed in an anchored flow (flow: top|center|bottom)`);
              const [, formatId, raw2] = onWidth;
              formatWidths ??= {};
              if (formatId in formatWidths) throw new Error(`${ctx}: format "${formatId}" has a width twice in this flow`);
              formatWidths[formatId] = parseFlowWidth((raw2 ?? "").split(/\s+/).filter(Boolean), ctx);
              continue;
            }
            const onFormat = nextLine.match(/^on\s+(\S+?):\s+(\S+)$/);
            if (onFormat || nextLine.startsWith("on ")) {
              i++;
              if (!anchor) throw new Error(`${fileName}:${i + 1}: "on FORMAT:" is only allowed in an anchored flow (flow: top|center|bottom)`);
              if (!onFormat) throw new Error(`${fileName}:${i + 1}: invalid "${nextLine}" (expected: on FORMAT: DISTANCE, e.g. on 4:5: 12.04)`);
              const [, formatId, raw2] = onFormat;
              const d = readFlowDistance(raw2, anchor.edge, `${fileName}:${i + 1}`);
              anchor.formats ??= {};
              if (formatId in anchor.formats) throw new Error(`${fileName}:${i + 1}: format "${formatId}" has a distance twice in this flow`);
              anchor.formats[formatId] = d;
              continue;
            }
            if (nextLine.startsWith("width:")) {
              i++;
              const ctx = `${fileName}:${i + 1}`;
              if (!anchor) throw new Error(`${ctx}: "width:" is only allowed in an anchored flow (a plain flow is written "flow: width N/M [left|center|right]")`);
              if (flowWidth) throw new Error(`${ctx}: the flow has a width twice`);
              flowWidth = parseFlowWidth(nextLine.slice(6).trim().split(/\s+/).filter(Boolean), ctx);
              continue;
            }
            if (nextLine.startsWith("direction:")) {
              i++;
              const dir = nextLine.slice(10).trim();
              if (dir === "horizontal") direction = "horizontal";
              else if (dir === "vertical") direction = "vertical";
              else throw new Error(`${fileName}:${i + 1}: invalid direction "${dir}" (expected vertical, horizontal)`);
              continue;
            }
            if (nextLine.startsWith("columns:")) {
              i++;
              const n = parseInt(nextLine.slice(8).trim(), 10);
              if (isNaN(n) || n < 1 || n > 6) throw new Error(`${fileName}:${i + 1}: invalid columns "${nextLine.slice(8).trim()}" (expected 1\u20136)`);
              columns = n;
              continue;
            }
            if (nextLine.startsWith("column-gap:")) {
              i++;
              columnGap = nextLine.slice(11).trim();
              continue;
            }
            if (!nextLine.startsWith("|")) break;
            i++;
            const itemStr = nextLine.slice(1).trim();
            if (itemStr === "photo" || itemStr.startsWith("photo ")) {
              const photoParts = itemStr.split(/\s+/);
              const align = photoParts[1] ?? "center";
              const size = photoParts[2] ?? "m";
              if (!["left", "center", "right"].includes(align)) throw new Error(`${fileName}:${i + 1}: invalid photo align "${align}" (expected left, center, right)`);
              if (!["s", "m", "l"].includes(size)) throw new Error(`${fileName}:${i + 1}: invalid photo size "${size}" (expected s, m, l)`);
              if (photoParts.length > 3) throw new Error(`${fileName}:${i + 1}: unexpected "${photoParts.slice(3).join(" ")}" after photo (expected: photo ALIGN [SIZE])`);
              if (flowItems.some((it) => it.type === "photo")) throw new Error(`${fileName}:${i + 1}: a flow has one photo at most`);
              flowItems.push({ type: "photo", align, size });
            } else if (itemStr === "icon" || itemStr.startsWith("icon ")) {
              const iconParts = itemStr.split(/\s+/);
              const align = iconParts[1] ?? "center";
              const size = iconParts[2] ?? "m";
              flowItems.push({ type: "icon", align, size });
            } else if (itemStr.startsWith("spacer-")) {
              const size = itemStr.slice(7);
              flowItems.push({ type: "spacer", size });
            } else if (itemStr.startsWith("divider-")) {
              const variant = itemStr.slice(8);
              flowItems.push({ type: "divider", variant });
            } else {
              const parts = itemStr.split(/\s+/);
              const slotId = parts[0];
              if (!checkSlotName(slotId, `${fileName}:${i + 1}`)) throw new Error(`${fileName}:${i + 1}: unknown slot "${slotId}" in flow block`);
              const align = parts[1] ?? "left";
              const VALIGNS = ["top", "center", "bottom"];
              let vAlign;
              let slotCols;
              let slotGap;
              for (let p = 2; p < parts.length; p++) {
                if (VALIGNS.includes(parts[p])) {
                  vAlign = parts[p];
                } else if (parts[p].startsWith("columns:")) {
                  slotCols = parseInt(parts[p].slice(8), 10);
                  if (isNaN(slotCols) || slotCols < 1 || slotCols > 6) throw new Error(`${fileName}:${i + 1}: invalid columns "${parts[p].slice(8)}"`);
                } else if (parts[p].startsWith("gap:")) {
                  slotGap = parts[p].slice(4);
                }
              }
              flowItems.push({ type: "slot", id: slotId, textAlign: align, verticalAlign: vAlign, columns: slotCols, columnGap: slotGap });
            }
          }
        });
        const widthFields = flowWidth ? { width: flowWidth.width, ...flowWidth.side ? { widthSide: flowWidth.side } : {} } : {};
        if (anchor) {
          if (flowItems.some((it) => it.type === "spacer" && it.size === "auto")) throw new Error(`${fileName}:${lineNum}: "spacer-auto" in an anchored flow (the block is as tall as its content, so there is no room to fill)`);
          if (flowItems.some((it) => it.type === "photo")) throw new Error(`${fileName}:${lineNum}: "| photo" is only allowed in a plain "flow:"`);
          anchoredFlows.push({ anchor, ...widthFields, ...formatWidths ? { formatWidths } : {}, direction, columns, columnGap, items: flowItems });
        } else {
          if (flow) throw new Error(`${fileName}:${lineNum}: a second plain "flow:" (a composition has one plain flow, or several anchored ones: flow: top|center|bottom)`);
          flow = { panel, split: split2, ...widthFields, direction, columns, columnGap, items: flowItems };
        }
        continue;
      }
      if (line.startsWith("group:")) {
        throw new Error(`${fileName}:${lineNum}: "group:" syntax is removed \u2014 use "flow:" with "split" instead`);
      }
      const rowSlotMatch = line.match(/^([a-z][a-z0-9-]*)\s+(?:row\s+)?(\d+|top|center|bottom)\s+cols\s+(\S+)\s+(left|center|right)(?:\s+(top|center|bottom))?$/);
      if (rowSlotMatch) {
        const [, slotId, rowStr, colRange, hAlign, vAlign] = rowSlotMatch;
        checkSlotName(slotId, `${fileName}:${lineNum}`);
        noteForeign(lineNum, `slot line "${slotId}"`);
        const rowNum = rowStr === "top" ? -1 : rowStr === "center" ? -2 : rowStr === "bottom" ? -3 : parseInt(rowStr, 10) - 1;
        const cols = parseColRange(colRange, fileName, lineNum, 12);
        slots.push({
          id: slotId,
          row: rowNum,
          colStart: cols.start,
          colEnd: cols.end,
          textAlign: hAlign,
          ...vAlign ? { verticalAlign: vAlign } : {}
        });
        continue;
      }
      throw new Error(`${fileName}:${lineNum}: unexpected "${line}"`);
    }
  });
  if (!id) {
    if (firstHashText) {
      console.warn(`${fileName}: deprecated \u2014 add "id: ${firstHashText}" line (first # line used as fallback id)`);
      id = firstHashText;
    } else {
      if (!failedKey("id")) report(`${fileName}: missing composition id (add "id:" line)`);
    }
  }
  if (!name) {
    name = id;
  }
  if ((regions.length || elements.length) && mode === null) mode = "regions";
  const regionSlots = new Set(regions.flatMap((r) => [...r.places.map((p) => p.slot), ...r.group ?? [], ...r.baseline ?? []]));
  for (const [i2, e] of elements.entries()) {
    const line = e.center?.y;
    if (!line || typeof line === "string" || !("between" in line)) continue;
    for (const name2 of line.between) {
      if (!regionSlots.has(name2) && !elements.slice(0, i2).some((o) => o.name === name2)) throw new Error(`${fileName}:${elementLines.get(e)}: "center-y between": "${name2}" is no element written before it and no slot a region places`);
    }
  }
  if (mode === "regions") {
    if (!regions.length && !elements.length) throw new Error(`${fileName}: "mode: regions" needs a "region" block or an element ("on ...")`);
    if (foreign) throw new Error(`${fileName}:${foreign.line}: ${foreign.what} is not allowed in regions mode (a region places its slots itself)`);
    let next = 1;
    const numbered = regions.filter((r) => Array.isArray(r.fields)), rests = regions.filter((r) => r.fields === "rest"), lines2 = regions.filter((r) => r.fields === "line");
    for (const r of regions) if (!fieldsSet.has(r)) throw new Error(`${fileName}:${regionLines.get(r)}: region "${r.id}" needs "fields:" (or "line:")`);
    if (regions.length && lines2.length === regions.length) throw new Error(`${fileName}:${regionLines.get(regions[0])}: a line stands on the edge of fields, at least one region needs "fields:"`);
    for (const r of lines2) if (r.stack && "field" in r.stack) throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}" is a line, its stack has no field to stand on`);
    if (numbered.length && numbered.length < regions.length - lines2.length) throw new Error(`${fileName}:${regionLines.get(regions.find((r) => r.fields === "content" || r.fields === "rest"))}: fields by number and "content"/"rest" don't mix in one composition`);
    if (regions.length && !numbered.length && rests.length !== 1) throw new Error(`${fileName}:${regionLines.get(rests[1] ?? regions[0])}: a composition with "content" regions has one "rest" region, ${rests.length ? "not two" : "none here"}`);
    for (const r of regions) {
      const at = `${fileName}:${regionLines.get(r)}`;
      if (Array.isArray(r.fields)) {
        if (r.fields[0] !== next) throw new Error(`${at}: region "${r.id}" starts at field ${r.fields[0]}, expected ${next} (regions run top to bottom without gaps or overlap, from field 1)`);
        next = r.fields[1] + 1;
      }
      if (r.group && !r.stack) throw new Error(`${fileName}:${groupLines.get(r)}: region "${r.id}": "group:" needs "stack:"`);
      if (r.stack && !r.group) throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}": "stack:" needs "group:"`);
      if (r.stack && "field" in r.stack && Array.isArray(r.fields) && r.stack.field > r.fields[1] - r.fields[0] + 1) {
        throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}": stack field ${r.stack.field}, the region has ${r.fields[1] - r.fields[0] + 1} fields`);
      }
      if (r.photoItem && !r.columns) throw new Error(`${at}: region "${r.id}": "photo: item" stands above an item in its column, the region needs "repeat:" and "columns:"`);
      if (r.columns && !r.repeat) throw new Error(`${at}: region "${r.id}" has columns, what flows down them are the items of a "repeat:"`);
      if (r.balanceRows && !r.columns) throw new Error(`${at}: region "${r.id}": "balance:" shares its items out between its columns, it has none`);
      if (r.balanceRows && (r.breakEntries || r.breakLines)) throw new Error(`${at}: region "${r.id}": "balance: rows" sets whole items in rows, it breaks none ("break:")`);
      if (r.gap && !r.columns) throw new Error(`${at}: region "${r.id}": "gap:" is the distance between items down its columns, it has none`);
      if (r.groupGapX !== void 0 && !r.group) throw new Error(`${at}: region "${r.id}": "gap: ${r.groupGapX}x" is the distance between a group's slots, it has no "group:"`);
      if (r.groupGapX !== void 0 && r.groupGaps) throw new Error(`${at}: region "${r.id}": the distances of its group are named twice ("gap:" and in "group:")`);
      if (r.balanceColumns && !r.columns) throw new Error(`${at}: region "${r.id}": "balance:" shares its items out between its columns, it has none`);
      if ((r.breakEntries || r.breakLines) && !r.columns) throw new Error(`${at}: region "${r.id}": "break:" is how its items break between its columns, it has none`);
      if (r.columns && (r.fields === "content" || r.fields === "line")) throw new Error(`${at}: region "${r.id}": its items flow down its columns and fill its fields ("fields: rest" or "A-B")`);
      if (r.columns && (r.group || r.stack || r.baseline || r.fit || r.box || r.photo)) throw new Error(`${at}: region "${r.id}": its items flow down its columns, it groups nothing (no group, stack, baseline, fit, box or photo)`);
      for (const pl of r.columns ? r.places : []) {
        const cols = r.columns;
        if (pl.edge !== "bottom") throw new Error(`${at}: region "${r.id}": its items flow down its columns from the top, "${pl.slot}" stands at their foot ("bottom")`);
        if (!cols.some((c) => pl.cols[0] >= c[0] && pl.cols[1] <= c[1]) && !(cols.some((c) => c[0] === pl.cols[0]) && cols.some((c) => c[1] === pl.cols[1]))) throw new Error(`${at}: region "${r.id}": "${pl.slot}" on columns ${pl.cols[0]}-${pl.cols[1]} lies inside one of its columns or covers whole ones`);
      }
      if (r.repeat && r.repeat.length > 1 && !r.columns) throw new Error(`${at}: region "${r.id}" repeats several kinds of item, they flow down its "columns:"`);
      if (r.repeat && !r.columns && r.fields !== "content") throw new Error(`${at}: region "${r.id}" repeats, each of its items takes the fields it needs ("fields: content"), or they flow down its "columns:"`);
      if (r.repeat && r.logo) throw new Error(`${at}: region "${r.id}" repeats, the logo stands once (give it to another region)`);
      for (const [slot, other] of Object.entries(r.sizesLike ?? {})) {
        if (r.sizesLike?.[other]) throw new Error(`${at}: region "${r.id}": "${slot}" takes the size of "${other}", which takes another's itself`);
      }
      if (r.stack && "field" in r.stack && r.fields === "content") throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}": a "content" region is as tall as what it holds, its stack stands on its neighbour ("stack: neighbour")`);
    }
    const flowing = new Map(regions.flatMap((r) => (r.repeat ?? []).map((kind) => [kind, regionLines.get(r)])));
    for (const e of elements) for (const kind of e.kind === "items" ? e.items : []) {
      if (flowing.has(kind)) throw new Error(`${fileName}:${elementLines.get(e)}: item "${kind}" flows in one element or region (see line ${flowing.get(kind)})`);
      flowing.set(kind, elementLines.get(e));
    }
  } else if (regions.length) {
    throw new Error(`${fileName}:${regionLines.get(regions[0])}: "region" needs "mode: regions"`);
  } else if (elements.length) {
    throw new Error(`${fileName}:${elementLines.get(elements[0])}: "on" needs "mode: regions"`);
  }
  if (flow?.items.some((it) => it.type === "photo")) {
    if (imageExplicit) report(`${fileName}: "image:" and a "| photo" flow item can't be combined (the flow photo is the page's image)`);
    if (flow.panel || flow.split) report(`${fileName}: "| photo" is only allowed in a plain "flow:" (not in a panel or split)`);
  }
  if (flow && anchoredFlows.length) report(`${fileName}: a plain "flow:" and anchored flows (flow: top|center|bottom) can't be combined`);
  if (!image) image = "full";
  if (mode !== "regions" && !logo && !logoNone && !sticky.length && !failedKey("logo") && !failedKey("sticky")) report(`${fileName}: missing "logo:" line (or use sticky: block)`);
  return { id, name, description, mode, image, imageExplicit, logo, logoNone: logoNone || void 0, icon, slots, sticky, flow, anchoredFlows, illustration, ...mode === "regions" ? { regions } : {}, ...elements.length ? { elements } : {} };
}

// parser/personParser.ts
var KEYS2 = /* @__PURE__ */ new Set(["id", "name", "role", "since", "place", "group", "reason", "context", "photos", "consent", "until"]);
var NAME2 = /^[a-z][a-z0-9-]*$/;
function parsePersonFile(content, fileName) {
  const raw = {};
  let description = "";
  const quotes = [];
  let quote = null;
  eachLine(content, (rawLine, i) => {
    const lineNum = i + 1;
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();
    if (line === "") return;
    if (line.startsWith("#") && (indent === 0 || !quote)) {
      if (indent === 0) description = description ? `${description} ${line.slice(1).trim()}` : line.slice(1).trim();
      return;
    }
    if (indent === 0) {
      quote = null;
      if (line === "quote") {
        quote = { lines: [], line: lineNum };
        quotes.push(quote);
        return;
      }
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value" or a quote block, got "${line}"`);
      const key = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).trim().replace(/\s+#.*$/, "");
      if (!KEYS2.has(key)) throw new Error(`${fileName}:${lineNum}: unknown key "${key}" (expected ${[...KEYS2].join(", ")} or a quote block)`);
      if (raw[key]) throw new Error(`${fileName}:${lineNum}: duplicate "${key}"`);
      if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
      raw[key] = { value, line: lineNum };
      return;
    }
    if (!quote || indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent (a quote's lines use 2 spaces under "quote")`);
    quote.lines.push(line);
  });
  if (!raw["id"] && !failedKey("id")) report(`${fileName}: missing person id (add "id:" line)`);
  if (raw["id"] && !NAME2.test(raw["id"].value)) report(`${fileName}:${raw["id"].line}: person id must be lowercase kebab-case, got "${raw["id"].value}"`);
  if (!raw["role"] && !failedKey("role")) report(`${fileName}: person needs role: (who they are to the brand, as a post would say it)`);
  if (raw["since"] && !isDateOrYear(raw["since"].value)) report(`${fileName}:${raw["since"].line}: since must be a date YYYY-MM-DD or a year YYYY, got "${raw["since"].value}"`);
  if (raw["place"] && !NAME2.test(raw["place"].value)) report(`${fileName}:${raw["place"].line}: place must be a place id, got "${raw["place"].value}"`);
  if (raw["group"] && !NAME2.test(raw["group"].value)) report(`${fileName}:${raw["group"].line}: group must be a group id, got "${raw["group"].value}"`);
  for (const key of ["consent", "until"]) {
    if (raw[key] && !isDate2(raw[key].value)) report(`${fileName}:${raw[key].line}: ${key} must be a date YYYY-MM-DD, got "${raw[key].value}"`);
  }
  if (raw["consent"] && raw["until"] && isDate2(raw["until"].value) && isDate2(raw["consent"].value) && raw["until"].value <= raw["consent"].value) {
    report(`${fileName}:${raw["until"].line}: until ${raw["until"].value} is not after consent ${raw["consent"].value}`);
  }
  let photos;
  if (raw["photos"]) {
    photos = raw["photos"].value.split(",").map((p) => p.trim()).filter(Boolean);
    for (const p of photos) {
      if (!NAME2.test(p)) report(`${fileName}:${raw["photos"].line}: photos must be photo ids, got "${p}"`);
      if (photos.indexOf(p) !== photos.lastIndexOf(p)) report(`${fileName}:${raw["photos"].line}: photo "${p}" is listed twice`);
    }
  }
  for (const q of quotes) {
    if (q.lines.length === 0 && !failedWithin(q.line)) report(`${fileName}:${q.line}: empty quote (the person's words go on the following 2-space lines)`);
  }
  return {
    id: raw["id"].value,
    description,
    ...raw["name"] ? { name: raw["name"].value } : {},
    role: raw["role"].value,
    ...raw["since"] ? { since: raw["since"].value } : {},
    ...raw["place"] ? { place: raw["place"].value } : {},
    ...raw["group"] ? { group: raw["group"].value } : {},
    ...raw["reason"] ? { reason: raw["reason"].value } : {},
    ...raw["context"] ? { context: raw["context"].value } : {},
    ...photos ? { photos } : {},
    ...raw["consent"] ? { consent: raw["consent"].value } : {},
    ...raw["until"] ? { until: raw["until"].value } : {},
    quotes: quotes.map((q) => q.lines.join("\n"))
  };
}
function personLabel(person) {
  return person.name ?? person.role;
}
function hasSomethingToShow(person) {
  return person.quotes.length > 0 || (person.photos?.length ?? 0) > 0;
}
function checkPerson(person, facts, fileName) {
  const problems = [];
  if (facts.groups && person.group) {
    const group = facts.groups.find((g) => g.id === person.group);
    if (!group) problems.push(`${fileName}: group "${person.group}" does not exist`);
    else if (!group.members?.includes(person.id)) problems.push(`${fileName}: group "${group.id}" doesn't list "${person.id}" in its members: (a membership is written on both sides)`);
  }
  if (facts.places && person.place && !facts.places.some((p) => p.id === person.place)) problems.push(`${fileName}: place "${person.place}" does not exist`);
  return problems;
}

// parser/groupParser.ts
var KEYS3 = /* @__PURE__ */ new Set(["id", "name", "role", "since", "where", "members", "links", "photos", "context"]);
var NAME3 = /^[a-z][a-z0-9-]*$/;
var LINK = /^https:\/\/\S+$/;
function parseGroupFile(content, fileName) {
  const raw = {};
  let description = "";
  const quotes = [];
  let quote = null;
  eachLine(content, (rawLine, i) => {
    const lineNum = i + 1;
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();
    if (line === "") return;
    if (line.startsWith("#") && (indent === 0 || !quote)) {
      if (indent === 0) description = description ? `${description} ${line.slice(1).trim()}` : line.slice(1).trim();
      return;
    }
    if (indent === 0) {
      quote = null;
      if (line === "quote") {
        quote = { lines: [], line: lineNum };
        quotes.push(quote);
        return;
      }
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value" or a quote block, got "${line}"`);
      const key = line.slice(0, colonIdx).trim();
      const rest = line.slice(colonIdx + 1).trim();
      const value = key === "links" ? rest : rest.replace(/\s+#.*$/, "");
      if (!KEYS3.has(key)) throw new Error(`${fileName}:${lineNum}: unknown key "${key}" (expected ${[...KEYS3].join(", ")} or a quote block)`);
      if (raw[key]) throw new Error(`${fileName}:${lineNum}: duplicate "${key}"`);
      if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
      raw[key] = { value, line: lineNum };
      return;
    }
    if (!quote || indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent (a quote's lines use 2 spaces under "quote")`);
    quote.lines.push(line);
  });
  if (!raw["id"] && !failedKey("id")) report(`${fileName}: missing group id (add "id:" line)`);
  if (raw["id"] && !NAME3.test(raw["id"].value)) report(`${fileName}:${raw["id"].line}: group id must be lowercase kebab-case, got "${raw["id"].value}"`);
  if (!raw["name"] && !failedKey("name")) report(`${fileName}: group needs name: (the name as posts write it)`);
  if (!raw["role"] && !failedKey("role")) report(`${fileName}: group needs role: (what the group is to the brand, as a post would say it)`);
  if (raw["since"] && !isDateOrYear(raw["since"].value)) report(`${fileName}:${raw["since"].line}: since must be a date YYYY-MM-DD or a year YYYY, got "${raw["since"].value}"`);
  const idList = (key, what) => {
    if (!raw[key]) return void 0;
    const ids = raw[key].value.split(",").map((p) => p.trim()).filter(Boolean);
    for (const id of ids) {
      if (!NAME3.test(id)) report(`${fileName}:${raw[key].line}: ${key} must be ${what} ids, got "${id}"`);
      if (ids.indexOf(id) !== ids.lastIndexOf(id)) report(`${fileName}:${raw[key].line}: ${what} "${id}" is listed twice`);
    }
    return ids;
  };
  const members = idList("members", "person");
  const photos = idList("photos", "photo");
  let links;
  if (raw["links"]) {
    links = raw["links"].value.split(",").map((l) => l.trim()).filter(Boolean);
    for (const l of links) {
      if (!LINK.test(l)) report(`${fileName}:${raw["links"].line}: links must be https links, got "${l}"`);
    }
  }
  for (const q of quotes) {
    if (q.lines.length === 0 && !failedWithin(q.line)) report(`${fileName}:${q.line}: empty quote (the group's words go on the following 2-space lines)`);
  }
  return {
    id: raw["id"].value,
    description,
    name: raw["name"].value,
    role: raw["role"].value,
    ...raw["since"] ? { since: raw["since"].value } : {},
    ...raw["where"] ? { where: raw["where"].value } : {},
    ...members ? { members } : {},
    ...links ? { links } : {},
    ...photos ? { photos } : {},
    ...raw["context"] ? { context: raw["context"].value } : {},
    quotes: quotes.map((q) => q.lines.join("\n"))
  };
}
function groupHasSomethingToShow(group) {
  return group.quotes.length > 0 || (group.photos?.length ?? 0) > 0;
}
function checkGroup(group, facts, fileName) {
  const problems = [];
  if (!facts.people) return problems;
  for (const id of group.members ?? []) {
    const person = facts.people.find((p) => p.id === id);
    if (!person) problems.push(`${fileName}: member "${id}" does not exist`);
    else if (person.group !== group.id) problems.push(`${fileName}: member "${id}" ${person.group ? `belongs to group "${person.group}"` : "names no group"} (add "group: ${group.id}" to the person)`);
  }
  return problems;
}

// parser/workParser.ts
var KEYS4 = /* @__PURE__ */ new Set(["id", "title", "kind", "by", "on", "days", "time", "lead", "until", "when", "place", "price", "links", "photos"]);
var NAME4 = /^[a-z][a-z0-9-]*$/;
var LINK2 = /^https:\/\/\S+$/;
var DEFAULT_LEAD = 14;
var HEX = /^#[0-9a-fA-F]{6}$/;
var NEAR_DUPLICATE = 0.03;
function isHexItem(value) {
  return HEX.test(value);
}
function oklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ];
}
function colorDistance(a, b) {
  const [p, q] = [oklab(a), oklab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
function parseWorkFile(content, fileName) {
  const raw = {};
  let description = "";
  let facts = null;
  let inFacts = false;
  let items = null;
  let inItems = false;
  const reviews = [];
  let review = null;
  eachLine(content, (rawLine, i) => {
    const lineNum = i + 1;
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();
    if (line === "") return;
    if (line.startsWith("#") && (indent === 0 || !inFacts && !inItems && !review || inItems && /^#(\s|$)/.test(line))) {
      if (indent === 0) description = description ? `${description} ${line.slice(1).trim()}` : line.slice(1).trim();
      return;
    }
    if (indent === 0) {
      inFacts = false;
      inItems = false;
      review = null;
      if (line === "review") {
        review = { lines: [], keys: {}, line: lineNum };
        reviews.push(review);
        return;
      }
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value", a "facts:" block or a review block, got "${line}"`);
      const key = line.slice(0, colonIdx).trim();
      const rest = line.slice(colonIdx + 1).trim();
      const value = key === "links" ? rest : rest.replace(/\s+#.*$/, "");
      if (key === "facts") {
        if (facts) throw new Error(`${fileName}:${lineNum}: duplicate "facts"`);
        if (value) throw new Error(`${fileName}:${lineNum}: facts go on the following 2-space lines, after a bare "facts:"`);
        facts = { lines: [], line: lineNum };
        inFacts = true;
        return;
      }
      if (key === "items") {
        if (items) throw new Error(`${fileName}:${lineNum}: duplicate "items"`);
        if (value && value !== "cycle") throw new Error(`${fileName}:${lineNum}: items is a bare "items:" or "items: cycle", the items go on the following 2-space lines, got "${value}"`);
        items = { list: [], line: lineNum, cycle: value === "cycle" };
        inItems = true;
        return;
      }
      if (!KEYS4.has(key)) throw new Error(`${fileName}:${lineNum}: unknown key "${key}" (expected ${[...KEYS4].join(", ")} , a facts: block or a review block)`);
      if (raw[key]) throw new Error(`${fileName}:${lineNum}: duplicate "${key}"`);
      if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
      raw[key] = { value, line: lineNum };
      return;
    }
    if (review) {
      if (indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent (a review's lines use 2 spaces under "review")`);
      const key = /^(by|on|link):\s*(.*)$/.exec(line);
      if (key && review.lines.length === 0) {
        if (review.keys[key[1]] !== void 0) throw new Error(`${fileName}:${lineNum}: duplicate "${key[1]}" in review`);
        if (!key[2]) throw new Error(`${fileName}:${lineNum}: empty ${key[1]} in review`);
        review.keys[key[1]] = key[2].trim();
        return;
      }
      review.lines.push(line);
      return;
    }
    if (inItems && items) {
      if (indent === 2) {
        const m = /^(\S(?:.*?\S)?)(?:\s{2,}(\S.*))?$/.exec(line);
        items.list.push({ value: m[1], ...m[2] ? { name: m[2] } : {}, line: lineNum });
        return;
      }
      const item = items.list[items.list.length - 1];
      if (indent !== 4 || !item) throw new Error(`${fileName}:${lineNum}: unexpected indent (an item is "VALUE  Name" on a 2-space line, its note on 4-space lines below)`);
      item.note = item.note ? `${item.note} ${line}` : line;
      return;
    }
    if (!inFacts || !facts || indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent (the facts' lines use 2 spaces under "facts:")`);
    facts.lines.push(line);
  });
  const at = (key) => `${fileName}:${raw[key].line}`;
  if (!raw["id"] && !failedKey("id")) report(`${fileName}: missing work id (add "id:" line)`);
  if (raw["id"] && !NAME4.test(raw["id"].value)) report(`${at("id")}: work id must be lowercase kebab-case, got "${raw["id"].value}"`);
  if (!raw["title"] && !failedKey("title")) report(`${fileName}: work needs title: (the title as posts write it)`);
  if (!raw["kind"] && !failedKey("kind")) report(`${fileName}: work needs kind: (what it is, in the brand's own word: bread, album, class, event)`);
  const idList = (key, what) => {
    if (!raw[key]) return void 0;
    const ids = raw[key].value.split(",").map((p) => p.trim()).filter(Boolean);
    for (const id of ids) {
      if (!NAME4.test(id)) report(`${at(key)}: ${key} must be ${what} ids, got "${id}"`);
      if (ids.indexOf(id) !== ids.lastIndexOf(id)) report(`${at(key)}: "${id}" is listed twice in ${key}`);
    }
    return ids;
  };
  const by = idList("by", "person or group");
  const photos = idList("photos", "photo");
  let on;
  if (raw["on"]) {
    const onValue = raw["on"].value;
    const m = /^(\d{2}-\d{2}|\d{4}-\d{2}-\d{2})(?:\.\.(\d{2}-\d{2}|\d{4}-\d{2}-\d{2}))?$/.exec(onValue);
    const yearly = !!m && m[1].length === 5;
    const valid = (d) => yearly ? isMonthDay(d) : isDate2(d);
    if (!m || !valid(m[1]) || m[2] && (m[2].length !== m[1].length || !valid(m[2]))) {
      report(`${at("on")}: on must be "MM-DD", "MM-DD..MM-DD", "YYYY-MM-DD" or "YYYY-MM-DD..YYYY-MM-DD", got "${onValue}"`);
    } else {
      const to = m[2] ?? m[1];
      if (!yearly && to < m[1]) report(`${at("on")}: on ends before it starts (${onValue})`);
      on = { from: m[1], to, yearly };
    }
  }
  let days;
  if (raw["days"]) {
    days = parseDayList(raw["days"].value) ?? void 0;
    if (!days) report(`${at("days")}: days must be weekdays like sat, thu-fri or mon, wed, got "${raw["days"].value}"`);
  }
  let time;
  if (raw["time"]) {
    time = parseTimeSpan(raw["time"].value) ?? void 0;
    if (!time) report(`${at("time")}: time must be "HH:MM-HH:MM" or "HH:MM", got "${raw["time"].value}"`);
  }
  let lead = DEFAULT_LEAD;
  if (raw["lead"]) {
    if (!/^\d+$/.test(raw["lead"].value)) report(`${at("lead")}: lead must be a whole number of days, got "${raw["lead"].value}"`);
    if (!raw["on"] && !failedKey("on")) report(`${at("lead")}: lead counts the days before on:, which the work doesn't have`);
    lead = Number(raw["lead"].value);
  }
  if (raw["until"] && !isDate2(raw["until"].value)) report(`${at("until")}: until must be a date YYYY-MM-DD, got "${raw["until"].value}"`);
  if (raw["until"] && isDate2(raw["until"].value) && on && !on.yearly && raw["until"].value < on.from) report(`${at("until")}: until ${raw["until"].value} is before on ${on.from}`);
  for (const key of ["when", "place"]) {
    if (raw[key] && !NAME4.test(raw[key].value)) report(`${at(key)}: ${key} must be ${key === "when" ? "the name of a .time window or season" : "a place id"}, got "${raw[key].value}"`);
  }
  let links;
  if (raw["links"]) {
    links = raw["links"].value.split(",").map((l) => l.trim()).filter(Boolean);
    for (const l of links) {
      if (!LINK2.test(l)) report(`${at("links")}: links must be https links, got "${l}"`);
    }
  }
  const factsBlock = facts;
  if (factsBlock && factsBlock.lines.length === 0 && !failedWithin(factsBlock.line)) report(`${fileName}:${factsBlock.line}: empty facts (the facts go on the following 2-space lines)`);
  const itemsBlock = items;
  if (itemsBlock) {
    if (itemsBlock.list.length === 0 && !failedWithin(itemsBlock.line)) report(`${fileName}:${itemsBlock.line}: empty items (one item per 2-space line: "VALUE  Name")`);
    if (!raw["on"] && !failedKey("on") || on?.yearly) report(`${fileName}:${itemsBlock.line}: items count from the work's start, which needs a one-off on: YYYY-MM-DD`);
    itemsBlock.list.forEach((item, i) => {
      for (const other of itemsBlock.list.slice(0, i)) {
        if (other.value.toLowerCase() === item.value.toLowerCase()) report(`${fileName}:${item.line}: item "${item.value}" repeats line ${other.line}`);
        if (isHexItem(item.value) && isHexItem(other.value) && colorDistance(item.value, other.value) < NEAR_DUPLICATE) {
          report(`${fileName}:${item.line}: item ${item.value} looks the same as ${other.value} on line ${other.line} (closer than ${NEAR_DUPLICATE} in OKLab)`);
        }
      }
    });
  }
  for (const r of reviews) {
    if (!r.keys["by"] && !failedKey("by")) report(`${fileName}:${r.line}: review needs by: (who wrote it where, as a post credits it)`);
    if (r.lines.length === 0 && !failedWithin(r.line)) report(`${fileName}:${r.line}: empty review (the critic's words go on the 2-space lines after by:, on: and link:)`);
    if (r.keys["on"] !== void 0 && !isDate2(r.keys["on"])) report(`${fileName}:${r.line}: review on must be a date YYYY-MM-DD, got "${r.keys["on"]}"`);
    if (r.keys["link"] !== void 0 && !LINK2.test(r.keys["link"])) report(`${fileName}:${r.line}: review link must be an https link, got "${r.keys["link"]}"`);
  }
  return {
    id: raw["id"].value,
    description,
    title: raw["title"].value,
    kind: raw["kind"].value,
    ...by ? { by } : {},
    ...on ? { on } : {},
    ...days ? { days } : {},
    ...time ? { time } : {},
    lead,
    ...raw["until"] ? { until: raw["until"].value } : {},
    ...raw["when"] ? { when: raw["when"].value } : {},
    ...raw["place"] ? { place: raw["place"].value } : {},
    ...raw["price"] ? { price: raw["price"].value } : {},
    ...links ? { links } : {},
    ...photos ? { photos } : {},
    ...factsBlock ? { facts: factsBlock.lines.join("\n") } : {},
    ...itemsBlock ? { items: itemsBlock.list.map(({ line: _, ...item }) => item) } : {},
    ...itemsBlock?.cycle ? { itemsCycle: true } : {},
    reviews: reviews.map((r) => ({
      text: r.lines.join("\n"),
      by: r.keys["by"],
      ...r.keys["on"] ? { on: r.keys["on"] } : {},
      ...r.keys["link"] ? { link: r.keys["link"] } : {}
    }))
  };
}
function checkWork(work, facts, fileName) {
  const problems = [];
  if (facts.people !== void 0 || facts.groups !== void 0) {
    for (const id of work.by ?? []) {
      const known = (facts.people ?? []).some((p) => p.id === id) || (facts.groups ?? []).some((g) => g.id === id);
      if (!known) problems.push(`${fileName}: by "${id}" is neither a person nor a group`);
    }
  }
  if (facts.time !== void 0 && work.when && !(facts.time && timeEntryNames(facts.time).includes(work.when))) {
    problems.push(`${fileName}: when "${work.when}" is not in the .time${facts.time ? "" : " (the brand has no .time)"}`);
  }
  if (facts.places && work.place && !facts.places.some((p) => p.id === work.place)) problems.push(`${fileName}: place "${work.place}" does not exist`);
  return problems;
}

// parser/storyParser.ts
var STORY_VARIABLES = {
  weekday: { maxLength: 10, shortMaxLength: 3 },
  // "Donnerstag", short "Thu"
  date: { maxLength: 13, shortMaxLength: 7 },
  // "30. September", short "30. Sep"
  sunrise: { maxLength: 8, location: true },
  // "12:59 PM"
  sunset: { maxLength: 8, location: true },
  "day-length": { maxLength: 15, location: true },
  // "16 Std. 59 Min."
  moon: { maxLength: 20, location: true },
  // "abnehmender Halbmond"
  temperature: { maxLength: 6, location: true },
  // "-12 °C"
  wind: { maxLength: 6, location: true },
  // "12 Bft"
  "wind-direction": { maxLength: 18, location: true },
  // "from the northwest"
  weather: { maxLength: 13, location: true },
  // "teils bewölkt"
  place: { maxLength: 0, place: true },
  address: { maxLength: 0, place: true, needs: "address" },
  street: { maxLength: 0, place: true, needs: "address" },
  hours: { maxLength: 0, place: true, needs: "hours" },
  "week-hours": { maxLength: 0, place: true, needs: "hours" },
  opens: { maxLength: 8, place: true, needs: "hours" },
  // "10:30 AM"
  closes: { maxLength: 8, place: true, needs: "hours" },
  opening: { maxLength: 13, shortMaxLength: 7, place: true, needs: "opening" },
  // "30. September"
  "new-week-hours": { maxLength: 0, place: true, needs: "hoursFrom" },
  // the week of the next "hours from" block
  "new-hours-from": { maxLength: 13, shortMaxLength: 7, place: true, needs: "hoursFrom" },
  // the day it starts
  season: { maxLength: 0, time: "seasons" },
  // the season's label
  founded: { maxLength: 4, time: "founded" },
  // "2019"
  years: { maxLength: 3, time: "founded" },
  // "7"
  daily: { maxLength: 8, time: "daily" },
  // "10:30 AM"
  person: { maxLength: 0, person: true },
  // the name, or the role without a name
  role: { maxLength: 0, person: true },
  // the role
  since: { maxLength: 4, person: true, personNeeds: "since" },
  // "2006"
  "since-years": { maxLength: 3, person: true, personNeeds: "since" },
  // "20"
  reason: { maxLength: 0, person: true, personNeeds: "reason" },
  // the reason
  group: { maxLength: 0, group: true },
  // the group's name
  where: { maxLength: 0, group: true, groupNeeds: "where" },
  // the region
  "group-since": { maxLength: 4, group: true, groupNeeds: "since" },
  // "2001"
  "group-years": { maxLength: 3, group: true, groupNeeds: "since" },
  // "25"
  work: { maxLength: 0, work: true },
  // the title
  kind: { maxLength: 0, work: true },
  // the kind
  by: { maxLength: 0, work: true },
  // the names of its by: ids, or the brand's name
  price: { maxLength: 0, work: true, workNeeds: "price" },
  // the price
  on: { maxLength: 13, shortMaxLength: 7, work: true, workNeeds: "on" },
  // "30. September"
  time: { maxLength: 17, work: true, workNeeds: "time" },
  // "10:30 AM–10:30 PM"
  "days-until": { maxLength: 3, work: true, workNeeds: "on" },
  // "365"
  item: { maxLength: 0, work: true, workNeeds: "items" },
  // the day's item: "#002B36"
  "item-name": { maxLength: 0, work: true, workNeeds: "items" },
  // its name
  "item-note": { maxLength: 0, work: true, workNeeds: "items" },
  // its note
  n: { maxLength: 2, list: true },
  // "10": the page's position in its page list
  count: { maxLength: 2, list: true },
  // "10": how many pages the page list has
  folio: { maxLength: 3, document: true },
  // "7": the page of the document the text stands on
  story: { maxLength: 0, document: true },
  // {story NAME}: the story's "story NAME:" line
  contents: { maxLength: 0, document: true }
  // {contents SLOT}: a line per page that writes SLOT, with its number
};
var HOURS_RANGE_LENGTH = 17;
var WEEK_DAYS_LENGTH = 8;
var HOURS_CLOSED_LENGTH = 11;
var SPECIAL_DAY_LENGTH = 12;
var SPECIAL_RUN_LENGTH = 26;
var BY_AND_LENGTH = 5;
var ID = /^[a-z][a-z0-9-]*$/;
var VARIABLE = /\{([a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*)?)\}/g;
function storyTextVariables(text) {
  return [...text.matchAll(VARIABLE)].map((m) => m[1]).filter((v) => !v.startsWith("field "));
}
function variableKey(name) {
  const key = name.split(" ")[0];
  return key in STORY_VARIABLES ? key : void 0;
}
function isNamed(name) {
  return name.startsWith("daily ") || name.startsWith("hours ") || name.startsWith("story ") || name.startsWith("contents ");
}
function isShort(name) {
  return name.endsWith(" short") && !isNamed(name);
}
function parseStoryFile(content, fileName) {
  const lines = content.split("\n");
  let id = "";
  let name = "";
  let description = "";
  let format = "";
  let topic;
  let scrim;
  let place;
  let when;
  let person;
  let group;
  let work;
  const values = {};
  const pages = [];
  const examples = [];
  let currentPage = null;
  let currentExample = null;
  let currentExamplePage = null;
  let multiKey = null;
  let multiIndent = 0;
  let multiBlank = false;
  let currentItem = null;
  const examplePageLines = /* @__PURE__ */ new Map();
  let promptLine = 0;
  let inPrompt = false;
  const promptLines = [];
  let promptModel;
  function readKey(line, lineNum, target, extra, allowVariables) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value", got "${line}"`);
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    if (target.keys.has(key)) throw new Error(`${fileName}:${lineNum}: duplicate "${key}"`);
    target.keys.add(key);
    if (key === "topic") {
      if (!value) throw new Error(`${fileName}:${lineNum}: empty topic`);
      target.topic = value;
      return null;
    }
    if (extra.includes(key)) {
      if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
      return { key, value };
    }
    if (!isSlotIdShape(key)) throw new Error(`${fileName}:${lineNum}: unknown key "${key}" (expected ${[...extra, "topic"].join(", ")} or a slot id)`);
    if (!value) return { multi: key };
    checkVariables(value, lineNum, allowVariables);
    target.texts[key] = value;
    return null;
  }
  function readPlacedPhoto(line, lineNum, target) {
    const m = line.match(/^photo\s+([^\s:]+)\s*:\s*(.*)$/);
    if (!m) return false;
    const at = `${fileName}:${lineNum}`, [, key, value] = m;
    if (!/^[a-z][a-z0-9-]*$/.test(key)) throw new Error(`${at}: invalid photo key "${key}" (expected lowercase letters, digits and hyphens)`);
    if (target.placedPhotos?.[key]) throw new Error(`${at}: duplicate "photo ${key}"`);
    const v = value.match(/^([^\s,]+)(?:\s+focus\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%(?:\s+zoom\s+(\d+(?:\.\d+)?)%)?)?$/);
    if (!v) throw new Error(`${at}: invalid photo ${key} "${value}" (expected "ID" or "ID focus X% Y% [zoom Z%]")`);
    const focus = v[2] === void 0 ? void 0 : [Number(v[2]), Number(v[3])], zoom = v[4] === void 0 ? void 0 : Number(v[4]);
    if (focus?.some((n) => n > 100)) throw new Error(`${at}: photo ${key}: focus is a point of the photo, 0% to 100%`);
    if (zoom !== void 0 && zoom < 100) throw new Error(`${at}: photo ${key}: zoom is at least 100%, the photo always fills its cells`);
    (target.placedPhotos ??= {})[key] = { photo: v[1], ...focus ? { focus } : {}, ...zoom !== void 0 ? { zoom } : {} };
    return true;
  }
  function checkVariables(text, lineNum, allowed) {
    for (const v of storyTextVariables(text)) {
      if (!allowed) throw new Error(`${fileName}:${lineNum}: variable "{${v}}" in an example \u2014 examples are sample texts, variables belong in page texts`);
      if (v === "story" || v === "contents") throw new Error(`${fileName}:${lineNum}: "{${v}}" needs ${v === "story" ? 'the name of a "story NAME:" line, e.g. {story issue}' : "the slot that is a page's title, e.g. {contents title}"}`);
      if (v === "daily") throw new Error(`${fileName}:${lineNum}: "{daily}" needs the moment's name, e.g. {daily oven}`);
      const key = variableKey(v);
      if (!key) throw new Error(`${fileName}:${lineNum}: unknown variable "{${v}}" (expected ${Object.keys(STORY_VARIABLES).map((k) => k === "daily" ? "{daily NAME}" : k === "story" ? "{story NAME}" : k === "contents" ? "{contents SLOT}" : k === "hours" ? "{hours}, {hours NAME}" : `{${k}}`).join(", ")})`);
      if (!isNamed(v) && v !== key) {
        const short = Object.entries(STORY_VARIABLES).filter(([, d]) => d.shortMaxLength).map(([k]) => `{${k} short}`).join(", ");
        if (!isShort(v)) throw new Error(`${fileName}:${lineNum}: "{${v}}": the only word after a variable's name is "short" (${short})`);
        if (!STORY_VARIABLES[key].shortMaxLength) throw new Error(`${fileName}:${lineNum}: "{${v}}": {${key}} has no short form (${short})`);
      }
    }
  }
  function closeBlocks() {
    currentPage = null;
    currentExample = null;
    currentExamplePage = null;
    currentItem = null;
    multiKey = null;
    inPrompt = false;
  }
  let i = 0;
  readLines(lines, () => i, (n) => {
    i = n;
  }, () => {
    for (; i < lines.length; i++) {
      const lineNum = i + 1;
      const raw = lines[i];
      const line = raw.trim();
      const indent = raw.length - raw.trimStart().length;
      if (line === "") {
        if (multiKey && (currentItem ?? currentExamplePage ?? currentPage)?.texts[multiKey]) multiBlank = true;
        continue;
      }
      if (inPrompt && indent >= 2) {
        const model = promptLines.length === 0 && promptModel === void 0 ? /^model:\s*(.*)$/.exec(line) : null;
        if (model) {
          if (!ID.test(model[1])) throw new Error(`${fileName}:${lineNum}: invalid model "${model[1]}" (expected a model name like haiku)`);
          promptModel = model[1];
        } else promptLines.push(line);
        continue;
      }
      if (line.startsWith("#")) {
        if (indent === 0) description = description ? `${description} ${line.slice(1).trim()}` : line.slice(1).trim();
        continue;
      }
      if (multiKey && indent >= multiIndent) {
        const target = currentItem ?? currentExamplePage ?? currentPage;
        checkVariables(line, lineNum, !currentExamplePage);
        const prev = target.texts[multiKey];
        target.texts[multiKey] = prev ? `${prev}${multiBlank ? "\n\n" : "\n"}${line}` : line;
        multiBlank = false;
        continue;
      }
      if (multiKey) {
        const target = currentItem ?? currentExamplePage ?? currentPage;
        if (!target.texts[multiKey]) throw new Error(`${fileName}:${lineNum}: "${multiKey}:" has no text (write it after the colon or on the following, deeper lines)`);
        multiKey = null;
      }
      if (indent === 0) {
        closeBlocks();
        if (line === "page") {
          currentPage = { purpose: "", texts: {}, line: lineNum, keys: /* @__PURE__ */ new Set() };
          pages.push(currentPage);
          continue;
        }
        if (line === "example") {
          currentExample = { pages: [], line: lineNum };
          examples.push(currentExample);
          continue;
        }
        if (line === "prompt") {
          if (promptLine) throw new Error(`${fileName}:${lineNum}: duplicate "prompt" (a story has one)`);
          promptLine = lineNum;
          inPrompt = true;
          continue;
        }
        const colonIdx = line.indexOf(":");
        const key = colonIdx === -1 ? line : line.slice(0, colonIdx).trim();
        const value = colonIdx === -1 ? "" : line.slice(colonIdx + 1).trim();
        if (key === "when" || key === "person" || key === "group" || key === "work") {
          if (!ID.test(value)) throw new Error(`${fileName}:${lineNum}: invalid ${key} "${value}" (expected the ${key === "when" ? "name of one .time window or season" : `id of one .${key}`})`);
          if (key === "when") when = value;
          else if (key === "person") person = value;
          else if (key === "group") group = value;
          else work = value;
          continue;
        }
        const own = key.match(/^story\s+(\S+)$/);
        if (own) {
          if (!ID.test(own[1])) throw new Error(`${fileName}:${lineNum}: invalid name "story ${own[1]}" (expected lowercase letters, digits and hyphens)`);
          if (!value) throw new Error(`${fileName}:${lineNum}: empty "story ${own[1]}"`);
          if (values[own[1]] !== void 0) throw new Error(`${fileName}:${lineNum}: duplicate "story ${own[1]}"`);
          if (storyTextVariables(value).length) throw new Error(`${fileName}:${lineNum}: "story ${own[1]}" is fixed text, it takes no variables`);
          values[own[1]] = value;
          continue;
        }
        if (key === "id" || key === "name" || key === "format" || key === "topic" || key === "place") {
          if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
          if (key === "id") id = value;
          else if (key === "name") name = value;
          else if (key === "format") format = value;
          else if (key === "place") place = value;
          else topic = value;
          continue;
        }
        if (key === "scrim") {
          if (value !== "none") throw new Error(`${fileName}:${lineNum}: invalid scrim "${value}" (expected none; how dark is the brand's photo-look scrim)`);
          scrim = "none";
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: unexpected "${line}"`);
      }
      if (currentPage) {
        if (indent !== 2) throw new Error(`${fileName}:${lineNum}: unexpected indent in page (page keys use 2 spaces)`);
        if (readPlacedPhoto(line, lineNum, currentPage)) continue;
        if (/^when\s*:/.test(line)) throw new Error(`${fileName}:${lineNum}: when: is not a page key: a page about an occasion names its work with "work:" (an event is a work since v0.44); a window or season goes on the story`);
        const read = readKey(line, lineNum, currentPage, ["purpose", "composition", "illustration", "photo", "video", "placeholder", "theme", "background", "place", "person", "group", "work", "repeat", "continues", "spread", "section"], true);
        if (read && "multi" in read) {
          multiKey = read.multi;
          multiIndent = 4;
        } else if (read?.key === "purpose") currentPage.purpose = read.value;
        else if (read?.key === "place" || read?.key === "person" || read?.key === "group" || read?.key === "work") {
          if (!ID.test(read.value)) throw new Error(`${fileName}:${lineNum}: invalid ${read.key} "${read.value}" (expected the id of one .${read.key})`);
          currentPage[read.key] = read.value;
        } else if (read?.key === "illustration") currentPage.illustrations = read.value.split(",").map((id2) => id2.trim()).filter(Boolean);
        else if (read?.key === "photo") {
          const ids = read.value.split(",").map((id2) => id2.trim()).filter(Boolean);
          if (ids.includes("camera")) {
            if (ids.length > 1) throw new Error(`${fileName}:${lineNum}: photo: camera stands alone, without photo ids`);
            if (currentPage.videos) throw new Error(`${fileName}:${lineNum}: photo: camera stands alone, without a video`);
            currentPage.camera = true;
          } else currentPage.photos = ids;
        } else if (read?.key === "video") {
          if (currentPage.camera) throw new Error(`${fileName}:${lineNum}: photo: camera stands alone, without a video`);
          const ids = read.value.split(",").map((id2) => id2.trim()).filter(Boolean);
          if (ids.length) currentPage.videos = ids;
        } else if (read?.key === "placeholder") {
          if (read.value !== "true" && read.value !== "false") throw new Error(`${fileName}:${lineNum}: invalid placeholder "${read.value}" (expected true or false)`);
          if (read.value === "true") currentPage.placeholder = true;
        } else if (read?.key === "theme") currentPage.theme = read.value;
        else if (read?.key === "background") {
          if (/^#[0-9a-fA-F]{6}$/.test(read.value) || read.value === "{item}") currentPage.background = read.value;
          else if (/^[a-z0-9][a-z0-9-]*$/.test(read.value)) currentPage.backgroundName = read.value;
          else throw new Error(`${fileName}:${lineNum}: invalid background "${read.value}" (expected #RRGGBB, {item} or a background name)`);
        } else if (read?.key === "continues") {
          if (read.value !== "true" && read.value !== "false") throw new Error(`${fileName}:${lineNum}: invalid continues "${read.value}" (expected true or false)`);
          if (read.value === "true") currentPage.continues = true;
        } else if (read?.key === "section") {
          if (!/^[a-z0-9][a-z0-9-]*$/.test(read.value)) throw new Error(`${fileName}:${lineNum}: invalid section "${read.value}" (expected a name of lowercase letters, digits and hyphens)`);
          currentPage.section = read.value;
        } else if (read?.key === "spread") {
          if (read.value !== "true" && read.value !== "false") throw new Error(`${fileName}:${lineNum}: invalid spread "${read.value}" (expected true or false)`);
          if (read.value === "true") currentPage.spread = true;
        } else if (read?.key === "repeat") {
          const m = /^(\d+)\s*-\s*(\d+)$/.exec(read.value);
          const min = m ? parseInt(m[1], 10) : 0;
          const max = m ? parseInt(m[2], 10) : 0;
          if (!m || min < 1 || max < min) throw new Error(`${fileName}:${lineNum}: invalid repeat "${read.value}" (expected MIN-MAX, e.g. 2-6, with 1 <= MIN <= MAX)`);
          currentPage.repeat = { min, max };
        } else if (read) currentPage.composition = read.value;
        continue;
      }
      if (currentExample) {
        if (indent === 2) {
          currentExamplePage = null;
          currentItem = null;
          const pageHead = /^page\s+(\d+)$/.exec(line);
          if (pageHead) {
            const n = parseInt(pageHead[1], 10);
            currentExamplePage = { page: n, texts: {}, line: lineNum, keys: /* @__PURE__ */ new Set() };
            currentExample.pages.push(currentExamplePage);
            examplePageLines.set(currentExamplePage, lineNum);
            continue;
          }
          if (line.startsWith("when:")) {
            const value = line.slice(5).trim();
            if (!ID.test(value)) throw new Error(`${fileName}:${lineNum}: invalid when "${value}" (expected the name of one .time window or season)`);
            if (currentExample.when) throw new Error(`${fileName}:${lineNum}: duplicate "when" in example`);
            currentExample.when = value;
            continue;
          }
          if (line.startsWith("topic:")) {
            const value = line.slice(6).trim();
            if (!value) throw new Error(`${fileName}:${lineNum}: empty topic`);
            if (currentExample.topic) throw new Error(`${fileName}:${lineNum}: duplicate "topic" in example`);
            currentExample.topic = value;
            continue;
          }
          throw new Error(`${fileName}:${lineNum}: expected "topic:", "when:" or "page N" in example, got "${line}"`);
        }
        if (indent === 6 && currentItem) {
          const read = readKey(line, lineNum, currentItem, ["photo"], false);
          if (read && "multi" in read) {
            multiKey = read.multi;
            multiIndent = 8;
          } else if (read?.key === "photo") {
            if (read.value.includes(",")) throw new Error(`${fileName}:${lineNum}: an item names one photo`);
            currentItem.photo = read.value;
          }
          continue;
        }
        if (indent === 4 && currentExamplePage && ID.test(line)) {
          currentItem = { item: line, texts: {}, keys: /* @__PURE__ */ new Set() };
          (currentExamplePage.items ??= []).push(currentItem);
          continue;
        }
        if (indent === 4 && currentExamplePage) {
          currentItem = null;
          if (readPlacedPhoto(line, lineNum, currentExamplePage)) continue;
          const read = readKey(line, lineNum, currentExamplePage, ["photo"], false);
          if (read && "multi" in read) {
            multiKey = read.multi;
            multiIndent = 6;
          } else if (read?.key === "photo") {
            if (read.value.includes(",")) throw new Error(`${fileName}:${lineNum}: an example page names one photo, the one its texts belong to`);
            currentExamplePage.photo = read.value;
          }
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: unexpected indent in example (page N at 2 spaces, its keys and items at 4, an item's slots at 6)`);
      }
      throw new Error(`${fileName}:${lineNum}: unexpected "${line}"`);
    }
  });
  if (multiKey) {
    const target = currentItem ?? currentExamplePage ?? currentPage;
    if (!target.texts[multiKey] && !failedKey(multiKey)) report(`${fileName}:${lines.length}: "${multiKey}:" has no text`);
  }
  if (promptLine && promptLines.length === 0 && !failedWithin(promptLine)) report(`${fileName}:${promptLine}: "prompt" has no text (write the brief on the following, indented lines)`);
  if (!id && !failedKey("id")) report(`${fileName}: missing story id (add "id:" line)`);
  if (!format && !failedKey("format")) report(`${fileName}: missing "format:" line`);
  if (pages.length === 0 && !failedKey("page")) report(`${fileName}: no pages defined`);
  for (const [i2, p] of pages.entries()) {
    if (!p.continues) continue;
    const before = pages[i2 - 1];
    if (!before) throw new Error(`${fileName}:${p.line}: the first page continues none ("continues: true" takes what didn't fit on the page before)`);
    if (p.repeat || before.repeat) throw new Error(`${fileName}:${p.line}: a page list's page neither continues nor is continued`);
    if (p.purpose && p.purpose !== before.purpose) throw new Error(`${fileName}:${p.line}: the page continues page ${i2} in purpose "${before.purpose}", not "${p.purpose}"`);
    p.purpose = before.purpose;
    if (!p.composition && before.composition) p.composition = before.composition;
  }
  for (const [i2, p] of pages.entries()) {
    if (!p.spread) continue;
    if (p.repeat) throw new Error(`${fileName}:${p.line}: a page list's page is no spread ("spread: true" lies once, in the middle of the story)`);
    if (p.continues || pages[i2 + 1]?.continues) throw new Error(`${fileName}:${p.line}: a spread neither continues a page nor is continued (its composition counts the columns of two pages)`);
  }
  for (const p of pages) {
    if (!p.purpose && !failedKey("purpose")) report(`${fileName}:${p.line}: page without "purpose:"`);
  }
  for (const p of pages) {
    if (!p.placeholder) continue;
    if (p.camera) report(`${fileName}:${p.line}: placeholder: true needs photo or video ids to hold the place; photo: camera has none and asks for a photo by itself`);
    if (!p.camera && !p.photos?.length && !p.videos?.length && !failedKey("photo") && !failedKey("video")) report(`${fileName}:${p.line}: placeholder: true needs a "photo:" or "video:" on the page: its ids hold the place until a person replaces them`);
  }
  const lists = pages.filter((p) => p.repeat);
  if (lists.length > 1) report(`${fileName}:${lists[1].line}: a story has at most one page with "repeat:"`);
  for (const p of pages) {
    for (const text of Object.values(p.texts)) {
      const vars = storyTextVariables(text);
      if (vars.includes("n") && !p.repeat) report(`${fileName}:${p.line}: "{n}" only on the page with "repeat:", where it counts the copies`);
      if (vars.includes("count") && lists.length === 0) report(`${fileName}:${p.line}: "{count}" needs a page with "repeat:"`);
    }
  }
  for (const ex of examples) {
    if (ex.pages.length === 0 && !failedWithin(ex.line)) report(`${fileName}:${ex.line}: example without pages`);
    for (const ep of ex.pages) {
      const page = pages[ep.page - 1];
      const copy = ex.pages.filter((o) => o.page === ep.page).indexOf(ep) + 1;
      const at = `${fileName}:${examplePageLines.get(ep)}`;
      if (page && copy > 1 && !page.repeat) report(`${at}: duplicate "page ${ep.page}" in example`);
      if (page?.repeat && copy > page.repeat.max) report(`${at}: example has more than ${page.repeat.max} copies of page ${ep.page} (repeat: ${page.repeat.min}-${page.repeat.max})`);
    }
    for (const ep of ex.pages) {
      const at = `${fileName}:${examplePageLines.get(ep)}`;
      const page = pages[ep.page - 1];
      if (!page) {
        report(`${at}: example fills page ${ep.page}, the story has ${pages.length}`);
        continue;
      }
      if (Object.keys(ep.texts).length === 0 && !ep.items?.length && !ep.topic && !ep.photo && !ep.placedPhotos && !failedWithin(examplePageLines.get(ep))) report(`${at}: example page ${ep.page} is empty`);
      if (page.continues && ep.items?.length) throw new Error(`${at}: page ${ep.page} continues the page before, its items are those that didn't fit there`);
      for (const slot of Object.keys(ep.texts)) {
        if (page.texts[slot] !== void 0) report(`${at}: slot "${slot}" is fixed on page ${ep.page} and takes no example text`);
      }
    }
  }
  if (!name) name = id.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return {
    id,
    name,
    description,
    format,
    topic,
    ...scrim ? { scrim } : {},
    ...place ? { place } : {},
    ...when ? { when } : {},
    ...Object.keys(values).length ? { values } : {},
    ...person ? { person } : {},
    ...group ? { group } : {},
    ...work ? { work } : {},
    pages: pages.map(({ line: _line, keys: _keys, ...p }) => p),
    examples: examples.map(({ line: _line, ...ex }) => ({
      ...ex,
      pages: ex.pages.map((p) => {
        const { line: _l, keys: _k, ...rest } = p;
        return rest.items ? { ...rest, items: rest.items.map(({ item, texts, photo }) => ({ item, texts, ...photo ? { photo } : {} })) } : rest;
      })
    })),
    ...promptLines.length ? { prompt: promptLines.join("\n") } : {},
    ...promptModel ? { promptModel } : {}
  };
}
function storyPlace(story, places) {
  if (story.place) return places.find((p) => p.id === story.place);
  return places.length === 1 ? places[0] : void 0;
}
function variableProblem(v, src) {
  const key = variableKey(v);
  if (!key) return `unknown variable "{${v}}"`;
  const variable = STORY_VARIABLES[key];
  const needs = (what) => `variable "{${v}}" needs ${what}`;
  const { place, time } = src;
  if (variable.location && src.location === false && place?.latitude === void 0) return needs("a location block in the .brand");
  if (variable.place && src.places && !src.placeUnknown) {
    if (!place) return needs(`a place: ${src.places.length > 1 ? 'name it with "place:"' : "add a .place file"}`);
    if (v.startsWith("hours ")) {
      const name = v.slice("hours ".length);
      return place.specialHours?.some((s) => s.name === name) ? void 0 : needs(`an "hours ${name}" block in place "${place.id}"`);
    }
    if (variable.needs && !place[variable.needs]) return needs(`${{ hours: "an hours block", address: "an address:", opening: "an opening:", hoursFrom: 'an "hours from" block' }[variable.needs]} in place "${place.id}"`);
  }
  if (variable.time && time !== void 0) {
    const noTime = time ? "" : " (the brand has no .time)";
    if (variable.time === "seasons" && !time?.seasons.length) return needs(`season blocks in the .time${noTime}`);
    if (variable.time === "founded" && !time?.founded) return needs(`founded: in the .time${noTime}`);
    if (variable.time === "daily") {
      const name = v.slice("daily ".length);
      if (!time?.daily.some((d) => d.name === name)) return needs(`a daily moment "${name}" in the .time${noTime}`);
    }
  }
  if (variable.person && src.checked.person) {
    if (!src.named.person) return needs(src.nameIt.person);
    if (src.person && variable.personNeeds && !src.person[variable.personNeeds]) return needs(`${variable.personNeeds}: in person "${src.person.id}"`);
  }
  if (variable.group && src.checked.group) {
    if (!src.named.group) return needs(src.nameIt.group);
    if (src.group && variable.groupNeeds && !src.group[variable.groupNeeds]) return needs(`${variable.groupNeeds}: in group "${src.group.id}"`);
  }
  if (variable.work && src.checked.work) {
    if (!src.named.work) return needs(src.nameIt.work);
    if (src.work && variable.workNeeds && !src.work[variable.workNeeds]) return needs(`${variable.workNeeds}: in work "${src.work.id}"`);
    if (src.work?.items && (v === "item-name" || v === "item-note")) {
      const field = v === "item-name" ? "name" : "note";
      const bare = src.work.items.find((item) => !item[field]);
      if (bare) return needs(`a ${field} on every item of work "${src.work.id}", "${bare.value}" has none`);
    }
  }
  return void 0;
}
function longestWeek(hours) {
  const lines = weekOpeningDays(hours);
  if (!lines.length) return "x".repeat(HOURS_CLOSED_LENGTH);
  return lines.map((l) => "x".repeat(WEEK_DAYS_LENGTH + l.ranges.length * HOURS_RANGE_LENGTH + (l.ranges.length - 1) * 2)).join("\n");
}
function longestOf(texts, perLine) {
  if (!perLine) return texts.reduce((a, b) => b.length > a.length ? b : a, "");
  const weeks = texts.map((t) => t.split("\n"));
  const lines = Math.max(0, ...weeks.map((w) => w.length));
  const line = Math.max(0, ...weeks.flat().map((l) => l.length));
  return Array.from({ length: lines }, () => "x".repeat(line)).join("\n");
}
function longestText(text, { place, time, person, group, work, byNames }, perLine = false) {
  return text.replace(VARIABLE, (_, v) => {
    if (v === "season") return "x".repeat(Math.max(0, ...(time?.seasons ?? []).map((s) => s.label.length)));
    if (v === "person") return "x".repeat(person ? personLabel(person).length : 0);
    if (v === "role") return "x".repeat(person?.role.length ?? 0);
    if (v === "reason") return "x".repeat(person?.reason?.length ?? 0);
    if (v === "group") return "x".repeat(group?.name.length ?? 0);
    if (v === "where") return "x".repeat(group?.where?.length ?? 0);
    if (v === "work") return "x".repeat(work?.title.length ?? 0);
    if (v === "kind") return "x".repeat(work?.kind.length ?? 0);
    if (v === "price") return "x".repeat(work?.price?.length ?? 0);
    if (v === "item" || v === "item-name" || v === "item-note") {
      const field = v === "item" ? "value" : v === "item-name" ? "name" : "note";
      return "x".repeat(Math.max(0, ...(work?.items ?? []).map((item) => item[field]?.length ?? 0)));
    }
    if (v === "by") {
      const names = byNames ?? [];
      return "x".repeat(names.reduce((n, name) => n + name.length, 0) + Math.max(0, names.length - 1) * BY_AND_LENGTH);
    }
    if (v === "place") return "x".repeat(place?.name.length ?? 0);
    if (v === "address") return "x".repeat(place?.address?.length ?? 0);
    if (v === "street") return "x".repeat(place?.address ? addressStreet(place.address).length : 0);
    if (v === "hours") {
      const days = [
        ...[place?.hours, ...(place?.hoursFrom ?? []).map((h) => h.hours)].flatMap((week) => Object.values(week ?? {})),
        ...(place?.specialHours ?? []).flatMap((s) => s.days.map((d) => d.ranges))
      ];
      const lines = Math.max(1, ...days.map((r) => r.length));
      const line = Math.max(HOURS_CLOSED_LENGTH, ...days.flat().map((r) => (r.label ? r.label.length + 2 : 0) + HOURS_RANGE_LENGTH));
      return Array.from({ length: lines }, () => "x".repeat(line)).join("\n");
    }
    if (v === "week-hours") return longestOf([place?.hours ?? {}, ...(place?.hoursFrom ?? []).map((h) => h.hours)].map(longestWeek), perLine);
    if (v === "new-week-hours") return longestOf((place?.hoursFrom ?? []).map((h) => longestWeek(h.hours)), perLine);
    if (v.startsWith("hours ")) {
      const set = place?.specialHours?.find((s) => s.name === v.slice("hours ".length));
      return (set?.days ?? []).map((d) => {
        const times = d.ranges.length ? d.ranges.length * HOURS_RANGE_LENGTH + (d.ranges.length - 1) * 2 : HOURS_CLOSED_LENGTH;
        return "x".repeat((d.from === d.to ? SPECIAL_DAY_LENGTH : SPECIAL_RUN_LENGTH) + times);
      }).join("\n");
    }
    const variable = STORY_VARIABLES[variableKey(v)];
    return "x".repeat((isShort(v) ? variable?.shortMaxLength : variable?.maxLength) ?? 0);
  });
}
var formatPagesOf = (page) => page.spread ? 2 : 1;
function storyFolios(story) {
  let at = 1;
  return story.pages.map((page) => {
    const n = at;
    at += formatPagesOf(page);
    return n;
  });
}
function facingPage(story, index) {
  const folios = storyFolios(story), page = story.pages[index];
  if (!page || page.spread) return void 0;
  const other = folios[index] % 2 ? index - 1 : index + 1;
  return story.pages[other] && !story.pages[other].spread && folios[index] > 1 ? other : void 0;
}
function isDocumentVariable(name) {
  return name === "folio" || name.startsWith("story ") || name.startsWith("contents ");
}
function storyContents(story, slot, except, example = 0) {
  const folios = storyFolios(story), sections = /* @__PURE__ */ new Set();
  return story.pages.flatMap((page, i) => {
    const text = page.texts[slot] ?? story.examples[example]?.pages.find((p) => p.page === i + 1)?.texts[slot];
    const again = !!page.section && sections.has(page.section);
    if (page.section && text) sections.add(page.section);
    return i === except || !text || again ? [] : [{ page: folios[i], title: unmarkedText(text).replace(/\s*\n\s*/g, " ") }];
  });
}
function resolveDocumentVariables(text, story, index, opts = {}) {
  return text.replace(VARIABLE, (all, name) => {
    if (name === "folio") return String(opts.folio ?? storyFolios(story)[index]);
    if (name.startsWith("story ")) return story.values?.[name.slice(6)] ?? all;
    if (name.startsWith("contents ")) {
      const entries = storyContents(story, name.slice(9), index, opts.example);
      return entries.length ? entries.map((e) => `**${e.page}**\u2002${e.title}`).join("\n") : all;
    }
    return all;
  });
}
function documentProblem(story, name) {
  if ((name === "folio" || name.startsWith("contents ")) && story.pages.some((p) => p.repeat)) return `{${name}}: a story with a page list has no fixed page numbers`;
  if (name.startsWith("story ") && story.values?.[name.slice(6)] === void 0) return `{${name}} needs a "${name}:" line in the story`;
  if (name.startsWith("contents ") && !storyContents(story, name.slice(9), -1).length) return `{${name}}: no page writes "${name.slice(9)}"`;
  return void 0;
}
function startingPages(story) {
  const pages = (copies) => story.pages.flatMap((page, i) => Array.from({ length: page.repeat ? copies : 1 }, () => [i + 1, page]));
  const at = story.pages.findIndex((page) => page.repeat);
  if (at < 0) return [["", pages(1)]];
  const { min, max } = story.pages[at].repeat;
  if (!story.examples.length) return [["", pages(min)]];
  return story.examples.map((ex, i) => {
    const filled = ex.pages.filter((p) => p.page === at + 1).length;
    return [`example ${i + 1}: `, pages(Math.min(max, Math.max(min, filled || min)))];
  });
}
var formatPageCount = (pages) => pages.reduce((n, [, page]) => n + formatPagesOf(page), 0);
function spreadProblems(story) {
  return startingPages(story).flatMap(([where, pages]) => {
    const count = formatPageCount(pages);
    let first = 1;
    return pages.flatMap(([n, page]) => {
      const at = first;
      first += formatPagesOf(page);
      if (!page.spread || count % 4 === 0 && at === count / 2) return [];
      const here = `${where}page ${n}: spread: true lies on the two middle pages`;
      return count % 4 !== 0 ? [`${here}, which face each other only where the story's page count is a multiple of 4; it has ${count}`] : [`${here}: of ${count} pages, ${count / 2} and ${count / 2 + 1}; this one lies on ${at} and ${at + 1}`];
    });
  });
}
function checkStory(story, brand, fileName) {
  const problems = [];
  const say = (msg) => problems.push(`${fileName}: ${msg}`);
  if (!brand.formats.includes(story.format)) say(`format "${story.format}" does not exist`);
  const allowed = brand.formatPages?.find((f) => f.id === story.format)?.pages;
  if (allowed) for (const [where, pages] of startingPages(story)) {
    const count = formatPageCount(pages);
    const wrong = count < allowed.min || count > allowed.max || count % allowed.step !== 0;
    if (wrong) say(`${where}${count} page${count === 1 ? "" : "s"}, format "${story.format}" takes ${allowed.min} to ${allowed.max}${allowed.step > 1 ? `, in multiples of ${allowed.step}` : ""}`);
  }
  for (const problem of spreadProblems(story)) say(problem);
  const place = brand.places ? storyPlace(story, brand.places) : void 0;
  if (brand.places && story.place && !place) say(`place "${story.place}" does not exist`);
  const { time, people, groups, works } = brand;
  const noTime = time ? "" : " (the brand has no .time)";
  const whenEntry = (when, where) => {
    if (!when || time === void 0) return void 0;
    const entry = time ? timeEntry(time, when) : void 0;
    if (!entry) say(`${where}when "${when}" is not in the .time${noTime}`);
    return entry;
  };
  whenEntry(story.when, "");
  story.examples.forEach((ex, i) => whenEntry(ex.when, `example ${i + 1}: `));
  const persons = people && new Map(people.map((p) => [p.id, p]));
  const groupMap = groups && new Map(groups.map((g) => [g.id, g]));
  const workMap = works && new Map(works.map((w) => [w.id, w]));
  const personOf = (id, where) => {
    if (!id || !persons) return void 0;
    const person = persons.get(id);
    if (!person) say(`${where}person "${id}" does not exist`);
    return person;
  };
  const groupOf = (id, where) => {
    if (!id || !groupMap) return void 0;
    const group = groupMap.get(id);
    if (!group) say(`${where}group "${id}" does not exist`);
    return group;
  };
  const workOf = (id, where) => {
    if (!id || !workMap) return void 0;
    const work = workMap.get(id);
    if (!work) say(`${where}work "${id}" does not exist`);
    return work;
  };
  const storyPerson = personOf(story.person, "");
  const storyGroup = groupOf(story.group, "");
  const storyWork = workOf(story.work, "");
  const byNamesOf = (work) => {
    if (!work) return void 0;
    if (!work.by) return brand.name ? [brand.name] : [];
    return work.by.map((id) => persons?.get(id) ? personLabel(persons.get(id)) : groupMap?.get(id)?.name ?? "");
  };
  const purposes = new Map(brand.purposes.map((p) => [p.id, p]));
  const checkTexts = (where, purpose, texts, pageIndex, facts, named) => {
    for (const [slotId, text] of Object.entries(texts)) {
      const slot = purpose.slots.find((s) => s.id === slotId);
      if (!slot) {
        say(`${where}: slot "${slotId}" is not declared by purpose "${purpose.id}"`);
        continue;
      }
      if (slot.value) {
        say(`${where}: slot "${slotId}" has a fixed value in purpose "${purpose.id}"`);
        continue;
      }
      for (const v of new Set(storyTextVariables(text))) {
        if (isDocumentVariable(v)) {
          const problem2 = documentProblem(story, v);
          if (problem2) say(`${where}: ${problem2}`);
          continue;
        }
        const problem = variableProblem(v, {
          location: brand.location,
          places: brand.places,
          place: facts.place,
          placeUnknown: facts.placeUnknown,
          time,
          person: facts.person,
          group: facts.group,
          work: facts.work,
          named,
          checked: { person: !!persons, group: !!groupMap, work: !!workMap },
          nameIt: { person: "a person: on the page or the story", group: "a group: on the page or the story, or a person with a group", work: "a work: on the page or the story" }
        });
        if (problem) say(`${where}: ${problem}`);
      }
      const longest = longestText(resolveDocumentVariables(text, story, pageIndex, { folio: 999 }), facts, slot.slotType === "list");
      const parts = slot.slotType === "list" ? longest.split("\n") : [longest];
      if (slot.slotType === "list" && slot.maxItems && parts.length > slot.maxItems) say(`${where}: slot "${slotId}" has ${parts.length} items, maxItems is ${slot.maxItems}`);
      if (markCount(text) > 1) say(`${where}: slot "${slotId}" marks more than one part (==...==)`);
      for (const part of parts.map((p) => unmarkedText(slot.slotType === "list" ? parseListItem(p).text : p))) {
        if (part.length > slot.maxLength) say(`${where}: slot "${slotId}" is ${part.length} characters long, maxLength is ${slot.maxLength}`);
      }
    }
  };
  const pageFacts = story.pages.map((page, i) => {
    const where = `page ${i + 1}: `;
    const person = page.person ? personOf(page.person, where) : storyPerson;
    const personGroupId = page.person ?? story.person ? person?.group : void 0;
    const groupId = page.group ?? story.group ?? personGroupId;
    const group = page.group ? groupOf(page.group, where) : story.group ? storyGroup : personGroupId ? groupOf(personGroupId, `${where}person "${person.id}": `) : void 0;
    const work = page.work ? workOf(page.work, where) : storyWork;
    const own = page.place && brand.places ? storyPlace(page, brand.places) : void 0;
    if (page.place && brand.places && !own) say(`${where}place "${page.place}" does not exist`);
    return [{ place: page.place ? own : place, placeUnknown: !!(page.place ?? story.place) && !(page.place ? own : place), time, person, group, work, byNames: byNamesOf(work) }, { person: !!(page.person ?? story.person), group: !!groupId, work: !!(page.work ?? story.work) }];
  });
  story.pages.forEach((page, i) => {
    const where = `page ${i + 1}`;
    const [facts, named] = pageFacts[i];
    const purpose = purposes.get(page.purpose);
    if (!purpose) {
      say(`${where}: purpose "${page.purpose}" does not exist`);
      return;
    }
    if (purpose.person === "required" && persons) {
      if (!named.person) say(`${where}: purpose "${purpose.id}" has person: required, but neither the page nor the story names a person`);
      else if (facts.person && !hasSomethingToShow(facts.person)) say(`${where}: person "${facts.person.id}" has neither a quote nor a photo, and purpose "${purpose.id}" has person: required`);
    }
    if (purpose.group === "required" && groupMap) {
      if (!named.group) say(`${where}: purpose "${purpose.id}" has group: required, but neither the page nor the story names a group`);
      else if (facts.group && !groupHasSomethingToShow(facts.group)) say(`${where}: group "${facts.group.id}" has neither a quote nor a photo, and purpose "${purpose.id}" has group: required`);
    }
    if (purpose.work === "required" && workMap && !named.work) say(`${where}: purpose "${purpose.id}" has work: required, but neither the page nor the story names a work`);
    if (page.composition) {
      if (!brand.compositions.includes(page.composition)) say(`${where}: composition "${page.composition}" does not exist`);
      else if (!purpose.preferredCompositions.includes(page.composition)) say(`${where}: composition "${page.composition}" is not one of purpose "${purpose.id}"'s compositions`);
    }
    for (const id of page.illustrations ?? []) {
      if (brand.illustrations && !brand.illustrations.includes(id)) say(`${where}: illustration "${id}" does not exist`);
    }
    for (const id of page.photos ?? []) {
      if (brand.photos && !brand.photos.includes(id)) say(`${where}: photo "${id}" does not exist`);
    }
    for (const [key, p] of Object.entries(page.placedPhotos ?? {})) if (brand.photos && !brand.photos.includes(p.photo)) say(`${where}: photo ${key} "${p.photo}" does not exist`);
    if (brand.videos) {
      for (const id of page.videos ?? []) if (!brand.videos.includes(id)) say(`${where}: video "${id}" does not exist`);
    }
    if (page.camera && purpose.camera === false) say(`${where}: photo: camera, but purpose "${purpose.id}" has camera: false`);
    if (page.placeholder && purpose.camera === false) say(`${where}: placeholder: true, but purpose "${purpose.id}" has camera: false, so nobody can replace it`);
    const ground = brand.combinations?.find((c) => `${c.ground} + ${c.text}` === page.theme)?.ground ?? page.theme;
    if (ground && brand.themes && !brand.themes.includes(ground)) say(`${where}: theme "${ground}" does not exist`);
    if (page.backgroundName && brand.backgrounds) {
      const bg = brand.backgrounds.find((b) => b.id === page.backgroundName);
      if (!bg) say(`${where}: background "${page.backgroundName}" does not exist`);
      else if (ground && bg.themes && !bg.themes.includes(ground)) say(`${where}: background "${bg.id}" does not lie under theme "${page.theme}"`);
    }
    if (page.background === "{item}" && workMap) {
      if (!named.work) say(`${where}: background {item} needs a work: on the page or the story`);
      else if (facts.work && !facts.work.items) say(`${where}: background {item} needs items: in work "${facts.work.id}"`);
      else if (facts.work) {
        const notHex = facts.work.items.find((item) => !isHexItem(item.value));
        if (notHex) say(`${where}: background {item} needs colours, but item "${notHex.value}" of work "${facts.work.id}" is not #RRGGBB`);
      }
    }
    checkTexts(where, purpose, page.texts, i, facts, named);
  });
  if (story.prompt) {
    const open = story.pages.some((page) => purposes.get(page.purpose)?.slots.some((slot) => !slot.value && page.texts[slot.id] === void 0));
    if (!open && story.pages.every((page) => purposes.has(page.purpose))) say("prompt: no page has an open slot for it to write");
  }
  story.examples.forEach((ex, i) => {
    for (const ep of ex.pages) {
      const purpose = purposes.get(story.pages[ep.page - 1].purpose);
      const where = `example ${i + 1}, page ${ep.page}`;
      if (purpose) checkTexts(where, purpose, ep.texts, ep.page - 1, ...pageFacts[ep.page - 1]);
      if (purpose) for (const slotId of Object.keys(ep.texts)) {
        const item = purpose.items?.find((it) => it.slots.includes(slotId));
        if (item) say(`${where}: slot "${slotId}" belongs to item "${item.id}" of purpose "${purpose.id}": write it in a "${item.id}" block`);
      }
      if (purpose) for (const [n, entry] of (ep.items ?? []).entries()) {
        const item = purpose.items?.find((it) => it.id === entry.item);
        if (!item) {
          say(`${where}: purpose "${purpose.id}" has no item "${entry.item}"`);
          continue;
        }
        const outside = Object.keys(entry.texts).find((slotId) => !item.slots.includes(slotId));
        if (outside) say(`${where}, ${entry.item} ${n + 1}: item "${item.id}" has no slot "${outside}" (its slots: ${item.slots.join(" ")})`);
        else checkTexts(`${where}, ${entry.item} ${n + 1}`, purpose, entry.texts, ep.page - 1, ...pageFacts[ep.page - 1]);
      }
      if (ep.photo && brand.photos && !brand.photos.includes(ep.photo)) say(`example ${i + 1}, page ${ep.page}: photo "${ep.photo}" does not exist`);
      for (const [key, p] of Object.entries(ep.placedPhotos ?? {})) if (brand.photos && !brand.photos.includes(p.photo)) say(`example ${i + 1}, page ${ep.page}: photo ${key} "${p.photo}" does not exist`);
      for (const [n, entry] of (ep.items ?? []).entries()) if (entry.photo && brand.photos && !brand.photos.includes(entry.photo)) say(`example ${i + 1}, page ${ep.page}, ${entry.item} ${n + 1}: photo "${entry.photo}" does not exist`);
    }
  });
  return problems;
}

// parser/diagnose.ts
var PARSERS = {
  identity: parseIdentityFile,
  brand: parseBrandFile,
  format: parseFormatFile,
  purpose: parsePurposeFile,
  composition: parseCompositionFile,
  story: parseStoryFile,
  place: parsePlaceFile,
  time: parseTimeFile,
  person: parsePersonFile,
  group: parseGroupFile,
  work: parseWorkFile
};
function split(text, file) {
  if (!text.startsWith(`${file}:`)) return { message: text };
  const rest = text.slice(file.length + 1);
  const m = /^(\d+):\s*/.exec(rest);
  return m ? { line: Number(m[1]), message: rest.slice(m[0].length) } : { message: rest.trimStart() };
}
function diagnoseFile({ name, content }) {
  const extension = name.slice(name.lastIndexOf(".") + 1);
  if (!Object.hasOwn(PARSERS, extension)) return [];
  const parse = () => PARSERS[extension](content, name);
  let parsed;
  let errors = [];
  try {
    parsed = parse();
  } catch (err) {
    errors = collect(() => {
      parsed = parse();
    });
    if (!errors.length) errors = [{ message: err instanceof Error ? err.message : String(err) }];
  }
  const out = errors.map(({ message, line }) => {
    const found = split(message, name);
    const at = found.line ?? line;
    return { severity: "error", file: name, ...at !== void 0 ? { line: at } : {}, message: found.message };
  });
  for (const warning of parsed?.warnings ?? []) {
    const { line, message } = split(warning, name);
    out.push({ severity: "warning", file: name, ...line !== void 0 ? { line } : {}, message });
  }
  return out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}
function diagnose(files) {
  return files.flatMap(diagnoseFile);
}

// parser/locate.ts
var indentOf2 = (line) => line.length - line.trimStart().length;
function block(lines, span, header, nth = 1) {
  let seen = 0;
  for (let i = span.from; i < span.to; i++) {
    if (!header.test(lines[i]) || ++seen !== nth) continue;
    let end = i + 1;
    while (end < span.to && (lines[end].trim() === "" || indentOf2(lines[end]) > indentOf2(lines[i]))) end++;
    return { from: i, to: end };
  }
  return void 0;
}
var escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function locate(content, message) {
  const lines = content.split("\n");
  let span = { from: 0, to: lines.length };
  let narrowed = false;
  let rest = message;
  const enter = (prefix, header, nth = () => 1) => {
    const m = prefix.exec(rest);
    if (!m) return;
    const found = block(lines, span, header(m), nth(m));
    if (!found) return;
    span = found;
    narrowed = true;
    rest = rest.slice(m[0].length);
  };
  const find = (test, nth = 1) => {
    let seen = 0;
    for (let i = span.from; i < span.to; i++) {
      if (!lines[i].trimStart().startsWith("#") && test.test(lines[i]) && ++seen === nth) return i + 1;
    }
    return void 0;
  };
  const here = () => narrowed ? span.from + 1 : void 0;
  const key = (name, nth = 1) => find(new RegExp(`^\\s*${escape(name)}(:|\\s|$)`), nth);
  enter(/^example (\d+)(, |: )/, () => /^example\s*$/, (m) => Number(m[1]));
  if (narrowed) enter(/^page (\d+): /, (m) => new RegExp(`^\\s+page\\s+${m[1]}\\s*$`));
  else enter(/^page (\d+): /, () => /^page\s*$/, (m) => Number(m[1]));
  const listed = /^(?:person|group|work) "[^"]+": photo "([^"]+)"/.exec(rest);
  if (listed) return block(lines, span, new RegExp(`^photo\\s+${escape(listed[1])}\\s*$`))?.from + 1 || void 0;
  enter(/^(photo|framing) "([^"]+)":? /, (m) => new RegExp(`^${m[1]}\\s+${escape(m[2])}\\s*$`));
  enter(/^(family) "([^"]+)": /, (m) => new RegExp(`^\\s+${m[1]}\\s+${escape(m[2])}\\s*$`));
  enter(/^slot "([^"]+)": (?=color )/, (m) => new RegExp(`^slot\\s+${escape(m[1])}\\s*$`));
  const variable = /variable "(\{[^}]*\})"/.exec(rest);
  if (variable) return find(new RegExp(escape(variable[1]))) ?? here();
  const combine = /^combine: ground of "([^"]+)"/.exec(rest);
  if (combine) return find(new RegExp(`^combine:.*(?<![\\w-])${escape(combine[1])}(?![\\w-])`));
  const anchored = /^flow: (top|center|bottom) (has a (?:distance|width) for format "([^"]+)")?/.exec(rest);
  if (anchored) return (anchored[3] ? find(new RegExp(`^\\s*on\\s+${escape(anchored[3])}:`)) : void 0) ?? find(new RegExp(`^flow:\\s+${anchored[1]}\\b`));
  const twice = /^two flows are anchored to the (\w+)/.exec(rest);
  if (twice) return find(new RegExp(`^flow:\\s+${twice[1]}\\b`), 2);
  if (/^more than one \.\w+ has the id/.test(rest)) return key("id");
  if (/^example \d+, slot /.test(message)) rest = rest.replace(/^slot "([^"]+)".*/, "$1:");
  const slot = /^(?:slot )"([^"]+)"/.exec(rest);
  if (slot) return key(slot[1]) ?? here();
  const names = /names (person|group|work) "/.exec(rest);
  if (names) return key(names[1]) ?? here();
  const scoped = /^scope: (audience)/.exec(rest);
  const lead = scoped?.[1] ?? /^([A-Za-z-]+):/.exec(rest)?.[1] ?? /^([A-Za-z-]+) "/.exec(rest)?.[1] ?? /^(sticky|prompt|placeholder|background)\b/.exec(rest)?.[1];
  if (!lead) return here();
  const aliases = { member: "members", purpose: rest.startsWith("purposes") ? "purposes" : "purpose", goal: "goals" };
  return key(lead) ?? (aliases[lead] ? key(aliases[lead]) : void 0) ?? here();
}

// parser/checkFiles.ts
function checkFiles(files) {
  const issues = [];
  const { brand, identity, formats, compositions, purposes, stories, places, time, people, groups, works } = files;
  const add = (severity, file, message) => {
    const source = files.sources?.[file];
    const line = source === void 0 ? void 0 : locate(source, message);
    issues.push({ severity, file, ...line !== void 0 ? { line } : {}, message });
  };
  const error = (file, message) => add("error", file, message);
  const warning = (file, message) => add("warning", file, message);
  const errorsOf = (file, problems) => problems.forEach((p) => error(file, p.startsWith(`${file}: `) ? p.slice(file.length + 2) : p));
  const unique = (ext, list) => {
    const seen = /* @__PURE__ */ new Set();
    for (const { id } of list) {
      if (seen.has(id)) error(`${id}.${ext}`, `more than one .${ext} has the id "${id}"`);
      seen.add(id);
    }
  };
  unique("purpose", purposes);
  unique("composition", compositions);
  unique("format", formats);
  const purposeIds = new Set(purposes.map((p) => p.id));
  for (const format of formats) {
    for (const id of format.purposes ?? []) {
      if (!purposeIds.has(id)) error(`${format.id}.format`, `purposes: purpose "${id}" does not exist`);
    }
  }
  const compositionIds = new Set(compositions.map((c) => c.id));
  const used = /* @__PURE__ */ new Set();
  for (const purpose of purposes) {
    const file = `${purpose.id}.purpose`;
    for (const id of purpose.preferredCompositions) {
      used.add(id);
      if (!compositionIds.has(id)) error(file, `compositions: composition "${id}" does not exist`);
    }
  }
  for (const composition of compositions) {
    const file = `${composition.id}.composition`;
    if (!used.has(composition.id)) warning(file, "no purpose lists this composition, so it is never used");
    if (composition.mode === "grid" && composition.sticky.length) warning(file, "sticky: is for flow mode; a grid-mode composition ignores it");
    const anchored = composition.anchoredFlows ?? [];
    for (const edge of ["top", "center", "bottom"]) {
      if (anchored.filter((f) => f.anchor?.edge === edge).length > 1) warning(file, `two flows are anchored to the ${edge}, so they overlap; make them one flow`);
      if (edge !== "center" && anchored.some((f) => f.anchor?.edge === edge) && composition.sticky.some((st) => st.position === edge)) warning(file, `flow: ${edge} and sticky: ${edge} overlap; a sticky bar doesn't push an anchored flow`);
    }
    for (const { anchor, formatWidths } of anchored) {
      if (!anchor) continue;
      if (formats.length) {
        for (const id of Object.keys(anchor.formats ?? {})) {
          if (!formats.some((f) => f.id === id)) warning(file, `flow: ${anchor.edge} has a distance for format "${id}", which the brand doesn't declare`);
        }
        for (const id of Object.keys(formatWidths ?? {})) {
          if (!formats.some((f) => f.id === id)) warning(file, `flow: ${anchor.edge} has a width for format "${id}", which the brand doesn't declare`);
        }
      }
    }
  }
  const firstTheme = Object.values(brand?.themes ?? {})[0];
  const themeKeys = firstTheme && new Set(Object.keys(firstTheme));
  for (const purpose of purposes) {
    const file = `${purpose.id}.purpose`;
    if (identity) {
      for (const id of purpose.scope?.audience ?? []) {
        if (!(id in identity.audiences)) error(file, `scope: audience "${id}" is not in the .identity`);
      }
    }
    errorsOf(file, checkPurpose(purpose, { time, works }, file));
    if (brand) {
      const roles = purpose.use ? brand.roles?.[purpose.use] : void 0;
      if (purpose.use && !roles) error(file, `use: the .brand has no roles "${purpose.use}"`);
      for (const slot of purpose.slots) {
        if (purpose.use) {
          if (roles && slot.typographyRef && !roles[slot.typographyRef]) error(file, `typography "${slot.typographyRef}" is no role of "${purpose.use}" in the .brand`);
        } else if (slot.typographyRef && !brand.typographies?.[slot.typographyRef]) error(file, `typography "${slot.typographyRef}" is not in the .brand`);
        if (slot.colorRef && themeKeys && !themeKeys.has(slot.colorRef)) error(file, `slot "${slot.id}": color "${slot.colorRef}" is not a slot of the .brand's themes`);
      }
      if (purpose.framing && !brand.framings?.some((fr) => fr.id === purpose.framing)) error(file, `framing "${purpose.framing}" is not in the .brand`);
    }
    const place = storyPlace({}, places);
    purpose.examples.forEach((example, i) => {
      const work = example.work ? works.find((w) => w.id === example.work) : void 0;
      for (const [slotId, text] of Object.entries(example.texts)) {
        for (const v of new Set(storyTextVariables(text ?? ""))) {
          const problem = variableProblem(v, {
            location: brand && !!brand.location,
            places,
            place,
            time,
            work,
            named: { person: false, group: false, work: !!example.work },
            checked: { person: true, group: true, work: true },
            nameIt: { person: "a person, which a purpose example cannot name", group: "a group, which a purpose example cannot name", work: "a work: on the example" }
          });
          if (problem) error(file, `example ${i + 1}, slot "${slotId}": ${problem}`);
        }
      }
    });
  }
  if (identity) {
    const unknownGoal = (id) => !!id && !Object.hasOwn(identity.goals ?? {}, id);
    for (const purpose of purposes) {
      const file = `${purpose.id}.purpose`;
      if (unknownGoal(purpose.goal)) error(file, `goal "${purpose.goal}" is not in the .identity`);
      purpose.examples.forEach((example, i) => {
        if (unknownGoal(example.goal)) error(file, `example ${i + 1}: goal "${example.goal}" is not in the .identity`);
      });
    }
    for (const framing of brand?.framings ?? []) {
      for (const id of framing.goals ?? []) {
        if (unknownGoal(id)) error(`${brand.id}.brand`, `framing "${framing.id}": goal "${id}" is not in the .identity`);
      }
    }
  }
  if (brand) {
    const themes = Object.keys(brand.themes ?? {});
    const familyNames = (brand.colorFamilies?.families ?? []).map((f) => f.name);
    for (const purpose of purposes) {
      const file = `${purpose.id}.purpose`;
      const theme = (name) => {
        if (!themes.includes(name)) error(file, `palette: theme "${name}" is not in the .brand`);
      };
      const { palette } = purpose;
      const rotate = palette?.match(/^rotate\s+(.*)$/);
      const family = palette?.match(/^family\s+(.*)$/);
      if (rotate) rotate[1].split(",").map((n) => n.trim()).filter(Boolean).forEach(theme);
      else if (family) {
        if (!familyNames.includes(family[1])) error(file, `palette: color family "${family[1]}" is not in the .brand`);
      } else if (palette && palette !== "dynamic" && palette !== "strong") theme(palette);
    }
  }
  const contexts = /* @__PURE__ */ new Map();
  for (const p of purposes) {
    const context = p.context?.trim();
    if (context) contexts.set(context, [...contexts.get(context) ?? [], `${p.id}.purpose`]);
  }
  for (const [first, ...others] of contexts.values()) {
    if (others.length >= 2) warning(first, `context: the same text is also in ${others.join(", ")}; it belongs upstream, in the .identity or the .brand`);
  }
  const asking = purposes.filter((p) => p.palette === "strong");
  if (brand && asking.length) {
    const families = brand.colorFamilies?.families ?? [];
    const lacking = families.filter((f) => f.season !== void 0 && !f.strong).map((f) => f.name);
    for (const purpose of asking) {
      const file = `${purpose.id}.purpose`;
      if (!families.some((f) => f.strong)) warning(file, "palette: strong, but no color family of the .brand names a strong: pair");
      else if (lacking.length) warning(file, `palette: strong, but ${lacking.length > 1 ? "families" : "family"} ${lacking.join(", ")} ${lacking.length > 1 ? "name" : "names"} no strong: pair`);
    }
  }
  for (const c of brand ? combinations(brand) : []) {
    if (!c.exists) warning(`${brand.id}.brand`, `combine: ground of "${c.ground}" with the text colors of "${c.text}" is left out: ${c.ratio.toFixed(2)}:1, below ${c.floor.toFixed(2)}:1`);
  }
  if (brand) errorsOf(`${brand.id}.brand`, checkBrand(brand, { time, people, groups, works }, `${brand.id}.brand`));
  for (const p of people) errorsOf(`${p.id}.person`, checkPerson(p, { groups, places }, `${p.id}.person`));
  for (const g of groups) errorsOf(`${g.id}.group`, checkGroup(g, { people }, `${g.id}.group`));
  for (const w of works) errorsOf(`${w.id}.work`, checkWork(w, { people, groups, time, places }, `${w.id}.work`));
  if (brand) {
    for (const story of stories) {
      const file = `${story.id}.story`;
      errorsOf(file, checkStory(story, {
        purposes,
        places,
        time,
        people,
        groups,
        works,
        compositions: [...compositionIds],
        formats: formats.map((f) => f.id),
        formatPages: formats,
        themes: Object.keys(brand.themes ?? {}),
        combinations: combinations(brand).filter((c) => c.exists),
        backgrounds: (brand.backgrounds ?? []).map((b) => ({ id: b.id, themes: b.themes })),
        photos: files.photos ?? (brand.assets?.photos ?? []).map((p) => p.id),
        videos: files.videos ?? (brand.assets?.videos ?? []).map((v) => v.id),
        illustrations: (brand.assets?.illustrations ?? []).map((i) => i.id),
        name: brand.name,
        location: !!brand.location
      }, file));
    }
  }
  if (brand?.print?.unit !== void 0) {
    const told = /* @__PURE__ */ new Set();
    for (const story of stories) {
      const format = formats.find((f) => f.id === story.format), typed = format?.baseline?.capMm;
      if (!format || typed === void 0 || format.widthMm === void 0 || format.heightMm === void 0) continue;
      for (const page of story.pages) {
        const use = purposes.find((p) => p.id === page.purpose)?.use;
        const style = use ? brand.roles?.[use]?.text?.style : void 0, cap = style ? brand.typographies?.[style]?.cap : void 0;
        if (!use || cap === void 0 || told.has(`${format.id} ${use}`)) continue;
        told.add(`${format.id} ${use}`);
        const mm = cap * Math.min(format.widthMm, format.heightMm) / (brand.rolesX?.[use] ?? brand.print.unit);
        if (Math.abs(mm - typed) > 0.02) warning(`${format.id}.format`, `edges: cap ${typed} mm, but the capitals of "${use}" text (role "text", style "${style}") are ${mm.toFixed(3)} mm high on this format: text no longer starts on a field's top edge`);
      }
    }
  }
  if (brand) {
    for (const story of stories) {
      const file = `${story.id}.story`;
      const format = formats.find((f) => f.id === story.format);
      if (!format) continue;
      const seen = /* @__PURE__ */ new Set();
      for (const page of story.pages) {
        const purpose = purposes.find((p) => p.id === page.purpose);
        if (!purpose) continue;
        const candidates = page.composition ? [page.composition] : purpose.preferredCompositions;
        if (page.spread && !candidates.some((cid) => compositions.find((c) => c.id === cid)?.mode === "regions")) error(file, `spread: true needs a composition in regions, purpose "${purpose.id}" ${page.composition ? `takes "${page.composition}" here` : "names none"}`);
        for (const cid of candidates) {
          const composition = compositions.find((c) => c.id === cid);
          const as = page.spread ? `${cid}|spread` : cid;
          for (const e of composition?.elements ?? []) {
            if (e.kind !== "photo" && e.kind !== "cutout") continue;
            const n = story.pages.indexOf(page) + 1;
            if (!page.placedPhotos?.[e.photo] && !story.examples.some((ex) => ex.pages.some((ep) => ep.page === n && ep.placedPhotos?.[e.photo]))) error(file, `composition "${cid}": element "${e.name}": page ${n} names no "photo ${e.photo}:"`);
          }
          const parted = /* @__PURE__ */ new Map();
          for (const e of composition?.elements ?? []) if (e.kind === "text") e.slots.forEach((slot2, i) => {
            const part = e.set?.[i]?.part;
            if (part) parted.set(slot2, (parted.get(slot2) ?? /* @__PURE__ */ new Set()).add(part));
          });
          for (const [slot2, parts] of parted) {
            const n = story.pages.indexOf(page) + 1;
            const written = [page.texts[slot2], ...story.examples.flatMap((ex) => ex.pages.filter((ep) => ep.page === n).map((ep) => ep.texts[slot2]))].filter((t) => t !== void 0);
            for (const text of written) {
              const marked = markedText(text);
              if (!marked) {
                error(file, `composition "${cid}": it places a part of "${slot2}", page ${n} marks none in "${text}" (==...==)`);
                continue;
              }
              for (const part of TEXT_PARTS) if (marked[part] && !parts.has(part)) error(file, `composition "${cid}": page ${n}: "${slot2}" has text ${part === "mark" ? "marked" : `${part} the mark`} ("${marked[part]}"), no element places "${slot2}.${part}"`);
            }
          }
          if (composition?.mode === "regions") {
            const index = story.pages.indexOf(page), here = `page ${index + 1}: composition "${cid}"`;
            const placed = new Set([...composition.elements ?? []].flatMap((e) => e.kind === "text" ? e.slots : []).concat((composition.regions ?? []).flatMap((r) => r.places.map((p) => p.slot))));
            for (const slot2 of purpose.slots) if (placed.has(slot2.id) && slot2.value) for (const v of storyTextVariables(slot2.value).filter(isDocumentVariable)) {
              const problem = documentProblem(story, v);
              if (problem) error(file, `${here}: purpose "${purpose.id}", slot "${slot2.id}": ${problem}`);
            }
            const related = (composition.elements ?? []).filter((e) => e.facing || e.baselineFacing || e.rows);
            if (related.length) {
              const other = facingPage(story, index);
              if (format.fold !== "inside") error(file, `${here}: a facing page needs a format with "fold: inside", "${format.id}" has none`);
              else if (other !== index - 1) error(file, `${here}: element "${related[0].name}" relates to the facing page, written on the page before; ${other === void 0 ? "this page faces none" : "this page faces the one after it, write the relation there"}`);
              else {
                const before = compositions.find((c) => c.id === story.pages[other].composition);
                if (!before) error(file, `${here}: the facing page ${other + 1} names no composition for "facing" to relate to`);
                else for (const e of related) {
                  for (const [what, name] of [["facing", e.facing ? e.mirror ?? e.turn : void 0], ["baseline facing", e.baselineFacing ? e.baseline : void 0], ["rows facing", e.rows]]) {
                    if (!name) continue;
                    const target = before.elements?.find((o) => o.name === name);
                    if (!target) error(file, `${here}: element "${e.name}": "${what} ${name}": composition "${before.id}" of the facing page has no element "${name}"`);
                    else if (what === "baseline facing" && target.kind !== "text" && target.kind !== "items") error(file, `${here}: element "${e.name}": "baseline facing ${name}": it is a ${target.kind}, it has no baseline`);
                    else if (what === "rows facing" && !(target.kind === "items" && (target.order === "across" || target.balance === "rows"))) error(file, `${here}: element "${e.name}": "rows facing ${name}": it has no rows (items "across" or "balance rows")`);
                  }
                }
              }
            }
          }
          if (!composition || composition.mode !== "regions" || !composition.regions || seen.has(as)) continue;
          seen.add(as);
          const told = /* @__PURE__ */ new Set();
          const say = (m) => {
            if (!told.has(m)) {
              told.add(m);
              error(file, `composition "${cid}": ${m}`);
            }
          };
          const print = brand.print;
          if (format.widthMm === void 0 || format.heightMm === void 0) say(`regions mode needs a format with a size in mm, "${format.id}" has none`);
          if (print?.unit === void 0) say('regions mode needs a print block with "x:" in the .brand');
          const rows = format.grid?.rows;
          const half = format.grid?.cols;
          const cols = half !== void 0 && page.spread ? 2 * half : half;
          if (!format.grid) say(`regions mode needs a "grid: R C" in format "${format.id}"`);
          const slotIds = new Set(purpose.slots.map((s) => s.id));
          const slot = (id, where, r) => {
            if (!slotIds.has(id)) {
              say(`${where}: slot "${id}" is not a slot of purpose "${purpose.id}"`);
              return;
            }
            const item = purpose.items?.find((it) => it.slots.includes(id));
            if (r?.repeat && !r.repeat.includes(item?.id ?? "")) say(`${where}: slot "${id}" is no slot of ${r.repeat.length > 1 ? "items" : "item"} "${r.repeat.join(" ")}", the region repeats per ${r.repeat.join(", ")}`);
            if (r && !r.repeat && item) say(`${where}: slot "${id}" belongs to item "${item.id}", a region with "repeat: ${item.id}" holds it`);
          };
          const last = composition.regions[composition.regions.length - 1];
          if (rows !== void 0 && last && Array.isArray(last.fields) && last.fields[1] !== rows) say(`the last region ends on field ${last.fields[1]}, format "${format.id}" has ${rows} fields`);
          const contents = composition.regions.filter((r) => r.fields === "content").length;
          for (const r of composition.regions) {
            const where = `region "${r.id}"`;
            for (const id of r.repeat ?? []) if (!purpose.items?.some((it) => it.id === id)) say(`${where}: repeat "${id}" is no item of purpose "${purpose.id}"`);
            if (rows !== void 0 && Array.isArray(r.fields) && r.fields[1] > rows) say(`${where}: fields ${r.fields[0]}-${r.fields[1]} are outside the format's ${rows} fields`);
            if (rows !== void 0 && r.fields === "rest") {
              const most = rows - contents, need = r.stack && "field" in r.stack ? r.stack.field : 1;
              if (most < need) say(`${where}: it needs ${need} field${need > 1 ? "s" : ""}, format "${format.id}" leaves it at most ${most}`);
            }
            if (r.photo && cols !== void 0 && r.photo[0] !== 1 && r.photo[1] !== cols) say(`${where}: photo columns ${r.photo[0]}-${r.photo[1]} stand on neither side of the format's ${cols} columns`);
            if (r.photo && cols !== void 0) {
              for (const pl of r.places) if (pl.cols[1] >= r.photo[0] && pl.cols[0] <= r.photo[1]) say(`${where}: place "${pl.slot}" columns ${pl.cols[0]}-${pl.cols[1]} lie on the photo's ${r.photo[0]}-${r.photo[1]}`);
            }
            if (r.box && page.spread && half !== void 0 && r.box.cols[0] <= half && r.box.cols[1] > half) say(`${where}: box columns ${r.box.cols[0]}-${r.box.cols[1]} lie across the fold, a box stands on one page of a spread`);
            if (r.box && cols !== void 0 && r.box.cols[1] > cols) say(`${where}: box columns ${r.box.cols[0]}-${r.box.cols[1]} are outside the format's ${cols} columns`);
            const feet = new Set(r.columns ? r.places.map((pl) => pl.slot) : []);
            const own = (id) => slot(id, where, feet.has(id) ? {} : r);
            for (const pl of r.places) {
              if (cols !== void 0 && pl.cols[1] > cols) say(`${where}: place "${pl.slot}" columns ${pl.cols[0]}-${pl.cols[1]} are outside the format's ${cols} columns`);
              own(pl.slot);
            }
            const inLines = [
              ["stack distance", r.stack && "neighbour" in r.stack ? r.stack.gapL : void 0],
              ...(r.groupGaps ?? []).map((g) => ["group distance", g ?? void 0]),
              ["rule space", r.rule?.spaceL],
              ["gap", r.gap?.within],
              ["gap", r.gap?.between]
            ];
            const counted = [...inLines.map(([, n]) => n), r.lineL, r.logoLines].some((n) => n !== void 0);
            if (counted && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
            for (const [what, n] of inLines) if (n && format.baseline && !print?.lines?.includes(n)) say(`${where}: ${what} ${n}l is not one of the brand's print lines`);
            if (r.stack && "neighbour" in r.stack && r.stack.gapX !== void 0 && print?.unit !== void 0 && !print.spacers?.includes(r.stack.gapX)) {
              say(`${where}: stack distance ${r.stack.gapX}x is not one of the brand's print spacers`);
            }
            if (r.groupGapX !== void 0 && print?.unit !== void 0 && !print.spacers?.includes(r.groupGapX)) say(`${where}: group distance ${r.groupGapX}x is not one of the brand's print spacers`);
            for (const size of Object.values(r.sizesGrid ?? {})) if (size.kind === "caps" && size.unit === "lines" && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
            for (const id of [...Object.keys(r.sizesGrid ?? {}), ...r.group ?? [], ...r.baseline ?? [], ...r.fit ?? [], ...Object.keys(r.sizes ?? {}), ...Object.entries(r.sizesLike ?? {}).flat()]) own(id);
          }
          for (const e of composition.elements ?? []) {
            const where = `element "${e.name}"`;
            if (cols !== void 0 && e.cols[1] > cols) say(`${where}: columns ${e.cols.join("-")} are outside the format's ${cols} columns`);
            if (rows !== void 0 && e.fields[1] > rows) say(`${where}: fields ${e.fields.join("-")} are outside the format's ${rows} fields`);
            if (e.kind === "color" && !brand.brandColors?.[e.color]) say(`${where}: "${e.color}" is no brand colour`);
            if ((e.kind === "logo" || e.kind === "mark") && e.color && !brand.brandColors?.[e.color]) say(`${where}: "${e.color}" is no brand colour`);
            if (e.center?.x === "fold" && !page.spread) say(`${where}: "center-x fold" needs a spread`);
            if (e.kind === "items") {
              for (const id of e.items) if (!purpose.items?.some((it) => it.id === id)) say(`${where}: items "${id}" is no item of purpose "${purpose.id}"`);
              const counted = [["rule space", e.rule?.spaceL], ["gap", e.gap?.within], ["gap", e.gap?.between]];
              if (counted.some(([, n]) => n !== void 0) && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
              for (const [what, n] of counted) if (n && format.baseline && !print?.lines?.includes(n)) say(`${where}: ${what} ${n}l is not one of the brand's print lines`);
              for (const [a, b] of e.columns ?? []) if (cols !== void 0 && b > cols) say(`${where}: column ${a}-${b} is outside the format's ${cols} columns`);
            }
            if (e.kind === "text") {
              for (const id of e.slots) slot(id, where);
              for (const x of e.inline ?? []) slot(x.slot, where);
              for (const x of [e.field, ...e.inline ?? []]) for (const c of [x?.color, x?.ink]) if (c && !brand.brandColors?.[c]) say(`${where}: "${c}" is no brand colour`);
              for (const [i, of] of (e.set ?? []).entries()) {
                if (of?.role && !(purpose.use && brand.roles?.[purpose.use]?.[of.role])) say(`${where}: "${of.role}" is no role of purpose "${purpose.id}"'s kind of use (${purpose.use ?? "it names none"})`);
                if (of?.size?.kind === "caps" && of.size.unit === "lines" && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
                if (of?.size?.kind === "caps" && of.size.unit === "fields" && rows !== void 0 && of.size.n > rows) say(`${where}: capitals ${of.size.n} fields high, format "${format.id}" has ${rows} fields`);
                let on = e;
                while ((on.mirror ?? on.turn) && !on.facing) on = composition.elements.find((o) => o.name === (on.mirror ?? on.turn));
                if (of?.size?.kind === "fit" && of.size.foldGap && !(page.spread && half !== void 0 && on.cols[0] <= half && on.cols[1] > half)) say(`${where}: "fold gap" needs a spread and an element across its fold, "${e.slots[i]}" is not`);
              }
              const counted = [e.inset, ...e.gaps.map((g) => g ?? void 0)].filter((n) => !!n);
              if (counted.length && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
              for (const g of e.gaps) if (g && format.baseline && !print?.lines?.includes(g)) say(`${where}: distance ${g}l is not one of the brand's print lines`);
            }
          }
        }
      }
    }
  }
  return issues;
}

// cli/check.ts
var SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", ".git", ".github", ".claude"]);
var MEDIA_KINDS = [
  { kind: "photo", folder: "media/photos", extensions: PHOTO_EXTENSIONS },
  { kind: "video", folder: "media/videos", extensions: VIDEO_EXTENSIONS }
];
function listMedia(mediaDir, extensions, prefix = "", skipped = []) {
  const out = [];
  for (const name of readdirSync(join(mediaDir, prefix))) {
    if (name.startsWith(".") || !prefix && name === "index.json") continue;
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(join(mediaDir, rel)).isDirectory()) {
      out.push(...listMedia(mediaDir, extensions, rel, skipped));
      continue;
    }
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
    if (extensions.includes(ext)) out.push(rel.normalize("NFC"));
    else skipped.push(rel);
  }
  return out.sort();
}
function mediaIndexText(mediaDir, extensions, skipped) {
  return JSON.stringify(listMedia(mediaDir, extensions, "", skipped), null, 2) + "\n";
}
var BRAND_DIRS = /* @__PURE__ */ new Set(["formats", "purposes", "compositions", "stories", "places", "people", "groups", "works", "media"]);
var hasBrandFile = (dir) => readdirSync(dir).some((f) => f.endsWith(".brand") && !f.startsWith("."));
function walk(dir, skip, nested) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (!e.isDirectory()) return [path];
    if (skip.has(e.name) || e.name.startsWith(".")) return [];
    if (nested && !BRAND_DIRS.has(e.name) && hasBrandFile(path)) {
      nested.push(path);
      return [];
    }
    return walk(path, skip, nested);
  });
}
function checkFolder(dir, label = dir, { skip = [] } = {}) {
  const errors = [];
  const warnings = [];
  const counts = {};
  const nested = [];
  const files = walk(dir, /* @__PURE__ */ new Set([...SKIP_DIRS, ...skip]), existsSync(dir) && hasBrandFile(dir) ? nested : void 0);
  const name = (f) => relative(dir, f);
  for (const folder of nested) warnings.push(`${name(folder)}/: has its own .brand, so it is a brand folder of its own and is not checked here`);
  const read = (f) => readFileSync(f, "utf8");
  const ofType = (ext) => {
    const list = files.filter((f) => f.endsWith(`.${ext}`));
    if (list.length) counts[ext] = list.length;
    return list;
  };
  const sources = {};
  const paths = {};
  const at = (file, line, message) => `${file}${line === void 0 ? "" : `:${line}`}: ${message}`;
  const attempt9 = (f, fn) => {
    try {
      return fn();
    } catch (err) {
      const all = diagnose([{ name: name(f), content: existsSync(f) ? read(f) : "" }]);
      for (const d of all) (d.severity === "error" ? errors : warnings).push(at(d.file, d.line, d.message));
      if (!all.some((d) => d.severity === "error")) errors.push(err instanceof Error ? err.message : `${name(f)}: ${String(err)}`);
      return void 0;
    }
  };
  const known = (f, ext, parsed) => {
    if (parsed) {
      sources[`${parsed.id}.${ext}`] = read(f);
      paths[`${parsed.id}.${ext}`] = name(f);
    }
    return parsed;
  };
  const brandFiles = ofType("brand");
  if (brandFiles.length !== 1) errors.push(`${brandFiles.length ? "more than one" : "no"} .brand file in ${dir}; a brand folder has exactly one`.replace(` in ${dir}`, ` in ${label}`));
  let identity;
  for (const f of ofType("identity")) identity = attempt9(f, () => parseIdentityFile(read(f), name(f))) ?? identity;
  let brand;
  for (const f of brandFiles.slice(0, 1)) brand = known(f, "brand", attempt9(f, () => parseBrandFile(read(f), name(f))));
  if (brand?.warnings?.length) warnings.push(...brand.warnings);
  let time = null;
  for (const f of ofType("time")) time = attempt9(f, () => parseTimeFile(read(f), name(f))) ?? time;
  const collect2 = (ext, parse) => ofType(ext).flatMap((f) => {
    const out = known(f, ext, attempt9(f, () => parse(read(f), name(f))));
    return out === void 0 ? [] : [out];
  });
  const people = collect2("person", parsePersonFile);
  const groups = collect2("group", parseGroupFile);
  const works = collect2("work", parseWorkFile);
  const places = collect2("place", parsePlaceFile);
  const formats = collect2("format", parseFormatFile);
  const compositions = collect2("composition", parseCompositionFile);
  const stories = collect2("story", parseStoryFile);
  const purposes = collect2("purpose", parsePurposeFile);
  for (const p of purposes) if (p.warnings?.length) warnings.push(...p.warnings);
  for (const old of ["photos", "videos"]) {
    if (existsSync(join(dir, old))) errors.push(`${old}/ is media/${old}/ since v0.52; move the folder, then run: npx brand-intent media ${label === "." ? "" : label}`.trimEnd());
  }
  let photoIds = (brand?.assets?.photos ?? []).map((p) => p.id);
  let videoIds = (brand?.assets?.videos ?? []).map((v) => v.id);
  for (const { kind, folder, extensions } of MEDIA_KINDS) {
    const mediaDir = join(dir, folder);
    const declared = kind === "photo" ? brand?.assets?.photos : brand?.assets?.videos;
    if (!existsSync(mediaDir)) {
      if (declared?.length && !existsSync(join(dir, `${kind}s`))) errors.push(`${kind} "${declared[0].id}" has no file: there is no ${folder}/ folder`);
      continue;
    }
    const skipped = [];
    const expected = mediaIndexText(mediaDir, extensions, skipped);
    for (const s of skipped) warnings.push(`${folder}/${s}: not a ${kind}, left out of the library`);
    const indexFile = join(mediaDir, "index.json");
    const current = existsSync(indexFile) ? readFileSync(indexFile, "utf8") : "";
    if (current !== expected) errors.push(`${folder}/index.json is out of date; run: npx brand-intent media ${label === "." ? "" : label}`.trimEnd());
    if (brand) {
      const library = attempt9(indexFile, () => (kind === "photo" ? photoLibrary : videoLibrary)(declared, JSON.parse(expected), name(brandFiles[0])));
      if (library && kind === "photo") photoIds = library.map((p) => p.id);
      if (library && kind === "video") videoIds = library.map((v) => v.id);
    }
  }
  for (const f of brand?.finishes ?? []) {
    if (f.src && !existsSync(join(dir, f.src))) errors.push(`${name(brandFiles[0])}: finish "${f.id}" src: ${f.src} is not in the brand folder`);
  }
  for (const issue of checkFiles({ brand, identity, formats, compositions, purposes, stories, places, time, people, groups, works, photos: photoIds, videos: videoIds, sources })) {
    (issue.severity === "error" ? errors : warnings).push(at(paths[issue.file] ?? issue.file, issue.line, issue.message));
  }
  return { errors, warnings, counts };
}
export {
  MEDIA_KINDS,
  checkFolder,
  listMedia,
  mediaIndexText
};
