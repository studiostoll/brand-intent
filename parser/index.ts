// Brand Intent — reference parser
// All parsers are pure functions:
// they take a string (file content) and filename, return a parsed object.

export { parseIdentityFile } from './identityParser';
export type { GridSize, ElementItems, ElementSlot, ElementLine, ElementBox, GridRule } from './compositionParser';
export type { ParsedIdentity, ParsedVoice, ParsedReplacement, ParsedPillars, ParsedAudience, ParsedAntiAudience, ParsedValue, ParsedImagery, ParsedImageTheme, ParsedGoal, ParsedReview } from './identityParser';

export { parseBrandFile, checkBrand, photoLibrary, videoLibrary, PHOTO_EXTENSIONS, VIDEO_EXTENSIONS, FINISH_BLENDS, TEXT_TRIMS } from './brandParser';
export {
  contrastRatio,
  relativeLuminance,
  toneClass,
  isHex6,
  pairRuleViolations,
  derivePairSlots,
  combinations,
  combinedThemeSlots,
  resolveTextColor,
  reachableFamilies,
  cycleMembers,
  LEVEL_SLOTS,
  LEVEL_PAIRS,
  levelRuleViolations,
  reachCoversAll,
  colorOrigin,
  toneAnchorsFrom,
  familyTextCandidates,
  checkFamilyPair,
  enumerateFamilyPairs,
  familyIndexForDate,
  DEFAULT_COLOR_RULES,
} from './colorSystem';
export type { ReachConfig, ToneAnchors, Combination, CombineBrand } from './colorSystem';
export type { ParsedBrand, ParsedFontDef, ParsedTypographyDef, ParsedRole, ParsedDividerDef, BrandColorPrintSpec, ParsedAssetDef, ParsedBadgeStyle, ParsedNumberMarkDef, LogoAlign, ParsedCounterDef, CounterFormat, CounterShape, ParsedFramingDef, ParsedCameraDef, ParsedLocationDef, ParsedPrintDef, ParsedBackgroundDef, GradientPoint, GradientMotion, ParsedFinishDef, FinishBlend, TextTrim, TextWrap, TextFigures, ParsedPhotoLookDef, PhotoLookKey } from './brandParser';

export { parseDateWindowRanges, isInDateWindow, SAMPLE_WINDOW_MARKER } from './dateWindows';
export type { DateWindowRange } from './dateWindows';

export { parseIconRef, parseIconSource, resolveIconRef, parseListItem, splitLabelledItem, phosphorName, PHOSPHOR_WEIGHTS } from './icons';
export type { IconRef, IconSource, ParsedIconDef, ResolvedIcon, PhosphorWeight } from './icons';
export type {
  ColorMode,
  PaletteStrategy,
  Adherence,
  AdherenceTolerances,
  ColorBounds,
  StateColors,
  GroupKey,
  IdentityGroupKey,
  NeutralRole,
  BrandColorEntry,
  BrandColorGroup,
  ToneClass,
  ColorRules,
  FamilyOrder,
  FamilyBorrow,
  FamilyRole,
  FamilyColor,
  PairOrigin,
  PairCheck,
  FamilyPair,
  ColorFamily,
  ColorFamilies,
  ThemePair,
  Tones,
  Levels,
  LevelSlot,
} from './types';

export { parseFormatFile, formatEdges } from './formatParser';
export type { ParsedFormat, FormatSource, FormatPages, FormatBaseline, FormatEdges } from './formatParser';

export { parsePurposeFile, checkPurpose } from './purposeParser';
export type { ParsedPurpose, ParsedPurposeSlot, ParsedPurposeItem, ParsedItemTexts, ParsedExample, CountRange, Density, ListMarker, SlotBreaks } from './purposeParser';

export { parseCompositionFile, elementEdges, borderlessBox, elementLine, placedElements, GRID_RULES, type PlacedOn } from './compositionParser';
export { markedText, unmarkedText, markCount, TEXT_PARTS } from './textMark';
export { NUMBER_MARK, NUMBER_MARK_DEFAULTS, unnumberedText } from './numberMark';
export type { TextPart } from './textMark';
export type {
  ParsedComposition,
  ParsedFlowRegion,
  ParsedRegion,
  ParsedRegionPlace,
  ParsedElement,
  ParsedStickyRegion,
  ParsedFlowItem,
  ParsedImageRegion,
  ParsedIllustration,
  IllustrationAnchor,
  GridYKeyword,
  FlowDistance,
  SpacingToken,
} from './compositionParser';

export { parseStoryFile, checkStory, storyPlace, storyTextVariables, STORY_VARIABLES, storyFolios, facingPage, isDocumentVariable, storyContents, resolveDocumentVariables, documentProblem } from './storyParser';
export { parsePlaceFile, addressStreet, isOpenYet, weekdayOf, weekOpeningDays, weekHoursOn, upcomingHours, specialHoursOn, hoursOn, parseDays, WEEKDAYS } from './placeParser';
export type { ParsedPlace, OpeningRange, OpeningDays, PlaceCapacity, Weekday, WeekHours, HoursFrom, SpecialDays, SpecialHours } from './placeParser';
export { parseTimeFile, timeEntry, timeEntryNames, seasonForDate, isInSeason, yearsSince, isMonthDay, isDate, isDateOrYear, parseTimeSpan, parseDayList, daysBetween, localDate } from './timeParser';
export type { ParsedTime, ParsedSeason, ParsedDailyMoment, TimeSpan, TimeEntry } from './timeParser';
export { parsePersonFile, checkPerson, personLabel, isWithdrawn, hasSomethingToShow } from './personParser';
export type { ParsedPerson } from './personParser';
export { parseGroupFile, checkGroup, groupHasSomethingToShow } from './groupParser';
export type { ParsedGroup } from './groupParser';
export { parseWorkFile, checkWork, isWorkInSeason, daysUntil, isWorkWithdrawn, workItem, isHexItem, colorDistance } from './workParser';
export type { ParsedWork, WorkDate, WorkItem, WorkReview } from './workParser';
export type { ParsedStory, ParsedStoryPage, ParsedStoryExample, ParsedStoryExamplePage, ParsedPlacedPhoto, StoryVariable } from './storyParser';

export { diagnose } from './diagnose';
export type { Diagnostic, SourceFile } from './diagnose';

export { checkFiles } from './checkFiles';
export type { BrandFiles, FileIssue } from './checkFiles';

export type { SlotId, CoreSlotId, ZoneInsets, TextAlign } from './types';
export { SLOT_IDS, SLOT_ID_PATTERN, isReservedSlotName } from './types';
