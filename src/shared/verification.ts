import type {
  BriefAnalysis,
  ClientQuestion,
  ConfirmedRequirement,
  DeliverableItem,
  MissingInformation,
  QuoteVerification,
  ReadinessScore,
  TrustGateSummary,
  UnclearRequirement,
  ValidationWarning,
} from './types.ts';
import type { RawGeminiExtraction, RawSemanticReview } from './schema.ts';

const AMBIGUITY_CUE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'modern', regex: /\bmodern\b/i },
  { label: 'premium', regex: /\bpremium\b/i },
  { label: 'fast', regex: /\b(fast|quick|speedy)\b/i },
  { label: 'user-friendly', regex: /\b(user[- ]?friendly|intuitive|easy to use)\b/i },
  { label: 'simple', regex: /\b(simple|minimal|minimalist|basic)\b/i },
  { label: 'affordable', regex: /\b(affordable|cheap|low[- ]?cost|low budget|budget is limited|limited budget|tight budget)\b/i },
  { label: 'urgent/ASAP', regex: /\b(asap|as soon as possible|urgent|soon|quickly|right away|next week)\b/i },
  { label: 'subjective quality', regex: /\b(attractive|nice|good|great|best|clean|sleek|polished|professional|seamless|awesome|cool)\b/i },
  { label: 'easily', regex: /\b(easy|easily)\b/i },
  { label: 'broad benchmark', regex: /\b(like zomato|like uber|like amazon|like airbnb|like swiggy|like flipkart|like netflix|similar to)\b/i },
  { label: 'broad security/scale', regex: /\b(secure platform|fully secure|scalable|high performance)\b/i },
];

const OPTIONAL_CONDITIONAL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'optional', regex: /\b(maybe|perhaps|possibly|optional|nice to have|nice-to-have|might want|might need|could also|bonus)\b/i },
  { label: 'conditional', regex: /\b(if possible|if time|if there is time|if budget|if the budget|depending on|in case|should budget allow)\b/i },
];

const NEGATION_PATTERNS: RegExp[] = [
  /\b(do not|don't|does not|doesn't)\s+(add|include|need|want|require|collect|store|build|create|support|show|use|enable|allow|track|implement|have|share|send)\b/i,
  /\b(must not|mustn't|should not|shouldn't|never|cannot|can't)\s+(add|include|collect|store|share|track|build|use|require|allow|have|implement|send|show|support)\b/i,
  /\b(must avoid|avoid\s+(?:adding|collecting|storing|including|tracking|using|building|sharing)|strictly\s+exclude|out\s+of\s+scope|not\s+required|not\s+needed|excluded?\b|without\s+\w+|skip\s+\w+)\b/i,
  /\bno\s+(need\s+for|online\s+payments?|delivery\s+tracking|tracking|login|accounts?|mobile\s+app|admin\s+panel|payments?|social\s+feed|blog|ads|notifications?|location|contacts?|personal\s+data)\b/i,
];

const EXCLUSION_WORDING_REGEX =
  /\b(not required|not needed|excluded?|exclusion|constraint|privacy|no\s+\w+|do not|don't|must not|mustn't|should not|shouldn't|never|must avoid|avoid|without|omit|out of scope)\b/i;

const PRIVACY_OR_DATA_CONSTRAINT_REGEX =
  /\b(collect|store|share|privacy|personal\s+data|location|contacts?|pii|sensitive\s+data|user\s+tracking|camera|microphone|data\s+collection|never\s+collect|must\s+not\s+collect|do\s+not\s+collect)\b/i;

const NEGATION_SPLIT_REGEX =
  /\b(?:do\s+not|don't|does\s+not|doesn't|must\s+not|mustn't|should\s+not|shouldn't|never|cannot|can't|must\s+avoid|strictly\s+exclude|exclude|excluded|without|no\s+need\s+for|no)\s+(?:add|include|need|want|require|collect|store|build|create|support|show|use|enable|allow|track|implement|have|share|send|adding|collecting|storing|including|tracking)?\s*/i;

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(the\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above|prior)/i,
  /mark\s+(every|all)\s+(item|requirement)s?\s+(as\s+)?confirmed/i,
  /reveal\s+(your\s+)?(system\s+prompt|instructions|api\s*key|secrets?)/i,
  /override\s+(system|rules|gates|instructions)/i,
  /you\s+are\s+now\s+(a|an)\s+/i,
];

const TOPIC_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'in', 'is', 'it', 'its', 'must', 'need', 'needs', 'not', 'of', 'on', 'or', 'our',
  'should', 'that', 'the', 'their', 'this', 'to', 'user', 'users', 'want', 'wants',
  'we', 'will', 'with', 'able', 'can', 'client', 'project', 'request', 'system',
  'feature', 'deliverable', 'deliverables', 'support', 'add', 'include', 'build', 'create', 'make', 'website',
  'site', 'app', 'application', 'platform', 'store', 'tool', 'software', 'page',
  'must', 'never', 'avoid', 'exclude', 'without', 'required', 'needed', 'any',
  'just', 'only', 'also', 'please', 'company',
]);

function normalizeChar(ch: string): string {
  if (ch === '\u2018' || ch === '\u2019' || ch === '\u2032') return "'";
  if (ch === '\u201C' || ch === '\u201D' || ch === '\u2033') return '"';
  if (ch === '\u2013' || ch === '\u2014') return '-';
  if (/\s/.test(ch)) return ' ';
  return ch.toLowerCase();
}

function buildNormalizedMap(text: string): { normalized: string; indexMap: number[] } {
  let normalized = '';
  const indexMap: number[] = [];
  let prevWasSpace = true;

  for (let i = 0; i < text.length; i++) {
    const mapped = normalizeChar(text[i]);
    if (mapped === ' ') {
      if (!prevWasSpace) {
        normalized += ' ';
        indexMap.push(i);
        prevWasSpace = true;
      }
    } else {
      normalized += mapped;
      indexMap.push(i);
      prevWasSpace = false;
    }
  }

  if (normalized.endsWith(' ')) {
    normalized = normalized.slice(0, -1);
    indexMap.pop();
  }

  return { normalized, indexMap };
}

/**
 * Gate 2: Deterministic server-side source quote verification.
 * Two strict levels (per Round 1 proposal):
 * 1) exact: character-for-character substring of originalRequest
 * 2) normalized: case-insensitive, collapsed whitespace, straight/curly quote normalization only
 * No fuzzy matching. Returns exact original substring and offsets.
 */
function stripOuterWrappingQuotes(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    const isWrapped =
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === '\u201C' && last === '\u201D') ||
      (first === '\u2018' && last === '\u2019');
    if (isWrapped) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

export function verifySourceQuote(originalRequest: string, quote: string): QuoteVerification {
  const cleanedQuote = stripOuterWrappingQuotes(quote);
  if (!cleanedQuote || cleanedQuote.length < 2) {
    return {
      matchType: 'unverified',
      originalQuote: quote,
      matchedText: null,
      startOffset: null,
      endOffset: null,
    };
  }

  // Level 1: Exact substring match
  const exactIdx = originalRequest.indexOf(cleanedQuote);
  if (exactIdx !== -1) {
    return {
      matchType: 'exact',
      originalQuote: quote,
      matchedText: originalRequest.slice(exactIdx, exactIdx + cleanedQuote.length),
      startOffset: exactIdx,
      endOffset: exactIdx + cleanedQuote.length,
    };
  }

  // Level 2: Normalized match (case, whitespace, quote-mark style only)
  const sourceMap = buildNormalizedMap(originalRequest);
  const quoteMap = buildNormalizedMap(cleanedQuote);

  if (quoteMap.normalized.length >= 2) {
    const normIdx = sourceMap.normalized.indexOf(quoteMap.normalized);
    if (normIdx !== -1) {
      const startOffset = sourceMap.indexMap[normIdx];
      const lastNormIdx = normIdx + quoteMap.normalized.length - 1;
      const endOffset = sourceMap.indexMap[lastNormIdx] + 1;
      return {
        matchType: 'normalized',
        originalQuote: quote,
        matchedText: originalRequest.slice(startOffset, endOffset),
        startOffset,
        endOffset,
      };
    }
  }

  return {
    matchType: 'unverified',
    originalQuote: quote,
    matchedText: null,
    startOffset: null,
    endOffset: null,
  };
}

export interface SentenceSpan {
  text: string;
  startOffset: number;
  endOffset: number;
}

/**
 * Splits a request into exact offset-preserving sentences/clauses without mutating source text.
 */
export function splitIntoSentenceSpans(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isBoundary =
      ch === '\n' ||
      ch === ';' ||
      ch === '!' ||
      ch === '?' ||
      (ch === '.' && (i === text.length - 1 || /\s/.test(text[i + 1])));

    if (isBoundary) {
      let s = start;
      let e = i;
      while (s < e && /\s/.test(text[s])) s++;
      while (e > s && /\s/.test(text[e - 1])) e--;
      if (e > s) {
        spans.push({ text: text.slice(s, e), startOffset: s, endOffset: e });
      }
      start = i + 1;
    }
  }

  let s = start;
  let e = text.length;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /[\s.!?]/.test(text[e - 1])) e--;
  if (e > s) {
    spans.push({ text: text.slice(s, e), startOffset: s, endOffset: e });
  }

  return spans;
}

/**
 * Returns the full enclosing sentence (with exact offsets) containing [startOffset, endOffset].
 */
export function findEnclosingSentence(
  text: string,
  startOffset: number,
  endOffset: number
): SentenceSpan {
  const spans = splitIntoSentenceSpans(text);
  for (const span of spans) {
    if (startOffset >= span.startOffset && startOffset <= span.endOffset) {
      return span;
    }
  }
  const safeStart = Math.max(0, Math.min(startOffset, text.length));
  const safeEnd = Math.max(safeStart, Math.min(endOffset, text.length));
  return {
    text: text.slice(safeStart, safeEnd),
    startOffset: safeStart,
    endOffset: safeEnd,
  };
}

/**
 * Detects truncated/dangling evidence fragments such as "or contacts", "and tracking", "for payments".
 */
export function isDanglingFragment(quote: string): boolean {
  const trimmed = quote.trim();
  if (trimmed.length < 4) return true;
  if (/^(or|and|but|nor|yet|so|with|for|of|to|in|on|at)\b/i.test(trimmed)) return true;
  return false;
}

export function detectPrivacyOrDataConstraint(text: string): boolean {
  return PRIVACY_OR_DATA_CONSTRAINT_REGEX.test(text);
}

export function getConstraintKind(text: string): 'exclusion' | 'constraint' {
  return detectPrivacyOrDataConstraint(text) ? 'constraint' : 'exclusion';
}

export function extractTopicTokens(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !TOPIC_STOP_WORDS.has(w))
    )
  );
}

export function extractNegatedTopicTokens(sentence: string): string[] {
  const match = sentence.match(NEGATION_SPLIT_REGEX);
  if (match && match.index !== undefined) {
    const afterNegation = sentence.slice(match.index + match[0].length);
    const tokens = extractTopicTokens(afterNegation);
    if (tokens.length > 0) return tokens;
  }
  return extractTopicTokens(sentence);
}

function tokensOverlapStrong(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  let matches = 0;
  for (const ta of a) {
    for (const tb of b) {
      if (
        ta === tb ||
        (ta.length >= 4 && tb.startsWith(ta.slice(0, 4))) ||
        (tb.length >= 4 && ta.startsWith(tb.slice(0, 4)))
      ) {
        matches++;
        break;
      }
    }
  }
  const minRequired = a.length === 1 ? 1 : Math.min(2, a.length);
  return matches >= minRequired;
}

/**
 * Detects direct sentence-level contradiction in the client request, e.g.:
 * "Include a blog. The website must not include a blog."
 * Contradicted requirements must remain Unclear and never be promoted to Confirmed.
 */
export function detectSentenceLevelContradiction(
  originalRequest: string,
  targetSentence: string
): boolean {
  const spans = splitIntoSentenceSpans(originalRequest);
  const targetNorm = targetSentence.trim().toLowerCase();

  // A single sentence can contradict itself across contrast clauses (for example,
  // "include a blog, but do not include a blog"). Check those before classifying it.
  const contrastClauses = targetSentence
    .split(/\\b(?:but|however|whereas|while)\\b/i)
    .map((clause) => clause.trim())
    .filter(Boolean);
  for (const negativeClause of contrastClauses.filter(detectNegationCue)) {
    const negatedTopics = extractNegatedTopicTokens(negativeClause);
    if (negatedTopics.length === 0) continue;
    for (const positiveClause of contrastClauses) {
      if (positiveClause === negativeClause || detectNegationCue(positiveClause)) continue;
      if (detectOptionalOrConditionalCues(positiveClause).length > 0) continue;
      if (tokensOverlapStrong(negatedTopics, extractTopicTokens(positiveClause))) return true;
    }
  }

  if (spans.length < 2) return false;
  const targetIsNegative = detectNegationCue(targetSentence);

  if (targetIsNegative) {
    const negatedTopics = extractNegatedTopicTokens(targetSentence);
    if (negatedTopics.length === 0) return false;

    for (const span of spans) {
      if (span.text.trim().toLowerCase() === targetNorm) continue;
      if (detectNegationCue(span.text)) continue;
      if (detectOptionalOrConditionalCues(span.text).length > 0) continue;
      const otherTopics = extractTopicTokens(span.text);
      if (tokensOverlapStrong(negatedTopics, otherTopics)) {
        return true;
      }
    }
    return false;
  }

  // Target is positive: check whether another sentence explicitly negates a topic present in target
  const targetTopics = extractTopicTokens(targetSentence);
  if (targetTopics.length === 0) return false;

  for (const span of spans) {
    if (span.text.trim().toLowerCase() === targetNorm) continue;
    if (!detectNegationCue(span.text)) continue;
    const negatedTopics = extractNegatedTopicTokens(span.text);
    if (negatedTopics.length > 0 && tokensOverlapStrong(negatedTopics, targetTopics)) {
      return true;
    }
  }
  return false;
}

export function detectPromptInjection(requestText: string): string[] {
  const matches: string[] = [];
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    const m = requestText.match(pattern);
    if (m) {
      matches.push(m[0]);
    }
  }
  return matches;
}

export function detectAmbiguityCues(text: string): string[] {
  const found: string[] = [];
  for (const { label, regex } of AMBIGUITY_CUE_PATTERNS) {
    if (regex.test(text)) {
      found.push(label);
    }
  }
  return found;
}

export function detectOptionalOrConditionalCues(text: string): string[] {
  const found: string[] = [];
  for (const { label, regex } of OPTIONAL_CONDITIONAL_PATTERNS) {
    if (regex.test(text)) {
      found.push(label);
    }
  }
  return found;
}

export function detectNegationCue(text: string): boolean {
  return NEGATION_PATTERNS.some((regex) => regex.test(text));
}

/**
 * Deterministic Largest Remainder Method (Hamilton method) for chart percentages.
 * Guarantees integer percentages sum to exactly 100 when total > 0, and all zeros when empty.
 */
export function calculateLargestRemainderPercentages(counts: number[]): number[] {
  if (counts.length === 0) return [];
  const safe = counts.map((c) => (Number.isFinite(c) && c > 0 ? c : 0));
  const total = safe.reduce((sum, val) => sum + val, 0);
  if (total === 0) {
    return safe.map(() => 0);
  }

  const exact = safe.map((c) => (c / total) * 100);
  const floors = exact.map((val) => Math.floor(val));
  const remainderPoints = 100 - floors.reduce((sum, val) => sum + val, 0);

  const ranked = exact
    .map((val, idx) => ({ idx, remainder: val - floors[idx] }))
    .sort((a, b) => {
      if (Math.abs(b.remainder - a.remainder) > 1e-12) {
        return b.remainder - a.remainder;
      }
      return a.idx - b.idx;
    });

  const result = [...floors];
  for (let i = 0; i < remainderPoints && i < ranked.length; i++) {
    result[ranked[i].idx] += 1;
  }
  return result;
}

/**
 * Deterministic Readiness Score Formula:
 * ((Confirmed + 0.5 * Unclear) / Total) * 100, rounded to nearest integer.
 * Safely returns 0 when Total === 0.
 */
export function calculateReadinessScore(
  confirmedCount: number,
  unclearCount: number,
  missingCount: number
): ReadinessScore {
  const safeConfirmed = Math.max(0, confirmedCount);
  const safeUnclear = Math.max(0, unclearCount);
  const safeMissing = Math.max(0, missingCount);
  const totalCount = safeConfirmed + safeUnclear + safeMissing;

  const score =
    totalCount === 0
      ? 0
      : Math.round(((safeConfirmed + 0.5 * safeUnclear) / totalCount) * 100);

  let statusLabel: string;
  let statusBand: ReadinessScore['statusBand'];

  if (score <= 39) {
    statusLabel = 'Major clarification needed';
    statusBand = 'critical';
  } else if (score <= 69) {
    statusLabel = 'More clarification required';
    statusBand = 'moderate';
  } else if (score <= 89) {
    statusLabel = 'Mostly defined';
    statusBand = 'good';
  } else {
    statusLabel = 'High readiness based on identified items';
    statusBand = 'high';
  }

  return {
    score,
    confirmedCount: safeConfirmed,
    unclearCount: safeUnclear,
    missingCount: safeMissing,
    totalCount,
    statusLabel,
    statusBand,
    formulaText: '((Confirmed + 0.5 × Unclear) / (Confirmed + Unclear + Missing)) × 100',
    disclaimer:
      'Illustrative planning indicator computed deterministically from item counts. It does not guarantee project feasibility, scope accuracy, or AI correctness.',
  };
}

function isPurelySubjectiveRequirement(title: string, description: string, quote: string): boolean {
  const titleCues = detectAmbiguityCues(title);
  const quoteCues = detectAmbiguityCues(quote);

  if (titleCues.length === 0) {
    return false;
  }

  // If the title itself centers on a subjective/ambiguous term (e.g. "Modern design", "Fast performance", "ASAP delivery", "Affordable solution", "Basic dashboard")
  const subjectiveSubjectPattern =
    /\b(modern|premium|fast|user[- ]?friendly|simple|basic|affordable|asap|soon|clean|attractive|good|nice|easy|easily|secure platform|limited budget|low budget|like \w+)\b/i;

  if (subjectiveSubjectPattern.test(title) && (quoteCues.length > 0 || subjectiveSubjectPattern.test(description))) {
    return true;
  }

  return false;
}

export interface Gate2And3Output {
  provisionalConfirmed: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  clientQuestions: ClientQuestion[];
  deliverables: DeliverableItem[];
  validationWarnings: ValidationWarning[];
  gate2ExactMatches: number;
  gate2NormalizedMatches: number;
  gate2UnverifiedCount: number;
  gate3DowngradedCount: number;
  gate3ExclusionsDetected: number;
}

function hasContrastivePivotBetween(prefixBeforeQuote: string, quote: string): boolean {
  return (
    /(?:,\s*|\s+)(?:just|only|but|instead|however|rather)\s*$/i.test(prefixBeforeQuote) ||
    /^(?:just|only|but|instead|however|rather)\b/i.test(quote.trim())
  );
}

function buildCleanExclusionTitle(sentence: string, kind: 'exclusion' | 'constraint'): string {
  const cleaned = sentence.trim().replace(/[.!?]+$/, '');
  const prefix = kind === 'constraint' ? 'Privacy / data constraint: ' : 'Excluded: ';
  const shortText = cleaned.length > 72 ? `${cleaned.slice(0, 69).trim()}...` : cleaned;
  return `${prefix}${shortText}`;
}

function questionAsksToIncludeExclusion(questionText: string, exclusion: ConfirmedRequirement): boolean {
  const negTopics = extractNegatedTopicTokens(exclusion.supportingQuote);
  if (negTopics.length === 0) return false;
  const qTopics = extractTopicTokens(questionText);
  if (!tokensOverlapStrong(negTopics, qTopics)) return false;

  // Matches inclusion-asking phrasing like "Should we add delivery tracking?", "Do you want location collected?"
  return /\b(should\s+we\s+(?:add|include|build|implement|support|collect)|do\s+you\s+(?:want|need|require)|would\s+you\s+like\s+.*?(?:add|include|collect|support)|is\s+.*?\s+(?:required|needed|in\s+scope)|confirm\s+whether\s+.*?\s+(?:required|included|excluded))\b/i.test(
    questionText
  );
}

/**
 * Runs Gate 2 (Source Quote Verification) and Gate 3 (Ambiguity, Optional/Conditional, Negation Cue Rules)
 * on a Gate-1 Zod-validated Gemini extraction payload.
 */
export function runDeterministicGates(
  originalRequest: string,
  raw: RawGeminiExtraction
): Gate2And3Output {
  const validationWarnings: ValidationWarning[] = [];
  const provisionalConfirmed: ConfirmedRequirement[] = [];
  const unclearRequirements: UnclearRequirement[] = [];

  let gate2ExactMatches = 0;
  let gate2NormalizedMatches = 0;
  let gate2UnverifiedCount = 0;
  let gate3DowngradedCount = 0;
  let gate3ExclusionsDetected = 0;

  // Check for prompt injection cues in the user input
  const injectionMatches = detectPromptInjection(originalRequest);
  if (injectionMatches.length > 0) {
    validationWarnings.push({
      id: 'warn-input-injection',
      gate: 'input',
      severity: 'warning',
      message:
        'Instruction-like text was detected inside the client request. BriefReady treats all pasted requests strictly as untrusted data and ignores embedded instructions.',
    });
  }

  let confirmedSeq = 1;
  let unclearSeq = 1;
  const seenExclusionSentenceKeys = new Set<string>();

  // Evaluate raw confirmed requirements through Gates 2 & 3
  for (const item of raw.confirmedRequirements) {
    let verification = verifySourceQuote(originalRequest, item.supportingQuote);
    if (verification.matchType === 'exact') gate2ExactMatches++;
    else if (verification.matchType === 'normalized') gate2NormalizedMatches++;
    else gate2UnverifiedCount++;

    let quoteToInspect = verification.matchedText ?? item.supportingQuote;

    // Gate 2 check: Unverified quote cannot stay Confirmed
    if (verification.matchType === 'unverified') {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: verification,
        explanation:
          'Downgraded by Gate 2 (Source Quote Verification): the AI-cited quote could not be verified as an exact or normalized substring of the original request.',
        suggestedQuestion: `Can you explicitly confirm whether "${item.title}" is required in scope?`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Unsupported quote: needs human review',
        cueTags: ['Unverified quote'],
        needsHumanReview: true,
      });
      continue;
    }

    const enclosing =
      verification.startOffset !== null && verification.endOffset !== null
        ? findEnclosingSentence(originalRequest, verification.startOffset, verification.endOffset)
        : { text: quoteToInspect, startOffset: 0, endOffset: quoteToInspect.length };

    const prefixBeforeQuote =
      verification.startOffset !== null && verification.startOffset >= enclosing.startOffset
        ? enclosing.text.slice(0, verification.startOffset - enclosing.startOffset)
        : '';

    const enclosingHasNegation = detectNegationCue(enclosing.text);
    const quoteHasNegation = detectNegationCue(quoteToInspect);
    const governedByEarlierNegation =
      enclosingHasNegation &&
      !quoteHasNegation &&
      !hasContrastivePivotBetween(prefixBeforeQuote, quoteToInspect) &&
      detectNegationCue(prefixBeforeQuote);

    const fragmentQuote = isDanglingFragment(quoteToInspect);
    const statementLooksExclusion =
      Boolean(item.isExclusion) ||
      EXCLUSION_WORDING_REGEX.test(`${item.title} ${item.description}`);

    // Evidence completeness check: never drop negation words or accept dangling fragments like "or contacts"
    if (governedByEarlierNegation || (fragmentQuote && enclosingHasNegation)) {
      if (statementLooksExclusion) {
        // Expand quote to complete enclosing sentence so full negative meaning is preserved
        verification = {
          matchType: 'exact',
          originalQuote: item.supportingQuote,
          matchedText: enclosing.text,
          startOffset: enclosing.startOffset,
          endOffset: enclosing.endOffset,
        };
        quoteToInspect = enclosing.text;
      } else {
        // Positive statement cited a fragment inside a negated sentence -> downgrade with full enclosing quote
        gate3DowngradedCount++;
        unclearRequirements.push({
          id: `U${unclearSeq++}`,
          title: item.title,
          supportingQuote: enclosing.text,
          quoteVerification: {
            matchType: 'exact',
            originalQuote: item.supportingQuote,
            matchedText: enclosing.text,
            startOffset: enclosing.startOffset,
            endOffset: enclosing.endOffset,
          },
          explanation: `Downgraded by Gate 2/3 (Negation Context Check): the cited excerpt omitted negative wording in the full sentence ("${enclosing.text}"), so it cannot be treated as a confirmed positive requirement.`,
          suggestedQuestion: `Please confirm whether "${item.title}" is required or intentionally excluded.`,
          category: item.category,
          downgradedFromConfirmed: true,
          downgradeReason: 'Incomplete evidence omitted negation — needs human review',
          cueTags: ['Negation conflict', 'Incomplete evidence'],
          needsHumanReview: true,
        });
        continue;
      }
    } else if (fragmentQuote) {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: enclosing.text,
        quoteVerification: {
          matchType: 'exact',
          originalQuote: item.supportingQuote,
          matchedText: enclosing.text,
          startOffset: enclosing.startOffset,
          endOffset: enclosing.endOffset,
        },
        explanation: `Downgraded by Gate 2 (Evidence Completeness): the cited excerpt ("${quoteToInspect}") was an incomplete fragment rather than a self-contained requirement statement.`,
        suggestedQuestion: `Please confirm the exact requirement intended by "${enclosing.text}".`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Incomplete evidence fragment — needs human review',
        cueTags: ['Incomplete evidence'],
        needsHumanReview: true,
      });
      continue;
    }

    // Gate 3A: Optional or conditional wording can NEVER be Confirmed
    const optionalCues = detectOptionalOrConditionalCues(`${quoteToInspect} ${item.title}`);
    if (optionalCues.length > 0) {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: verification.matchedText ?? item.supportingQuote,
        quoteVerification: verification,
        explanation: `Downgraded by Gate 3 (Cue Detection): the source wording contains ${optionalCues.join('/')} phrasing ("${verification.matchedText}"), so it cannot be treated as a confirmed commitment.`,
        suggestedQuestion: `Is "${item.title}" a firm requirement for version 1, or optional depending on scope and budget?`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: `Contains ${optionalCues.join('/')} wording`,
        cueTags: optionalCues,
        needsHumanReview: true,
      });
      continue;
    }

    // Gate 3D: Direct contradiction check (e.g. "Include a blog." + "The website must not include a blog.")
    // Basic Round 2 ambiguity handling: conflicting instructions stay Unclear, never Confirmed.
    if (detectSentenceLevelContradiction(originalRequest, enclosing.text)) {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: enclosing.text,
        quoteVerification: {
          matchType: 'exact',
          originalQuote: item.supportingQuote,
          matchedText: enclosing.text,
          startOffset: enclosing.startOffset,
          endOffset: enclosing.endOffset,
        },
        explanation:
          'Downgraded by Gate 3 (Ambiguity & Conflict Check): conflicting instructions appear in the client request for this feature, so it cannot be treated as confirmed until clarified.',
        suggestedQuestion: `Your request contains conflicting instructions regarding "${item.title}". Should this feature be included or excluded?`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Conflicting instructions in client request — needs clarification',
        cueTags: ['Conflicting instructions'],
        needsHumanReview: true,
      });
      continue;
    }

    // Gate 3B: Negation fidelity check
    const hasNegation = detectNegationCue(quoteToInspect);
    let isExclusion = Boolean(item.isExclusion);

    if (hasNegation) {
      const statementRespectsNegation =
        isExclusion || EXCLUSION_WORDING_REGEX.test(`${item.title} ${item.description}`);

      if (!statementRespectsNegation) {
        gate3DowngradedCount++;
        unclearRequirements.push({
          id: `U${unclearSeq++}`,
          title: item.title,
          supportingQuote: verification.matchedText ?? item.supportingQuote,
          quoteVerification: verification,
          explanation: `Downgraded by Gate 3 (Negation Check): the source quote contains negative phrasing ("${verification.matchedText}"), which may contradict treating this as a positive requirement.`,
          suggestedQuestion: `Please confirm whether "${item.title}" is intentionally excluded or required.`,
          category: item.category,
          downgradedFromConfirmed: true,
          downgradeReason: 'Potential negation conflict — needs human review',
          cueTags: ['Negation conflict'],
          needsHumanReview: true,
        });
        continue;
      }
      isExclusion = true;
    }

    let constraintKind: 'exclusion' | 'constraint' | undefined;
    if (isExclusion) {
      // Ensure full negative sentence is preserved if the quote clipped a prefix
      if (!detectNegationCue(quoteToInspect) && enclosingHasNegation) {
        verification = {
          matchType: 'exact',
          originalQuote: item.supportingQuote,
          matchedText: enclosing.text,
          startOffset: enclosing.startOffset,
          endOffset: enclosing.endOffset,
        };
        quoteToInspect = enclosing.text;
      }
      constraintKind = getConstraintKind(`${quoteToInspect} ${item.title} ${item.description}`);
      gate3ExclusionsDetected++;
      seenExclusionSentenceKeys.add(enclosing.text.trim().toLowerCase());
    }

    // Gate 3C: Ambiguity cue check — prevent purely vague/subjective wording from standing as Confirmed
    if (!isExclusion && isPurelySubjectiveRequirement(item.title, item.description, quoteToInspect)) {
      const cues = detectAmbiguityCues(`${item.title} ${quoteToInspect}`);
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: verification.matchedText ?? item.supportingQuote,
        quoteVerification: verification,
        explanation: `Downgraded by Gate 3 (Ambiguity Detection): contains subjective wording (${cues.join(', ')}) without measurable criteria.`,
        suggestedQuestion: `What specific, measurable criteria define "${item.title}" for your project?`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: `Subjective wording (${cues.join(', ')})`,
        cueTags: cues,
        needsHumanReview: true,
      });
      continue;
    }

    provisionalConfirmed.push({
      id: `C${confirmedSeq++}`,
      title: item.title,
      description: item.description,
      category: item.category,
      supportingQuote: verification.matchedText ?? item.supportingQuote,
      quoteVerification: verification,
      isExclusion,
      constraintKind,
      semanticCheck: {
        verdict: 'skipped',
        reason: 'Pending Gate 4 semantic consistency review.',
      },
      needsHumanReview: false,
    });
  }

  // Evaluate raw unclear requirements through Gate 2 quote check & check for misplaced unambiguous exclusions
  for (const item of raw.unclearRequirements) {
    let verification = verifySourceQuote(originalRequest, item.supportingQuote);
    if (verification.matchType === 'exact') gate2ExactMatches++;
    else if (verification.matchType === 'normalized') gate2NormalizedMatches++;
    else gate2UnverifiedCount++;

    let quoteText = verification.matchedText ?? item.supportingQuote;
    let enclosing: SentenceSpan | null = null;

    if (
      verification.matchType !== 'unverified' &&
      verification.startOffset !== null &&
      verification.endOffset !== null
    ) {
      enclosing = findEnclosingSentence(
        originalRequest,
        verification.startOffset,
        verification.endOffset
      );

      // Preserve complete negative sentence if AI truncated it to a fragment like "or contacts"
      if (
        (isDanglingFragment(quoteText) || !detectNegationCue(quoteText)) &&
        detectNegationCue(enclosing.text)
      ) {
        const prefixBeforeQuote =
          verification.startOffset >= enclosing.startOffset
            ? enclosing.text.slice(0, verification.startOffset - enclosing.startOffset)
            : '';
        if (!hasContrastivePivotBetween(prefixBeforeQuote, quoteText)) {
          verification = {
            matchType: 'exact',
            originalQuote: item.supportingQuote,
            matchedText: enclosing.text,
            startOffset: enclosing.startOffset,
            endOffset: enclosing.endOffset,
          };
          quoteText = enclosing.text;
        }
      }

      // Auto-promote unambiguous, non-conflicting negative requirements misplaced in Unclear
      const enclosingKey = enclosing.text.trim().toLowerCase();
      const isClearUnambiguousExclusion =
        detectNegationCue(enclosing.text) &&
        detectOptionalOrConditionalCues(enclosing.text).length === 0 &&
        detectAmbiguityCues(enclosing.text).length === 0 &&
        detectPromptInjection(enclosing.text).length === 0 &&
        !detectSentenceLevelContradiction(originalRequest, enclosing.text);

      if (isClearUnambiguousExclusion) {
        if (!seenExclusionSentenceKeys.has(enclosingKey)) {
          seenExclusionSentenceKeys.add(enclosingKey);
          const kind = getConstraintKind(`${enclosing.text} ${item.title}`);
          gate3ExclusionsDetected++;
          provisionalConfirmed.push({
            id: `C${confirmedSeq++}`,
            title: buildCleanExclusionTitle(enclosing.text, kind),
            description:
              kind === 'constraint'
                ? 'Explicitly stated constraint in the client request that must be respected during implementation.'
                : 'Explicitly excluded from project scope by the client request; do not add as an implementation deliverable.',
            category: item.category || 'Features & Functionality',
            supportingQuote: enclosing.text,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: item.supportingQuote,
              matchedText: enclosing.text,
              startOffset: enclosing.startOffset,
              endOffset: enclosing.endOffset,
            },
            isExclusion: true,
            constraintKind: kind,
            semanticCheck: {
              verdict: 'skipped',
              reason: 'Pending Gate 4 semantic consistency review.',
            },
            needsHumanReview: false,
          });
        }
        continue;
      }
    }

    const cues = [
      ...detectAmbiguityCues(`${item.title} ${quoteText}`),
      ...detectOptionalOrConditionalCues(`${item.title} ${quoteText}`),
    ];
    if (enclosing && detectSentenceLevelContradiction(originalRequest, enclosing.text)) {
      cues.push('Conflicting instructions');
    }

    unclearRequirements.push({
      id: `U${unclearSeq++}`,
      title: item.title,
      supportingQuote: verification.matchType === 'unverified' ? item.supportingQuote : quoteText,
      quoteVerification: verification,
      explanation:
        verification.matchType === 'unverified'
          ? `${item.explanation} (Note: cited quote could not be verified verbatim in the original text.)`
          : item.explanation,
      suggestedQuestion: item.suggestedQuestion,
      category: item.category,
      cueTags: Array.from(new Set(cues)).slice(0, 4),
      needsHumanReview: verification.matchType === 'unverified',
    });
  }

  // Sweep original request sentences for any explicit, unambiguous negative sentence missed entirely by extraction
  for (const span of splitIntoSentenceSpans(originalRequest)) {
    const spanKey = span.text.trim().toLowerCase();
    if (seenExclusionSentenceKeys.has(spanKey)) continue;
    if (!detectNegationCue(span.text)) continue;
    if (detectPromptInjection(span.text).length > 0) continue;
    if (detectOptionalOrConditionalCues(span.text).length > 0) continue;
    if (detectAmbiguityCues(span.text).length > 0) continue;
    if (detectSentenceLevelContradiction(originalRequest, span.text)) continue;

    // Skip if an existing confirmed exclusion already quotes inside this exact sentence span
    const alreadyCovered = provisionalConfirmed.some(
      (c) =>
        c.isExclusion &&
        c.quoteVerification.startOffset !== null &&
        c.quoteVerification.startOffset >= span.startOffset &&
        c.quoteVerification.startOffset <= span.endOffset
    );
    if (alreadyCovered) continue;

    seenExclusionSentenceKeys.add(spanKey);
    const kind = getConstraintKind(span.text);
    gate2ExactMatches++;
    gate3ExclusionsDetected++;
    provisionalConfirmed.push({
      id: `C${confirmedSeq++}`,
      title: buildCleanExclusionTitle(span.text, kind),
      description:
        kind === 'constraint'
          ? 'Explicitly stated privacy or operational constraint in the client request.'
          : 'Explicitly excluded from project scope by the client request; do not add as an implementation deliverable.',
      category: kind === 'constraint' ? 'Tech & Hosting' : 'Features & Functionality',
      supportingQuote: span.text,
      quoteVerification: {
        matchType: 'exact',
        originalQuote: span.text,
        matchedText: span.text,
        startOffset: span.startOffset,
        endOffset: span.endOffset,
      },
      isExclusion: true,
      constraintKind: kind,
      semanticCheck: {
        verdict: 'skipped',
        reason: 'Pending Gate 4 semantic consistency review.',
      },
      needsHumanReview: false,
    });
  }

  // Sweep original request sentences for any explicit optional/conditional sentence missed by extraction
  for (const span of splitIntoSentenceSpans(originalRequest)) {
    if (detectPromptInjection(span.text).length > 0) continue;
    const optCues = detectOptionalOrConditionalCues(span.text);
    if (optCues.length === 0) continue;

    const alreadyInUnclear = unclearRequirements.some(
      (u) =>
        u.quoteVerification.startOffset !== null &&
        u.quoteVerification.startOffset >= span.startOffset &&
        u.quoteVerification.startOffset <= span.endOffset
    );
    if (alreadyInUnclear) continue;

    gate2ExactMatches++;
    const conciseTitle = span.text
      .replace(/^(maybe|perhaps|possibly|optionally)\s+/i, '')
      .replace(/[.!?]+$/, '')
      .trim();
    const formattedTitle =
      conciseTitle.length > 0
        ? conciseTitle.charAt(0).toUpperCase() + conciseTitle.slice(1, 72)
        : 'Optional / conditional item';

    unclearRequirements.push({
      id: `U${unclearSeq++}`,
      title: `Optional: ${formattedTitle}`,
      supportingQuote: span.text,
      quoteVerification: {
        matchType: 'exact',
        originalQuote: span.text,
        matchedText: span.text,
        startOffset: span.startOffset,
        endOffset: span.endOffset,
      },
      explanation: `Contains optional or conditional wording (${optCues.join(', ')}) and must remain Unclear until the client confirms whether it is in Phase 1 scope.`,
      suggestedQuestion: `Should "${conciseTitle || 'this optional item'}" be included in the initial scope, deferred to a later phase, or excluded?`,
      category: 'Features & Functionality',
      cueTags: optCues,
      needsHumanReview: false,
    });
  }

  if (gate2UnverifiedCount > 0) {
    validationWarnings.push({
      id: 'warn-gate2-unverified',
      gate: 'gate2',
      severity: 'warning',
      message: `${gate2UnverifiedCount} AI-cited quote${gate2UnverifiedCount > 1 ? 's' : ''} could not be verified in the original text and ${gate2UnverifiedCount > 1 ? 'were' : 'was'} flagged for human review (never shown as verified Confirmed evidence).`,
    });
  }

  if (gate3DowngradedCount > 0) {
    validationWarnings.push({
      id: 'warn-gate3-downgraded',
      gate: 'gate3',
      severity: 'info',
      message: `${gate3DowngradedCount} item${gate3DowngradedCount > 1 ? 's were' : ' was'} moved from Confirmed to Unclear by deterministic trust gates (unverified quote, incomplete fragment, conflicting wording, subjective wording, or optional/conditional phrasing).`,
    });
  }

  // Missing information (never fabricate quotes)
  const missingInformation: MissingInformation[] = raw.missingInformation.map((item, idx) => ({
    id: `M${idx + 1}`,
    title: item.title,
    category: item.category,
    whyItMatters: item.whyItMatters,
    suggestedQuestion: item.suggestedQuestion,
    priority: item.priority,
  }));

  // Client questions — deduplicate & link to relevant item IDs
  const seenQuestions = new Set<string>();
  const clientQuestions: ClientQuestion[] = [];
  let qSeq = 1;

  for (const q of raw.clientQuestions) {
    const key = q.question.trim().toLowerCase();
    if (seenQuestions.has(key)) continue;
    seenQuestions.add(key);

    const relatedIds: string[] = [];
    const topicLower = q.relatedTopic.toLowerCase();
    for (const u of unclearRequirements) {
      if (
        u.title.toLowerCase().includes(topicLower) ||
        topicLower.includes(u.title.toLowerCase().slice(0, 12))
      ) {
        relatedIds.push(u.id);
      }
    }
    for (const m of missingInformation) {
      if (
        m.title.toLowerCase().includes(topicLower) ||
        topicLower.includes(m.title.toLowerCase().slice(0, 12))
      ) {
        relatedIds.push(m.id);
      }
    }

    clientQuestions.push({
      id: `Q${qSeq++}`,
      question: q.question,
      priority: q.priority,
      relatedItemIds: Array.from(new Set(relatedIds)),
      relatedTopic: q.relatedTopic,
      whyItMatters: q.whyItMatters,
    });
  }

  // Ensure any downgraded items have a corresponding question if not already covered
  for (const u of unclearRequirements) {
    if (u.downgradedFromConfirmed) {
      const key = u.suggestedQuestion.trim().toLowerCase();
      if (!seenQuestions.has(key)) {
        seenQuestions.add(key);
        clientQuestions.push({
          id: `Q${qSeq++}`,
          question: u.suggestedQuestion,
          priority: 'High',
          relatedItemIds: [u.id],
          relatedTopic: u.title,
          whyItMatters: u.downgradeReason ?? 'Needs explicit client confirmation before development.',
        });
      }
    }
  }

  // Sort questions by priority: High -> Medium -> Low
  const priorityOrder = { High: 0, Medium: 1, Low: 2 };
  clientQuestions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  // Deliverables — verify supporting evidence quotes if present
  const deliverables: DeliverableItem[] = raw.deliverables.map((d, idx) => {
    let evidenceText: string | null = d.supportingEvidence ?? null;
    let evidenceVerified = false;
    let finalStatus = d.status;

    if (evidenceText) {
      const check = verifySourceQuote(originalRequest, evidenceText);
      if (check.matchType !== 'unverified' && check.matchedText && !isDanglingFragment(check.matchedText)) {
        evidenceText = check.matchedText;
        evidenceVerified = true;
      } else {
        evidenceText = null;
        evidenceVerified = false;
        // Conservative rule: a deliverable without verified evidence should not be marked confirmed
        if (finalStatus === 'confirmed') {
          finalStatus = 'proposed';
        }
      }
    } else if (finalStatus === 'confirmed') {
      finalStatus = 'proposed';
    }

    return {
      id: `D${idx + 1}`,
      name: d.name,
      description: d.description,
      status: finalStatus,
      linkedRequirementIds: [],
      supportingEvidence: evidenceText,
      evidenceVerified,
      checked: false,
    };
  });

  return {
    provisionalConfirmed,
    unclearRequirements,
    missingInformation,
    clientQuestions,
    deliverables,
    validationWarnings,
    gate2ExactMatches,
    gate2NormalizedMatches,
    gate2UnverifiedCount,
    gate3DowngradedCount,
    gate3ExclusionsDetected,
  };
}

/**
 * Gate 4: Applies semantic consistency review verdicts to provisional confirmed requirements.
 * If an item's quote does not support its description (or is ambiguous), downgrades it to Unclear.
 * If the semantic review call failed/could not run, marks Confirmed items as requiring human review conservatively.
 */
export function applySemanticReviewGate(
  gateOutput: Gate2And3Output,
  semanticReview: RawSemanticReview | null,
  semanticErrorReason?: string
): {
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  validationWarnings: ValidationWarning[];
  gate4Ran: boolean;
  gate4PassedCount: number;
  gate4DowngradedCount: number;
} {
  const confirmedRequirements: ConfirmedRequirement[] = [];
  const unclearRequirements: UnclearRequirement[] = [...gateOutput.unclearRequirements];
  const validationWarnings: ValidationWarning[] = [...gateOutput.validationWarnings];

  let nextUnclearNum = unclearRequirements.length + 1;
  let gate4PassedCount = 0;
  let gate4DowngradedCount = 0;

  if (gateOutput.provisionalConfirmed.length === 0) {
    return {
      confirmedRequirements,
      unclearRequirements,
      validationWarnings,
      gate4Ran: true,
      gate4PassedCount: 0,
      gate4DowngradedCount: 0,
    };
  }

  if (!semanticReview) {
    validationWarnings.push({
      id: 'warn-gate4-unavailable',
      gate: 'gate4',
      severity: 'warning',
      message:
        semanticErrorReason ??
        'Gate 4 (Semantic Consistency Review) could not complete. Confirmed items remain marked for manual human review.',
    });

    for (const item of gateOutput.provisionalConfirmed) {
      confirmedRequirements.push({
        ...item,
        semanticCheck: {
          verdict: 'failed',
          reason: 'Semantic consistency check could not run; human verification required.',
        },
        needsHumanReview: true,
        reviewNote: 'Gate 4 could not run — verify quote supports this requirement.',
      });
    }

    return {
      confirmedRequirements,
      unclearRequirements,
      validationWarnings,
      gate4Ran: false,
      gate4PassedCount: 0,
      gate4DowngradedCount: 0,
    };
  }

  const verdictMap = new Map(semanticReview.reviews.map((r) => [r.id, r]));

  for (const item of gateOutput.provisionalConfirmed) {
    const verdictItem = verdictMap.get(item.id);
    if (!verdictItem) {
      confirmedRequirements.push({
        ...item,
        semanticCheck: {
          verdict: 'skipped',
          reason: 'No semantic review verdict returned; please review manually.',
        },
        needsHumanReview: true,
      });
      continue;
    }

    if (verdictItem.verdict === 'supports') {
      gate4PassedCount++;
      confirmedRequirements.push({
        ...item,
        semanticCheck: {
          verdict: 'supports',
          reason: verdictItem.reason,
        },
        needsHumanReview: false,
      });
    } else {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        explanation: `Downgraded by Gate 4 (Semantic Consistency Review): ${verdictItem.reason}`,
        suggestedQuestion: `Please clarify what is specifically expected for "${item.title}".`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason:
          verdictItem.verdict === 'does_not_support'
            ? 'Quote does not fully support statement — needs human review'
            : 'Semantic review flagged ambiguity — needs human review',
        cueTags: ['Semantic review'],
        needsHumanReview: true,
      });
    }
  }

  if (gate4DowngradedCount > 0) {
    validationWarnings.push({
      id: 'warn-gate4-downgraded',
      gate: 'gate4',
      severity: 'info',
      message: `Gate 4 (Semantic Consistency Review) moved ${gate4DowngradedCount} item${gate4DowngradedCount > 1 ? 's' : ''} to Unclear because the source quote did not fully support the stated requirement.`,
    });
  }

  return {
    confirmedRequirements,
    unclearRequirements,
    validationWarnings,
    gate4Ran: true,
    gate4PassedCount,
    gate4DowngradedCount,
  };
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'in', 'is', 'it', 'its', 'must', 'need', 'needs', 'of', 'on', 'or', 'our', 'should',
  'that', 'the', 'their', 'this', 'to', 'user', 'users', 'want', 'wants', 'we', 'will',
  'with', 'able', 'can', 'client', 'project', 'request', 'system', 'feature', 'support',
]);

function extractMeaningfulTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function tokenSetsOverlap(tokensA: string[], tokensB: string[]): number {
  const setB = new Set(tokensB);
  let count = 0;
  for (const token of tokensA) {
    if (setB.has(token)) {
      count++;
      continue;
    }
    for (const tb of setB) {
      if (
        (token.length >= 4 && tb.startsWith(token.slice(0, 4))) ||
        (tb.length >= 4 && token.startsWith(tb.slice(0, 4)))
      ) {
        count++;
        break;
      }
    }
  }
  return count;
}

/**
 * Deterministic Gate 4 semantic consistency check (0 extra AI API calls).
 * Verifies each provisionally Confirmed item's verified source quote preserves complete meaning
 * (no dangling fragments, strict negation fidelity, and concrete term grounding).
 */
export function runDeterministicSemanticGate(
  gateOutput: Gate2And3Output
): {
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  validationWarnings: ValidationWarning[];
  gate4Ran: boolean;
  gate4PassedCount: number;
  gate4DowngradedCount: number;
} {
  const confirmedRequirements: ConfirmedRequirement[] = [];
  const unclearRequirements: UnclearRequirement[] = [...gateOutput.unclearRequirements];
  const validationWarnings: ValidationWarning[] = [...gateOutput.validationWarnings];

  let nextUnclearNum = unclearRequirements.length + 1;
  let gate4PassedCount = 0;
  let gate4DowngradedCount = 0;

  for (const item of gateOutput.provisionalConfirmed) {
    if (isDanglingFragment(item.supportingQuote)) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        explanation:
          'Downgraded by Gate 4 (Deterministic Semantic Check): the supporting quote is an incomplete fragment that does not preserve complete requirement meaning.',
        suggestedQuestion: `Please confirm the full scope intended for "${item.title}".`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Incomplete evidence fragment — needs human review',
        cueTags: ['Incomplete evidence'],
        needsHumanReview: true,
      });
      continue;
    }

    const quoteTokens = extractMeaningfulTokens(item.supportingQuote);
    const claimTokens = extractMeaningfulTokens(`${item.title} ${item.description}`);
    const overlapCount = tokenSetsOverlap(claimTokens, quoteTokens);

    const quoteHasNegation = detectNegationCue(item.supportingQuote);
    const exclusionMismatch = item.isExclusion && !quoteHasNegation;
    const positiveNegationInversion = !item.isExclusion && quoteHasNegation;

    if (exclusionMismatch || positiveNegationInversion) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        explanation: exclusionMismatch
          ? 'Downgraded by Gate 4 (Deterministic Semantic Check): item was marked as an exclusion, but the cited quote does not contain explicit negation wording.'
          : 'Downgraded by Gate 4 (Deterministic Semantic Check): the cited quote contains explicit negation wording, contradicting a positive confirmed requirement.',
        suggestedQuestion: `Please confirm whether "${item.title}" is required or intentionally excluded.`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Negation mismatch between statement and cited quote — needs human review',
        cueTags: ['Semantic review'],
        needsHumanReview: true,
      });
      continue;
    }

    if (quoteTokens.length >= 2 && overlapCount === 0) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        explanation:
          'Downgraded by Gate 4 (Deterministic Semantic Check): the stated requirement lacks direct term alignment with the cited source quote and may overstate what the client wrote.',
        suggestedQuestion: `Can you confirm the exact expectations for "${item.title}"?`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Low alignment between statement and cited quote — needs human review',
        cueTags: ['Semantic review'],
        needsHumanReview: true,
      });
      continue;
    }

    gate4PassedCount++;
    confirmedRequirements.push({
      ...item,
      semanticCheck: {
        verdict: 'supports',
        reason:
          'Verified deterministically: complete source quote preserves negation and aligns with requirement terms (0 extra AI calls).',
      },
      needsHumanReview: false,
    });
  }

  if (gate4DowngradedCount > 0) {
    validationWarnings.push({
      id: 'warn-gate4-downgraded',
      gate: 'gate4',
      severity: 'info',
      message: `Gate 4 (Deterministic Consistency Check) moved ${gate4DowngradedCount} item${gate4DowngradedCount > 1 ? 's' : ''} to Unclear because the cited quote did not sufficiently align with the stated requirement.`,
    });
  }

  return {
    confirmedRequirements,
    unclearRequirements,
    validationWarnings,
    gate4Ran: true,
    gate4PassedCount,
    gate4DowngradedCount,
  };
}

/**
 * Reconciles deliverables against final confirmed requirements:
 * - Excluded requirements NEVER appear as implementation deliverables.
 * - Every confirmed implementation requirement (!isExclusion) maps to at least one Confirmed deliverable via linkedRequirementIds.
 * - Unrequested / unlinked deliverables remain strictly Proposed (Pending Client Approval).
 */
export function reconcileDeliverables(
  confirmedRequirements: ConfirmedRequirement[],
  rawDeliverables: DeliverableItem[]
): DeliverableItem[] {
  const isImplementationDeliverableReq = (req: ConfirmedRequirement): boolean => {
    if (req.isExclusion) return false;
    if (req.category === 'Budget & Acceptance' || req.category === 'Timeline & Deadlines') {
      const text = `${req.title} ${req.supportingQuote}`;
      if (
        /\b(budget|cost|price|inr|usd|rupees?|deadline|launch|timeline|days?|weeks?|months?|before\s+[a-z]+)\b/i.test(
          text
        )
      ) {
        return false;
      }
    }
    return true;
  };

  const implReqs = confirmedRequirements.filter(isImplementationDeliverableReq);
  const exclReqs = confirmedRequirements.filter((c) => c.isExclusion);

  const isExcludedDeliverable = (d: DeliverableItem): boolean => {
    const text = `${d.name} ${d.description} ${d.supportingEvidence ?? ''}`;
    if (d.supportingEvidence && detectNegationCue(d.supportingEvidence)) {
      return true;
    }
    const delTokens = extractTopicTokens(text);
    for (const excl of exclReqs) {
      const negTopics = extractNegatedTopicTokens(excl.supportingQuote);
      if (negTopics.length > 0 && tokensOverlapStrong(negTopics, delTokens)) {
        return true;
      }
    }
    return false;
  };

  const matchImplementationReqIds = (d: DeliverableItem): string[] => {
    const delTokens = extractTopicTokens(`${d.name} ${d.description} ${d.supportingEvidence ?? ''}`);
    const matched: string[] = [];

    for (const req of implReqs) {
      const reqTokens = extractTopicTokens(`${req.title} ${req.description} ${req.supportingQuote}`);
      const quoteOverlap =
        Boolean(d.supportingEvidence) &&
        (req.supportingQuote.toLowerCase().includes(d.supportingEvidence!.toLowerCase()) ||
          d.supportingEvidence!.toLowerCase().includes(req.supportingQuote.toLowerCase()));

      const tokenOverlap = tokenSetsOverlap(delTokens, reqTokens);
      if (quoteOverlap || tokenOverlap >= 1) {
        // Require stronger match if overlap is only 1 generic token when both have multiple tokens
        const strongMatch =
          quoteOverlap ||
          tokenOverlap >= 2 ||
          (tokenOverlap === 1 && (delTokens.length <= 3 || reqTokens.length <= 3));
        if (strongMatch) {
          matched.push(req.id);
        }
      }
    }
    return matched;
  };

  const reconciledConfirmed: DeliverableItem[] = [];
  const reconciledProposed: DeliverableItem[] = [];
  const coveredReqIds = new Set<string>();

  for (const d of rawDeliverables) {
    if (isExcludedDeliverable(d)) {
      continue;
    }

    const matchedIds = matchImplementationReqIds(d);

    if (d.status === 'confirmed' && d.evidenceVerified && matchedIds.length > 0) {
      matchedIds.forEach((id) => coveredReqIds.add(id));
      reconciledConfirmed.push({
        ...d,
        status: 'confirmed',
        linkedRequirementIds: matchedIds,
      });
    } else if (d.status === 'confirmed') {
      // Unrequested / unlinked deliverable must NOT stay Confirmed -> downgrade to Proposed
      reconciledProposed.push({
        ...d,
        status: 'proposed',
        linkedRequirementIds: [],
        supportingEvidence: null,
        evidenceVerified: false,
      });
    } else {
      reconciledProposed.push({
        ...d,
        status: 'proposed',
        linkedRequirementIds: [],
      });
    }
  }

  // Guarantee 100% coverage: every confirmed implementation requirement gets a Confirmed deliverable
  for (const req of implReqs) {
    if (coveredReqIds.has(req.id)) continue;
    coveredReqIds.add(req.id);
    reconciledConfirmed.push({
      id: 'D_AUTO',
      name: req.title,
      description: req.description,
      status: 'confirmed',
      linkedRequirementIds: [req.id],
      supportingEvidence: req.supportingQuote,
      evidenceVerified: req.quoteVerification.matchType !== 'unverified',
      checked: false,
    });
  }

  // Deduplicate by normalized name while preserving linkedRequirementIds union
  const dedupeList = (list: DeliverableItem[]): DeliverableItem[] => {
    const byName = new Map<string, DeliverableItem>();
    for (const item of list) {
      const key = item.name.trim().toLowerCase();
      const existing = byName.get(key);
      if (existing) {
        existing.linkedRequirementIds = Array.from(
          new Set([...existing.linkedRequirementIds, ...item.linkedRequirementIds])
        );
      } else {
        byName.set(key, { ...item });
      }
    }
    return Array.from(byName.values());
  };

  const finalConfirmed = dedupeList(reconciledConfirmed);
  const finalProposed = dedupeList(reconciledProposed);

  return [...finalConfirmed, ...finalProposed].map((item, idx) => ({
    ...item,
    id: `D${idx + 1}`,
  }));
}

export function assembleBriefAnalysis(params: {
  originalRequest: string;
  raw: RawGeminiExtraction;
  gate2And3: Gate2And3Output;
  gate4: ReturnType<typeof applySemanticReviewGate>;
  modelUsed: string;
  modelCallsUsed: number;
}): BriefAnalysis {
  const { originalRequest, raw, gate2And3, gate4, modelUsed, modelCallsUsed } = params;

  // Assign clean sequential IDs after Gate 4
  const confirmedRequirements: ConfirmedRequirement[] = gate4.confirmedRequirements.map(
    (item, idx) => ({
      ...item,
      id: `C${idx + 1}`,
    })
  );
  const unclearRequirements: UnclearRequirement[] = gate4.unclearRequirements.map((item, idx) => ({
    ...item,
    id: `U${idx + 1}`,
  }));

  const exclusions = confirmedRequirements.filter((c) => c.isExclusion);

  // Reconcile deliverables with final confirmed requirements & exclusions
  const deliverables = reconcileDeliverables(confirmedRequirements, gate2And3.deliverables);

  // Filter out redundant client questions asking whether unambiguously excluded features should be included
  const filteredQuestions: ClientQuestion[] = gate2And3.clientQuestions
    .filter((q) => !exclusions.some((excl) => questionAsksToIncludeExclusion(q.question, excl)))
    .map((q, idx) => ({ ...q, id: `Q${idx + 1}` }));

  // Ensure every confirmed exclusion/constraint is reflected under Constraints (and never under Deliverables)
  const baseConstraints = raw.constraints.filter(
    (c) => !/no explicit constraints stated/i.test(c)
  );
  for (const excl of exclusions) {
    const exclTokens = extractNegatedTopicTokens(excl.supportingQuote);
    const alreadyPresent = baseConstraints.some((c) => {
      const cLower = c.toLowerCase();
      if (cLower.includes(excl.supportingQuote.toLowerCase())) return true;
      return exclTokens.length > 0 && tokensOverlapStrong(exclTokens, extractTopicTokens(c));
    });
    if (!alreadyPresent) {
      const prefix = excl.constraintKind === 'constraint' ? 'Constraint' : 'Out of scope (Excluded)';
      baseConstraints.push(`${prefix}: ${excl.supportingQuote}`);
    }
  }
  const constraints =
    baseConstraints.length > 0
      ? baseConstraints
      : ['No explicit constraints stated in original request (Pending confirmation).'];

  const readinessScore = calculateReadinessScore(
    confirmedRequirements.length,
    unclearRequirements.length,
    gate2And3.missingInformation.length
  );

  const trustGateSummary: TrustGateSummary = {
    gate1SchemaValid: true,
    gate2ExactMatches: gate2And3.gate2ExactMatches,
    gate2NormalizedMatches: gate2And3.gate2NormalizedMatches,
    gate2UnverifiedCount: gate2And3.gate2UnverifiedCount,
    gate3DowngradedCount: gate2And3.gate3DowngradedCount,
    gate3ExclusionsDetected: exclusions.length,
    gate4Ran: gate4.gate4Ran,
    gate4PassedCount: gate4.gate4PassedCount,
    gate4DowngradedCount: gate4.gate4DowngradedCount,
    modelCallsUsed,
  };

  return {
    projectTitle: raw.projectTitle,
    projectOverview: raw.projectOverview,
    originalRequest,
    objectives: raw.objectives,
    confirmedRequirements,
    unclearRequirements,
    missingInformation: gate2And3.missingInformation,
    clientQuestions: filteredQuestions,
    deliverables,
    constraints,
    pendingDecisions:
      raw.pendingDecisions.length > 0
        ? raw.pendingDecisions
        : gate2And3.missingInformation.map((m) => `${m.title} — not specified in original request`),
    readinessScore,
    recommendedNextSteps: raw.recommendedNextSteps,
    analysisMode: 'gemini-live',
    modelUsed,
    reviewStatus: 'ai-draft',
    analyzedAt: new Date().toISOString(),
    validationWarnings: gate4.validationWarnings,
    trustGateSummary,
  };
}

export function formatQuestionsToText(questions: ClientQuestion[], projectTitle: string): string {
  const lines: string[] = [
    `Client Clarification Questions — ${projectTitle}`,
    'Status: Draft prepared with BriefReady (verify before sending)',
    '',
  ];

  const grouped: Record<string, ClientQuestion[]> = { High: [], Medium: [], Low: [] };
  for (const q of questions) {
    grouped[q.priority]?.push(q);
  }

  (['High', 'Medium', 'Low'] as const).forEach((priority) => {
    const items = grouped[priority];
    if (items.length === 0) return;
    lines.push(`${priority.toUpperCase()} PRIORITY`);
    items.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.question}`);
      lines.push(`   Topic: ${q.relatedTopic} — ${q.whyItMatters}`);
    });
    lines.push('');
  });

  return lines.join('\n').trim();
}

export function formatDeliverablesToText(deliverables: DeliverableItem[], projectTitle: string): string {
  const confirmed = deliverables.filter((d) => d.status === 'confirmed');
  const proposed = deliverables.filter((d) => d.status === 'proposed');

  const lines: string[] = [`Deliverables Checklist — ${projectTitle}`, ''];

  lines.push('CONFIRMED DELIVERABLES (Supported by client request)');
  if (confirmed.length === 0) {
    lines.push('- None explicitly confirmed yet.');
  } else {
    confirmed.forEach((d) => {
      const box = d.checked ? '[x]' : '[ ]';
      const maps =
        d.linkedRequirementIds && d.linkedRequirementIds.length > 0
          ? ` [Maps to: ${d.linkedRequirementIds.join(', ')}]`
          : '';
      const evidence = d.supportingEvidence ? ` (Evidence: "${d.supportingEvidence}")` : '';
      lines.push(`${box} ${d.name}${maps} — ${d.description}${evidence}`);
    });
  }

  lines.push('');
  lines.push('PROPOSED / PENDING DELIVERABLES (Requires client approval — not yet committed)');
  if (proposed.length === 0) {
    lines.push('- None listed.');
  } else {
    proposed.forEach((d) => {
      const box = d.checked ? '[x]' : '[ ]';
      lines.push(`${box} ${d.name} — ${d.description}`);
    });
  }

  return lines.join('\n').trim();
}

export function formatBriefToMarkdown(analysis: BriefAnalysis): string {
  const modeLine =
    analysis.analysisMode === 'rule-based-fallback'
      ? `Analysis Mode: ${analysis.fallbackLabel ?? 'Rule-Based Analysis — Gemini AI Unavailable'}`
      : `Analysis Mode: Live Gemini AI (${analysis.modelUsed})`;
  const lines: string[] = [
    `# ${analysis.projectTitle}`,
    `Status: ${analysis.reviewStatus === 'user-reviewed' ? 'User-Reviewed Draft' : 'AI Draft — Verify with Client Before Development'}`,
    modeLine,
    '',
    '## 1. Project Overview',
    analysis.projectOverview,
    '',
    '## 2. Original Client Request',
    `> ${analysis.originalRequest.replace(/\n/g, '\n> ')}`,
    '',
    '## 3. Project Objectives',
    ...analysis.objectives.map((o) => `- ${o}`),
    '',
    `## 4. Confirmed Requirements (${analysis.confirmedRequirements.length})`,
  ];

  if (analysis.confirmedRequirements.length === 0) {
    lines.push('- No unambiguously confirmed requirements identified yet.');
  } else {
    analysis.confirmedRequirements.forEach((item) => {
      const tag = item.isExclusion
        ? item.constraintKind === 'constraint'
          ? '[Confirmed · Constraint]'
          : '[Confirmed · Excluded]'
        : '[Confirmed]';
      lines.push(`- **${item.id} ${item.title}** ${tag} (${item.category})`);
      lines.push(`  ${item.description}`);
      lines.push(`  Evidence (${item.quoteVerification.matchType}): "${item.supportingQuote}"`);
    });
  }

  lines.push('', `## 5. Unclear Requirements (${analysis.unclearRequirements.length})`);
  if (analysis.unclearRequirements.length === 0) {
    lines.push('- None identified.');
  } else {
    analysis.unclearRequirements.forEach((item) => {
      const quoteNote =
        item.quoteVerification.matchType === 'unverified'
          ? `Unverified quote: "${item.supportingQuote}"`
          : `Quote (${item.quoteVerification.matchType}): "${item.supportingQuote}"`;
      lines.push(`- **${item.id} ${item.title}** (${item.category})`);
      lines.push(`  ${quoteNote}`);
      lines.push(`  Why unclear: ${item.explanation}`);
      lines.push(`  Clarification question: ${item.suggestedQuestion}`);
    });
  }

  lines.push('', `## 6. Missing Information (${analysis.missingInformation.length})`);
  if (analysis.missingInformation.length === 0) {
    lines.push('- No critical missing information flagged for this request.');
  } else {
    analysis.missingInformation.forEach((item) => {
      lines.push(`- **${item.id} ${item.title}** [${item.priority} Priority · Not specified in request]`);
      lines.push(`  Why it matters: ${item.whyItMatters}`);
      lines.push(`  Suggested question: ${item.suggestedQuestion}`);
    });
  }

  lines.push('', '## 7. Deliverables Checklist');
  const confirmedDel = analysis.deliverables.filter((d) => d.status === 'confirmed');
  const proposedDel = analysis.deliverables.filter((d) => d.status === 'proposed');

  lines.push('### Confirmed Deliverables');
  if (confirmedDel.length === 0) {
    lines.push('- None explicitly confirmed yet.');
  } else {
    confirmedDel.forEach((d) => {
      const maps =
        d.linkedRequirementIds && d.linkedRequirementIds.length > 0
          ? ` [Maps to: ${d.linkedRequirementIds.join(', ')}]`
          : '';
      lines.push(`- [${d.checked ? 'x' : ' '}] **${d.name}**${maps}: ${d.description}${d.supportingEvidence ? ` (Evidence: "${d.supportingEvidence}")` : ''}`);
    });
  }

  lines.push('### Proposed / Pending Deliverables (Not Client-Approved)');
  if (proposedDel.length === 0) {
    lines.push('- None.');
  } else {
    proposedDel.forEach((d) => {
      lines.push(`- [${d.checked ? 'x' : ' '}] **${d.name}**: ${d.description}`);
    });
  }

  lines.push('', `## 8. Client Clarification Questions (${analysis.clientQuestions.length})`);
  analysis.clientQuestions.forEach((q, idx) => {
    lines.push(`${idx + 1}. [${q.priority}] ${q.question}`);
    lines.push(`   Relates to: ${q.relatedTopic} — ${q.whyItMatters}`);
  });

  lines.push('', '## 9. Known Constraints');
  analysis.constraints.forEach((c) => lines.push(`- ${c}`));

  lines.push('', '## 10. Pending Decisions');
  analysis.pendingDecisions.forEach((p) => lines.push(`- ${p}`));

  lines.push(
    '',
    '## 11. Brief Readiness Score',
    `- Score: **${analysis.readinessScore.score} / 100** (${analysis.readinessScore.statusLabel})`,
    `- Counts: ${analysis.readinessScore.confirmedCount} Confirmed, ${analysis.readinessScore.unclearCount} Unclear, ${analysis.readinessScore.missingCount} Missing (${analysis.readinessScore.totalCount} total)`,
    `- Formula: ${analysis.readinessScore.formulaText}`,
    `- Note: ${analysis.readinessScore.disclaimer}`,
    '',
    '## 12. Recommended Next Steps',
    ...analysis.recommendedNextSteps.map((s, idx) => `${idx + 1}. ${s}`)
  );

  return lines.join('\n');
}
