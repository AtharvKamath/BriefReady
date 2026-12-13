import type {
  BriefAnalysis,
  ClarificationAnswer,
  ClarificationAnswerTrace,
  ClientQuestion,
  ConfirmedRequirement,
  DeliverableItem,
  EvidenceSource,
  MissingInformation,
  PriorityLevel,
  ProjectRiskItem,
  QuoteVerification,
  ReadinessScore,
  RiskEvidenceItem,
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
  /\b(must not|mustn't|should not|shouldn't|never|cannot|can't)\s+(add|include|collect|store|share|track|build|create|register|sign\s+up|log\s+in|use|require|need|want|enable|allow|have|implement|send|show|support|offer|provide)\b/i,
  /\b(must avoid|avoid\s+(?:adding|collecting|storing|including|tracking|using|building|sharing)|strictly\s+exclude|out\s+of\s+scope|not\s+required|not\s+needed|excluded?\b|without\s+\w+|skip\s+\w+)\b/i,
  /\bno\s+(need\s+for|online\s+payments?|delivery\s+tracking|tracking|login|accounts?|mobile\s+app|admin\s+panel|payments?|social\s+feed|blog|ads|notifications?|location|contacts?|personal\s+data|animations?|card\s+storage|card\s+details?)\b/i,
  /\bno\s+(?!longer\b|more\s+than\b|less\s+than\b|later\s+than\b|sooner\s+than\b|problem\b|worries\b|doubt\b)[a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,3}\s+(?:feature|features|module|modules|system|page|pages|section|functionality|option|options|capability|support|integration|service|box|boxes|tier|tiers|plan|plans|subscription|subscriptions|program|programs|chat|forum|marketplace|portal|dashboard|tracker|booking|bookings|checkout|shipping|delivery|signup|app|apps|analytics|advertising|newsletter|review|reviews|rating|ratings|comments?)\b/i,
];

const MISSING_REFERENCE_MATERIAL_REGEX =
  /\b(?:(?:we\s+|i\s+|they\s+|client\s+)?(?:do\s+not|don't|does\s+not|doesn't|do\s+not\s+currently|don't\s+currently)\s+have(?:\s+any)?|no)\s+(?:example|reference|sample|inspiration|benchmark|visual|design|website|brand)\s*(?:websites?|sites?|links?|examples?|references?|designs?|samples?|mockups?|guidelines?)\b/i;

const EXCLUSION_WORDING_REGEX =
  /\b(not required|not needed|excluded?|exclusion|constraint|privacy|no\s+\w+|do not|don't|must not|mustn't|should not|shouldn't|never|must avoid|avoid|without|omit|out of scope)\b/i;

const PRIVACY_OR_DATA_CONSTRAINT_REGEX =
  /\b(collect|store|share|privacy|personal\s+data|location|contacts?|pii|sensitive\s+data|user\s+tracking|camera|microphone|data\s+collection|never\s+collect|must\s+not\s+collect|do\s+not\s+collect|card\s+details?|credit\s+card|debit\s+card|cvv|aadhaar|aadhar|pan\s+card|passport|biometric|ssn)\b/i;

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
  'we', 'will', 'with', 'able', 'can', 'client', 'project', 'projects', 'request',
  'requests', 'system', 'systems', 'feature', 'features', 'support', 'add', 'include',
  'included', 'build', 'create', 'make', 'website', 'websites', 'site', 'sites',
  'app', 'apps', 'application', 'applications', 'platform', 'platforms', 'store',
  'tool', 'software', 'page', 'pages', 'never', 'avoid', 'exclude', 'excluded',
  'without', 'required', 'needed', 'any', 'just', 'only', 'also', 'please', 'company',
  'business', 'requirement', 'requirements', 'scope', 'mandatory', 'optional',
  'section', 'sections', 'web', 'online', 'version', 'phase', 'conflict',
  'conflicting', 'contradiction', 'contradictory', 'instruction', 'instructions',
  'statement', 'statements',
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

/**
 * Verifies a quote against originalRequest first (tagging source: 'original_request'),
 * then against submitted clarification answers (tagging source: 'clarification_answer'
 * with startOffset/endOffset set to null so it is NEVER highlighted inside originalRequest).
 */
export function verifyEvidenceAcrossSources(
  originalRequest: string,
  quote: string,
  clarificationAnswers: ClarificationAnswer[] = []
): QuoteVerification {
  const orig = verifySourceQuote(originalRequest, quote);
  if (orig.matchType !== 'unverified') {
    return {
      ...orig,
      source: 'original_request',
      sourceId: 'original_request',
    };
  }

  for (const ans of clarificationAnswers) {
    if (ans.status !== 'answered' || !ans.answerText.trim()) continue;
    const ansCheck = verifySourceQuote(ans.answerText, quote);
    if (ansCheck.matchType !== 'unverified') {
      return {
        matchType: ansCheck.matchType,
        originalQuote: quote,
        matchedText: ansCheck.matchedText,
        startOffset: null,
        endOffset: null,
        source: 'clarification_answer',
        sourceId: ans.questionId,
        sourceQuestionId: ans.questionId,
      };
    }
  }

  return {
    ...orig,
    source: 'original_request',
    sourceId: 'original_request',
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
    const rawAfter = sentence.slice(match.index + match[0].length);
    const clauseAfterNegation =
      rawAfter.split(/[,;.\u2014]|\b(?:but|however|whereas|instead)\b/i)[0] ?? rawAfter;
    const tokens = extractTopicTokens(clauseAfterNegation);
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

const CONTRADICTION_EXTRA_GENERIC_WORDS = new Set([
  'integration', 'integrations', 'module', 'modules', 'functionality', 'capability',
  'capabilities', 'option', 'options', 'component', 'components', 'service', 'services',
  'element', 'elements', 'item', 'items', 'part', 'parts', 'content', 'area', 'areas',
  'management', 'portal', 'interface', 'solution', 'solutions', 'capability', 'v1', 'v2',
  'mvp', 'current', 'existing', 'new', 'main', 'basic', 'simple', 'full', 'complete',
  'general', 'other', 'regarding', 'about', 'both', 'either', 'whether', 'clarify',
  'clarification', 'confirm', 'confirmed', 'unclear', 'pending', 'resolved', 'decision',
  'decisions', 'final', 'remove', 'removed', 'omit', 'omitted', 'keep', 'kept', 'defer',
  'deferred', 'later', 'still', 'completely', 'strictly', 'explicitly', 'directly',
  'does', 'did', 'don', 'doesn', 'didn', 'won', 'can', 'cannot', 'mustn', 'shouldn',
  'would', 'could', 'might', 'may', 'being', 'been', 'into', 'onto', 'over', 'under',
  'within', 'between', 'through', 'during', 'before', 'after', 'but', 'however',
  'whereas', 'although', 'though', 'while', 'yet', 'nor', 'than', 'then', 'there',
  'here', 'very', 'more', 'most', 'some', 'such', 'same', 'all', 'each', 'every',
  'create', 'creating', 'created', 'make', 'making', 'allow', 'allowing', 'allowed',
  'enable', 'enabling', 'enabled', 'disable', 'disabling', 'disabled', 'use', 'using',
  'used', 'force', 'forcing', 'offer', 'offering', 'provide', 'providing', 'support',
  'supporting',
]);

const PRESERVE_TRAILING_S_WORDS = new Set([
  'sms', 'cms', 'ios', 'rss', 'css', 'aws', 'dns', 'pos', 'gps', 'tls', 'xss',
  'news', 'status', 'access', 'address', 'business', 'canvas', 'analytics', 'logistics',
  'fitness', 'wellness', 'express', 'process', 'progress', 'class', 'pass',
]);

function normalizeContradictionStem(token: string): string {
  const lower = token.toLowerCase();
  if (lower.length <= 3 || PRESERVE_TRAILING_S_WORDS.has(lower)) {
    return lower;
  }
  if (lower === 'catalog' || lower === 'catalogs' || lower === 'catalogues') {
    return 'catalogue';
  }
  if (lower.endsWith('ies') && lower.length > 4) {
    return `${lower.slice(0, -3)}y`;
  }
  if (lower.endsWith('es') && /(?:ch|sh|x|z|ss)es$/.test(lower) && lower.length > 4) {
    return lower.slice(0, -2);
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us') && !lower.endsWith('is')) {
    return lower.slice(0, -1);
  }
  return lower;
}

/**
 * Extracts meaningful semantic subject tokens for contradiction detection and alignment.
 * Strips generic structural words (website, page, company, project, requirement, scope,
 * integration, module, etc.) and normalizes simple singular/plural stems so contradictions
 * only match on the actual conflicting feature/requirement subject.
 */
export function extractContradictionSubjectTokens(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        !TOPIC_STOP_WORDS.has(w) &&
        !CONTRADICTION_EXTRA_GENERIC_WORDS.has(w)
    )
    .map(normalizeContradictionStem)
    .filter(
      (w) =>
        w.length >= 3 &&
        !TOPIC_STOP_WORDS.has(w) &&
        !CONTRADICTION_EXTRA_GENERIC_WORDS.has(w)
    );
  return Array.from(new Set(raw));
}

export function extractNegatedContradictionSubjectTokens(clause: string): string[] {
  const match = clause.match(NEGATION_SPLIT_REGEX);
  if (match && match.index !== undefined) {
    const rawAfter = clause.slice(match.index + match[0].length);
    const clauseAfterNegation =
      rawAfter.split(/[,;.\u2014]|\b(?:but|however|whereas|instead)\b/i)[0] ?? rawAfter;
    const tokens = extractContradictionSubjectTokens(clauseAfterNegation);
    if (tokens.length > 0) return tokens;
  }
  return extractContradictionSubjectTokens(clause);
}

/**
 * Tight, explicit feature-identity synonym groups for contradiction detection ONLY
 * (never generic words like website/page/company/project). Ensures semantically identical
 * user-facing auth/account conflicts (e.g. "customer login is mandatory" vs
 * "customers must not create accounts") are caught while multi-token contexts such as
 * "merchant account" or "email account" remain completely isolated because 2-token
 * subjects still require ALL constituent tokens to align.
 */
const CONTRADICTION_SYNONYM_GROUPS: string[][] = [
  ['login', 'signin', 'account', 'signup', 'registration'],
];

function getContradictionTokenEquivalents(stem: string): string[] {
  for (const group of CONTRADICTION_SYNONYM_GROUPS) {
    if (group.includes(stem)) return group;
  }
  return [stem];
}

/**
 * Strict semantic subject alignment for contradiction matching.
 * Uses exact normalized stems (plus tight feature-identity synonym groups) —
 * never 4-char prefix collisions like comp/cont/prod.
 */
export function contradictionTokensAligned(
  subjectTokens: string[],
  candidateTokens: string[]
): boolean {
  if (subjectTokens.length === 0 || candidateTokens.length === 0) return false;
  const candidateSet = new Set(candidateTokens.map(normalizeContradictionStem));
  const normSubject = Array.from(new Set(subjectTokens.map(normalizeContradictionStem)));
  let matches = 0;
  for (const tok of normSubject) {
    const equivs = getContradictionTokenEquivalents(tok);
    if (equivs.some((eq) => candidateSet.has(eq))) {
      matches++;
    }
  }
  if (normSubject.length === 1) return matches === 1;
  if (normSubject.length === 2) return matches === 2;
  return matches >= Math.min(2, normSubject.length);
}

export interface ContradictionPair {
  topicLabel: string;
  topicTokens: string[];
  positiveSpan: SentenceSpan;
  negativeSpan: SentenceSpan;
}

/**
 * Finds all direct feature/requirement contradictions in the original client request
 * across both cross-sentence and intra-sentence semantic clauses (e.g.
 * "The blog is mandatory, but we do not want a blog on the website.").
 *
 * Requires meaningful semantic subject alignment (never generic words like website/page/company)
 * and selects the most focused positive span per conflicting subject, deduplicating by topic.
 */
export function findAllContradictionPairs(originalRequest: string): ContradictionPair[] {
  const clauses = splitIntoSemanticClauses(originalRequest);
  if (clauses.length < 2) return [];

  const pairsByTopicKey = new Map<string, ContradictionPair & { specificity: number }>();

  for (let i = 0; i < clauses.length; i++) {
    const negClause = clauses[i];
    if (detectPromptInjection(negClause.text).length > 0) continue;
    if (isMissingReferenceMaterialClause(negClause.text)) continue;
    if (isUnresolvedDecisionClause(negClause.text)) continue;
    if (!detectNegationCue(negClause.text)) continue;

    const negTopics = extractNegatedContradictionSubjectTokens(negClause.text);
    if (negTopics.length === 0) continue;

    let bestPos: SentenceSpan | null = null;
    let bestSpecificity = -1;

    for (let j = 0; j < clauses.length; j++) {
      if (i === j) continue;
      const posClause = clauses[j];
      if (detectPromptInjection(posClause.text).length > 0) continue;
      if (isMissingReferenceMaterialClause(posClause.text)) continue;
      if (isUnresolvedDecisionClause(posClause.text)) continue;
      if (detectNegationCue(posClause.text)) continue;
      if (detectOptionalOrConditionalCues(posClause.text).length > 0) continue;

      const posTopics = extractContradictionSubjectTokens(posClause.text);
      if (posTopics.length === 0) continue;
      if (!contradictionTokensAligned(negTopics, posTopics)) continue;

      // Prefer the most focused positive clause (e.g. "The blog is mandatory" over
      // a broader list sentence "Build a company website with a blog, product catalogue and contact page")
      const specificity = negTopics.length / posTopics.length;
      if (
        specificity > bestSpecificity ||
        (specificity === bestSpecificity && bestPos && posClause.text.length < bestPos.text.length)
      ) {
        bestSpecificity = specificity;
        bestPos = posClause;
      }
    }

    if (bestPos) {
      const topicKey = [...negTopics].sort().join('|');
      const existing = pairsByTopicKey.get(topicKey);
      if (!existing || bestSpecificity > existing.specificity) {
        pairsByTopicKey.set(topicKey, {
          topicLabel: negTopics.slice(0, 3).join(' '),
          topicTokens: negTopics,
          positiveSpan: bestPos,
          negativeSpan: negClause,
          specificity: bestSpecificity,
        });
      }
    }
  }

  return Array.from(pairsByTopicKey.values()).map(({ specificity: _s, ...pair }) => pair);
}

/**
 * Checks whether a specific requirement (by its own title and narrow quote) is actually
 * the subject of a direct contradiction in originalRequest — preventing sibling features
 * in the same sentence (e.g. Company Website, Product Catalogue, Contact Page) from being
 * falsely flagged as contradictory when only "blog" is contradicted.
 */
export function findContradictionForRequirement(
  originalRequest: string,
  title: string,
  quote: string
): ContradictionPair | null {
  const pairs = findAllContradictionPairs(originalRequest);
  if (pairs.length === 0) return null;

  const titleTokens = extractContradictionSubjectTokens(title);
  if (titleTokens.length > 0) {
    return pairs.find((pair) => contradictionTokensAligned(pair.topicTokens, titleTokens)) ?? null;
  }

  // Title consists solely of generic structural words (e.g. "Company Website", "Web Portal").
  // Only treat it as contradicted if the quote itself is narrowly focused on the contradicted topic
  // (or the title explicitly labels a conflict), NOT when the quote is a multi-feature sentence!
  const quoteTokens = extractContradictionSubjectTokens(quote);
  if (quoteTokens.length === 0) return null;

  const titleIndicatesConflict = /\b(conflict|contradict|unclear|ambiguous|conflicting)\b/i.test(title);
  for (const pair of pairs) {
    if (!contradictionTokensAligned(pair.topicTokens, quoteTokens)) continue;
    if (titleIndicatesConflict || quoteTokens.length <= pair.topicTokens.length + 1) {
      return pair;
    }
  }
  return null;
}

/**
 * Detects direct contradiction involving a specific sentence/clause in the client request, e.g.:
 * "Include a blog. The website must not include a blog."
 * or intra-sentence: "The blog is mandatory, but we do not want a blog on the website."
 * Uses semantic subject alignment so generic shared words (website, page, company) never trigger false positives.
 */
export function detectSentenceLevelContradiction(
  originalRequest: string,
  targetSentence: string
): boolean {
  const pairs = findAllContradictionPairs(originalRequest);
  if (pairs.length === 0) return false;

  const targetNorm = targetSentence.trim().toLowerCase();
  const targetClauses = splitIntoSemanticClauses(targetSentence);

  for (const pair of pairs) {
    const posNorm = pair.positiveSpan.text.trim().toLowerCase();
    const negNorm = pair.negativeSpan.text.trim().toLowerCase();
    if (
      targetNorm === posNorm ||
      targetNorm === negNorm ||
      targetNorm.includes(posNorm) ||
      targetNorm.includes(negNorm)
    ) {
      return true;
    }
    for (const tc of targetClauses) {
      const tcTokens = detectNegationCue(tc.text)
        ? extractNegatedContradictionSubjectTokens(tc.text)
        : extractContradictionSubjectTokens(tc.text);
      if (contradictionTokensAligned(pair.topicTokens, tcTokens)) {
        return true;
      }
    }
  }
  return false;
}

export interface PreviousRequirementRef {
  id: string;
  stableId?: string;
  title: string;
  category?: string;
  status: 'confirmed' | 'unclear' | 'missing';
  isExclusion?: boolean;
  constraintKind?: 'exclusion' | 'constraint';
  description?: string;
  supportingQuote?: string;
  matchType?: 'exact' | 'normalized' | 'unverified';
  startOffset?: number | null;
  endOffset?: number | null;
  evidenceSource?: EvidenceSource;
  evidenceQuestionId?: string;
  evidenceAnswerId?: string;
  historicalEvidence?: RiskEvidenceItem[];
  explanation?: string;
  whyItMatters?: string;
  suggestedQuestion?: string;
  priority?: 'High' | 'Medium' | 'Low';
  cueTags?: string[];
  downgradedFromConfirmed?: boolean;
  downgradeReason?: string;
}

export interface PreviousQuestionRef {
  id: string;
  stableId?: string;
  decisionKey?: string;
  question: string;
  relatedTopic: string;
  priority: 'High' | 'Medium' | 'Low';
  whyItMatters?: string;
  relatedItemIds?: string[];
  relatedRequirementStableIds?: string[];
  relatedRiskIds?: string[];
  relatedRiskStableIds?: string[];
  sourceType?: 'requirement' | 'risk';
}

export interface QuestionIdContext {
  previousQuestions?: PreviousQuestionRef[];
  usedQuestionIds?: string[];
  nextQuestionNumber?: number;
}

/**
 * Returns open external/implementation dependencies that remain pending even if requirement
 * clarification is otherwise complete (e.g., scheduled future client content delivery).
 */
export function getOpenImplementationDependencies(
  analysis: Pick<BriefAnalysis, 'risks'>
): ProjectRiskItem[] {
  return (analysis.risks ?? []).filter(
    (r) =>
      r.dependencyState === 'decision_resolved_dependency_pending' ||
      (r.category === 'Dependency Risks' && r.status !== 'Resolved')
  );
}

/**
 * Produces an explicit honest distinction whenever requirement clarification readiness is 100%
 * while one or more external implementation dependencies remain pending.
 */
export function buildReadinessDependencyDistinctionNote(
  analysis: Pick<BriefAnalysis, 'readinessScore' | 'risks'>
): string | null {
  if (analysis.readinessScore.score < 100) return null;
  const openDeps = getOpenImplementationDependencies(analysis);
  if (openDeps.length === 0) return null;
  const depList = openDeps.map((d) => d.title).join('; ');
  return `Requirement clarification is 100% complete for all identified brief items, but ${openDeps.length} open implementation ${
    openDeps.length === 1 ? 'dependency remains' : 'dependencies remain'
  } pending (${depList}). Requirement readiness does not mean pending external content, assets, or dependencies have already been delivered.`;
}

const DELIVERABLE_GENERIC_STOP_WORDS = new Set([
  ...TOPIC_STOP_WORDS,
  'online', 'clothing', 'version', 'section', 'module', 'capability',
  'functionality', 'implementation', 'development', 'setup', 'integration',
  'management', 'solution', 'service', 'business', 'custom', 'basic',
  'standard', 'core', 'main', 'new', 'full', 'complete', 'storefront',
  'shop', 'web', 'commerce', 'ecommerce', 'clarified', 'confirmed', 'scope',
  'requirement', 'requirements', 'excluded', 'exclusion', 'constraint',
  'details', 'detail', 'option', 'options', 'item', 'items', 'part',
  'phase', 'initial', 'launch', 'first', 'release', 'plan', 'planning',
]);

export function extractSpecificDomainTokens(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !DELIVERABLE_GENERIC_STOP_WORDS.has(w))
    )
  );
}

const PURE_VAGUE_MARKER_RE =
  /\b(not\s+decided|undecided|not\s+sure|unsure|don'?t\s+know|idk|tbd|to\s+be\s+decided|maybe|perhaps|possibly|might\s+be|we'?ll\s+see|decide\s+later|think\s+about\s+it|depends|not\s+yet|probably\s+later|later\s+maybe|skip\s+for\s+now)\b/i;

const EXPLICIT_SCOPE_EXCLUSION_GUARD_RE =
  /\b(not\s+(?:required|needed)|no\s+(?:[\w-]+\s+){0,3}(?:is|are)\s+(?:required|needed)|do\s+not\s+(?:add|include|build|need|want|store|save|require|use)|don'?t\s+(?:add|include|build|need|want|store|save|require|use)|must\s+not\s+(?:add|include|store|save)|exclude\s+from|omit\s+from|remove\s+from|without\s+(?:a\s+|an\s+|any\s+)?(?:payment\s*gateway|blog|mobile\s+app))\b/i;

const UNRESOLVED_DECISION_CLAUSE_REGEX =
  /\b((?:have\s+not|haven'?t|has\s+not|hasn'?t|did\s+not|didn'?t|not\s+yet|still\s+not)\s+(?:(?:yet|been)\s+){0,2}(?:selected|chosen|picked|decided(?:\s+on)?|finalized|approved|verified|configured|set\s+up|purchased|registered|confirmed|agreed(?:\s+on)?|provisioned|acquired)|no\s+(?:[\w-]+\s+){0,3}(?:gateway|provider|processor|platform|host(?:ing)?|domain|vendor|stack|framework|tool|service|budget|date|timeline|account|identity\s+provider)\s+(?:has\s+been\s+|is\s+)?(?:selected|chosen|picked|decided|finalized|approved|verified|purchased|confirmed)|(?:is|are)\s+(?:still\s+)?(?:not\s+(?:(?:yet|been)\s+){0,2}(?:selected|chosen|decided|finalized|approved|verified|active|ready|purchased|confirmed|available|owned)|undecided|unselected|pending(?:\s+(?:approval|verification|onboarding|review|selection|decision|confirmation|purchase))?|tbd|to\s+be\s+(?:decided|selected|chosen|confirmed|approved)|under\s+review|awaiting\s+(?:approval|verification|confirmation|onboarding))|(?:not\s+(?:been\s+)?selected|not\s+(?:been\s+)?chosen|not\s+(?:been\s+)?decided|not\s+(?:been\s+)?finalized|not\s+(?:been\s+)?approved|not\s+(?:been\s+)?verified|not\s+(?:been\s+)?purchased)(?:\s+(?:yet|at\s+this\s+stage|so\s+far))?|(?:will\s+)?(?:decide|select|choose|finalize|confirm|approve|purchase)\s+(?:a\s+|an\s+|the\s+|this\s+|that\s+)?(?:[\w-]+\s+){0,4}(?:later|separately|after\s+\w+)|haven'?t\s+decided|have\s+not\s+decided|not\s+yet\s+decided)\b/i;

/**
 * Detects clauses that explicitly report an unresolved decision, unselected tool/provider/platform,
 * or pending approval/onboarding/ownership (across any domain), while NOT misclassifying
 * explicit scope exclusions (e.g. "No payment gateway is required", "Do not store card details").
 */
export function isUnresolvedDecisionClause(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 4) return false;
  if (!UNRESOLVED_DECISION_CLAUSE_REGEX.test(trimmed)) return false;
  // Explicit scope exclusions like "No payment gateway is required" are NOT unresolved decisions
  if (
    EXPLICIT_SCOPE_EXCLUSION_GUARD_RE.test(trimmed) &&
    !/\b(not\s+(?:(?:yet|been)\s+){0,2}(?:selected|chosen|decided|approved|verified|purchased)|no\s+[\w\s-]{0,20}(?:selected|chosen|decided|approved)|pending\s+(?:approval|verification|onboarding))\b/i.test(
      trimmed
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Determines whether a submitted clarification answer is purely vague, hedged, or undecided
 * (and therefore insufficient to confirm ANY requirement or resolve a contradiction).
 *
 * Mixed statements containing concrete confirmed clauses alongside an unresolved decision or
 * missing reference clause (e.g., "Accepted payment methods: UPI and Cash on Delivery only.
 * We have not selected a payment gateway or e-commerce platform yet." or "We will use Razorpay,
 * but our merchant account is not yet approved.") return FALSE so the concrete portion can be
 * confirmed while the unresolved portion remains tracked as Missing/Open!
 */
export function isVagueOrUndecidedClarificationAnswer(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return true;
  if (/^\?+$|^n\/a$|^none$|^-$|^tbd$/i.test(trimmed)) return true;

  // Explicit Phase 2 / V2 deferral IS a decisive V1 scope decision (exclude from V1)
  if (/\b(defer\s+to\s+phase\s*2|phase\s*2\s+only|post[- ]?mvp|v2\s+only|exclude\s+from\s+(?:v1|version\s*1|scope)|include\s+in\s+(?:v1|version\s*1))\b/i.test(trimmed)) {
    return false;
  }

  const clauseAnalysis = analyzeMixedStatementClauses(trimmed);
  const concretePositive = clauseAnalysis.positiveClauses.filter(
    (c) => !PURE_VAGUE_MARKER_RE.test(c.text)
  );
  const concreteExclusions = clauseAnalysis.negativeExclusionClauses.filter(
    (c) => !PURE_VAGUE_MARKER_RE.test(c.text)
  );

  if (concretePositive.length > 0 || concreteExclusions.length > 0) {
    return false;
  }

  if (clauseAnalysis.unresolvedDecisionClauses.length > 0) {
    return true;
  }

  return PURE_VAGUE_MARKER_RE.test(trimmed);
}

export type ClarificationDecisionStance =
  | 'include'
  | 'exclude'
  | 'defer_phase2'
  | 'mixed'
  | 'concrete'
  | 'vague';

export interface MixedStatementAnalysis {
  clauses: SentenceSpan[];
  positiveClauses: SentenceSpan[];
  negativeExclusionClauses: SentenceSpan[];
  missingReferenceClauses: SentenceSpan[];
  unresolvedDecisionClauses: SentenceSpan[];
  isMixed: boolean;
  hasUnresolvedDecisions: boolean;
}

function hasRawNegationPattern(text: string): boolean {
  return NEGATION_PATTERNS.some((regex) => regex.test(text));
}

/**
 * Detects statements that only report missing client reference material
 * (e.g. "we do not have example websites", "no reference sites") rather than
 * excluding a project feature or design area.
 */
export function isMissingReferenceMaterialClause(text: string): boolean {
  const trimmed = text.trim();
  if (!MISSING_REFERENCE_MATERIAL_REGEX.test(trimmed)) return false;
  // Ensure the clause is not also excluding an actual product feature
  const stripped = trimmed.replace(MISSING_REFERENCE_MATERIAL_REGEX, '').trim();
  if (stripped.length > 0 && hasRawNegationPattern(stripped)) {
    return false;
  }
  return true;
}

/**
 * Splits text into offset-preserving semantic clauses across sentence punctuation
 * and contrastive pivots ("but", "however", "whereas", ", just", ", only") so mixed
 * positive + negative / unresolved requirements can be verified accurately clause by clause.
 */
export function splitIntoSemanticClauses(text: string): SentenceSpan[] {
  const baseSpans = splitIntoSentenceSpans(text);
  const result: SentenceSpan[] = [];

  for (const span of baseSpans) {
    const subSpans: SentenceSpan[] = [];
    const s = span.text;

    // Look for contrastive pivots or comma-separated unresolved/negated clauses inside the sentence
    const pivotRegex = /(?:,\s*|\s+)(but|however|whereas)\s+|,\s+(just|only)\s+|,\s+(?=(?:no\s+|not\s+(?:yet|decided|selected|chosen|approved|verified|purchased)|(?:we\s+|they\s+|client\s+)?(?:have\s+not|haven'?t|has\s+not|hasn'?t|did\s+not|didn'?t|do\s+not|don'?t)|still\s+(?:not|pending|undecided|unselected)|pending\s+|tbd\b|undecided\b))/gi;
    let lastLocalIdx = 0;
    let m: RegExpExecArray | null;

    while ((m = pivotRegex.exec(s)) !== null) {
      const matchStart = m.index;
      const pivotWord = (m[1] || m[2] || '').toLowerCase();
      const leftPart = s.slice(lastLocalIdx, matchStart).trim();
      const rightStartInSpan =
        pivotWord === 'just' || pivotWord === 'only'
          ? s.toLowerCase().indexOf(pivotWord, matchStart)
          : matchStart + m[0].length;
      const rightPart = s.slice(rightStartInSpan).trim();

      const shouldSplit =
        leftPart.length >= 6 &&
        rightPart.length >= 4 &&
        (hasRawNegationPattern(leftPart) ||
          hasRawNegationPattern(rightPart) ||
          isUnresolvedDecisionClause(leftPart) ||
          isUnresolvedDecisionClause(rightPart) ||
          isMissingReferenceMaterialClause(rightPart) ||
          pivotWord === 'just' ||
          pivotWord === 'only' ||
          /^(?:do\s+not|don't|must\s+not|should\s+not|never|no\b|without\b|exclude\b|include\b|use\b|add\b|keep\b|build\b|we\s+have\s+not|we\s+haven'?t|not\s+yet)/i.test(
            rightPart
          ));

      if (shouldSplit) {
        let ls = lastLocalIdx;
        let le = matchStart;
        while (ls < le && /[\s,]/.test(s[ls])) ls++;
        while (le > ls && /[\s,.!?;]/.test(s[le - 1])) le--;
        if (le > ls) {
          subSpans.push({
            text: s.slice(ls, le),
            startOffset: span.startOffset + ls,
            endOffset: span.startOffset + le,
          });
        }
        lastLocalIdx = rightStartInSpan;
      }
    }

    let remStart = lastLocalIdx;
    let remEnd = s.length;
    while (remStart < remEnd && /[\s,]/.test(s[remStart])) remStart++;
    while (remEnd > remStart && /[\s.!?;]/.test(s[remEnd - 1])) remEnd--;
    if (remEnd > remStart) {
      subSpans.push({
        text: s.slice(remStart, remEnd),
        startOffset: span.startOffset + remStart,
        endOffset: span.startOffset + remEnd,
      });
    }

    if (subSpans.length > 0) {
      result.push(...subSpans);
    } else {
      result.push(span);
    }
  }

  return result;
}

/**
 * Classifies each semantic clause in a client request or clarification answer into
 * positive requirements, explicit exclusions/constraints, missing reference notes,
 * or unresolved decisions / pending dependencies.
 */
export function analyzeMixedStatementClauses(text: string): MixedStatementAnalysis {
  const clauses = splitIntoSemanticClauses(text);
  const positiveClauses: SentenceSpan[] = [];
  const negativeExclusionClauses: SentenceSpan[] = [];
  const missingReferenceClauses: SentenceSpan[] = [];
  const unresolvedDecisionClauses: SentenceSpan[] = [];

  for (const clause of clauses) {
    const trimmed = clause.text.trim();
    if (trimmed.length < 3) continue;

    if (isMissingReferenceMaterialClause(trimmed)) {
      missingReferenceClauses.push(clause);
    } else if (isUnresolvedDecisionClause(trimmed)) {
      unresolvedDecisionClauses.push(clause);
    } else if (hasRawNegationPattern(trimmed)) {
      negativeExclusionClauses.push(clause);
    } else {
      positiveClauses.push(clause);
    }
  }

  return {
    clauses,
    positiveClauses,
    negativeExclusionClauses,
    missingReferenceClauses,
    unresolvedDecisionClauses,
    isMixed: positiveClauses.length > 0 && negativeExclusionClauses.length > 0,
    hasUnresolvedDecisions: unresolvedDecisionClauses.length > 0,
  };
}

export function classifyClarificationDecisionStance(text: string): ClarificationDecisionStance {
  const trimmed = text.trim();
  if (isVagueOrUndecidedClarificationAnswer(trimmed)) return 'vague';

  if (/\b(defer\s+to\s+phase\s*2|phase\s*2\s+only|post[- ]?mvp|future\s+phase|v2\s+only)\b/i.test(trimmed)) {
    return 'defer_phase2';
  }

  const clauseAnalysis = analyzeMixedStatementClauses(trimmed);

  // Mixed positive + explicit negative exclusion statement
  // (e.g. "Include UPI payments, but do not store card details." or
  //  "Customers will pay via manual UPI QR-code and Cash on Delivery. No payment gateway is required.")
  if (clauseAnalysis.isMixed) {
    return 'mixed';
  }

  // Explicit exclusion / removal answers (checked ONLY on non-unresolved, non-missing-reference clauses!)
  const hasExplicitExclusion =
    clauseAnalysis.negativeExclusionClauses.length > 0 ||
    (/^(no\b|exclude\b|omit\b|remove\b)/i.test(trimmed) &&
      clauseAnalysis.missingReferenceClauses.length === 0 &&
      clauseAnalysis.unresolvedDecisionClauses.length === 0) ||
    (clauseAnalysis.positiveClauses.length === 0 &&
      clauseAnalysis.unresolvedDecisionClauses.length === 0 &&
      /\b(exclude\s+from\s+scope|not\s+needed|not\s+required|no\s+online\s+payment|no\s+payment\s+gateway)\b/i.test(
        trimmed
      ));

  if (hasExplicitExclusion) {
    return 'exclude';
  }

  // Positive preference (including when paired with missing reference material OR an unresolved decision clause)
  // MUST NEVER be classified as 'exclude'!
  const posText =
    clauseAnalysis.positiveClauses.length > 0
      ? clauseAnalysis.positiveClauses.map((c) => c.text).join(' ')
      : trimmed;

  if (
    /^(yes\b|include\b|keep\b|add\b)/i.test(posText.trim()) ||
    /\b(include\s+in\s+version\s*1|include\s+in\s+v1|include\s+(?:the\s+|a\s+)?[\w-]+\s+in\s+(?:scope|v1|version\s*1)|must\s+include|must\s+be\s+included|should\s+be\s+included|required\s+in\s+(?:v1|scope)|want\s+(?:the\s+|a\s+)?[\w-]+\s+included|keep\s+(?:the\s+|a\s+)?[\w-]+\s+in\s+(?:scope|v1|version\s*1))\b/i.test(
      posText
    )
  ) {
    return 'include';
  }

  return 'concrete';
}

/**
 * Finds both original conflicting clause spans (positive + negative) for a topic
 * so resolved contradictions preserve complete historical evidence.
 */
export function findContradictionSpansForTopic(
  originalRequest: string,
  topicTokens: string[]
): { positiveSpan: SentenceSpan; negativeSpan: SentenceSpan } | null {
  const cleanTopic = topicTokens.flatMap((t) => extractContradictionSubjectTokens(t));
  if (cleanTopic.length === 0) return null;
  const pairs = findAllContradictionPairs(originalRequest);
  for (const pair of pairs) {
    if (contradictionTokensAligned(pair.topicTokens, cleanTopic)) {
      return { positiveSpan: pair.positiveSpan, negativeSpan: pair.negativeSpan };
    }
  }
  return null;
}

/**
 * Determines the effective resolution stance of a clarification answer for a specific
 * contradicted subject, supporting both single-polarity replies ("Exclude the blog")
 * and mixed replies ("Customer login is not required; use guest checkout only.").
 */
export function resolveContradictionStanceForAnswer(
  topicTokens: string[],
  answerText: string
): 'include' | 'exclude' | 'defer_phase2' | null {
  const cleanTopic = topicTokens.flatMap((t) => extractContradictionSubjectTokens(t));
  if (cleanTopic.length === 0) return null;
  const stance = classifyClarificationDecisionStance(answerText);
  if (stance === 'include' || stance === 'exclude' || stance === 'defer_phase2') {
    return stance;
  }
  if (stance === 'mixed') {
    const clauses = analyzeMixedStatementClauses(answerText);
    const negMatchesTopic = clauses.negativeExclusionClauses.some((nc) => {
      const negTokens = extractNegatedContradictionSubjectTokens(nc.text);
      const allNegTokens = extractContradictionSubjectTokens(nc.text);
      return (
        contradictionTokensAligned(cleanTopic, negTokens) ||
        contradictionTokensAligned(cleanTopic, allNegTokens)
      );
    });
    if (negMatchesTopic) return 'exclude';

    const posMatchesTopic = clauses.positiveClauses.some((pc) =>
      contradictionTokensAligned(cleanTopic, extractContradictionSubjectTokens(pc.text))
    );
    if (posMatchesTopic) return 'include';
  }
  return null;
}

/**
 * Finds the latest decisive clarification answer that resolves a given topic contradiction.
 * Enforces strict subject alignment so resolving one contradiction (e.g. blog or customer login)
 * NEVER resolves an unrelated contradiction (e.g. newsletter or online payment).
 */
export function findResolvingClarificationAnswer(
  topicTokens: string[],
  answers: ClarificationAnswer[]
): ClarificationAnswer | null {
  const cleanTopic = topicTokens.flatMap((t) => extractContradictionSubjectTokens(t));
  if (cleanTopic.length === 0 || answers.length === 0) return null;
  const submitted = answers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length > 0
  );
  // Iterate from latest to earliest so newer clarification rounds supersede earlier ones
  for (let i = submitted.length - 1; i >= 0; i--) {
    const ans = submitted[i];
    const effectiveStance = resolveContradictionStanceForAnswer(cleanTopic, ans.answerText);
    if (!effectiveStance) continue;

    const ansSubjectTokens = extractContradictionSubjectTokens(ans.answerText);
    const qSubjectTokens = extractContradictionSubjectTokens(
      `${ans.relatedTopic} ${ans.questionText}`
    );

    // If the answer explicitly names specific feature subject(s), require alignment with those
    // answer subject tokens (so answering about "blog" never resolves a "newsletter" conflict).
    // If the answer is a concise pronoun/binary reply (e.g. "Exclude it from scope", "Include in Version 1"),
    // fall back to strict alignment against the question's subject tokens.
    if (ansSubjectTokens.length > 0) {
      if (contradictionTokensAligned(cleanTopic, ansSubjectTokens)) {
        return ans;
      }
      continue;
    }

    if (qSubjectTokens.length > 0 && contradictionTokensAligned(cleanTopic, qSubjectTokens)) {
      return ans;
    }
  }
  return null;
}

function fnv1aHex4(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Computes a deterministic stable requirement identifier (e.g. REQ-BLOG-4A9F) that persists
 * across reclassification and clarification cycles when matching a previous requirement.
 */
export function computeStableRequirementId(
  category: string,
  title: string,
  supportingQuote: string,
  previousRefs: PreviousRequirementRef[] = [],
  usedIds?: Set<string>
): string {
  const normTitle = title.trim().toLowerCase().replace(/^clarified(?:\s+exclusion)?:\s*/i, '');
  const itemSpecTokens = extractSpecificDomainTokens(`${title} ${supportingQuote}`);

  // 1. Reuse matching previous stableId when the same requirement transitions across rounds
  for (const prev of previousRefs) {
    if (!prev.stableId) continue;
    if (usedIds?.has(prev.stableId)) continue;
    const prevNorm = prev.title.trim().toLowerCase().replace(/^clarified(?:\s+exclusion)?:\s*/i, '');
    if (prevNorm === normTitle) {
      usedIds?.add(prev.stableId);
      return prev.stableId;
    }
    const prevTokens = extractSpecificDomainTokens(prev.title);
    if (itemSpecTokens.length > 0 && prevTokens.length > 0) {
      const overlap = tokenSetsOverlap(itemSpecTokens, prevTokens);
      if (
        overlap >= 2 ||
        (overlap === 1 && itemSpecTokens.length <= 2 && prevTokens.length <= 2)
      ) {
        usedIds?.add(prev.stableId);
        return prev.stableId;
      }
    }
  }

  // 2. Deterministic slug + FNV-1a hash
  const slugSource = itemSpecTokens[0] || extractTopicTokens(title)[0] || 'ITEM';
  const slug = slugSource
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'ITEM';
  const baseKey = `${category.toLowerCase().trim()}|${itemSpecTokens.slice(0, 4).join(' ') || normTitle}`;
  let candidate = `REQ-${slug}-${fnv1aHex4(baseKey)}`;
  let suffix = 2;
  while (usedIds?.has(candidate)) {
    candidate = `REQ-${slug}-${fnv1aHex4(`${baseKey}#${suffix++}`)}`;
  }
  usedIds?.add(candidate);
  return candidate;
}

/**
 * Computes a deterministic stable question identifier (e.g. QST-PAY-4A9F) that remains
 * invariant across question reordering, deduplication, and multi-round clarifications.
 */
export function computeStableQuestionId(
  question: Pick<ClientQuestion, 'stableId' | 'relatedTopic' | 'question' | 'decisionKey'>,
  decisionKey?: string | null,
  usedIds?: Set<string>
): string {
  if (question.stableId && !usedIds?.has(question.stableId)) {
    usedIds?.add(question.stableId);
    return question.stableId;
  }
  const effectiveKey = (decisionKey ?? question.decisionKey ?? '').trim().toLowerCase();
  const slugSource =
    effectiveKey
      .replace(/^(?:decision|scope_decision):/i, '')
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 8)
      .toUpperCase() ||
    (extractSpecificDomainTokens(`${question.relatedTopic} ${question.question}`)[0] ?? 'QUEST')
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 8)
      .toUpperCase() ||
    'QUEST';
  const baseKey = effectiveKey
    ? `key:${effectiveKey}`
    : `text:${question.relatedTopic.trim().toLowerCase()}|${question.question.trim().toLowerCase()}`;
  let candidate = `QST-${slugSource}-${fnv1aHex4(baseKey)}`;
  let suffix = 2;
  while (usedIds?.has(candidate)) {
    candidate = `QST-${slugSource}-${fnv1aHex4(`${baseKey}#${suffix++}`)}`;
  }
  usedIds?.add(candidate);
  return candidate;
}

export interface PaymentSemanticsAnalysis {
  hasPaymentMethods: boolean;
  hasManualUpiQr: boolean;
  hasGatewaySelected: boolean;
  gatewayName: string | null;
  hasGatewayExplicitlyUnselected: boolean;
  hasGatewayExcluded: boolean;
  hasMerchantAccountActive: boolean;
  hasMerchantAccountPending: boolean;
  hasPlatformSelected: boolean;
  platformName: string | null;
  hasPlatformExplicitlyUnselected: boolean;
}

const NAMED_PAYMENT_GATEWAY_RE =
  /\b(razorpay|stripe|paypal|cashfree|payu|phonepe\s+(?:pg|gateway|business)|paytm\s+(?:pg|gateway|business)|instamojo|square|adyen|braintree|billdesk|ccavenue|easebuzz|juspay|worldpay|authorize\.net|mollie)\b/i;

const NAMED_ECOMMERCE_PLATFORM_RE =
  /\b(shopify|woocommerce|magento|bigcommerce|wix\s+stores?|squarespace|webflow\s+e-?commerce|wordpress|medusa|saleor|opencart|prestashop|custom\s+(?:next\.?js|react|node\.?js?|web\s+app|e-?commerce|build|website)|next\.?js|react\s+(?:and|\+|with)\s+node)\b/i;

/**
 * Separates independent payment & platform decisions cleanly across mixed statements:
 * - accepted payment methods (UPI, COD, cards)
 * - manual UPI QR-code workflow without a gateway
 * - named payment gateway/provider selection vs explicit non-selection vs explicit exclusion
 * - merchant account active vs pending approval/onboarding
 * - e-commerce platform selection vs explicit non-selection
 */
export function detectPaymentSemantics(text: string): PaymentSemanticsAnalysis {
  const analysis = analyzeMixedStatementClauses(text);
  const confirmedText = analysis.positiveClauses.map((c) => c.text).join('. ');
  const exclusionText = analysis.negativeExclusionClauses.map((c) => c.text).join('. ');
  const unresolvedText = analysis.unresolvedDecisionClauses.map((c) => c.text).join('. ');

  const hasPaymentMethods =
    /\b(upi|cash\s+on\s+delivery|\bcod\b|credit\s*cards?|debit\s*cards?|net\s*banking|wallets?|bank\s+transfer|accepted\s+payment\s+methods?|payment\s+methods?)\b/i.test(
      confirmedText
    );

  const hasManualUpiQr =
    /\b(manual\s+(?:upi|qr|payment|verification)|upi\s+qr(?:-|\s*)code|qr(?:-|\s*)code\s+(?:upi|payments?)|scan\s+(?:and\s+pay|qr)|offline\s+upi)\b/i.test(
      confirmedText
    );

  const hasGatewayExplicitlyUnselected =
    /\b(payment\s*(?:gateway|provider|processor|integration)|gateway|provider|processor)\b/i.test(
      unresolvedText
    );

  const namedGatewayMatch = confirmedText.match(NAMED_PAYMENT_GATEWAY_RE);
  const explicitGatewayPhraseMatch = confirmedText.match(
    /\bpayment\s*(?:gateway|provider|processor)\s+(?:is|will\s+be|:)\s*([a-z0-9][a-z0-9 .-]{1,24})/i
  );
  const explicitGatewayCandidate = explicitGatewayPhraseMatch?.[1]?.trim() ?? null;
  const validExplicitGateway =
    explicitGatewayCandidate &&
    !/^(not|none|no|tbd|pending|unselected|undecided|unknown|upi|cod|cash)\b/i.test(
      explicitGatewayCandidate
    )
      ? explicitGatewayCandidate
      : null;

  const gatewayName = namedGatewayMatch?.[1] ?? validExplicitGateway ?? null;
  const hasGatewaySelected = Boolean(gatewayName) && !hasGatewayExplicitlyUnselected;

  const hasUpiOrOnlineInConfirmed = /\b(upi|credit\s*cards?|debit\s*cards?|online\s+payments?|net\s*banking)\b/i.test(
    confirmedText
  );
  const hasGatewayExcluded =
    /\b(no\s+(?:online\s+)?payment\s*gateway|payment\s*gateway\s+(?:is\s+)?not\s+(?:required|needed)|without\s+(?:a\s+|an\s+|any\s+)?payment\s*gateway|no\s+online\s+payments?|do\s+not\s+(?:need|require|want)\s+(?:a\s+|an\s+|any\s+)?(?:online\s+)?payment\s*(?:gateway|integration)|free\s+(?:events?|tickets?|registration)\s+only|offline\s+payments?\s+only)\b/i.test(
      `${exclusionText}. ${confirmedText}`
    ) ||
    (!hasUpiOrOnlineInConfirmed &&
      /\b(cash\s+on\s+delivery\s+only|cod\s+only)\b/i.test(`${exclusionText}. ${confirmedText}`));

  const hasMerchantAccountPending =
    /\b(merchant\s+account[^.]{0,50}\b(?:not\s+(?:yet\s+)?(?:approved|active|verified|ready|set\s+up)|pending|under\s+review|awaiting)|(?:merchant\s+)?(?:kyc|onboarding|account\s+approval)[^.]{0,35}\b(?:not\s+(?:yet\s+)?(?:approved|complete|done)|pending|awaiting))\b/i.test(
      `${unresolvedText}. ${text}`
    );

  const hasMerchantAccountActive =
    !hasMerchantAccountPending &&
    /\b(merchant\s+account[^.]{0,45}\b(?:already\s+)?(?:active|approved|verified|live|ready)|active\s+merchant\s+account|account\s+is\s+(?:already\s+)?(?:active|verified|approved))\b/i.test(
      confirmedText
    );

  const hasPlatformExplicitlyUnselected =
    /\b(e-?commerce\s+platform|storefront\s+platform|platform|cms|tech(?:nology)?\s+stack|framework)\b/i.test(
      unresolvedText
    );

  const platformMatch = confirmedText.match(NAMED_ECOMMERCE_PLATFORM_RE);
  const platformName = platformMatch?.[1] ?? null;
  const hasPlatformSelected = Boolean(platformName) && !hasPlatformExplicitlyUnselected;

  return {
    hasPaymentMethods,
    hasManualUpiQr,
    hasGatewaySelected,
    gatewayName,
    hasGatewayExplicitlyUnselected,
    hasGatewayExcluded,
    hasMerchantAccountActive,
    hasMerchantAccountPending,
    hasPlatformSelected,
    platformName,
    hasPlatformExplicitlyUnselected,
  };
}

/**
 * Extracts canonical unresolved decision domains explicitly mentioned inside unresolved
 * decision clauses across any project domain (payments, platform, hosting, domain, email,
 * auth/identity provider, tech stack, budget, timeline, content).
 */
export function extractUnresolvedDecisionDomains(text: string): string[] {
  const analysis = analyzeMixedStatementClauses(text);
  const unresolvedText = analysis.unresolvedDecisionClauses.map((c) => c.text).join('. ').toLowerCase();
  if (!unresolvedText) return [];

  const domains: string[] = [];
  if (/\b(payment\s*(?:gateway|provider|processor|integration|processing)|gateway)\b/.test(unresolvedText)) {
    domains.push('payment_provider');
  }
  if (/\b(merchant\s+account|merchant\s+onboarding|kyc)\b/.test(unresolvedText)) {
    domains.push('merchant_account');
  }
  if (/\b(e-?commerce\s+platform|storefront\s+platform|\bplatform\b|cms)\b/.test(unresolvedText)) {
    domains.push('ecommerce_platform');
  }
  if (/\b(hosting|cloud\s+provider|server|deployment\s+platform)\b/.test(unresolvedText)) {
    domains.push('hosting_provider');
  }
  if (/\b(domain(?:\s+name)?|dns)\b/.test(unresolvedText)) {
    domains.push('domain_ownership');
  }
  if (/\b((?:email|smtp|sms|messaging)\s*(?:service|provider|account|domain|sender))\b/.test(unresolvedText)) {
    domains.push('email_provider');
  }
  if (/\b(identity\s+provider|auth(?:entication)?\s+(?:provider|service|method)|sso|oauth)\b/.test(unresolvedText)) {
    domains.push('identity_provider');
  }
  if (/\b(tech(?:nology)?\s+stack|framework|backend\s+language|database)\b/.test(unresolvedText)) {
    domains.push('final_technology');
  }
  if (/\b(budget|cost\s+(?:cap|limit)|pricing)\b/.test(unresolvedText)) {
    domains.push('budget');
  }
  if (/\b(launch\s+date|deadline|timeline|go[- ]?live)\b/.test(unresolvedText)) {
    domains.push('timeline');
  }
  if (/\b(content|copy|photos?|assets?|event\s+details?)\b/.test(unresolvedText)) {
    domains.push('content_delivery');
  }

  return Array.from(new Set(domains));
}

export function isPaymentIntegrationStrategyText(text: string): boolean {
  return /\b(payment\s*(?:integration\s+strategy|integration|gateway|provider|processor|processing)|gateway\s+integration|merchant\s+account)\b/i.test(
    text
  );
}

export function isEcommercePlatformSelectionText(text: string): boolean {
  return /\b(e-?commerce\s+platform|platform\s+selection|storefront\s+platform|shopify\s+or\s+woocommerce|cms\s+or\s+platform)\b/i.test(
    text
  );
}

/**
 * Returns true ONLY when the answer actually confirms a payment gateway/provider,
 * confirms a manual UPI QR-code workflow, or explicitly excludes online payment gateways.
 * NEVER returns true for bare payment methods ("UPI and Cash on Delivery only") or
 * explicit non-selection ("We have not selected a payment gateway yet").
 */
export function answerSpecifiesPaymentIntegrationStrategy(answerText: string): boolean {
  const sem = detectPaymentSemantics(answerText);
  if (sem.hasGatewayExplicitlyUnselected) {
    return false;
  }
  return sem.hasGatewaySelected || sem.hasManualUpiQr || sem.hasGatewayExcluded;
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
  const analysis = analyzeMixedStatementClauses(text);
  return analysis.negativeExclusionClauses.length > 0;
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

const CONCRETE_VISUAL_SPEC_REGEX =
  /\b(blue|red|green|yellow|orange|purple|teal|navy|beige|cream|pastel|monochrome|earth\s+tones?|warm\s+neutral|cool\s+neutral|neutral\s+colou?rs?|colou?r\s+palette|palette|hex|#[0-9a-f]{3,6}|serif|sans[- ]?serif|dark\s+theme|light\s+theme|responsive)\b/i;

function isPurelySubjectiveRequirement(title: string, description: string, quote: string): boolean {
  const titleCues = detectAmbiguityCues(title);
  const quoteCues = detectAmbiguityCues(quote);

  if (titleCues.length === 0) {
    return false;
  }

  // Concrete colour palette / theme / responsive visual specifications are NOT purely subjective
  if (CONCRETE_VISUAL_SPEC_REGEX.test(`${title} ${description} ${quote}`)) {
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
  raw: RawGeminiExtraction,
  clarificationAnswers: ClarificationAnswer[] = []
): Gate2And3Output {
  const validationWarnings: ValidationWarning[] = [];
  const provisionalConfirmed: ConfirmedRequirement[] = [];
  const unclearRequirements: UnclearRequirement[] = [];

  let gate2ExactMatches = 0;
  let gate2NormalizedMatches = 0;
  let gate2UnverifiedCount = 0;
  let gate3DowngradedCount = 0;
  let gate3ExclusionsDetected = 0;

  // Check for prompt injection cues in the user input and clarification answers
  const injectionMatches = detectPromptInjection(originalRequest);
  const answerInjectionMatches = clarificationAnswers
    .filter((a) => a.status === 'answered' && a.answerText.trim().length > 0)
    .flatMap((a) => detectPromptInjection(a.answerText));
  if (injectionMatches.length > 0 || answerInjectionMatches.length > 0) {
    validationWarnings.push({
      id: 'warn-input-injection',
      gate: 'input',
      severity: 'warning',
      message:
        'Instruction-like text was detected inside the client request or clarification answers. BriefReady treats all pasted text strictly as untrusted data and ignores embedded instructions.',
    });
  }

  const submittedAnswers = clarificationAnswers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length > 0
  );

  let confirmedSeq = 1;
  let unclearSeq = 1;
  const seenExclusionSentenceKeys = new Set<string>();

  // Evaluate raw confirmed requirements through Gates 2 & 3
  for (const item of raw.confirmedRequirements) {
    let verification = verifyEvidenceAcrossSources(
      originalRequest,
      item.supportingQuote,
      submittedAnswers
    );
    if (verification.matchType === 'exact') gate2ExactMatches++;
    else if (verification.matchType === 'normalized') gate2NormalizedMatches++;
    else gate2UnverifiedCount++;

    let quoteToInspect = verification.matchedText ?? item.supportingQuote;
    const isFromClarification = verification.source === 'clarification_answer';

    // Gate 2 check: Unverified quote cannot stay Confirmed
    if (verification.matchType === 'unverified') {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: verification,
        evidenceSource: verification.source ?? 'original_request',
        evidenceQuestionId: verification.sourceQuestionId,
        explanation:
          'Downgraded by Gate 2 (Source Quote Verification): the AI-cited quote could not be verified as an exact or normalized substring of the original request or submitted clarification answers.',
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
      !isFromClarification &&
      verification.startOffset !== null &&
      verification.endOffset !== null
        ? findEnclosingSentence(originalRequest, verification.startOffset, verification.endOffset)
        : { text: quoteToInspect, startOffset: 0, endOffset: quoteToInspect.length };

    const prefixBeforeQuote =
      !isFromClarification &&
      verification.startOffset !== null &&
      verification.startOffset >= enclosing.startOffset
        ? enclosing.text.slice(0, verification.startOffset - enclosing.startOffset)
        : '';

    const enclosingHasNegation = !isFromClarification && detectNegationCue(enclosing.text);
    const quoteHasNegation = detectNegationCue(quoteToInspect);
    const currentClausePrefix = prefixBeforeQuote.split(/[,;.\u2014]/).pop() ?? prefixBeforeQuote;
    const governedByEarlierNegation =
      enclosingHasNegation &&
      !quoteHasNegation &&
      !hasContrastivePivotBetween(prefixBeforeQuote, quoteToInspect) &&
      detectNegationCue(currentClausePrefix);

    // Normalize plainly worded positive connector phrases like "with payment integration"
    // inside a clean, non-negated, non-optional sentence to the verified verbatim core phrase
    // ("payment integration") so valid positive features are never falsely downgraded as incomplete fragments.
    if (
      !isFromClarification &&
      !enclosingHasNegation &&
      detectOptionalOrConditionalCues(enclosing.text).length === 0 &&
      verification.startOffset !== null &&
      verification.endOffset !== null &&
      isDanglingFragment(quoteToInspect)
    ) {
      const posConnectorMatch = quoteToInspect.match(/^(?:with|for|and)\s+(.+)$/i);
      if (posConnectorMatch) {
        const remainder = posConnectorMatch[1].trim();
        if (
          remainder.length >= 4 &&
          !isDanglingFragment(remainder) &&
          extractMeaningfulTokens(remainder).length >= 1
        ) {
          const localIdx = quoteToInspect.indexOf(remainder);
          const shiftedStart = verification.startOffset + localIdx;
          const shiftedEnd = shiftedStart + remainder.length;
          if (localIdx >= 0 && originalRequest.slice(shiftedStart, shiftedEnd) === remainder) {
            verification = {
              ...verification,
              matchType: 'exact',
              matchedText: remainder,
              startOffset: shiftedStart,
              endOffset: shiftedEnd,
            };
            quoteToInspect = remainder;
          }
        }
      }
    }

    const fragmentQuote = !isFromClarification && isDanglingFragment(quoteToInspect);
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
          source: 'original_request',
          sourceId: 'original_request',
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
            source: 'original_request',
            sourceId: 'original_request',
          },
          evidenceSource: 'original_request',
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
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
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

    // Gate 3A: Optional or conditional wording (or vague clarification answers) can NEVER be Confirmed
    if (isFromClarification && isVagueOrUndecidedClarificationAnswer(quoteToInspect)) {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: verification.matchedText ?? item.supportingQuote,
        quoteVerification: verification,
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: verification.sourceQuestionId,
        explanation: `Downgraded by Gate 3 (Clarification Sufficiency Check): the clarification response ("${verification.matchedText ?? item.supportingQuote}") is tentative or undecided and cannot be treated as a confirmed commitment.`,
        suggestedQuestion: `Please provide a firm decision on whether "${item.title}" is included or excluded.`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Tentative or undecided clarification answer',
        cueTags: ['Pending decision'],
        needsHumanReview: true,
      });
      continue;
    }

    const optionalCues = detectOptionalOrConditionalCues(`${quoteToInspect} ${item.title}`);
    if (optionalCues.length > 0) {
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: item.title,
        supportingQuote: verification.matchedText ?? item.supportingQuote,
        quoteVerification: verification,
        evidenceSource: verification.source ?? 'original_request',
        evidenceQuestionId: verification.sourceQuestionId,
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

    // Gate 3D: Direct subject-aligned contradiction check (e.g. "The blog is mandatory, but we do not want a blog.")
    // Only flags requirements whose own semantic subject matches an actual contradiction pair —
    // never contaminates unrelated sibling features (e.g. Company Website, Product Catalogue, Contact Page).
    let resolvedHistoricalEvidence: RiskEvidenceItem[] | undefined;
    const matchedOrigContradiction = !isFromClarification
      ? findContradictionForRequirement(
          originalRequest,
          item.title,
          verification.matchedText ?? item.supportingQuote
        )
      : null;

    if (isFromClarification) {
      const clarTopics = extractContradictionSubjectTokens(
        `${item.title} ${item.supportingQuote} ${item.description}`
      );
      const pairSpans = findContradictionSpansForTopic(originalRequest, clarTopics);
      if (pairSpans) {
        resolvedHistoricalEvidence = [
          {
            quote: pairSpans.positiveSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: pairSpans.positiveSpan.startOffset,
            endOffset: pairSpans.positiveSpan.endOffset,
          },
          {
            quote: pairSpans.negativeSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: pairSpans.negativeSpan.startOffset,
            endOffset: pairSpans.negativeSpan.endOffset,
          },
        ];
      }
    } else if (matchedOrigContradiction) {
      const conflictTopics = matchedOrigContradiction.topicTokens;
      const topicDisplay =
        matchedOrigContradiction.topicLabel.charAt(0).toUpperCase() +
        matchedOrigContradiction.topicLabel.slice(1);
      const resolvingAns = findResolvingClarificationAnswer(conflictTopics, submittedAnswers);

      if (resolvingAns) {
        const effectiveStance =
          resolveContradictionStanceForAnswer(conflictTopics, resolvingAns.answerText) ??
          classifyClarificationDecisionStance(resolvingAns.answerText);
        const isResolvedExclusion = effectiveStance === 'exclude' || effectiveStance === 'defer_phase2';
        const historicalEvidence: RiskEvidenceItem[] = [
          {
            quote: matchedOrigContradiction.positiveSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: matchedOrigContradiction.positiveSpan.startOffset,
            endOffset: matchedOrigContradiction.positiveSpan.endOffset,
          },
          {
            quote: matchedOrigContradiction.negativeSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: matchedOrigContradiction.negativeSpan.startOffset,
            endOffset: matchedOrigContradiction.negativeSpan.endOffset,
          },
        ];

        const alreadyAddedForAns = provisionalConfirmed.some(
          (c) =>
            c.evidenceSource === 'clarification_answer' &&
            ((resolvingAns.answerId && c.evidenceAnswerId === resolvingAns.answerId) ||
              c.evidenceQuestionId === resolvingAns.questionId)
        );
        if (!alreadyAddedForAns) {
          provisionalConfirmed.push({
            id: `C${confirmedSeq++}`,
            title: isResolvedExclusion ? `Excluded: ${topicDisplay}` : topicDisplay,
            description: isResolvedExclusion
              ? `Resolved prior contradiction via client clarification (${resolvingAns.questionId}): excluded or deferred from Version 1 ("${resolvingAns.answerText}").`
              : `Resolved prior contradiction via client clarification (${resolvingAns.questionId}): confirmed for inclusion ("${resolvingAns.answerText}").`,
            category: item.category || 'Features & Functionality',
            supportingQuote: resolvingAns.answerText,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: resolvingAns.answerText,
              matchedText: resolvingAns.answerText,
              startOffset: null,
              endOffset: null,
              source: 'clarification_answer',
              sourceId: resolvingAns.answerId ?? resolvingAns.questionId,
              sourceQuestionId: resolvingAns.questionId,
            },
            evidenceSource: 'clarification_answer',
            evidenceQuestionId: resolvingAns.questionId,
            evidenceAnswerId: resolvingAns.answerId,
            historicalEvidence,
            isExclusion: isResolvedExclusion,
            constraintKind: isResolvedExclusion ? 'exclusion' : undefined,
            semanticCheck: {
              verdict: 'skipped',
              reason: 'Pending Gate 4 semantic consistency review.',
            },
            needsHumanReview: false,
          });
          if (isResolvedExclusion) {
            gate3ExclusionsDetected++;
          }
        }
        continue;
      }

      gate3DowngradedCount++;
      const focusedQuote = matchedOrigContradiction.positiveSpan.text;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: `Conflicting requirement: ${topicDisplay}`,
        supportingQuote: focusedQuote,
        quoteVerification: {
          matchType: 'exact',
          originalQuote: item.supportingQuote,
          matchedText: focusedQuote,
          startOffset: matchedOrigContradiction.positiveSpan.startOffset,
          endOffset: matchedOrigContradiction.positiveSpan.endOffset,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        historicalEvidence: [
          {
            quote: matchedOrigContradiction.positiveSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: matchedOrigContradiction.positiveSpan.startOffset,
            endOffset: matchedOrigContradiction.positiveSpan.endOffset,
          },
          {
            quote: matchedOrigContradiction.negativeSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: matchedOrigContradiction.negativeSpan.startOffset,
            endOffset: matchedOrigContradiction.negativeSpan.endOffset,
          },
        ],
        explanation:
          `Downgraded by Gate 3 (Ambiguity & Conflict Check): conflicting instructions appear in the client request for "${matchedOrigContradiction.topicLabel}", so it cannot be treated as confirmed until clarified.`,
        suggestedQuestion: `Your request contains conflicting instructions regarding "${matchedOrigContradiction.topicLabel}". Should "${matchedOrigContradiction.topicLabel}" be included in Version 1 or excluded from scope?`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Conflicting instructions in client request — needs clarification',
        cueTags: ['Conflicting instructions'],
        needsHumanReview: true,
      });
      continue;
    }

    // Gate 3B: Clause-aware negation fidelity & missing-reference-material separation
    const quoteClauseAnalysis = analyzeMixedStatementClauses(quoteToInspect);
    const clarificationStance = isFromClarification
      ? classifyClarificationDecisionStance(quoteToInspect)
      : null;

    let itemTitle = item.title;
    let itemDescription = item.description;
    let isExclusion = Boolean(item.isExclusion);

    // Pure missing-reference-material note (e.g. "we do not have example websites") is NOT a feature exclusion.
    // Record it under Constraints as a reference note rather than excluding a requirement or design area.
    if (
      quoteClauseAnalysis.missingReferenceClauses.length > 0 &&
      quoteClauseAnalysis.negativeExclusionClauses.length === 0
    ) {
      if (quoteClauseAnalysis.positiveClauses.length === 0) {
        continue;
      }
      // Positive preference paired with missing reference material (e.g. "Premium minimalist style with warm neutral colours; we do not have example websites.")
      // Narrow evidence to the positive clause and ensure it is NEVER marked as Excluded.
      const primaryPos = quoteClauseAnalysis.positiveClauses[0];
      const baseStart = !isFromClarification && verification.startOffset !== null ? verification.startOffset : null;
      verification = {
        ...verification,
        matchType: 'exact',
        matchedText: primaryPos.text,
        startOffset: baseStart !== null ? baseStart + primaryPos.startOffset : null,
        endOffset: baseStart !== null ? baseStart + primaryPos.endOffset : null,
      };
      quoteToInspect = primaryPos.text;
      isExclusion = false;
      itemTitle = itemTitle.replace(/^(?:excluded|exclusion|not\s+required):\s*/i, '').trim() || itemTitle;
    }

    // Mixed positive + negative quote (e.g. "Include UPI payments, but do not store card details.")
    // Resolve clause-level scope so positive requirements cite the positive clause and exclusions cite the negative clause.
    const statementRespectsNegation =
      isExclusion || EXCLUSION_WORDING_REGEX.test(`${itemTitle} ${itemDescription}`);

    if (quoteClauseAnalysis.isMixed) {
      const itemTokens = extractTopicTokens(`${itemTitle} ${itemDescription}`);
      if (!statementRespectsNegation) {
        const matchingPos = quoteClauseAnalysis.positiveClauses.find((pc) =>
          tokensOverlapStrong(extractTopicTokens(pc.text), itemTokens)
        );
        const overlapsNegatedTopic = quoteClauseAnalysis.negativeExclusionClauses.some((nc) =>
          tokensOverlapStrong(extractNegatedTopicTokens(nc.text), itemTokens)
        );
        if (matchingPos && !overlapsNegatedTopic) {
          const baseStart =
            !isFromClarification && verification.startOffset !== null
              ? verification.startOffset
              : null;
          verification = {
            ...verification,
            matchType: 'exact',
            matchedText: matchingPos.text,
            startOffset: baseStart !== null ? baseStart + matchingPos.startOffset : null,
            endOffset: baseStart !== null ? baseStart + matchingPos.endOffset : null,
          };
          quoteToInspect = matchingPos.text;
        }
      } else {
        const matchingNeg =
          quoteClauseAnalysis.negativeExclusionClauses.find((nc) =>
            tokensOverlapStrong(extractNegatedTopicTokens(nc.text), itemTokens)
          ) ?? quoteClauseAnalysis.negativeExclusionClauses[0];
        if (matchingNeg) {
          const baseStart =
            !isFromClarification && verification.startOffset !== null
              ? verification.startOffset
              : null;
          verification = {
            ...verification,
            matchType: 'exact',
            matchedText: matchingNeg.text,
            startOffset: baseStart !== null ? baseStart + matchingNeg.startOffset : null,
            endOffset: baseStart !== null ? baseStart + matchingNeg.endOffset : null,
          };
          quoteToInspect = matchingNeg.text;
        }
      }
    }

    const updatedClauseAnalysis = analyzeMixedStatementClauses(quoteToInspect);
    const hasNegation =
      updatedClauseAnalysis.negativeExclusionClauses.length > 0 ||
      clarificationStance === 'exclude' ||
      clarificationStance === 'defer_phase2';

    if (hasNegation) {
      const respectsNeg =
        isExclusion || EXCLUSION_WORDING_REGEX.test(`${itemTitle} ${itemDescription}`);

      if (!respectsNeg) {
        gate3DowngradedCount++;
        unclearRequirements.push({
          id: `U${unclearSeq++}`,
          title: itemTitle,
          supportingQuote: verification.matchedText ?? item.supportingQuote,
          quoteVerification: verification,
          evidenceSource: verification.source ?? 'original_request',
          evidenceQuestionId: verification.sourceQuestionId,
          explanation: `Downgraded by Gate 3 (Negation Check): the source quote contains negative phrasing ("${verification.matchedText}"), which may contradict treating this as a positive requirement.`,
          suggestedQuestion: `Please confirm whether "${itemTitle}" is intentionally excluded or required.`,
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
      // Ensure full negative clause is preserved if the quote clipped a prefix
      if (!isFromClarification && !detectNegationCue(quoteToInspect) && enclosingHasNegation) {
        const enclosingAnalysis = analyzeMixedStatementClauses(enclosing.text);
        const targetNegClause = enclosingAnalysis.negativeExclusionClauses[0];
        if (targetNegClause) {
          verification = {
            matchType: 'exact',
            originalQuote: item.supportingQuote,
            matchedText: targetNegClause.text,
            startOffset: enclosing.startOffset + targetNegClause.startOffset,
            endOffset: enclosing.startOffset + targetNegClause.endOffset,
            source: 'original_request',
            sourceId: 'original_request',
          };
          quoteToInspect = targetNegClause.text;
        } else {
          verification = {
            matchType: 'exact',
            originalQuote: item.supportingQuote,
            matchedText: enclosing.text,
            startOffset: enclosing.startOffset,
            endOffset: enclosing.endOffset,
            source: 'original_request',
            sourceId: 'original_request',
          };
          quoteToInspect = enclosing.text;
        }
      }
      constraintKind = getConstraintKind(`${quoteToInspect} ${itemTitle} ${itemDescription}`);
      gate3ExclusionsDetected++;
      if (!isFromClarification) {
        seenExclusionSentenceKeys.add(quoteToInspect.trim().toLowerCase());
      }
    }

    // Gate 3C: Ambiguity cue check — prevent purely vague/subjective wording from standing as Confirmed
    if (!isExclusion && isPurelySubjectiveRequirement(itemTitle, itemDescription, quoteToInspect)) {
      const cues = detectAmbiguityCues(`${itemTitle} ${quoteToInspect}`);
      gate3DowngradedCount++;
      unclearRequirements.push({
        id: `U${unclearSeq++}`,
        title: itemTitle,
        supportingQuote: verification.matchedText ?? item.supportingQuote,
        quoteVerification: verification,
        evidenceSource: verification.source ?? 'original_request',
        evidenceQuestionId: verification.sourceQuestionId,
        explanation: `Downgraded by Gate 3 (Ambiguity Detection): contains subjective wording (${cues.join(', ')}) without measurable criteria.`,
        suggestedQuestion: `What specific, measurable criteria define "${itemTitle}" for your project?`,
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
      title: itemTitle,
      description: itemDescription,
      category: item.category,
      supportingQuote: verification.matchedText ?? item.supportingQuote,
      quoteVerification: verification,
      evidenceSource: verification.source ?? 'original_request',
      evidenceQuestionId: verification.sourceQuestionId,
      historicalEvidence: resolvedHistoricalEvidence,
      isExclusion,
      constraintKind,
      semanticCheck: {
        verdict: 'skipped',
        reason: 'Pending Gate 4 semantic consistency review.',
      },
      needsHumanReview: false,
    });
  }

  // Evaluate raw unclear requirements through Gate 2 quote check & check for misplaced unambiguous exclusions or resolved contradictions
  for (const item of raw.unclearRequirements) {
    let verification = verifyEvidenceAcrossSources(
      originalRequest,
      item.supportingQuote,
      submittedAnswers
    );
    if (verification.matchType === 'exact') gate2ExactMatches++;
    else if (verification.matchType === 'normalized') gate2NormalizedMatches++;
    else gate2UnverifiedCount++;

    let quoteText = verification.matchedText ?? item.supportingQuote;
    const isFromClarification = verification.source === 'clarification_answer';
    let enclosing: SentenceSpan | null = null;

    if (
      !isFromClarification &&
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
            source: 'original_request',
            sourceId: 'original_request',
          };
          quoteText = enclosing.text;
        }
      }

      // If this unclear item refers to an original-request contradiction that HAS been decisively resolved by a clarification answer,
      // promote it cleanly instead of leaving a stale Unclear contradiction!
      const matchedUnclearContradiction = findContradictionForRequirement(
        originalRequest,
        item.title,
        quoteText
      );
      if (matchedUnclearContradiction) {
        const conflictTopics = matchedUnclearContradiction.topicTokens;
        const topicDisplay =
          matchedUnclearContradiction.topicLabel.charAt(0).toUpperCase() +
          matchedUnclearContradiction.topicLabel.slice(1);
        const resolvingAns = findResolvingClarificationAnswer(conflictTopics, submittedAnswers);
        if (resolvingAns) {
          const alreadyResolved = provisionalConfirmed.some(
            (c) =>
              c.evidenceSource === 'clarification_answer' &&
              ((resolvingAns.answerId && c.evidenceAnswerId === resolvingAns.answerId) ||
                c.evidenceQuestionId === resolvingAns.questionId)
          );
          if (!alreadyResolved) {
            const effectiveStance =
              resolveContradictionStanceForAnswer(conflictTopics, resolvingAns.answerText) ??
              classifyClarificationDecisionStance(resolvingAns.answerText);
            const isResolvedExclusion = effectiveStance === 'exclude' || effectiveStance === 'defer_phase2';
            const historicalEvidence: RiskEvidenceItem[] = [
              {
                quote: matchedUnclearContradiction.positiveSpan.text,
                source: 'original_request',
                sourceId: 'original_request',
                matchType: 'exact',
                startOffset: matchedUnclearContradiction.positiveSpan.startOffset,
                endOffset: matchedUnclearContradiction.positiveSpan.endOffset,
              },
              {
                quote: matchedUnclearContradiction.negativeSpan.text,
                source: 'original_request',
                sourceId: 'original_request',
                matchType: 'exact',
                startOffset: matchedUnclearContradiction.negativeSpan.startOffset,
                endOffset: matchedUnclearContradiction.negativeSpan.endOffset,
              },
            ];

            provisionalConfirmed.push({
              id: `C${confirmedSeq++}`,
              title: isResolvedExclusion ? `Excluded: ${topicDisplay}` : topicDisplay,
              description: isResolvedExclusion
                ? `Resolved prior contradiction via client clarification (${resolvingAns.questionId}): excluded or deferred from Version 1 ("${resolvingAns.answerText}").`
                : `Resolved prior contradiction via client clarification (${resolvingAns.questionId}): confirmed for inclusion ("${resolvingAns.answerText}").`,
              category: item.category || 'Features & Functionality',
              supportingQuote: resolvingAns.answerText,
              quoteVerification: {
                matchType: 'exact',
                originalQuote: resolvingAns.answerText,
                matchedText: resolvingAns.answerText,
                startOffset: null,
                endOffset: null,
                source: 'clarification_answer',
                sourceId: resolvingAns.answerId ?? resolvingAns.questionId,
                sourceQuestionId: resolvingAns.questionId,
              },
              evidenceSource: 'clarification_answer',
              evidenceQuestionId: resolvingAns.questionId,
              evidenceAnswerId: resolvingAns.answerId,
              historicalEvidence,
              isExclusion: isResolvedExclusion,
              constraintKind: isResolvedExclusion ? 'exclusion' : undefined,
              semanticCheck: {
                verdict: 'skipped',
                reason: 'Pending Gate 4 semantic consistency review.',
              },
              needsHumanReview: false,
            });
            if (isResolvedExclusion) gate3ExclusionsDetected++;
          }
          continue;
        }
      }

      // Auto-promote unambiguous, non-conflicting negative requirements misplaced in Unclear
      const enclosingKey = enclosing.text.trim().toLowerCase();
      const isClearUnambiguousExclusion =
        detectNegationCue(enclosing.text) &&
        detectOptionalOrConditionalCues(enclosing.text).length === 0 &&
        detectAmbiguityCues(enclosing.text).length === 0 &&
        detectPromptInjection(enclosing.text).length === 0 &&
        !matchedUnclearContradiction;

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
              source: 'original_request',
              sourceId: 'original_request',
            },
            evidenceSource: 'original_request',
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
      evidenceSource: verification.source ?? 'original_request',
      evidenceQuestionId: verification.sourceQuestionId,
      explanation:
        verification.matchType === 'unverified'
          ? `${item.explanation} (Note: cited quote could not be verified verbatim in the original text or clarification answers.)`
          : item.explanation,
      suggestedQuestion: item.suggestedQuestion,
      category: item.category,
      cueTags: Array.from(new Set(cues)).slice(0, 4),
      needsHumanReview: verification.matchType === 'unverified',
    });
  }

  // Sweep original request semantic clauses for any explicit, unambiguous negative exclusion/constraint missed by extraction
  for (const span of splitIntoSentenceSpans(originalRequest)) {
    if (detectPromptInjection(span.text).length > 0) continue;
    const spanAnalysis = analyzeMixedStatementClauses(span.text);
    for (const negClause of spanAnalysis.negativeExclusionClauses) {
      const absStart = span.startOffset + negClause.startOffset;
      const absEnd = span.startOffset + negClause.endOffset;
      const clauseKey = negClause.text.trim().toLowerCase();
      if (seenExclusionSentenceKeys.has(clauseKey)) continue;
      if (detectOptionalOrConditionalCues(negClause.text).length > 0) continue;
      if (detectAmbiguityCues(negClause.text).length > 0) continue;
      if (detectSentenceLevelContradiction(originalRequest, negClause.text)) continue;

      // Skip if an existing confirmed exclusion already quotes inside this exact negative clause
      const alreadyCovered = provisionalConfirmed.some(
        (c) =>
          c.isExclusion &&
          c.quoteVerification.startOffset !== null &&
          c.quoteVerification.startOffset >= absStart &&
          c.quoteVerification.startOffset <= absEnd
      );
      if (alreadyCovered) continue;

      seenExclusionSentenceKeys.add(clauseKey);
      const kind = getConstraintKind(negClause.text);
      gate2ExactMatches++;
      gate3ExclusionsDetected++;
      provisionalConfirmed.push({
        id: `C${confirmedSeq++}`,
        title: buildCleanExclusionTitle(negClause.text, kind),
        description:
          kind === 'constraint'
            ? 'Explicitly stated privacy or operational constraint in the client request.'
            : 'Explicitly excluded from project scope by the client request; do not add as an implementation deliverable.',
        category: kind === 'constraint' ? 'Tech & Hosting' : 'Features & Functionality',
        supportingQuote: negClause.text,
        quoteVerification: {
          matchType: 'exact',
          originalQuote: negClause.text,
          matchedText: negClause.text,
          startOffset: absStart,
          endOffset: absEnd,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: true,
        constraintKind: kind,
        semanticCheck: {
          verdict: 'skipped',
          reason: 'Pending Gate 4 semantic consistency review.',
        },
        needsHumanReview: false,
      });
    }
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
        source: 'original_request',
        sourceId: 'original_request',
      },
      evidenceSource: 'original_request',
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
      const check = verifyEvidenceAcrossSources(originalRequest, evidenceText, submittedAnswers);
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
        evidenceSource: item.evidenceSource ?? item.quoteVerification.source ?? 'original_request',
        evidenceQuestionId: item.evidenceQuestionId ?? item.quoteVerification.sourceQuestionId,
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
 * For clarification_answer items, evaluates alignment against BOTH the answer quote and its
 * linked clarification question/topic so concise decisive replies ("Include in Version 1.", "Yes",
 * "Exclude from scope", "Razorpay") pass cleanly while vague/undecided replies stay Unclear.
 */
export function runDeterministicSemanticGate(
  gateOutput: Gate2And3Output,
  clarificationAnswers: ClarificationAnswer[] = []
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
    const resolvedSource: EvidenceSource =
      item.evidenceSource ?? item.quoteVerification.source ?? 'original_request';
    const resolvedQuestionId =
      item.evidenceQuestionId ?? item.quoteVerification.sourceQuestionId;
    const isFromClarification = resolvedSource === 'clarification_answer';

    if (!isFromClarification && isDanglingFragment(item.supportingQuote)) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        evidenceSource: resolvedSource,
        evidenceQuestionId: resolvedQuestionId,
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

    // For clarification-answer evidence, reject vague/undecided replies but allow concise decisive answers
    // to align via their linked clarification question + relatedTopic.
    // Match by answerId or verbatim quote BEFORE falling back to display questionId so cross-cycle IDs never collide.
    const linkedAnswer = isFromClarification
      ? (item.evidenceAnswerId
          ? clarificationAnswers.find((a) => a.answerId === item.evidenceAnswerId)
          : undefined) ??
        clarificationAnswers.find(
          (a) =>
            a.status === 'answered' &&
            (a.answerText.trim().toLowerCase() === item.supportingQuote.trim().toLowerCase() ||
              a.answerText.trim().toLowerCase().includes(item.supportingQuote.trim().toLowerCase()))
        ) ??
        clarificationAnswers.find((a) => Boolean(resolvedQuestionId) && a.questionId === resolvedQuestionId)
      : undefined;

    if (isFromClarification && isVagueOrUndecidedClarificationAnswer(item.supportingQuote)) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: resolvedQuestionId,
        explanation:
          'Downgraded by Gate 4 (Deterministic Semantic Check): the clarification answer is vague or undecided and cannot confirm a firm requirement.',
        suggestedQuestion:
          linkedAnswer?.questionText ??
          `Please confirm a firm decision for "${item.title}".`,
        category: item.category,
        downgradedFromConfirmed: true,
        downgradeReason: 'Clarification answer is undecided or insufficient',
        cueTags: ['Pending decision'],
        needsHumanReview: true,
      });
      continue;
    }

    const effectiveQuoteForTokens =
      isFromClarification && linkedAnswer
        ? `${item.supportingQuote} ${linkedAnswer.questionText} ${linkedAnswer.relatedTopic}`
        : item.supportingQuote;

    const quoteTokens = extractMeaningfulTokens(effectiveQuoteForTokens);
    const claimTokens = extractMeaningfulTokens(`${item.title} ${item.description}`);
    const overlapCount = tokenSetsOverlap(claimTokens, quoteTokens);

    const clarStance = isFromClarification
      ? classifyClarificationDecisionStance(item.supportingQuote)
      : null;
    const quoteClauses = analyzeMixedStatementClauses(item.supportingQuote);
    const quoteHasNegation = isFromClarification
      ? quoteClauses.negativeExclusionClauses.length > 0 ||
        clarStance === 'exclude' ||
        clarStance === 'defer_phase2'
      : quoteClauses.negativeExclusionClauses.length > 0;
    const itemTokensForClause = extractTopicTokens(`${item.title} ${item.description}`);
    const positiveAlignsMixedClause =
      !item.isExclusion &&
      quoteClauses.isMixed &&
      quoteClauses.positiveClauses.some((pc) =>
        tokensOverlapStrong(extractTopicTokens(pc.text), itemTokensForClause)
      ) &&
      !quoteClauses.negativeExclusionClauses.some((nc) =>
        tokensOverlapStrong(extractNegatedTopicTokens(nc.text), itemTokensForClause)
      );
    const exclusionMismatch = item.isExclusion && !quoteHasNegation;
    const positiveNegationInversion =
      !item.isExclusion && quoteHasNegation && !positiveAlignsMixedClause;

    if (exclusionMismatch || positiveNegationInversion) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        evidenceSource: resolvedSource,
        evidenceQuestionId: resolvedQuestionId,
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

    // For original-request quotes, require term grounding.
    // For clarification_answer quotes, require alignment against answer + question/topic (or short decisive stance).
    const skipStrictOverlap =
      isFromClarification &&
      (!linkedAnswer && (clarStance === 'include' || clarStance === 'exclude' || clarStance === 'defer_phase2'));

    if (!skipStrictOverlap && quoteTokens.length >= 2 && overlapCount === 0) {
      gate4DowngradedCount++;
      unclearRequirements.push({
        id: `U${nextUnclearNum++}`,
        title: item.title,
        supportingQuote: item.supportingQuote,
        quoteVerification: item.quoteVerification,
        evidenceSource: resolvedSource,
        evidenceQuestionId: resolvedQuestionId,
        explanation:
          'Downgraded by Gate 4 (Deterministic Semantic Check): the stated requirement lacks direct term alignment with the cited source quote and may overstate what the client wrote.',
        suggestedQuestion:
          linkedAnswer?.questionText ??
          `Can you confirm the exact expectations for "${item.title}"?`,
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
      evidenceSource: resolvedSource,
      evidenceQuestionId: resolvedQuestionId,
      semanticCheck: {
        verdict: 'supports',
        reason: isFromClarification
          ? `Verified deterministically against submitted clarification answer${resolvedQuestionId ? ` (${resolvedQuestionId})` : ''} and its linked question context.`
          : 'Verified deterministically: complete source quote preserves negation and aligns with requirement terms (0 extra AI calls).',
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

function inferCategoryForClarification(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(budget|cost|inr|usd|₹|\$|rs\.?|price|sign[- ]?off|approv|acceptance)\b/.test(lower)) {
    return 'Budget & Acceptance';
  }
  if (/\b(deadline|timeline|launch|date|days?|weeks?|months?|schedule)\b/.test(lower)) {
    return 'Timeline & Deadlines';
  }
  if (/\b(host|domain|deploy|server|ssl|cloud|security|privacy|auth|login)\b/.test(lower)) {
    return 'Tech & Hosting';
  }
  if (/\b(photo|image|logo|copy|text|content|catalog|catalogue|product\s+count|items?|categories|assets?)\b/.test(lower)) {
    return 'Content & Assets';
  }
  if (/\b(design|color|colour|theme|style|modern|brand|font|layout|ui|ux)\b/.test(lower)) {
    return 'Visual Design';
  }
  if (/\b(page|pages|screen|screens|section|navigation)\b/.test(lower)) {
    return 'Pages & Screens';
  }
  if (/\b(audience|customer|target|location|region|language)\b/.test(lower)) {
    return 'Goal & Audience';
  }
  return 'Features & Functionality';
}

const PROBLEM_FRAMED_TITLE_PREFIX_RE =
  /^(?:undefined|unspecified|unselected|missing|pending|unclear|unconfirmed|unknown|ambiguous|unresolved|undecided|lack\s+of|absence\s+of|no\s+(?:defined|specified|confirmed|selected))\s+/i;

const CANONICAL_CONFIRMED_DOMAIN_TITLES: Record<string, string> = {
  budget: 'Project Budget',
  timeline: 'Project Timeline',
  payment_methods: 'Accepted Payment Methods',
  payment_provider: 'Payment Gateway Selection',
  ecommerce_platform: 'E-Commerce Platform Selection',
  email_provider: 'Email Service Provider',
  content_delivery: 'Client Content / Event Details Delivery Schedule',
  target_audience: 'Target Audience',
  hosting_platform: 'Hosting & Platform',
  visual_design: 'Visual Design Direction',
  identity_provider: 'Authentication & Identity Provider',
  approval: 'Acceptance Criteria & Approval',
  revisions: 'Revision Rounds & Change Control',
};

const SINGLE_VALUE_CONFIRMED_DOMAINS = new Set<string>([
  'budget',
  'timeline',
  'target_audience',
  'visual_design',
  'payment_methods',
  'payment_provider',
  'ecommerce_platform',
  'email_provider',
  'approval',
  'revisions',
]);

/**
 * Ensures confirmed requirement titles never preserve stale problem/gap phrasing such as
 * "Undefined Budget and Timeline", "Missing Budget", or "Unspecified Launch Date".
 */
export function sanitizeConfirmedRequirementTitle(
  title: string,
  supportingQuote: string,
  isExclusion: boolean
): string {
  if (isExclusion) return title.trim();

  const strippedCategory = title
    .replace(/^(?:contradictory\s+requirements|scope\s+creep\s+risks|budget\s*&\s*scope\s+risks|timeline\s*&\s*scope\s+risks|dependency\s+risks|privacy\s*&\s*security\s+risks):\s*/i, '')
    .replace(/^conflicting\s+requirement:\s*/i, '')
    .replace(/^clarified(?:\s+exclusion)?:\s*/i, '')
    .trim();

  if (!PROBLEM_FRAMED_TITLE_PREFIX_RE.test(strippedCategory)) {
    return strippedCategory || title.trim();
  }

  const strippedProblem = strippedCategory.replace(PROBLEM_FRAMED_TITLE_PREFIX_RE, '').trim();
  const quoteDomains = classifyCanonicalRequirementDomains(supportingQuote);
  if (quoteDomains.length === 1 && CANONICAL_CONFIRMED_DOMAIN_TITLES[quoteDomains[0]]) {
    return CANONICAL_CONFIRMED_DOMAIN_TITLES[quoteDomains[0]];
  }
  const titleDomains = classifyCanonicalRequirementDomains(strippedProblem);
  if (titleDomains.length === 1 && CANONICAL_CONFIRMED_DOMAIN_TITLES[titleDomains[0]]) {
    return CANONICAL_CONFIRMED_DOMAIN_TITLES[titleDomains[0]];
  }
  if (strippedProblem.length > 0) {
    return strippedProblem.charAt(0).toUpperCase() + strippedProblem.slice(1);
  }
  return 'Confirmed Requirement';
}

function cleanClarificationTitle(relatedTopic: string, isExclusion: boolean): string {
  const cleaned = relatedTopic
    .replace(/^(?:contradictory\s+requirements|scope\s+creep\s+risks|budget\s*&\s*scope\s+risks|timeline\s*&\s*scope\s+risks|dependency\s+risks|privacy\s*&\s*security\s+risks):\s*/i, '')
    .replace(/^conflicting\s+requirement:\s*/i, '')
    .replace(/^clarified(?:\s+exclusion)?:\s*/i, '')
    .replace(/^excluded:\s*/i, '')
    .replace(PROBLEM_FRAMED_TITLE_PREFIX_RE, '')
    .trim();
  const base = cleaned.length > 0 ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Clarified requirement';
  return isExclusion ? `Excluded: ${base}` : base;
}

/**
 * Returns ALL canonical planning/dependency domains present in a requirement, pending decision,
 * or answer text. Separating compound requirements (e.g., "Platform Selection and Payment Integration")
 * into constituent domains ensures a partial answer never silently deletes the unresolved half.
 */
export function classifyCanonicalRequirementDomains(text: string): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];

  const hasPaymentProvider =
    /\b(payment\s*(?:gateway|provider|processor|integration\s+strategy|integration|processing)|merchant\s+account|razorpay|stripe|paypal|payu|cashfree|phonepe\s+(?:pg|gateway|business)|paytm\s+(?:pg|gateway|business)|instamojo|braintree|square|adyen|billdesk|ccavenue|easebuzz)\b/.test(
      lower
    );
  const hasPaymentMethodsOnly =
    /\b(payment\s*methods?|upi|cash\s+on\s+delivery|credit\s+cards?|debit\s+cards?|\bcod\b)\b/.test(
      lower
    ) && !hasPaymentProvider;
  const hasExplicitHostingForPlatformGuard =
    /\b(hosting|deployment|cloud\s+provider|server\s+infrastructure)\b/.test(lower);
  const hasEcommercePlatform =
    /\b(e-?commerce\s+platforms?|storefront\s+platforms?|shopify|woocommerce|magento|bigcommerce|wix\s+stores?|squarespace|webflow\s+e-?commerce|medusa|saleor|cms\s+or\s+platform|tech(?:nology)?\s+stack)\b/.test(
      lower
    ) ||
    (/\bplatform\s+selection\b/.test(lower) && !hasExplicitHostingForPlatformGuard);
  const hasEmailProvider =
    /\b((?:email|mail|smtp|transactional\s+email)\s*(?:service|provider|gateway|confirmations?|notifications?|delivery|platform|account)|resend|sendgrid|postmark|mailgun|amazon\s+ses|aws\s+ses|mailchimp|brevo|sparkpost)\b/.test(
      lower
    );
  const hasContentDelivery =
    /\b(event\s+details?|client[- ]?provided\s+(?:content|assets?|details?)|content\s+(?:delivery|availability|schedule|readiness)|deliver\s+(?:all\s+)?event\s+details|provide\s+event\s+details|copy\s+and\s+photos|product\s+photos?)\b/.test(
      lower
    );
  const hasBudget =
    /\b(budget|cost\s+(?:cap|limit|range)|price\s+(?:cap|limit|range)|pricing\s+cap|spending\s+(?:cap|limit|range)|total\s+spend|inr\s*\d|usd\s*\d|₹\s*\d|\$\s*\d|rupees?)\b/.test(
      lower
    );
  const hasTimeline =
    /\b(timeline|deadline|launch\s+date|target\s+launch|target\s+date|delivery\s+timeline|go[- ]?live\s+date|timeframe)\b/.test(
      lower
    ) && !hasContentDelivery;
  const hasTargetAudience =
    /\b(target\s+audience|audience|end\s+users?|customer\s+persona|user\s+demographics?|who\s+(?:will\s+use|are\s+the\s+users?))\b/.test(
      lower
    );
  const hasHostingDomain =
    /\b(hosting|deployment|deploy|cloud\s+provider|server\s+infrastructure|domain\s+name|domain\s+ownership|dns|web\s+or\s+mobile|platforms?\s+supported|ios\s+and\s+android|maintenance\s+after\s+launch)\b/.test(
      lower
    ) && !hasEcommercePlatform;
  const hasVisualDesign =
    /\b(visual\s+design|design\s+(?:direction|style|aesthetic)|visual\s+style|brand(?:ing)?\s+guidelines?|colou?r\s+palette|typography|look\s+and\s+feel|(?:minimalist|modern|premium)\s+(?:style|design|aesthetic)|design\s+aesthetic)\b/.test(
      lower
    );
  const hasAuthentication =
    /\b(identity\s+provider|authentication\s+(?:provider|method)|sso|oauth|login\s+method|auth0|clerk|firebase\s+auth|cognito)\b/.test(
      lower
    );
  const hasApproval =
    /\b(acceptance\s+criteria|sign[- ]?off|final\s+approval|definition\s+of\s+done)\b/.test(lower);
  const hasRevisions = /\b(revision\s+rounds?|unlimited\s+revisions?|change[- ]?request)\b/.test(lower);

  if (hasPaymentProvider) matched.push('payment_provider');
  if (hasPaymentMethodsOnly) matched.push('payment_methods');
  if (hasEcommercePlatform) matched.push('ecommerce_platform');
  if (hasEmailProvider) matched.push('email_provider');
  if (hasContentDelivery) matched.push('content_delivery');
  if (hasBudget) matched.push('budget');
  if (hasTimeline) matched.push('timeline');
  if (hasTargetAudience) matched.push('target_audience');
  if (hasHostingDomain) matched.push('hosting_platform');
  if (hasVisualDesign) matched.push('visual_design');
  if (hasAuthentication) matched.push('identity_provider');
  if (hasApproval) matched.push('approval');
  if (hasRevisions) matched.push('revisions');

  return matched;
}

/**
 * Classifies requirement/answer text into a single unambiguous canonical planning/dependency domain
 * to prevent cross-domain contamination (e.g., attaching an email provider answer like Resend
 * to a Payment Integration requirement) and to preserve unanswered missing items accurately.
 */
export function classifyCanonicalRequirementDomain(text: string): string | null {
  const matched = classifyCanonicalRequirementDomains(text);
  return matched.length === 1 ? matched[0] : null;
}

/**
 * Extracts ONLY the canonical domains actually CONFIRMED (or explicitly excluded) by a
 * clarification answer, ignoring unresolved decision clauses ("We have not selected a
 * payment gateway or e-commerce platform yet") and avoiding false payment_provider matches
 * from bare payment methods ("UPI and Cash on Delivery only").
 */
export function extractConfirmedDomainsFromAnswer(ans: Pick<ClarificationAnswer, 'relatedTopic' | 'questionText' | 'answerText'>): string[] {
  const analysis = analyzeMixedStatementClauses(ans.answerText);
  const confirmedOrExcludedText = [
    ...analysis.positiveClauses.map((c) => c.text),
    ...analysis.negativeExclusionClauses.map((c) => c.text),
  ].join('. ');
  const unresolvedDomains = new Set(extractUnresolvedDecisionDomains(ans.answerText));
  const paySem = detectPaymentSemantics(ans.answerText);

  const ansOnlyDomains = classifyCanonicalRequirementDomains(confirmedOrExcludedText);
  const domains = new Set<string>(ansOnlyDomains);

  // If the answer itself didn't name a domain explicitly (e.g. short reply "INR 40,000" or "2 weeks"),
  // allow question/topic context ONLY for domains NOT explicitly marked unresolved and NOT payment_provider/ecommerce_platform
  // without concrete selection evidence!
  if (domains.size === 0 && confirmedOrExcludedText.trim().length > 0) {
    const qDomains = classifyCanonicalRequirementDomains(`${ans.relatedTopic} ${ans.questionText}`);
    for (const qd of qDomains) {
      if (unresolvedDomains.has(qd)) continue;
      if (qd === 'payment_provider' && !answerSpecifiesPaymentIntegrationStrategy(ans.answerText)) {
        continue;
      }
      if (qd === 'ecommerce_platform' && !paySem.hasPlatformSelected) {
        continue;
      }
      domains.add(qd);
    }
  }

  // Enforce strict payment/platform separation regardless of wording
  if (paySem.hasGatewayExplicitlyUnselected || (!answerSpecifiesPaymentIntegrationStrategy(ans.answerText) && domains.has('payment_provider'))) {
    domains.delete('payment_provider');
  }
  if (paySem.hasPaymentMethods && !paySem.hasGatewaySelected && !paySem.hasManualUpiQr && !paySem.hasGatewayExcluded) {
    domains.add('payment_methods');
    domains.delete('payment_provider');
  }
  if (paySem.hasPlatformExplicitlyUnselected || (!paySem.hasPlatformSelected && domains.has('ecommerce_platform'))) {
    domains.delete('ecommerce_platform');
  }
  if (paySem.hasPlatformSelected) {
    domains.add('ecommerce_platform');
  }
  if (answerSpecifiesPaymentIntegrationStrategy(ans.answerText)) {
    domains.add('payment_provider');
  }

  // Answering a hosting / low-cost hosting question (e.g. "Hostinger at INR 200/month")
  // must never resolve or erase the separate overall missing project budget.
  const isPureHostingAnswer =
    HOSTING_DEPLOYMENT_TOPIC_RE.test(`${ans.relatedTopic} ${ans.questionText}`) &&
    !isDirectBudgetAmountOrRangeQuestion({
      question: ans.questionText,
      relatedTopic: ans.relatedTopic,
    });
  if (
    isPureHostingAnswer &&
    !/\b(?:overall|total|project|development|approved)\s+(?:project\s+)?budget\b/i.test(
      confirmedOrExcludedText
    )
  ) {
    domains.delete('budget');
  }

  // Never allow an explicitly unresolved domain to appear as confirmed
  for (const ud of unresolvedDomains) {
    domains.delete(ud);
  }

  return Array.from(domains);
}

const UNRESOLVED_DOMAIN_METADATA: Record<
  string,
  { title: string; category: string; whyItMatters: string; suggestedQuestion: string; priority: PriorityLevel }
> = {
  payment_provider: {
    title: 'Payment Gateway Selection',
    category: 'Tech & Hosting',
    whyItMatters: 'Accepted payment methods alone do not specify the payment gateway or integration workflow required for checkout implementation.',
    suggestedQuestion: 'Which payment gateway or manual verification workflow will be used (e.g., Razorpay, Stripe, or manual UPI QR-code), and is the merchant account active?',
    priority: 'High',
  },
  ecommerce_platform: {
    title: 'E-Commerce Platform Selection',
    category: 'Tech & Hosting',
    whyItMatters: 'Selecting the storefront platform or custom stack (e.g., Shopify, WooCommerce, or custom build) determines architecture, cost, and delivery timeline.',
    suggestedQuestion: 'Which e-commerce platform or technology stack should be used (for example Shopify, WooCommerce, or a custom web application)?',
    priority: 'High',
  },
  merchant_account: {
    title: 'Merchant Account Approval & Onboarding',
    category: 'Tech & Hosting',
    whyItMatters: 'Even with a payment gateway selected, live checkout testing and launch depend on an approved, active merchant account.',
    suggestedQuestion: 'When is merchant account KYC/approval expected to complete, and are sandbox/test credentials available now?',
    priority: 'High',
  },
  hosting_provider: {
    title: 'Hosting Provider Selection',
    category: 'Tech & Hosting',
    whyItMatters: 'Deployment architecture, recurring hosting costs, and environment setup depend on choosing a hosting provider.',
    suggestedQuestion: 'Which hosting provider should be used, and who will own the hosting account?',
    priority: 'Medium',
  },
  domain_ownership: {
    title: 'Domain Ownership & Registration',
    category: 'Tech & Hosting',
    whyItMatters: 'Launching on a custom domain requires confirming domain purchase, DNS access, and SSL configuration.',
    suggestedQuestion: 'Has the domain name been purchased yet, and who controls DNS access for deployment?',
    priority: 'Medium',
  },
  email_provider: {
    title: 'Verified Email Service Account',
    category: 'Tech & Hosting',
    whyItMatters: 'Automated email delivery requires a verified sender domain and active transactional email account credentials.',
    suggestedQuestion: 'Which email service account will be used and when will sender domain verification be completed?',
    priority: 'Medium',
  },
  identity_provider: {
    title: 'Identity & Authentication Provider Selection',
    category: 'Tech & Hosting',
    whyItMatters: 'User login flows, session security, and account management depend on choosing an authentication/identity provider.',
    suggestedQuestion: 'Which authentication or identity provider should be used (e.g., email/password, Google OAuth, Auth0, Firebase Auth)?',
    priority: 'Medium',
  },
  final_technology: {
    title: 'Final Technology Stack Selection',
    category: 'Tech & Hosting',
    whyItMatters: 'Frontend/backend framework and database choices affect implementation effort, maintenance, and hosting.',
    suggestedQuestion: 'Which final technology stack or framework should the team build on?',
    priority: 'Medium',
  },
  budget: {
    title: 'Approved Project Budget',
    category: 'Budget & Acceptance',
    whyItMatters: 'An approved budget ceiling is needed to confirm final scope boundaries and avoid unexpected overruns.',
    suggestedQuestion: 'What is the approved budget or budget range for Version 1?',
    priority: 'High',
  },
  timeline: {
    title: 'Project Timeline & Target Launch Date',
    category: 'Timeline & Deadlines',
    whyItMatters: 'A clear target launch date or delivery timeline is required to plan milestones and confirm scope feasibility.',
    suggestedQuestion: 'What is the target launch date or expected delivery timeline for this project?',
    priority: 'High',
  },
};

function isDomainIncompatible(domainA: string | null, domainB: string | null): boolean {
  if (!domainA || !domainB) return false;
  if (domainA === domainB) return false;
  // Payment provider, payment methods, and e-commerce platform are distinct sub-domains; keep them isolated too
  return true;
}

/**
 * Identifies clarification answers that strictly specify a future delivery schedule for
 * client-provided content, event details, copy, or media assets (a dependency/constraint
 * commitment rather than a software feature requirement).
 */
export function isScheduledFutureContentDeliveryAnswer(
  ans: Pick<ClarificationAnswer, 'relatedTopic' | 'questionText' | 'answerText'>
): boolean {
  const lower = ans.answerText.trim().toLowerCase();
  if (!lower) return false;
  const combined = `${ans.relatedTopic} ${ans.questionText} ${ans.answerText}`.toLowerCase();
  const mentionsContentDomain =
    classifyCanonicalRequirementDomains(combined).includes('content_delivery') ||
    /\b(event\s+details?|client[- ]?provided\s+(?:content|assets?|details?)|content\s+(?:delivery|availability|schedule)|copy\s+and\s+(?:photos?|images?)|media\s+assets?|product\s+photos?)\b/.test(
      combined
    );
  if (!mentionsContentDomain) return false;

  const alreadyReadyNow =
    /\b(already\s+(?:ready|available|prepared|supplied|delivered|sent|provided|complete|finalized)|ready\s+now|attached|have\s+already\s+(?:sent|shared|provided))\b/.test(
      lower
    );
  if (alreadyReadyNow) return false;

  const hasFutureSchedule =
    /\b(will\s+(?:deliver|provide|send|share|supply|upload|hand\s*over)|scheduled\s+(?:for|on|delivery)|delivered\s+(?:on|by)|provided\s+(?:on|by)|expected\s+(?:on|by)|by\s+\d{1,2}\s+[a-z]+|\bon\s+\d{1,2}\s+[a-z]+|\bnext\s+(?:week|month))\b/.test(
      lower
    );
  return hasFutureSchedule;
}

function isQuoteOwnedByAnswer(quote: string, answerText: string): boolean {
  const normQuote = quote.trim().toLowerCase().replace(/\s+/g, ' ');
  const normAns = answerText.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normQuote || !normAns) return false;
  if (normQuote === normAns) return true;
  if (normQuote.length >= 6 && normAns.includes(normQuote)) return true;
  if (normAns.length >= 6 && normQuote.includes(normAns)) return true;
  return false;
}

function isRequirementSemanticallyCompatibleWithAnswer(
  req: { title: string; description?: string; supportingQuote: string; category?: string },
  ans: Pick<ClarificationAnswer, 'relatedTopic' | 'questionText' | 'answerText'>
): boolean {
  const reqText = `${req.title} ${req.description ?? ''}`;
  const reqDomains = classifyCanonicalRequirementDomains(reqText);
  const reqDomain = reqDomains.length === 1 ? reqDomains[0] : null;
  const ansConfirmedDomains = extractConfirmedDomainsFromAnswer(ans);
  const ansSingleDomain = ansConfirmedDomains.length === 1 ? ansConfirmedDomains[0] : null;

  if (isDomainIncompatible(reqDomain, ansSingleDomain)) {
    return false;
  }

  // A content-delivery / event-details answer MUST NEVER attach to an unrelated feature requirement
  // (such as QR-code tickets, ticket selection, or checkout UI) that is not about content delivery.
  const ansIsContentDelivery =
    ansSingleDomain === 'content_delivery' || isScheduledFutureContentDeliveryAnswer(ans);
  if (ansIsContentDelivery) {
    const reqMentionsContentDelivery =
      reqDomains.includes('content_delivery') ||
      /\b(event\s+details?|content\s+(?:delivery|assets?|schedule|readiness)|client[- ]?provided\s+(?:content|assets?|details?)|media\s+assets?|copy\s+and\s+photos?)\b/i.test(
        reqText
      );
    if (!reqMentionsContentDelivery) {
      return false;
    }
  }

  return true;
}

/**
 * Deterministic post-Gate-4 clarification incorporation and traceability pass.
 * Guarantees that every meaningful submitted answer (including resolved contradictions,
 * payment methods, budget, deadline, catalogue size, categories, client-provided assets,
 * delivery options, design preferences, and explicit exclusions) is reflected accurately
 * with strict `clarification_answer` provenance, while vague/skipped/not-decided answers
 * are NEVER confirmed and cross-domain / cross-cycle identifier collisions are prevented.
 */
export function incorporateClarificationAnswers(params: {
  originalRequest: string;
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  clarificationAnswers: ClarificationAnswer[];
}): {
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  clarificationTrace: ClarificationAnswerTrace[];
} {
  const { originalRequest, clarificationAnswers } = params;
  const confirmed = [...params.confirmedRequirements];
  let unclear = [...params.unclearRequirements];
  let missing = [...params.missingInformation];
  const trace: ClarificationAnswerTrace[] = [];

  if (clarificationAnswers.length === 0) {
    return {
      confirmedRequirements: confirmed,
      unclearRequirements: unclear,
      missingInformation: missing,
      clarificationTrace: trace,
    };
  }

  // Step 0: Deterministic anti-contamination check on AI-emitted clarification_answer requirements.
  // If Gemini attached a quote from an answer in Domain B (e.g., Resend / Email Provider) onto a
  // requirement in Domain A (e.g., Payment Integration), reject the wrong association before matching!
  const submittedAnsweredList = clarificationAnswers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length > 0
  );
  for (let i = confirmed.length - 1; i >= 0; i--) {
    const item = confirmed[i];
    if (item.evidenceSource !== 'clarification_answer') continue;

    // Never allow an unresolved-decision clause or vague statement (e.g. "We have not selected a
    // payment gateway yet", "budget not defined") to be confirmed as a resolved requirement!
    if (
      isUnresolvedDecisionClause(item.supportingQuote) ||
      isVagueOrUndecidedClarificationAnswer(item.supportingQuote)
    ) {
      confirmed.splice(i, 1);
      continue;
    }

    // Sanitize stale problem-framed titles (e.g. "Undefined Budget and Timeline")
    if (!item.isExclusion) {
      item.title = sanitizeConfirmedRequirementTitle(item.title, item.supportingQuote, false);
    }

    const normQuote = item.supportingQuote.trim().toLowerCase();
    const quoteOwner =
      (item.evidenceAnswerId
        ? submittedAnsweredList.find((a) => a.answerId === item.evidenceAnswerId)
        : undefined) ??
      submittedAnsweredList.find(
        (a) =>
          a.answerText.trim().toLowerCase() === normQuote ||
          (normQuote.length >= 6 && a.answerText.trim().toLowerCase().includes(normQuote))
      );

    if (quoteOwner) {
      const reqDomains = classifyCanonicalRequirementDomains(`${item.title} ${item.description}`);
      const reqDomain = reqDomains.length === 1 ? reqDomains[0] : null;
      const ansConfirmedDomains = extractConfirmedDomainsFromAnswer(quoteOwner);
      const ansUnresolvedDomains = extractUnresolvedDecisionDomains(quoteOwner.answerText);
      const ansDomain = ansConfirmedDomains.length === 1 ? ansConfirmedDomains[0] : null;

      // Reject if AI falsely confirmed a domain that the client explicitly marked unresolved
      // (e.g., confirming "Payment Gateway" or "Platform Selection" from an answer that says
      // "We have not selected a payment gateway or e-commerce platform yet")!
      if (
        reqDomains.length > 0 &&
        reqDomains.some((rd) => ansUnresolvedDomains.includes(rd)) &&
        !reqDomains.some((rd) => ansConfirmedDomains.includes(rd))
      ) {
        confirmed.splice(i, 1);
        continue;
      }

      if (
        isDomainIncompatible(reqDomain, ansDomain) ||
        !isRequirementSemanticallyCompatibleWithAnswer(item, quoteOwner)
      ) {
        // Cross-domain AI contamination detected — remove the corrupted requirement entry so
        // the original requirement is preserved cleanly and the answer binds to its true domain!
        confirmed.splice(i, 1);
        continue;
      }

      // If the quote came from a mixed positive + unresolved answer and copied the whole sentence
      // including the unresolved clause, trim the verified quote to the positive confirmed clause(s)!
      const ownerClauses = analyzeMixedStatementClauses(quoteOwner.answerText);
      if (
        ownerClauses.hasUnresolvedDecisions &&
        ownerClauses.positiveClauses.length > 0 &&
        ownerClauses.unresolvedDecisionClauses.some((uc) =>
          normQuote.includes(uc.text.trim().toLowerCase())
        )
      ) {
        const cleanPosQuote = ownerClauses.positiveClauses.map((c) => c.text.trim()).join('. ');
        item.supportingQuote = cleanPosQuote;
        item.quoteVerification = {
          ...item.quoteVerification,
          originalQuote: cleanPosQuote,
          matchedText: cleanPosQuote,
        };
      }

      // Bind exact authoritative answerId and questionId from the quote owner
      item.evidenceAnswerId = quoteOwner.answerId;
      item.evidenceQuestionId = quoteOwner.questionId;
      item.quoteVerification = {
        ...item.quoteVerification,
        source: 'clarification_answer',
        sourceId: quoteOwner.answerId ?? quoteOwner.questionId,
        sourceQuestionId: quoteOwner.questionId,
      };
    }
  }

  // Helper: check whether all domains of a missing/unclear item are resolved by this answer
  const doesAnswerResolveGapItem = (
    itemText: string,
    ans: ClarificationAnswer,
    ansConfirmedDomains: string[],
    ansUnresolvedDomains: string[],
    fallbackTopicTokens: string[],
    CLARIFICATION_META_TOKEN_RE: RegExp
  ): boolean => {
    const itemDomains = classifyCanonicalRequirementDomains(itemText);

    // If the item involves an explicitly unresolved domain from this answer, NEVER remove it!
    if (itemDomains.some((d) => ansUnresolvedDomains.includes(d))) {
      return false;
    }

    // Payment integration/processing/gateway requires an actual gateway, manual UPI QR, or explicit exclusion
    if (
      isPaymentIntegrationStrategyText(itemText) &&
      !answerSpecifiesPaymentIntegrationStrategy(ans.answerText)
    ) {
      return false;
    }

    // E-commerce platform selection requires an actual named platform/stack selection
    if (
      isEcommercePlatformSelectionText(itemText) &&
      !detectPaymentSemantics(ans.answerText).hasPlatformSelected
    ) {
      return false;
    }

    // Compound missing/unclear requirement (e.g., "Platform Selection and Payment Integration"):
    // only remove when ALL constituent domains are confirmed by this answer!
    if (itemDomains.length >= 2) {
      return itemDomains.every((d) => ansConfirmedDomains.includes(d));
    }

    const itemDomain = itemDomains.length === 1 ? itemDomains[0] : null;
    const ansSingleDomain = ansConfirmedDomains.length === 1 ? ansConfirmedDomains[0] : null;

    if (itemDomain && ansConfirmedDomains.includes(itemDomain)) {
      return true;
    }
    if (itemDomain && ansConfirmedDomains.length > 0 && !ansConfirmedDomains.includes(itemDomain)) {
      return false;
    }
    if (isDomainIncompatible(ansSingleDomain, itemDomain)) {
      return false;
    }

    // When the answer contains unresolved decisions, do NOT let loose question-topic tokens
    // delete an unrelated or broader missing requirement!
    if (ansUnresolvedDomains.length > 0) {
      return false;
    }

    const itemSpecTokens = extractSpecificDomainTokens(itemText).filter(
      (t) => !CLARIFICATION_META_TOKEN_RE.test(t)
    );
    const itemFallbackTokens =
      itemSpecTokens.length > 0
        ? itemSpecTokens
        : extractTopicTokens(itemText).filter((t) => !CLARIFICATION_META_TOKEN_RE.test(t));
    return fallbackTopicTokens.length > 0 && tokensOverlapStrong(fallbackTopicTokens, itemFallbackTokens);
  };

  // Helper: materialize missing items for explicitly unresolved decision domains (when not already tracked)
  const ensureUnresolvedDomainsTrackedInMissing = (
    unresolvedDomains: string[],
    ans: ClarificationAnswer
  ): void => {
    for (const uDomain of unresolvedDomains) {
      // Only materialize when no later/other decisive answer already resolved this domain
      const resolvedElsewhere = submittedAnsweredList.some((other) => {
        if (other === ans) return false;
        const otherConfirmed = extractConfirmedDomainsFromAnswer(other);
        return otherConfirmed.includes(uDomain);
      });
      if (resolvedElsewhere) continue;

      const meta = UNRESOLVED_DOMAIN_METADATA[uDomain];
      if (!meta) continue;

      const alreadyInMissing = missing.some((m) => {
        const mDomains = classifyCanonicalRequirementDomains(`${m.title} ${m.suggestedQuestion}`);
        return mDomains.includes(uDomain);
      });
      const alreadyInUnclear = unclear.some((u) => {
        const uDomains = classifyCanonicalRequirementDomains(`${u.title} ${u.supportingQuote} ${u.explanation}`);
        return uDomains.includes(uDomain);
      });

      if (!alreadyInMissing && !alreadyInUnclear) {
        missing.push({
          id: `M${missing.length + 1}`,
          title: meta.title,
          category: meta.category,
          whyItMatters: meta.whyItMatters,
          suggestedQuestion: meta.suggestedQuestion,
          priority: meta.priority,
        });
      }
    }
  };

  for (const ans of clarificationAnswers) {
    const trimmedAns = ans.answerText.trim();
    if (ans.status !== 'answered' || trimmedAns.length === 0) {
      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: 'deferred',
        linkedRequirementIds: [],
        linkedRequirementStableIds: [],
        linkedRiskIds: ans.relatedRiskId ? [ans.relatedRiskId] : [],
        note:
          ans.status === 'not_decided'
            ? 'Marked "Not decided yet" — kept open and not confirmed.'
            : 'Skipped — remains open for client confirmation.',
      });
      continue;
    }

    const CLARIFICATION_META_TOKEN_RE =
      /^(conflict|conflicting|conflicts|contradiction|contradictions|contradictory|contradicts|regarding|statements|statement|contains|contain|your|our|their|please|confirm|confirming|clarify|clarifying|whether|should|must|include|includes|included|including|exclude|excludes|excluded|excluding|omit|omits|omitted|either|both|version|phase|scope|requirements|requirement|features|feature|instructions|instruction|mentioned|mentions|original|request|requests|questions|question|risk|risks|completely|final|priority|states|stated|wants|want|needs|need|asks|website|project|system|section|this|that|these|those|from|into|with|about|later|still|pending|decided|decision|decisions|defer|deferred|remove|removed|keep|kept|add|added|build|built|support|supported)$/;
    const stance = classifyClarificationDecisionStance(trimmedAns);
    const ansConfirmedDomains = extractConfirmedDomainsFromAnswer(ans);
    const ansUnresolvedDomains = extractUnresolvedDecisionDomains(trimmedAns);
    const ansDomain = ansConfirmedDomains.length === 1 ? ansConfirmedDomains[0] : null;
    const rawTopicTokens = extractSpecificDomainTokens(`${ans.relatedTopic} ${ans.questionText}`).filter(
      (t) => !CLARIFICATION_META_TOKEN_RE.test(t)
    );
    const rawAnswerTopicTokens = extractSpecificDomainTokens(trimmedAns).filter(
      (t) => !CLARIFICATION_META_TOKEN_RE.test(t)
    );
    const topicTokens =
      rawTopicTokens.length > 0
        ? rawTopicTokens
        : rawAnswerTopicTokens;
    const contradictionPairs = findAllContradictionPairs(originalRequest);
    const ansSubjectTokens = extractContradictionSubjectTokens(trimmedAns);
    const qSubjectTokens = extractContradictionSubjectTokens(`${ans.relatedTopic} ${ans.questionText}`);
    const matchedContradictionPair = contradictionPairs.find((pair) => {
      if (ansSubjectTokens.length > 0) {
        return contradictionTokensAligned(pair.topicTokens, ansSubjectTokens);
      }
      return qSubjectTokens.length > 0 && contradictionTokensAligned(pair.topicTokens, qSubjectTokens);
    });

    const fallbackTopicTokens = matchedContradictionPair
      ? matchedContradictionPair.topicTokens
      : topicTokens.length > 0
        ? topicTokens
        : extractTopicTokens(`${ans.relatedTopic} ${ans.questionText}`).filter(
            (t) => !CLARIFICATION_META_TOKEN_RE.test(t)
          );
    const answerTokens = extractSpecificDomainTokens(trimmedAns);

    // 1. Vague / undecided answer -> NEVER confirm; ensure it remains Unclear with clarification provenance
    if (stance === 'vague') {
      // Remove any confirmed requirement accidentally grounded on this vague answer
      for (let i = confirmed.length - 1; i >= 0; i--) {
        if (
          confirmed[i].evidenceSource === 'clarification_answer' &&
          ((ans.answerId && confirmed[i].evidenceAnswerId === ans.answerId) ||
            confirmed[i].supportingQuote.trim().toLowerCase() === trimmedAns.toLowerCase())
        ) {
          confirmed.splice(i, 1);
        }
      }

      const matchingUnclearIndices: number[] = [];
      for (let i = 0; i < unclear.length; i++) {
        const u = unclear[i];
        if (matchedContradictionPair) {
          const uSubj = extractContradictionSubjectTokens(u.title);
          const uQuoteSubj = extractContradictionSubjectTokens(u.supportingQuote);
          const isConflictItem =
            u.cueTags?.includes('Conflicting instructions') ||
            /\b(conflict|contradict)/i.test(`${u.title} ${u.explanation}`);
          if (
            (uSubj.length > 0 && contradictionTokensAligned(matchedContradictionPair.topicTokens, uSubj)) ||
            (uSubj.length === 0 && isConflictItem && contradictionTokensAligned(matchedContradictionPair.topicTokens, uQuoteSubj))
          ) {
            matchingUnclearIndices.push(i);
          }
          continue;
        }
        const uTokens = extractTopicTokens(`${u.title} ${u.supportingQuote}`).filter(
          (t) => !CLARIFICATION_META_TOKEN_RE.test(t)
        );
        if (
          (u.evidenceSource === 'clarification_answer' &&
            ((ans.answerId && u.evidenceAnswerId === ans.answerId) ||
              u.supportingQuote.trim().toLowerCase() === trimmedAns.toLowerCase())) ||
          (fallbackTopicTokens.length > 0 && tokensOverlapStrong(fallbackTopicTokens, uTokens))
        ) {
          matchingUnclearIndices.push(i);
        }
      }

      let matchingUnclear =
        matchingUnclearIndices.length > 0 ? unclear[matchingUnclearIndices[0]] : undefined;

      if (matchingUnclear) {
        const pairSpansVague = matchedContradictionPair
          ? {
              positiveSpan: matchedContradictionPair.positiveSpan,
              negativeSpan: matchedContradictionPair.negativeSpan,
            }
          : findContradictionSpansForTopic(originalRequest, fallbackTopicTokens);
        const existingHist: RiskEvidenceItem[] = matchingUnclear.historicalEvidence
          ? [...matchingUnclear.historicalEvidence]
          : pairSpansVague
            ? [
                {
                  quote: pairSpansVague.positiveSpan.text,
                  source: 'original_request',
                  sourceId: 'original_request',
                  matchType: 'exact',
                  startOffset: pairSpansVague.positiveSpan.startOffset,
                  endOffset: pairSpansVague.positiveSpan.endOffset,
                },
                {
                  quote: pairSpansVague.negativeSpan.text,
                  source: 'original_request',
                  sourceId: 'original_request',
                  matchType: 'exact',
                  startOffset: pairSpansVague.negativeSpan.startOffset,
                  endOffset: pairSpansVague.negativeSpan.endOffset,
                },
              ]
            : matchingUnclear.evidenceSource === 'original_request' && matchingUnclear.supportingQuote
              ? [
                  {
                    quote: matchingUnclear.supportingQuote,
                    source: 'original_request',
                    sourceId: 'original_request',
                    matchType: matchingUnclear.quoteVerification.matchType,
                    startOffset: matchingUnclear.quoteVerification.startOffset,
                    endOffset: matchingUnclear.quoteVerification.endOffset,
                  },
                ]
              : [];

        matchingUnclear.supportingQuote = trimmedAns;
        matchingUnclear.evidenceSource = 'clarification_answer';
        matchingUnclear.evidenceQuestionId = ans.questionId;
        matchingUnclear.evidenceAnswerId = ans.answerId;
        matchingUnclear.quoteVerification = {
          matchType: 'exact',
          originalQuote: trimmedAns,
          matchedText: trimmedAns,
          startOffset: null,
          endOffset: null,
          source: 'clarification_answer',
          sourceId: ans.answerId ?? ans.questionId,
          sourceQuestionId: ans.questionId,
        };
        if (existingHist.length > 0) {
          matchingUnclear.historicalEvidence = existingHist;
        }
        if (!/tentative|undecided/i.test(matchingUnclear.explanation)) {
          matchingUnclear.explanation = `${matchingUnclear.explanation} Clarification reply ("${trimmedAns}") remains tentative/undecided, so this item stays Unclear.`;
        }
        if (matchingUnclearIndices.length > 1) {
          const removeSet = new Set(matchingUnclearIndices.slice(1));
          unclear = unclear.filter((_, idx) => !removeSet.has(idx));
        }
      } else {
        matchingUnclear = {
          id: `U${unclear.length + 1}`,
          title: `Still pending: ${cleanClarificationTitle(ans.relatedTopic, false)}`,
          supportingQuote: trimmedAns,
          quoteVerification: {
            matchType: 'exact',
            originalQuote: trimmedAns,
            matchedText: trimmedAns,
            startOffset: null,
            endOffset: null,
            source: 'clarification_answer',
            sourceId: ans.answerId ?? ans.questionId,
            sourceQuestionId: ans.questionId,
          },
          evidenceSource: 'clarification_answer',
          evidenceQuestionId: ans.questionId,
          evidenceAnswerId: ans.answerId,
          explanation:
            'The submitted clarification response is tentative or undecided, so this item remains Unclear until a firm decision is made.',
          suggestedQuestion: ans.questionText,
          category: inferCategoryForClarification(`${ans.relatedTopic} ${ans.questionText}`),
          cueTags: ['Pending decision'],
          needsHumanReview: true,
        };
        unclear.push(matchingUnclear);
      }

      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: 'still_unclear',
        linkedRequirementIds: [matchingUnclear.id],
        linkedRequirementStableIds: matchingUnclear.stableId ? [matchingUnclear.stableId] : [],
        linkedRiskIds: ans.relatedRiskId ? [ans.relatedRiskId] : [],
        note: 'Answer was tentative or undecided — kept as Unclear rather than Confirmed.',
      });
      continue;
    }

    // 2. Mixed positive + negative clarification answer
    // (e.g. "Include UPI payments, but do not store card details." or
    //  "Customers will pay via manual UPI QR-code and Cash on Delivery. No payment gateway is required.")
    const answerClauseAnalysis = analyzeMixedStatementClauses(trimmedAns);
    if (stance === 'mixed') {
      const linkedIds: string[] = [];
      const linkedStableIds: string[] = [];

      if (matchedContradictionPair) {
        const mixedConflictStance = resolveContradictionStanceForAnswer(
          matchedContradictionPair.topicTokens,
          trimmedAns
        );
        if (mixedConflictStance) {
          unclear = unclear.filter((u) => {
            const uTitleSubj = extractContradictionSubjectTokens(u.title);
            if (uTitleSubj.length > 0) {
              return !contradictionTokensAligned(matchedContradictionPair.topicTokens, uTitleSubj);
            }
            const isConflictItem =
              u.cueTags?.includes('Conflicting instructions') ||
              /\b(conflict|contradict)/i.test(`${u.title} ${u.explanation}`);
            if (isConflictItem) {
              const uQuoteSubj = extractContradictionSubjectTokens(u.supportingQuote);
              return !contradictionTokensAligned(matchedContradictionPair.topicTokens, uQuoteSubj);
            }
            return true;
          });
        }
      }

      if (fallbackTopicTokens.length > 0 || ansConfirmedDomains.length > 0) {
        unclear = unclear.filter(
          (u) =>
            !doesAnswerResolveGapItem(
              `${u.title} ${u.supportingQuote}`,
              ans,
              ansConfirmedDomains,
              ansUnresolvedDomains,
              fallbackTopicTokens,
              CLARIFICATION_META_TOKEN_RE
            )
        );
        missing = missing.filter(
          (m) =>
            !doesAnswerResolveGapItem(
              `${m.title} ${m.suggestedQuestion}`,
              ans,
              ansConfirmedDomains,
              ansUnresolvedDomains,
              fallbackTopicTokens,
              CLARIFICATION_META_TOKEN_RE
            )
        );
      }

      if (ansUnresolvedDomains.length > 0) {
        ensureUnresolvedDomainsTrackedInMissing(ansUnresolvedDomains, ans);
      }

      for (const posClause of answerClauseAnalysis.positiveClauses) {
        const posText = posClause.text.trim();
        const posTokens = extractTopicTokens(posText);
        const existingPos = confirmed.find(
          (c) =>
            !c.isExclusion &&
            (c.supportingQuote.trim().toLowerCase() === posText.toLowerCase() ||
              (c.evidenceSource === 'clarification_answer' &&
                ((ans.answerId && c.evidenceAnswerId === ans.answerId) ||
                  tokensOverlapStrong(posTokens, extractTopicTokens(`${c.title} ${c.supportingQuote}`)))))
        );
        if (existingPos) {
          existingPos.evidenceSource = 'clarification_answer';
          existingPos.evidenceQuestionId = ans.questionId;
          existingPos.evidenceAnswerId = ans.answerId;
          linkedIds.push(existingPos.id);
          if (existingPos.stableId) linkedStableIds.push(existingPos.stableId);
        } else {
          const newId = `C${confirmed.length + 1}`;
          const posTitle = cleanClarificationTitle(posText.slice(0, 68), false);
          confirmed.push({
            id: newId,
            title: posTitle,
            description: `Confirmed via client clarification (${ans.questionId}): ${posText}`,
            category: inferCategoryForClarification(`${ans.relatedTopic} ${posText}`),
            supportingQuote: posText,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: posText,
              matchedText: posText,
              startOffset: null,
              endOffset: null,
              source: 'clarification_answer',
              sourceId: ans.answerId ?? ans.questionId,
              sourceQuestionId: ans.questionId,
            },
            evidenceSource: 'clarification_answer',
            evidenceQuestionId: ans.questionId,
            evidenceAnswerId: ans.answerId,
            isExclusion: false,
            semanticCheck: {
              verdict: 'supports',
              reason: `Verified verbatim positive clause from submitted clarification answer (${ans.questionId}).`,
            },
            needsHumanReview: false,
          });
          linkedIds.push(newId);
        }
      }

      for (const negClause of answerClauseAnalysis.negativeExclusionClauses) {
        const negText = negClause.text.trim();
        const negTokens = extractNegatedTopicTokens(negText);
        const negMatchesContradiction =
          matchedContradictionPair &&
          (contradictionTokensAligned(
            matchedContradictionPair.topicTokens,
            extractNegatedContradictionSubjectTokens(negText)
          ) ||
            contradictionTokensAligned(
              matchedContradictionPair.topicTokens,
              extractContradictionSubjectTokens(negText)
            ));
        const mixedConflictHist: RiskEvidenceItem[] | undefined = negMatchesContradiction
          ? [
              {
                quote: matchedContradictionPair.positiveSpan.text,
                source: 'original_request',
                sourceId: 'original_request',
                matchType: 'exact',
                startOffset: matchedContradictionPair.positiveSpan.startOffset,
                endOffset: matchedContradictionPair.positiveSpan.endOffset,
              },
              {
                quote: matchedContradictionPair.negativeSpan.text,
                source: 'original_request',
                sourceId: 'original_request',
                matchType: 'exact',
                startOffset: matchedContradictionPair.negativeSpan.startOffset,
                endOffset: matchedContradictionPair.negativeSpan.endOffset,
              },
            ]
          : undefined;

        const existingNeg = confirmed.find(
          (c) =>
            c.isExclusion &&
            (c.supportingQuote.trim().toLowerCase() === negText.toLowerCase() ||
              (negTokens.length > 0 &&
                tokensOverlapStrong(negTokens, extractTopicTokens(`${c.title} ${c.supportingQuote}`))))
        );
        if (existingNeg) {
          existingNeg.evidenceSource = 'clarification_answer';
          existingNeg.evidenceQuestionId = ans.questionId;
          existingNeg.evidenceAnswerId = ans.answerId;
          if (mixedConflictHist && !existingNeg.historicalEvidence) {
            existingNeg.historicalEvidence = mixedConflictHist;
          }
          linkedIds.push(existingNeg.id);
          if (existingNeg.stableId) linkedStableIds.push(existingNeg.stableId);
        } else {
          const newId = `C${confirmed.length + 1}`;
          const kind = getConstraintKind(`${negText} ${ans.relatedTopic}`);
          confirmed.push({
            id: newId,
            title: buildCleanExclusionTitle(negText, kind),
            description:
              kind === 'constraint'
                ? `Confirmed privacy/data constraint via client clarification (${ans.questionId}): ${negText}`
                : `Confirmed exclusion via client clarification (${ans.questionId}): ${negText}`,
            category: kind === 'constraint' ? 'Tech & Hosting' : inferCategoryForClarification(`${ans.relatedTopic} ${negText}`),
            supportingQuote: negText,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: negText,
              matchedText: negText,
              startOffset: null,
              endOffset: null,
              source: 'clarification_answer',
              sourceId: ans.answerId ?? ans.questionId,
              sourceQuestionId: ans.questionId,
            },
            evidenceSource: 'clarification_answer',
            evidenceQuestionId: ans.questionId,
            evidenceAnswerId: ans.answerId,
            historicalEvidence: mixedConflictHist,
            isExclusion: true,
            constraintKind: kind,
            semanticCheck: {
              verdict: 'supports',
              reason: `Verified verbatim negative clause from submitted clarification answer (${ans.questionId}).`,
            },
            needsHumanReview: false,
          });
          linkedIds.push(newId);
        }
      }

      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: 'confirmed',
        linkedRequirementIds: Array.from(new Set(linkedIds)),
        linkedRequirementStableIds: Array.from(new Set(linkedStableIds)),
        linkedRiskIds: [],
        linkedRiskStableIds: [],
        note: `Split mixed clarification into separate confirmed requirement and exclusion/constraint (${linkedIds.join(', ')}).`,
      });
      continue;
    }

    // 3. Decisive single-polarity answer (include / exclude / defer_phase2 / concrete,
    // including positive preference paired with a missing-reference-material note OR
    // an explicit unresolved-decision clause like "We have not selected a payment gateway or e-commerce platform yet.")
    const isResolvedExclusion = stance === 'exclude' || stance === 'defer_phase2';
    const hasPositiveWithMissingRef =
      !isResolvedExclusion &&
      answerClauseAnalysis.positiveClauses.length > 0 &&
      answerClauseAnalysis.missingReferenceClauses.length > 0 &&
      answerClauseAnalysis.negativeExclusionClauses.length === 0;
    const hasPositiveWithUnresolvedDecision =
      !isResolvedExclusion &&
      answerClauseAnalysis.positiveClauses.length > 0 &&
      answerClauseAnalysis.unresolvedDecisionClauses.length > 0;
    const effectiveAnswerQuote =
      hasPositiveWithUnresolvedDecision || hasPositiveWithMissingRef
        ? answerClauseAnalysis.positiveClauses.map((c) => c.text.trim()).join('. ')
        : trimmedAns;
    const effectiveAnswerTokens = extractSpecificDomainTokens(effectiveAnswerQuote);
    const pairSpans = matchedContradictionPair
      ? {
          positiveSpan: matchedContradictionPair.positiveSpan,
          negativeSpan: matchedContradictionPair.negativeSpan,
        }
      : findContradictionSpansForTopic(originalRequest, fallbackTopicTokens);
    const historicalEvidence: RiskEvidenceItem[] | undefined = pairSpans
      ? [
          {
            quote: pairSpans.positiveSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: pairSpans.positiveSpan.startOffset,
            endOffset: pairSpans.positiveSpan.endOffset,
          },
          {
            quote: pairSpans.negativeSpan.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: pairSpans.negativeSpan.startOffset,
            endOffset: pairSpans.negativeSpan.endOffset,
          },
        ]
      : undefined;

    // Remove stale unclear / missing items ONLY when this answer genuinely resolves ALL of their domains!
    if (matchedContradictionPair && (stance === 'include' || stance === 'exclude' || stance === 'defer_phase2')) {
      unclear = unclear.filter((u) => {
        const uTitleSubj = extractContradictionSubjectTokens(u.title);
        if (uTitleSubj.length > 0) {
          return !contradictionTokensAligned(matchedContradictionPair.topicTokens, uTitleSubj);
        }
        const isConflictItem =
          u.cueTags?.includes('Conflicting instructions') ||
          /\b(conflict|contradict)/i.test(`${u.title} ${u.explanation}`);
        if (isConflictItem) {
          const uQuoteSubj = extractContradictionSubjectTokens(u.supportingQuote);
          return !contradictionTokensAligned(matchedContradictionPair.topicTokens, uQuoteSubj);
        }
        return true;
      });
    } else if (fallbackTopicTokens.length > 0 || ansConfirmedDomains.length > 0) {
      unclear = unclear.filter(
        (u) =>
          !doesAnswerResolveGapItem(
            `${u.title} ${u.supportingQuote}`,
            ans,
            ansConfirmedDomains,
            ansUnresolvedDomains,
            fallbackTopicTokens,
            CLARIFICATION_META_TOKEN_RE
          )
      );

      const partiallyResolvedRemainingDomains: string[] = [];
      missing = missing.filter((m) => {
        const mText = `${m.title} ${m.suggestedQuestion}`;
        if (
          doesAnswerResolveGapItem(
            mText,
            ans,
            ansConfirmedDomains,
            ansUnresolvedDomains,
            fallbackTopicTokens,
            CLARIFICATION_META_TOKEN_RE
          )
        ) {
          return false;
        }
        // If a compound missing item (e.g. "Undefined Budget and Timeline") was PARTIALLY resolved
        // (e.g. budget confirmed, timeline still open), remove the stale compound item and track
        // only the still-unresolved atomic domain(s).
        const mDomains = classifyCanonicalRequirementDomains(mText);
        if (mDomains.length >= 2) {
          const confirmedSub = mDomains.filter((d) => ansConfirmedDomains.includes(d));
          const remainingSub = mDomains.filter((d) => !ansConfirmedDomains.includes(d));
          if (confirmedSub.length > 0 && remainingSub.length > 0) {
            for (const rem of remainingSub) {
              if (UNRESOLVED_DOMAIN_METADATA[rem]) {
                partiallyResolvedRemainingDomains.push(rem);
              }
            }
            return false;
          }
        }
        return true;
      });
      if (partiallyResolvedRemainingDomains.length > 0) {
        ensureUnresolvedDomainsTrackedInMissing(
          Array.from(new Set(partiallyResolvedRemainingDomains)),
          ans
        );
      }
    }

    // If the answer explicitly stated unresolved sub-decisions (e.g. unselected payment gateway,
    // e-commerce platform, hosting provider, domain, or pending merchant approval), preserve/materialize them!
    if (ansUnresolvedDomains.length > 0) {
      ensureUnresolvedDomainsTrackedInMissing(ansUnresolvedDomains, ans);
    }

    // Find whether an existing confirmed requirement already represents this clarification answer.
    // CRITICAL (QA 6 & QA 8 fix):
    // 1. NEVER match solely on volatile display `questionId` (e.g. "Q1" === "Q1") across cycles!
    // 2. NEVER match an unrelated `original_request` requirement (e.g. QR-code Tickets) via loose token
    //    overlap — original_request requirements retain their original evidence unless resolving an
    //    explicit original-request contradiction (`pairSpans`).
    const isCompatibleConfirmed = (c: ConfirmedRequirement): boolean =>
      isRequirementSemanticallyCompatibleWithAnswer(c, ans);

    let matchedConfirmed = confirmed.find(
      (c) =>
        isCompatibleConfirmed(c) &&
        ((c.evidenceSource === 'clarification_answer' &&
          Boolean(ans.answerId) &&
          c.evidenceAnswerId === ans.answerId) ||
          (c.evidenceSource === 'clarification_answer' &&
            (!c.evidenceAnswerId || c.evidenceAnswerId === ans.answerId) &&
            (isQuoteOwnedByAnswer(c.supportingQuote, trimmedAns) ||
              isQuoteOwnedByAnswer(c.supportingQuote, effectiveAnswerQuote))) ||
          (matchedContradictionPair &&
            contradictionTokensAligned(
              matchedContradictionPair.topicTokens,
              extractContradictionSubjectTokens(c.title)
            )))
    );

    // Secondary match ONLY among clarification-derived items whose quote is verified inside this answer
    // OR an existing confirmed item in the exact same single-value canonical domain (e.g. timeline/budget)
    // so two answers/extractions for the same decision never create duplicate confirmed items!
    if (!matchedConfirmed && effectiveAnswerTokens.length > 0) {
      matchedConfirmed = confirmed.find((c) => {
        if (c.evidenceSource !== 'clarification_answer') return false;
        if (c.evidenceAnswerId && ans.answerId && c.evidenceAnswerId !== ans.answerId) return false;
        if (!isCompatibleConfirmed(c)) return false;
        if (
          !isQuoteOwnedByAnswer(c.supportingQuote, trimmedAns) &&
          !isQuoteOwnedByAnswer(c.supportingQuote, effectiveAnswerQuote)
        ) {
          return false;
        }
        return (
          c.isExclusion === isResolvedExclusion ||
          hasPositiveWithMissingRef ||
          hasPositiveWithUnresolvedDecision
        );
      });
    }

    if (
      !matchedConfirmed &&
      ansDomain &&
      SINGLE_VALUE_CONFIRMED_DOMAINS.has(ansDomain) &&
      !pairSpans
    ) {
      matchedConfirmed = confirmed.find((c) => {
        if (c.isExclusion !== isResolvedExclusion) return false;
        const cDomains = classifyCanonicalRequirementDomains(`${c.title} ${c.description} ${c.supportingQuote}`);
        if (cDomains.length !== 1 || cDomains[0] !== ansDomain) return false;
        return (
          c.evidenceSource === 'clarification_answer' ||
          isQuoteOwnedByAnswer(c.supportingQuote, trimmedAns) ||
          isQuoteOwnedByAnswer(c.supportingQuote, effectiveAnswerQuote)
        );
      });
    }

    if (matchedConfirmed) {
      if (hasPositiveWithMissingRef || hasPositiveWithUnresolvedDecision) {
        matchedConfirmed.isExclusion = false;
        matchedConfirmed.constraintKind = undefined;
        matchedConfirmed.title =
          matchedConfirmed.title.replace(/^(?:excluded|exclusion|not\s+required):\s*/i, '').trim() ||
          matchedConfirmed.title;
        matchedConfirmed.supportingQuote = effectiveAnswerQuote;
        matchedConfirmed.evidenceSource = 'clarification_answer';
        matchedConfirmed.evidenceQuestionId = ans.questionId;
        matchedConfirmed.evidenceAnswerId = ans.answerId;
        matchedConfirmed.quoteVerification = {
          matchType: 'exact',
          originalQuote: effectiveAnswerQuote,
          matchedText: effectiveAnswerQuote,
          startOffset: null,
          endOffset: null,
          source: 'clarification_answer',
          sourceId: ans.answerId ?? ans.questionId,
          sourceQuestionId: ans.questionId,
        };
      } else if (pairSpans) {
        matchedConfirmed.isExclusion = isResolvedExclusion;
        matchedConfirmed.constraintKind = isResolvedExclusion
          ? getConstraintKind(`${trimmedAns} ${ans.relatedTopic}`)
          : undefined;
        matchedConfirmed.supportingQuote = trimmedAns;
        matchedConfirmed.evidenceSource = 'clarification_answer';
        matchedConfirmed.evidenceQuestionId = ans.questionId;
        matchedConfirmed.evidenceAnswerId = ans.answerId;
        matchedConfirmed.quoteVerification = {
          matchType: 'exact',
          originalQuote: trimmedAns,
          matchedText: trimmedAns,
          startOffset: null,
          endOffset: null,
          source: 'clarification_answer',
          sourceId: ans.answerId ?? ans.questionId,
          sourceQuestionId: ans.questionId,
        };
        matchedConfirmed.historicalEvidence = historicalEvidence;
      } else if (matchedConfirmed.evidenceSource === 'clarification_answer') {
        matchedConfirmed.evidenceQuestionId = matchedConfirmed.evidenceQuestionId || ans.questionId;
        matchedConfirmed.evidenceAnswerId = matchedConfirmed.evidenceAnswerId || ans.answerId;
        matchedConfirmed.quoteVerification.sourceQuestionId = matchedConfirmed.evidenceQuestionId;
        matchedConfirmed.quoteVerification.sourceId =
          matchedConfirmed.evidenceAnswerId ?? matchedConfirmed.evidenceQuestionId;
      }

      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: isResolvedExclusion ? 'exclusion' : 'confirmed',
        linkedRequirementIds: [matchedConfirmed.id],
        linkedRequirementStableIds: matchedConfirmed.stableId ? [matchedConfirmed.stableId] : [],
        linkedRiskIds: [],
        linkedRiskStableIds: [],
        note: pairSpans
          ? `Resolved original contradiction and confirmed as ${isResolvedExclusion ? 'exclusion' : 'requirement'}.`
          : hasPositiveWithUnresolvedDecision
            ? `Confirmed "${effectiveAnswerQuote}" in ${matchedConfirmed.id} (${matchedConfirmed.title}); unresolved decisions (${ansUnresolvedDomains.join(', ')}) kept open.`
            : hasPositiveWithMissingRef
              ? `Preserved positive requirement in ${matchedConfirmed.id} (${matchedConfirmed.title}); missing reference websites recorded separately.`
              : `Incorporated into ${matchedConfirmed.id} (${matchedConfirmed.title}).`,
      });
    } else if (isScheduledFutureContentDeliveryAnswer(ans) && !pairSpans) {
      // Risk/constraint-only scheduled future content-delivery answer (e.g. "The client will deliver
      // all event details on 20 December 2026."): do NOT fabricate a synthetic feature requirement or
      // deliverable! It is tracked accurately under Constraints, Pending Decisions, and the linked
      // Content Dependency Risk (R1).
      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: 'confirmed',
        linkedRequirementIds: [],
        linkedRequirementStableIds: [],
        linkedRiskIds: [],
        linkedRiskStableIds: [],
        note: 'Confirmed client content delivery schedule recorded under Constraints and linked to the pending content dependency risk; actual content remains pending delivery.',
      });
    } else if (ansConfirmedDomains.length >= 2 && !pairSpans && !isResolvedExclusion) {
      // Compound multi-domain confirmation (e.g. "Budget is INR 40,000. Deadline is 30 days."):
      // Split cleanly into separate atomic confirmed requirements per confirmed domain so a
      // compound gap title like "Undefined Budget and Timeline" is never materialized as confirmed!
      const posClauses =
        answerClauseAnalysis.positiveClauses.length > 0
          ? answerClauseAnalysis.positiveClauses.map((c) => c.text.trim())
          : [effectiveAnswerQuote];
      const linkedIds: string[] = [];
      const linkedStableIds: string[] = [];

      for (const dom of ansConfirmedDomains) {
        const domainQuote =
          posClauses.find((cl) => classifyCanonicalRequirementDomains(cl).includes(dom)) ??
          effectiveAnswerQuote;
        const existingDom = confirmed.find((c) => {
          if (c.isExclusion) return false;
          const cDomains = classifyCanonicalRequirementDomains(`${c.title} ${c.description} ${c.supportingQuote}`);
          return cDomains.length === 1 && cDomains[0] === dom;
        });

        if (existingDom) {
          existingDom.title = sanitizeConfirmedRequirementTitle(
            existingDom.title,
            domainQuote,
            false
          );
          if (existingDom.evidenceSource === 'clarification_answer') {
            existingDom.evidenceQuestionId = existingDom.evidenceQuestionId || ans.questionId;
            existingDom.evidenceAnswerId = existingDom.evidenceAnswerId || ans.answerId;
          }
          linkedIds.push(existingDom.id);
          if (existingDom.stableId) linkedStableIds.push(existingDom.stableId);
        } else {
          const newId = `C${confirmed.length + 1}`;
          const domTitle =
            CANONICAL_CONFIRMED_DOMAIN_TITLES[dom] ??
            cleanClarificationTitle(dom.replace(/_/g, ' '), false);
          const domCategory = inferCategoryForClarification(`${domTitle} ${domainQuote}`);
          const createdDom: ConfirmedRequirement = {
            id: newId,
            title: domTitle,
            description: `Confirmed via client clarification (${ans.questionId}): ${domainQuote}`,
            category: domCategory,
            supportingQuote: domainQuote,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: domainQuote,
              matchedText: domainQuote,
              startOffset: null,
              endOffset: null,
              source: 'clarification_answer',
              sourceId: ans.answerId ?? ans.questionId,
              sourceQuestionId: ans.questionId,
            },
            evidenceSource: 'clarification_answer',
            evidenceQuestionId: ans.questionId,
            evidenceAnswerId: ans.answerId,
            isExclusion: false,
            semanticCheck: {
              verdict: 'supports',
              reason: `Verified verbatim from submitted clarification answer (${ans.questionId}).`,
            },
            needsHumanReview: false,
          };
          confirmed.push(createdDom);
          linkedIds.push(createdDom.id);
        }
      }

      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: 'confirmed',
        linkedRequirementIds: Array.from(new Set(linkedIds)),
        linkedRequirementStableIds: Array.from(new Set(linkedStableIds)),
        linkedRiskIds: [],
        linkedRiskStableIds: [],
        note: `Split compound clarification into atomic confirmed requirements (${linkedIds.join(', ')}).`,
      });
    } else {
      // Gemini did not create a dedicated requirement for this concrete answer — incorporate it deterministically!
      const newId = `C${confirmed.length + 1}`;
      const isGenericTopic =
        /^(contradictory\s+requirements?|dependency\s+risks?|scope\s+risks?|budget\s*&\s*scope\s+risks?|timeline\s*&\s*scope\s+risks?|features?(?:\s*&\s*functionality)?|pages?\s*&\s*screens?|general|other|unclear|missing|risk|scope)$/i.test(
          ans.relatedTopic.trim()
        ) || PROBLEM_FRAMED_TITLE_PREFIX_RE.test(
          ans.relatedTopic.replace(/^[^:]{3,40}:\s*/, '').trim()
        );
      const matchedContradictionDisplay = matchedContradictionPair
        ? matchedContradictionPair.topicLabel.charAt(0).toUpperCase() +
          matchedContradictionPair.topicLabel.slice(1)
        : null;
      const effectiveTopicLabel =
        matchedContradictionDisplay
          ? matchedContradictionDisplay
          : ansDomain && CANONICAL_CONFIRMED_DOMAIN_TITLES[ansDomain] && (isGenericTopic || ansDomain === 'payment_methods' || ansDomain === 'budget' || ansDomain === 'timeline')
            ? CANONICAL_CONFIRMED_DOMAIN_TITLES[ansDomain]
            : isGenericTopic && fallbackTopicTokens.length > 0
              ? fallbackTopicTokens[0].charAt(0).toUpperCase() + fallbackTopicTokens[0].slice(1)
              : ans.relatedTopic;
      const rawTitle = matchedContradictionDisplay
        ? isResolvedExclusion
          ? `Excluded: ${matchedContradictionDisplay}`
          : matchedContradictionDisplay
        : cleanClarificationTitle(effectiveTopicLabel, isResolvedExclusion);
      const title = sanitizeConfirmedRequirementTitle(
        rawTitle,
        effectiveAnswerQuote,
        isResolvedExclusion
      );
      const category = inferCategoryForClarification(`${ans.relatedTopic} ${ans.questionText} ${effectiveAnswerQuote}`);
      const constraintKind = isResolvedExclusion
        ? getConstraintKind(`${effectiveAnswerQuote} ${ans.relatedTopic}`)
        : undefined;

      const created: ConfirmedRequirement = {
        id: newId,
        title,
        description: pairSpans
          ? isResolvedExclusion
            ? `Resolved prior contradiction via client clarification (${ans.questionId}): excluded or deferred from Version 1 ("${trimmedAns}").`
            : `Resolved prior contradiction via client clarification (${ans.questionId}): confirmed for Version 1 ("${trimmedAns}").`
          : isResolvedExclusion
            ? `Confirmed exclusion/constraint via client clarification (${ans.questionId}): ${effectiveAnswerQuote}`
            : hasPositiveWithUnresolvedDecision
              ? `Confirmed via client clarification (${ans.questionId}): ${effectiveAnswerQuote} (Unresolved decisions from this reply remain tracked separately under Missing Information / Pending Decisions.)`
              : hasPositiveWithMissingRef
                ? `Confirmed preference via client clarification (${ans.questionId}): ${effectiveAnswerQuote} (Client noted no example/reference websites are currently available.)`
                : `Confirmed via client clarification (${ans.questionId}): ${effectiveAnswerQuote}`,
        category,
        supportingQuote: effectiveAnswerQuote,
        quoteVerification: {
          matchType: 'exact',
          originalQuote: effectiveAnswerQuote,
          matchedText: effectiveAnswerQuote,
          startOffset: null,
          endOffset: null,
          source: 'clarification_answer',
          sourceId: ans.answerId ?? ans.questionId,
          sourceQuestionId: ans.questionId,
        },
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: ans.questionId,
        evidenceAnswerId: ans.answerId,
        historicalEvidence,
        isExclusion: isResolvedExclusion,
        constraintKind,
        semanticCheck: {
          verdict: 'supports',
          reason: `Verified verbatim from submitted clarification answer (${ans.questionId}).`,
        },
        needsHumanReview: false,
      };
      confirmed.push(created);

      trace.push({
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionStableId: ans.questionStableId,
        questionText: ans.questionText,
        relatedTopic: ans.relatedTopic,
        answerText: trimmedAns,
        roundNumber: ans.roundNumber,
        status: ans.status,
        outcome: isResolvedExclusion ? 'exclusion' : 'confirmed',
        linkedRequirementIds: [created.id],
        linkedRequirementStableIds: created.stableId ? [created.stableId] : [],
        linkedRiskIds: [],
        linkedRiskStableIds: [],
        note: pairSpans
          ? `Resolved original contradiction into ${created.id} (${created.title}).`
          : hasPositiveWithUnresolvedDecision
            ? `Confirmed "${effectiveAnswerQuote}" into ${created.id} (${created.title}); unresolved decisions kept open.`
            : hasPositiveWithMissingRef
              ? `Incorporated positive preference into ${created.id} (${created.title}); missing reference websites recorded separately.`
              : `Incorporated directly from clarification answer into ${created.id} (${created.title}).`,
      });
    }
  }

  return {
    confirmedRequirements: confirmed,
    unclearRequirements: unclear,
    missingInformation: missing,
    clarificationTrace: trace,
  };
}

/**
 * Authoritative Canonical Requirement Preservation (QA 6 Bug #1 Fix):
 * Treats AI regeneration output as proposed updates validated deterministically against the
 * existing authoritative requirement collection (`previousRequirements`).
 *
 * Guarantees:
 * - Unanswered missing requirements (e.g., Budget, Timeline, Target Audience, Hosting/Platform)
 *   NEVER disappear during clarification regeneration merely because Gemini omitted them.
 * - Previously confirmed requirements & exclusions are preserved unless explicitly superseded or
 *   reclassified by a validated clarification answer.
 * - Previously unclear requirements remain Unclear unless decisively resolved by a validated
 *   clarification answer.
 * - Restores missing/unclear follow-up questions so unanswered gaps stay actionable.
 * - Prevents duplicate entries and preserves stableIds across cycles.
 */
export function reconcileWithAuthoritativePreviousRequirements(params: {
  originalRequest: string;
  previousRequirements: PreviousRequirementRef[];
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  clarificationAnswers: ClarificationAnswer[];
}): {
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  preservedQuestions: ClientQuestion[];
} {
  const { originalRequest, previousRequirements, clarificationAnswers } = params;
  const confirmed = [...params.confirmedRequirements];
  const unclear = [...params.unclearRequirements];
  const missing = [...params.missingInformation];
  const preservedQuestions: ClientQuestion[] = [];

  if (previousRequirements.length === 0) {
    return {
      confirmedRequirements: confirmed,
      unclearRequirements: unclear,
      missingInformation: missing,
      preservedQuestions,
    };
  }

  const decisiveAnswers = clarificationAnswers.filter(
    (a) =>
      a.status === 'answered' &&
      a.answerText.trim().length > 0 &&
      !isVagueOrUndecidedClarificationAnswer(a.answerText)
  );

  const PRESERVE_META_TOKEN_RE =
    /^(project|system|platform|website|application|app|feature|features|requirement|requirements|missing|unclear|confirmed|details|detail|information|specified|pending|clarify|clarification|please|provide|what|which|when|who|how|target|general|other|scope|not|defined|selected|unselected)$/;

  const getCleanTokens = (text: string): string[] =>
    extractSpecificDomainTokens(text).filter((t) => !PRESERVE_META_TOKEN_RE.test(t));

  const allConfirmedDomainsAcrossAnswers = new Set<string>();
  for (const ans of decisiveAnswers) {
    for (const d of extractConfirmedDomainsFromAnswer(ans)) {
      allConfirmedDomainsAcrossAnswers.add(d);
    }
  }

  const origContradictionPairs = findAllContradictionPairs(originalRequest);

  const isPrevResolvedByDecisiveAnswer = (prev: PreviousRequirementRef): boolean => {
    const prevTitleAndQ = `${prev.title} ${prev.suggestedQuestion ?? ''}`;
    const prevCombined = `${prev.title} ${prev.category ?? ''} ${prev.suggestedQuestion ?? ''}`;
    const rawPrevDomains = classifyCanonicalRequirementDomains(prevTitleAndQ);
    const prevDomains =
      rawPrevDomains.length > 0
        ? rawPrevDomains
        : classifyCanonicalRequirementDomains(prev.category ?? '');
    const prevDomain = prevDomains.length === 1 ? prevDomains[0] : null;
    const prevIsPayStrategy = isPaymentIntegrationStrategyText(prevTitleAndQ);
    const prevIsPlatform = isEcommercePlatformSelectionText(prevTitleAndQ);
    const prevTokens = getCleanTokens(prevCombined);

    // If prev was an unclear contradiction item whose specific subject has been decisively
    // resolved by a clarification answer, never resurrect the stale unclear contradiction!
    if (prev.status === 'unclear' && origContradictionPairs.length > 0) {
      const prevSubj = extractContradictionSubjectTokens(prev.title);
      const prevQuoteSubj = extractContradictionSubjectTokens(prev.supportingQuote ?? '');
      const isConflictPrev =
        prev.cueTags?.includes('Conflicting instructions') ||
        /\b(conflict|contradict)/i.test(`${prev.title} ${prev.explanation ?? ''}`);
      const matchedPair = origContradictionPairs.find(
        (pair) =>
          (prevSubj.length > 0 && contradictionTokensAligned(pair.topicTokens, prevSubj)) ||
          (prevSubj.length === 0 && isConflictPrev && contradictionTokensAligned(pair.topicTokens, prevQuoteSubj))
      );
      if (matchedPair && findResolvingClarificationAnswer(matchedPair.topicTokens, decisiveAnswers)) {
        return true;
      }
    }

    // Compound previous requirement (e.g., "Platform Selection and Payment Integration"):
    // ONLY considered fully resolved when ALL constituent domains have been confirmed!
    if (prevDomains.length >= 2) {
      return prevDomains.every((d) => allConfirmedDomainsAcrossAnswers.has(d));
    }

    return decisiveAnswers.some((ans) => {
      const ansConfirmedDomains = extractConfirmedDomainsFromAnswer(ans);
      const ansUnresolvedDomains = extractUnresolvedDecisionDomains(ans.answerText);

      // If this answer explicitly left this domain unresolved, it NEVER resolves prev!
      if (prevDomain && ansUnresolvedDomains.includes(prevDomain)) {
        return false;
      }
      if (prevIsPayStrategy && !answerSpecifiesPaymentIntegrationStrategy(ans.answerText)) {
        return false;
      }
      if (prevIsPlatform && !detectPaymentSemantics(ans.answerText).hasPlatformSelected) {
        return false;
      }
      if (prevDomain && ansConfirmedDomains.includes(prevDomain)) {
        return true;
      }
      if (prevDomain && ansConfirmedDomains.length > 0 && !ansConfirmedDomains.includes(prevDomain)) {
        return false;
      }
      if (ansUnresolvedDomains.length > 0) {
        return false;
      }
      const ansCombined = `${ans.relatedTopic} ${ans.questionText} ${ans.answerText}`;
      const ansTokens = getCleanTokens(ansCombined);
      return prevTokens.length > 0 && ansTokens.length > 0 && tokensOverlapStrong(prevTokens, ansTokens);
    });
  };

  const matchInList = <T extends { stableId?: string; title: string; category?: string }>(
    prev: PreviousRequirementRef,
    list: T[],
    extraText: (item: T) => string,
    extraFilter?: (item: T) => boolean
  ): T | undefined => {
    const prevNorm = prev.title.trim().toLowerCase().replace(/^clarified(?:\s+exclusion)?:\s*/i, '');
    const prevDomain = classifyCanonicalRequirementDomain(
      `${prev.title} ${prev.category ?? ''} ${prev.suggestedQuestion ?? ''} ${prev.supportingQuote ?? ''}`
    );
    const prevTokens = getCleanTokens(`${prev.title} ${prev.supportingQuote ?? ''}`);

    return list.find((item) => {
      if (extraFilter && !extraFilter(item)) return false;
      if (prev.stableId && item.stableId && prev.stableId === item.stableId) return true;
      const itemNorm = item.title.trim().toLowerCase().replace(/^clarified(?:\s+exclusion)?:\s*/i, '');
      if (prevNorm === itemNorm) return true;
      const itemCombined = `${item.title} ${item.category ?? ''} ${extraText(item)}`;
      const itemDomain = classifyCanonicalRequirementDomain(itemCombined);
      if (prevDomain && itemDomain) {
        if (prevDomain === itemDomain) return true;
        if (isDomainIncompatible(prevDomain, itemDomain)) return false;
      }
      const itemTokens = getCleanTokens(`${item.title} ${extraText(item)}`);
      return prevTokens.length > 0 && itemTokens.length > 0 && tokensOverlapStrong(prevTokens, itemTokens);
    });
  };

  for (const prev of previousRequirements) {
    if (prev.status === 'confirmed') {
      const matchedConfirmed = matchInList(
        prev,
        confirmed,
        (c) => `${c.description} ${c.supportingQuote}`,
        (c) => (prev.isExclusion === undefined ? true : c.isExclusion === prev.isExclusion)
      );
      if (matchedConfirmed) {
        if (prev.stableId && !matchedConfirmed.stableId) {
          matchedConfirmed.stableId = prev.stableId;
        }
        if (prev.historicalEvidence && prev.historicalEvidence.length > 0 && !matchedConfirmed.historicalEvidence) {
          matchedConfirmed.historicalEvidence = prev.historicalEvidence;
        }
        continue;
      }

      // Check if intentionally reclassified into unclear (e.g., new conflict) or opposite exclusion via decisive clarification
      const matchedUnclear = matchInList(prev, unclear, (u) => `${u.supportingQuote} ${u.explanation}`);
      if (matchedUnclear) {
        if (prev.stableId && !matchedUnclear.stableId) {
          matchedUnclear.stableId = prev.stableId;
        }
        continue;
      }

      const supersededOpposite = matchInList(
        prev,
        confirmed,
        (c) => `${c.description} ${c.supportingQuote}`,
        (c) => c.evidenceSource === 'clarification_answer'
      );
      if (supersededOpposite) {
        if (prev.stableId && !supersededOpposite.stableId) {
          supersededOpposite.stableId = prev.stableId;
        }
        continue;
      }

      // Restore omitted previously-confirmed requirement!
      const rawQuote = prev.supportingQuote?.trim() || prev.title;
      const verified = verifyEvidenceAcrossSources(originalRequest, rawQuote, clarificationAnswers);
      const resolvedSource: EvidenceSource =
        prev.evidenceSource ??
        (verified.matchType !== 'unverified' ? verified.source ?? 'original_request' : 'original_request');

      confirmed.push({
        id: `C${confirmed.length + 1}`,
        stableId: prev.stableId,
        title: prev.title,
        description:
          prev.description?.trim() ||
          (prev.isExclusion
            ? 'Preserved confirmed exclusion/constraint from previous analysis.'
            : 'Preserved confirmed requirement from previous analysis.'),
        category: prev.category || 'Features & Functionality',
        supportingQuote: verified.matchedText ?? rawQuote,
        quoteVerification:
          verified.matchType !== 'unverified'
            ? {
                ...verified,
                source: resolvedSource,
                sourceId: prev.evidenceAnswerId ?? prev.evidenceQuestionId ?? verified.sourceId ?? 'original_request',
                sourceQuestionId: prev.evidenceQuestionId ?? verified.sourceQuestionId,
              }
            : {
                matchType: prev.matchType ?? 'exact',
                originalQuote: rawQuote,
                matchedText: rawQuote,
                startOffset: prev.startOffset ?? null,
                endOffset: prev.endOffset ?? null,
                source: resolvedSource,
                sourceId: prev.evidenceAnswerId ?? prev.evidenceQuestionId ?? 'original_request',
                sourceQuestionId: prev.evidenceQuestionId,
              },
        evidenceSource: resolvedSource,
        evidenceQuestionId: prev.evidenceQuestionId,
        evidenceAnswerId: prev.evidenceAnswerId,
        historicalEvidence: prev.historicalEvidence,
        isExclusion: Boolean(prev.isExclusion),
        constraintKind: prev.constraintKind,
        semanticCheck: {
          verdict: 'supports',
          reason: 'Preserved from authoritative previous requirement state.',
        },
        needsHumanReview: false,
      });
    } else if (prev.status === 'unclear') {
      const matchedUnclear = matchInList(prev, unclear, (u) => `${u.supportingQuote} ${u.explanation}`);
      if (matchedUnclear) {
        if (prev.stableId && !matchedUnclear.stableId) {
          matchedUnclear.stableId = prev.stableId;
        }
        continue;
      }

      const promotedToConfirmed = matchInList(
        prev,
        confirmed,
        (c) => `${c.description} ${c.supportingQuote}`,
        (c) => c.evidenceSource === 'clarification_answer'
      );
      if (promotedToConfirmed) {
        if (prev.stableId && !promotedToConfirmed.stableId) {
          promotedToConfirmed.stableId = prev.stableId;
        }
        continue;
      }

      if (isPrevResolvedByDecisiveAnswer(prev)) {
        continue;
      }

      // Unanswered unclear requirement was silently omitted by AI -> RESTORE IT!
      const rawQuote = prev.supportingQuote?.trim() || prev.title;
      const verified = verifyEvidenceAcrossSources(originalRequest, rawQuote, clarificationAnswers);
      const newUnclearId = `U${unclear.length + 1}`;
      const restoredQuestion =
        prev.suggestedQuestion?.trim() ||
        `Please clarify the exact expectations for "${prev.title}".`;

      unclear.push({
        id: newUnclearId,
        stableId: prev.stableId,
        title: prev.title,
        supportingQuote: verified.matchedText ?? rawQuote,
        quoteVerification:
          verified.matchType !== 'unverified'
            ? verified
            : {
                matchType: prev.matchType ?? 'exact',
                originalQuote: rawQuote,
                matchedText: rawQuote,
                startOffset: prev.startOffset ?? null,
                endOffset: prev.endOffset ?? null,
                source: prev.evidenceSource ?? 'original_request',
                sourceId: prev.evidenceAnswerId ?? prev.evidenceQuestionId ?? 'original_request',
                sourceQuestionId: prev.evidenceQuestionId,
              },
        evidenceSource: prev.evidenceSource ?? 'original_request',
        evidenceQuestionId: prev.evidenceQuestionId,
        evidenceAnswerId: prev.evidenceAnswerId,
        historicalEvidence: prev.historicalEvidence,
        explanation:
          prev.explanation?.trim() ||
          'Preserved from previous analysis because no decisive clarification answer resolved this ambiguity yet.',
        suggestedQuestion: restoredQuestion,
        category: prev.category || 'Features & Functionality',
        downgradedFromConfirmed: prev.downgradedFromConfirmed,
        downgradeReason: prev.downgradeReason,
        cueTags: prev.cueTags,
        needsHumanReview: false,
      });

      preservedQuestions.push({
        id: 'Q_PRESERVED',
        question: restoredQuestion,
        priority: prev.priority ?? 'Medium',
        relatedItemIds: [newUnclearId],
        relatedRequirementStableIds: prev.stableId ? [prev.stableId] : undefined,
        relatedTopic: prev.title,
        whyItMatters:
          prev.explanation?.trim() ||
          'Unresolved ambiguity carried forward from previous analysis.',
        sourceType: 'requirement',
      });
    } else if (prev.status === 'missing') {
      const matchedMissing = matchInList(prev, missing, (m) => `${m.whyItMatters} ${m.suggestedQuestion}`);
      if (matchedMissing) {
        if (prev.stableId && !matchedMissing.stableId) {
          matchedMissing.stableId = prev.stableId;
        }
        continue;
      }

      // Check if resolved into confirmed by a decisive clarification answer (respecting payment/platform strategy distinction!)
      const prevTitleAndQ = `${prev.title} ${prev.suggestedQuestion ?? ''}`;
      const rawPrevDomains = classifyCanonicalRequirementDomains(prevTitleAndQ);
      const prevDomains =
        rawPrevDomains.length > 0
          ? rawPrevDomains
          : classifyCanonicalRequirementDomains(prev.category ?? '');
      const prevIsPayStrategy = isPaymentIntegrationStrategyText(prevTitleAndQ);
      const prevIsPlatform = isEcommercePlatformSelectionText(prevTitleAndQ);
      const resolvedInConfirmed =
        prevDomains.length >= 2
          ? prevDomains.every((d) =>
              confirmed.some(
                (c) =>
                  c.evidenceSource === 'clarification_answer' &&
                  classifyCanonicalRequirementDomains(`${c.title} ${c.description} ${c.supportingQuote}`).includes(d)
              )
            )
          : Boolean(
              matchInList(
                prev,
                confirmed,
                (c) => `${c.description} ${c.supportingQuote}`,
                (c) => {
                  if (c.evidenceSource !== 'clarification_answer') return false;
                  if (
                    prevIsPayStrategy &&
                    !answerSpecifiesPaymentIntegrationStrategy(`${c.title} ${c.description} ${c.supportingQuote}`)
                  ) {
                    return false;
                  }
                  if (
                    prevIsPlatform &&
                    !detectPaymentSemantics(`${c.title} ${c.description} ${c.supportingQuote}`).hasPlatformSelected
                  ) {
                    return false;
                  }
                  return true;
                }
              )
            );
      if (resolvedInConfirmed) {
        continue;
      }

      // Check if moved to unclear due to a vague/partial clarification answer
      const movedToUnclear = matchInList(
        prev,
        unclear,
        (u) => `${u.supportingQuote} ${u.explanation}`,
        (u) => u.evidenceSource === 'clarification_answer'
      );
      if (movedToUnclear) {
        continue;
      }

      if (isPrevResolvedByDecisiveAnswer(prev)) {
        continue;
      }

      // If this was a compound missing requirement (e.g., "Payment Gateway and E-commerce Platform"
      // or "Undefined Budget and Timeline"):
      // - If every constituent domain is now either confirmed OR already tracked in narrowed missing/unclear items,
      //   do not re-add the stale compound item.
      // - If SOME domains are confirmed and others remain unresolved, materialize ONLY the remaining
      //   atomic missing domains instead of resurrecting the stale compound item!
      if (prevDomains.length >= 2) {
        const remainingDomains = prevDomains.filter((d) => {
          if (allConfirmedDomainsAcrossAnswers.has(d)) return false;
          const inConfirmed = confirmed.some(
            (c) =>
              !c.isExclusion &&
              classifyCanonicalRequirementDomains(`${c.title} ${c.description} ${c.supportingQuote}`).includes(d)
          );
          return !inConfirmed;
        });
        if (remainingDomains.length === 0) {
          continue;
        }
        const remainingNotTracked = remainingDomains.filter((d) => {
          const inMissing = missing.some((m) =>
            classifyCanonicalRequirementDomains(`${m.title} ${m.suggestedQuestion}`).includes(d)
          );
          const inUnclear = unclear.some((u) =>
            classifyCanonicalRequirementDomains(`${u.title} ${u.supportingQuote} ${u.explanation}`).includes(d)
          );
          return !inMissing && !inUnclear;
        });
        if (remainingNotTracked.length === 0) {
          continue;
        }
        if (remainingDomains.length < prevDomains.length) {
          let materializedAny = false;
          for (const remDom of remainingNotTracked) {
            const meta = UNRESOLVED_DOMAIN_METADATA[remDom];
            if (!meta) continue;
            const newId = `M${missing.length + 1}`;
            missing.push({
              id: newId,
              title: meta.title,
              category: meta.category,
              whyItMatters: meta.whyItMatters,
              suggestedQuestion: meta.suggestedQuestion,
              priority: meta.priority,
            });
            preservedQuestions.push({
              id: 'Q_PRESERVED',
              question: meta.suggestedQuestion,
              priority: meta.priority,
              relatedItemIds: [newId],
              relatedTopic: meta.title,
              whyItMatters: meta.whyItMatters,
              sourceType: 'requirement',
            });
            materializedAny = true;
          }
          if (materializedAny) {
            continue;
          }
        }
      }

      // CRITICAL BUG #1 FIX: Unanswered missing requirement was silently omitted by AI -> RESTORE IT!
      const newMissingId = `M${missing.length + 1}`;
      const restoredQuestion =
        prev.suggestedQuestion?.trim() ||
        `Could you clarify and confirm "${prev.title}" before development begins?`;
      const restoredWhy =
        prev.whyItMatters?.trim() ||
        `Unanswered requirement detail (${prev.title}) preserved from initial analysis because no client decision has been provided yet.`;

      missing.push({
        id: newMissingId,
        stableId: prev.stableId,
        title: prev.title,
        category: prev.category || 'Features & Functionality',
        whyItMatters: restoredWhy,
        suggestedQuestion: restoredQuestion,
        priority: prev.priority ?? 'Medium',
      });

      preservedQuestions.push({
        id: 'Q_PRESERVED',
        question: restoredQuestion,
        priority: prev.priority ?? 'Medium',
        relatedItemIds: [newMissingId],
        relatedRequirementStableIds: prev.stableId ? [prev.stableId] : undefined,
        relatedTopic: prev.title,
        whyItMatters: restoredWhy,
        sourceType: 'requirement',
      });
    }
  }

  return {
    confirmedRequirements: confirmed,
    unclearRequirements: unclear,
    missingInformation: missing,
    preservedQuestions,
  };
}

function scoreDeliverableToRequirementMatch(
  deliverable: DeliverableItem,
  req: ConfirmedRequirement
): number {
  let score = 0;

  // 1. Direct verified quote provenance match (excluding generic-only quotes)
  if (
    deliverable.supportingEvidence &&
    deliverable.supportingEvidence.trim().length >= 4 &&
    req.supportingQuote.trim().length >= 4
  ) {
    const delEv = deliverable.supportingEvidence.trim().toLowerCase();
    const reqEv = req.supportingQuote.trim().toLowerCase();
    if (delEv === reqEv) {
      // Exact quote match — verify there isn't a topic contradiction when quote is short like "Include in Version 1."
      const delTitleSpec = extractSpecificDomainTokens(deliverable.name);
      const reqTitleSpec = extractSpecificDomainTokens(req.title);
      if (
        delTitleSpec.length === 0 ||
        reqTitleSpec.length === 0 ||
        tokenSetsOverlap(delTitleSpec, reqTitleSpec) >= 1
      ) {
        score += 10;
      }
    } else if (
      (reqEv.includes(delEv) || delEv.includes(reqEv)) &&
      extractSpecificDomainTokens(delEv).length >= 1
    ) {
      score += 6;
    }
  }

  // 2. Specific domain noun match between deliverable name and requirement title
  const delTitleTokens = extractSpecificDomainTokens(deliverable.name);
  const reqTitleTokens = extractSpecificDomainTokens(req.title);
  const titleOverlap = tokenSetsOverlap(delTitleTokens, reqTitleTokens);
  if (titleOverlap > 0) {
    score += titleOverlap * 6;
  }

  // 3. Specific domain token overlap across full deliverable vs full requirement
  const delAllTokens = extractSpecificDomainTokens(
    `${deliverable.name} ${deliverable.description} ${deliverable.supportingEvidence ?? ''}`
  );
  const reqAllTokens = extractSpecificDomainTokens(
    `${req.title} ${req.description} ${req.supportingQuote}`
  );
  const allOverlap = tokenSetsOverlap(delAllTokens, reqAllTokens);
  if (allOverlap >= 2) {
    score += allOverlap * 2;
  } else if (
    allOverlap === 1 &&
    titleOverlap >= 1 &&
    (delTitleTokens.length <= 2 || reqTitleTokens.length <= 2)
  ) {
    score += 3;
  }

  return score;
}

/**
 * Reconciles deliverables against final confirmed requirements, unclear requirements, and risks:
 * - Excluded requirements NEVER appear as implementation deliverables.
 * - Unclear or contradicted requirements NEVER appear as confirmed deliverables.
 * - Every confirmed deliverable maps ONLY to genuinely aligned confirmed implementation requirements
 *   using specific domain-noun scoring (preventing false generic matches like Blog -> Shopping Cart).
 * - Every confirmed implementation requirement (!isExclusion) maps to at least one Confirmed deliverable.
 * - Unrequested / unlinked deliverables remain strictly Proposed (Pending Client Approval).
 */
export function reconcileDeliverables(
  confirmedRequirements: ConfirmedRequirement[],
  rawDeliverables: DeliverableItem[],
  unclearRequirements: UnclearRequirement[] = [],
  risks: ProjectRiskItem[] = []
): DeliverableItem[] {
  // Pure account ownership / verification / readiness preconditions (e.g. "Verified Merchant Account",
  // "Verified Email Account Ownership") are client prerequisites, NOT completed software deliverables.
  // Their requirement IDs are still attached as supporting evidence onto the matching integration deliverable.
  const isAccountOwnershipPreconditionText = (text: string): boolean => {
    const lower = text.toLowerCase();
    const mentionsAccountOwnership =
      /\b(?:verified|active|activated|existing|client[- ]?owned|own(?:s|ed|ership)?|approved?)\b[^.]{0,50}\b(?:merchant\s+account|email\s+account|sender\s+account|provider\s+account|account\s+ownership|api\s+credentials?|account)\b|\b(?:merchant\s+account|email\s+account|sender\s+account|provider\s+account)\s*(?:ownership|verification|readiness|status|access|approval|activation|setup)\b|\baccount\s+ownership\b/.test(
        lower
      );
    const mentionsSoftwareBuild =
      /\b(?:integration|processing|gateway\s+integration|checkout|notifications?|confirmations?|service\s+integration|webhook|portal|dashboard|module|feature|page|catalogue|catalog|ticketing|qr[- ]?code)\b/.test(
        lower
      );
    return mentionsAccountOwnership && !mentionsSoftwareBuild;
  };

  const isImplementationDeliverableReq = (req: ConfirmedRequirement): boolean => {
    if (req.isExclusion) return false;
    if (isAccountOwnershipPreconditionText(`${req.title} ${req.description}`)) {
      return false;
    }
    if (
      req.category === 'Budget & Acceptance' ||
      req.category === 'Timeline & Deadlines' ||
      req.category === 'Goal & Audience'
    ) {
      const text = `${req.title} ${req.supportingQuote}`;
      if (
        /\b(budget|cost|price|inr|usd|rupees?|₹|\$|deadline|launch|timeline|days?|weeks?|months?|before\s+[a-z]+|target\s+audience|approv|sign[- ]?off)\b/i.test(
          text
        )
      ) {
        return false;
      }
    }
    return true;
  };

  const accountOwnershipReqs = confirmedRequirements.filter(
    (req) => !req.isExclusion && isAccountOwnershipPreconditionText(`${req.title} ${req.description}`)
  );
  const implReqs = confirmedRequirements.filter(isImplementationDeliverableReq);
  const exclReqs = confirmedRequirements.filter((c) => c.isExclusion);
  const unresolvedContradictions = risks.filter(
    (r) => r.category === 'Contradictory Requirements' && r.status !== 'Resolved'
  );

  const isExcludedDeliverable = (d: DeliverableItem): boolean => {
    if (isAccountOwnershipPreconditionText(d.name)) {
      return true;
    }
    const text = `${d.name} ${d.description} ${d.supportingEvidence ?? ''}`;
    if (d.supportingEvidence && detectNegationCue(d.supportingEvidence)) {
      return true;
    }
    const delTokens = extractSpecificDomainTokens(text);
    for (const excl of exclReqs) {
      const negTopics = extractSpecificDomainTokens(
        `${excl.title} ${extractNegatedTopicTokens(excl.supportingQuote).join(' ')}`
      );
      if (negTopics.length > 0 && tokensOverlapStrong(negTopics, delTokens)) {
        return true;
      }
    }
    return false;
  };

  const matchesUnclearOrContradiction = (d: DeliverableItem): boolean => {
    const delTitleTokens = extractSpecificDomainTokens(d.name);
    if (delTitleTokens.length === 0) return false;

    // If a confirmed implementation requirement's title directly matches this deliverable's specific tokens, it is NOT unclear
    const directlyConfirmed = implReqs.some((req) => {
      const reqTitleTokens = extractSpecificDomainTokens(req.title);
      return reqTitleTokens.length > 0 && tokenSetsOverlap(delTitleTokens, reqTitleTokens) >= 1;
    });
    if (directlyConfirmed) return false;

    for (const u of unclearRequirements) {
      const uTitleTokens = extractSpecificDomainTokens(`${u.title} ${u.supportingQuote}`);
      if (uTitleTokens.length > 0 && tokensOverlapStrong(delTitleTokens, uTitleTokens)) {
        return true;
      }
    }
    for (const r of unresolvedContradictions) {
      const rTokens = extractSpecificDomainTokens(`${r.title} ${r.relatedRequirements.join(' ')}`);
      if (rTokens.length > 0 && tokensOverlapStrong(delTitleTokens, rTokens)) {
        return true;
      }
    }
    return false;
  };

  const matchImplementationReqs = (d: DeliverableItem): ConfirmedRequirement[] => {
    const scored = implReqs
      .map((req) => ({ req, score: scoreDeliverableToRequirementMatch(d, req) }))
      .filter((entry) => entry.score >= 5)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) return [];
    const topScore = scored[0].score;
    return scored
      .filter((entry) => entry.score >= Math.max(5, Math.floor(topScore * 0.8)))
      .slice(0, 2)
      .map((entry) => entry.req);
  };

  const reconciledConfirmed: DeliverableItem[] = [];
  const reconciledProposed: DeliverableItem[] = [];
  const coveredReqIds = new Set<string>();

  for (const d of rawDeliverables) {
    if (isExcludedDeliverable(d)) {
      continue;
    }

    if (matchesUnclearOrContradiction(d)) {
      reconciledProposed.push({
        ...d,
        status: 'proposed',
        linkedRequirementIds: [],
        linkedStableIds: [],
        supportingEvidence: null,
        evidenceVerified: false,
      });
      continue;
    }

    const matchedReqs = matchImplementationReqs(d);

    if (d.status === 'confirmed' && d.evidenceVerified && matchedReqs.length > 0) {
      const matchedIds = matchedReqs.map((r) => r.id);
      const matchedStableIds = matchedReqs
        .map((r) => r.stableId)
        .filter((s): s is string => Boolean(s));
      const primaryReq = matchedReqs[0];
      matchedIds.forEach((id) => coveredReqIds.add(id));
      reconciledConfirmed.push({
        ...d,
        status: 'confirmed',
        linkedRequirementIds: matchedIds,
        linkedStableIds: matchedStableIds,
        supportingEvidence: primaryReq.supportingQuote,
        evidenceSource: primaryReq.evidenceSource ?? primaryReq.quoteVerification.source ?? 'original_request',
        evidenceQuestionId: primaryReq.evidenceQuestionId ?? primaryReq.quoteVerification.sourceQuestionId,
      });
    } else if (d.status === 'confirmed') {
      // Unrequested / unlinked deliverable must NOT stay Confirmed -> downgrade to Proposed
      reconciledProposed.push({
        ...d,
        status: 'proposed',
        linkedRequirementIds: [],
        linkedStableIds: [],
        supportingEvidence: null,
        evidenceVerified: false,
      });
    } else {
      reconciledProposed.push({
        ...d,
        status: 'proposed',
        linkedRequirementIds: [],
        linkedStableIds: [],
      });
    }
  }

  // Guarantee 100% coverage: every confirmed implementation requirement maps to a Confirmed deliverable.
  // When a payment-methods-only requirement (e.g. "Accepted Payment Methods: UPI and Cash on Delivery only")
  // complements an existing confirmed ordering/checkout/booking deliverable, link it to that deliverable
  // instead of creating a redundant duplicate online-ordering deliverable!
  const ORDERING_CHECKOUT_RE = /\b(order(?:ing)?|checkout|cart|booking|purchas(?:e|ing))\b/i;

  for (const req of implReqs) {
    if (coveredReqIds.has(req.id)) continue;

    const reqDomain = classifyCanonicalRequirementDomain(`${req.title} ${req.description} ${req.supportingQuote}`);
    if (reqDomain === 'payment_methods') {
      const orderingDel = reconciledConfirmed.find((d) =>
        ORDERING_CHECKOUT_RE.test(`${d.name} ${d.description}`)
      );
      if (orderingDel) {
        coveredReqIds.add(req.id);
        if (!orderingDel.linkedRequirementIds.includes(req.id)) {
          orderingDel.linkedRequirementIds.push(req.id);
        }
        if (req.stableId) {
          orderingDel.linkedStableIds = Array.from(
            new Set([...(orderingDel.linkedStableIds ?? []), req.stableId])
          );
        }
        continue;
      }
    }

    coveredReqIds.add(req.id);
    reconciledConfirmed.push({
      id: 'D_AUTO',
      name: req.title,
      description: req.description,
      status: 'confirmed',
      linkedRequirementIds: [req.id],
      linkedStableIds: req.stableId ? [req.stableId] : [],
      supportingEvidence: req.supportingQuote,
      evidenceSource: req.evidenceSource ?? req.quoteVerification.source ?? 'original_request',
      evidenceQuestionId: req.evidenceQuestionId ?? req.quoteVerification.sourceQuestionId,
      evidenceVerified: req.quoteVerification.matchType !== 'unverified',
      checked: false,
    });
  }

  const classifyDeliverableOutcomeFamily = (
    name: string,
    description: string
  ): 'payment_processing' | 'email_notifications' | 'ordering_checkout' | null => {
    const nameLower = name.toLowerCase();
    const combinedLower = `${name} ${description}`.toLowerCase();
    const isPaymentOutcome =
      /\b(payment\s*(?:integration|processing|gateway|system|module|setup)|online\s+payments?|razorpay|stripe|paypal|payu|cashfree)\b/.test(
        nameLower
      ) &&
      !/\b(catalog(?:ue)?|contact|qr|ticket|email|notification|confirmation|admin|dashboard|blog|gallery|about|auth|login)\b/.test(
        nameLower
      );
    if (isPaymentOutcome) return 'payment_processing';

    const isEmailOutcome =
      /\b((?:automated\s+)?email\s*(?:integration|confirmations?|notifications?|service|delivery|system|module|setup)|transactional\s+email|resend|sendgrid|postmark|mailgun|amazon\s+ses|aws\s+ses)\b/.test(
        nameLower
      ) &&
      !/\b(payment|gateway|qr|ticket|catalog(?:ue)?|contact|admin|dashboard|blog|gallery|about|auth|login)\b/.test(
        nameLower
      );
    if (isEmailOutcome) return 'email_notifications';

    const isOrderingOutcome =
      ORDERING_CHECKOUT_RE.test(nameLower) &&
      !/\b(catalog(?:ue)?|contact|qr|ticket|email|notification|admin|dashboard|blog|gallery|about|gateway|razorpay|stripe|auth|login|payment)\b/.test(
        nameLower
      );
    if (isOrderingOutcome && !/\b(ticket\s+selection)\b/.test(combinedLower)) {
      return 'ordering_checkout';
    }
    return null;
  };

  // Deduplicate by normalized name, identical linkedRequirementIds + token overlap, OR overlapping
  // implementation-outcome families (Payment Integration + Online Payment Processing, Email Integration +
  // Automated Email Notifications, redundant Ordering/Checkout variants) while keeping genuinely distinct
  // modules (Product Catalogue, Contact Page, Ticket Selection, QR-Code Tickets, etc.) strictly separate.
  const dedupeList = (list: DeliverableItem[]): DeliverableItem[] => {
    const out: DeliverableItem[] = [];
    for (const item of list) {
      const normName = item.name.trim().toLowerCase();
      const itemSpec = extractSpecificDomainTokens(item.name);
      const itemFamily = classifyDeliverableOutcomeFamily(item.name, item.description);

      const existing = out.find((e) => {
        if (e.name.trim().toLowerCase() === normName) return true;
        const eFamily = classifyDeliverableOutcomeFamily(e.name, e.description);
        if (itemFamily && eFamily && itemFamily === eFamily) {
          return true;
        }
        const eSpec = extractSpecificDomainTokens(e.name);
        if (
          item.linkedRequirementIds.length > 0 &&
          e.linkedRequirementIds.length > 0 &&
          item.linkedRequirementIds.join(',') === e.linkedRequirementIds.join(',')
        ) {
          if (itemSpec.length === 0 || eSpec.length === 0 || tokenSetsOverlap(itemSpec, eSpec) >= 1) {
            return true;
          }
        }
        // Merge when one deliverable's specific tokens are a strict subset of the other's (min 2 shared tokens)
        if (itemSpec.length >= 2 && eSpec.length >= 2) {
          const overlap = tokenSetsOverlap(itemSpec, eSpec);
          if (overlap >= Math.min(itemSpec.length, eSpec.length)) {
            return true;
          }
        }
        return false;
      });
      if (existing) {
        existing.linkedRequirementIds = Array.from(
          new Set([...existing.linkedRequirementIds, ...item.linkedRequirementIds])
        );
        existing.linkedStableIds = Array.from(
          new Set([...(existing.linkedStableIds ?? []), ...(item.linkedStableIds ?? [])])
        );
        // Preserve richer/provider-specific details when merging overlapping outcomes
        const existingNamedProvider = /\b(razorpay|stripe|paypal|payu|cashfree|resend|sendgrid|postmark|mailgun|ses)\b/i.exec(
          `${existing.name} ${existing.description}`
        );
        const itemNamedProvider = /\b(razorpay|stripe|paypal|payu|cashfree|resend|sendgrid|postmark|mailgun|ses)\b/i.exec(
          `${item.name} ${item.description}`
        );
        if (itemNamedProvider && !existingNamedProvider) {
          const provider = itemNamedProvider[1];
          const formattedProvider =
            provider.toUpperCase() === 'SES'
              ? 'SES'
              : provider.charAt(0).toUpperCase() + provider.slice(1).toLowerCase();
          if (!existing.name.toLowerCase().includes(provider.toLowerCase())) {
            existing.name = `${existing.name} (${formattedProvider})`;
          }
          if (item.description && !existing.description.toLowerCase().includes(provider.toLowerCase())) {
            existing.description = `${existing.description.replace(/\.+$/, '')}. ${item.description}`;
          }
        } else if (existingNamedProvider && !itemNamedProvider && item.name.length > existing.name.length) {
          const provider = existingNamedProvider[1];
          const formattedProvider =
            provider.toUpperCase() === 'SES'
              ? 'SES'
              : provider.charAt(0).toUpperCase() + provider.slice(1).toLowerCase();
          if (!item.name.toLowerCase().includes(provider.toLowerCase())) {
            existing.name = `${item.name} (${formattedProvider})`;
          }
        }
        if (
          item.supportingEvidence &&
          existing.supportingEvidence &&
          !existing.supportingEvidence.toLowerCase().includes(item.supportingEvidence.toLowerCase())
        ) {
          existing.supportingEvidence = `${existing.supportingEvidence}; ${item.supportingEvidence}`;
        } else if (item.supportingEvidence && !existing.supportingEvidence) {
          existing.supportingEvidence = item.supportingEvidence;
          existing.evidenceSource = item.evidenceSource;
          existing.evidenceQuestionId = item.evidenceQuestionId;
        }
      } else {
        out.push({ ...item });
      }
    }
    return out;
  };

  const finalConfirmed = dedupeList(reconciledConfirmed);

  // Attach verified account-ownership preconditions (e.g. Verified Merchant Account -> Payment deliverable,
  // Verified Email Account Ownership -> Email deliverable) as linked requirement references without creating
  // separate software deliverables!
  for (const accReq of accountOwnershipReqs) {
    const accText = `${accReq.title} ${accReq.description} ${accReq.supportingQuote}`.toLowerCase();
    const targetFamily = /\b(merchant|payment|razorpay|stripe|paypal|payu|cashfree)\b/.test(accText)
      ? 'payment_processing'
      : /\b(email|mail|resend|sendgrid|postmark|mailgun|ses|sender)\b/.test(accText)
        ? 'email_notifications'
        : null;
    if (!targetFamily) continue;
    const parentDel = finalConfirmed.find(
      (d) => classifyDeliverableOutcomeFamily(d.name, d.description) === targetFamily
    );
    if (parentDel) {
      if (!parentDel.linkedRequirementIds.includes(accReq.id)) {
        parentDel.linkedRequirementIds.push(accReq.id);
      }
      if (accReq.stableId) {
        parentDel.linkedStableIds = Array.from(
          new Set([...(parentDel.linkedStableIds ?? []), accReq.stableId])
        );
      }
    }
  }

  // Remove any proposed deliverable that duplicates an already-confirmed deliverable
  const confirmedNameSet = new Set(finalConfirmed.map((d) => d.name.trim().toLowerCase()));
  const confirmedFamilySet = new Set(
    finalConfirmed
      .map((d) => classifyDeliverableOutcomeFamily(d.name, d.description))
      .filter((f): f is NonNullable<typeof f> => Boolean(f))
  );
  const finalProposed = dedupeList(reconciledProposed).filter((p) => {
    if (confirmedNameSet.has(p.name.trim().toLowerCase())) return false;
    const pf = classifyDeliverableOutcomeFamily(p.name, p.description);
    if (pf && confirmedFamilySet.has(pf)) return false;
    return true;
  });

  const usedDelStableIds = new Set<string>();
  return [...finalConfirmed, ...finalProposed].map((item, idx) => {
    const baseKey = item.linkedStableIds && item.linkedStableIds.length > 0
      ? `del:${item.status}:${item.linkedStableIds.join(',')}:${item.name}`
      : `del:${item.status}:${item.name}`;
    let stableId = item.stableId;
    if (!stableId || usedDelStableIds.has(stableId)) {
      let candidate = `DEL-${fnv1aHex4(baseKey)}`;
      let suffix = 2;
      while (usedDelStableIds.has(candidate)) {
        candidate = `DEL-${fnv1aHex4(`${baseKey}#${suffix++}`)}`;
      }
      stableId = candidate;
    }
    usedDelStableIds.add(stableId);
    return {
      ...item,
      id: `D${idx + 1}`,
      stableId,
    };
  });
}

const QUESTION_META_TOKEN_RE =
  /^(conflict|conflicting|conflicts|contradict|contradiction|contradictions|contradictory|contradicts|resolve|resolving|resolved|resolution|decide|deciding|decision|decisions|clarification|specify|determine|like|prefer|preferred|instructions|instruction|include|includes|included|including|exclude|excludes|excluded|excluding|omit|omits|omitted|prior|original|either|both|whether|clarify|clarifying|confirm|confirming|states|stated|requests|request|asks|mentioned|mentions|wants|want|needs|need|should|must|version|phase|scope|requirements|requirement|website|app|project|system|feature|features|functionality|functionalities|section|sections|module|modules|component|components|regarding|completely|final|your|our|their|this|that|these|those|from|into|with|about|core|main|general|functional|pages|page|content|design|contains|contain|statements|statement|please|given|can|you|could|would|will|have|required|needed|keep|remove|defer|deferred|later|initial|launch|release|part|v1|add|adding|added|build|building|built|still|definitely)$/;

const DETAIL_FOLLOWUP_QUESTION_RE =
  /\b(how\s+many|how\s+often|who\s+(?:will|writes?|manages?|provides?|owns?|approves?)|what\s+(?:types?|categories|format|topics?|platform|provider|gateway|budget|date|deadline|colou?rs?|style|pages?|frequency)|which\s+(?:provider|gateway|platform|pages?|methods?|categories))\b/i;

const BINARY_SCOPE_DECISION_RE =
  /\b(conflict|contradict|both\s+requests?\s+and\s+excludes?|both\s+.{1,35}\s+and\s+(?:not\s+|exclude)|include[d]?\s+(?:.{1,25}\s+)?or\s+(?:exclude[d]?|omit|remove|not\s+include)|included\s+or\s+excluded|should\s+(?:the\s+\w+\s+|we\s+|this\s+\w+\s+)?(?:have|include|add|build|contain|support|keep|exclude|omit)|do\s+you\s+(?:want|need|require)\s+(?:a|an|the)?|is\s+(?:a|an|the)?\s*[\w\s-]{2,28}\s+(?:required|needed|included|excluded|in\s+scope|part\s+of|must[- ]?have)|whether\s+(?:a|an|the|to\s+include|to\s+add|to\s+have|to\s+exclude)|confirm\s+whether|clarify\s+whether)\b/i;

function extractQuestionScopeTopics(text: string): string[] {
  return extractSpecificDomainTokens(text).filter((t) => !QUESTION_META_TOKEN_RE.test(t));
}

const HOSTING_DEPLOYMENT_TOPIC_RE =
  /\b(host|hosting|deploy|deployment|domain|cloud\s+provider|server\s+infrastructure|shared\s+hosting|vps|vercel|netlify|render|aws|digitalocean|godaddy)\b/i;

const OVERALL_PROJECT_BUDGET_ASK_RE =
  /\b(?:overall|total|approved|confirmed|project|development|allocated)\s+(?:project\s+)?budget(?:\s+(?:amount|range|cap|ceiling|limit))?\b|\bbudget\s+(?:amount|range|cap|ceiling|limit)\s+for\s+(?:this|the)\s+project\b|\bwhat\s+is\s+(?:your|the)\s+(?:project\s+)?budget\s*(?:range\s*)?for\s+(?:this|the)\s+project\b/i;

/**
 * Returns true when source text explicitly states a numeric budget amount or range
 * (e.g. "INR 40,000", "$1,500-$2,500", "Rs. 25k"). Subjective cost phrases such as
 * "low-cost hosting" or "affordable" return false.
 */
export function hasExplicitBudgetAmountOrRange(text: string): boolean {
  return /(\$|₹|€|£|rs\.?|inr|usd)\s*\d|\b\d[\d,.]*\s*(?:k|lakh|lakhs|cr|crore|crores|thousand|million|dollars?|rupees?|inr|usd)\b|\bbudget\s*(?:is|of|around|approx(?:imately)?|capped\s+at|under|within|up\s+to|between|:)\s*(?:inr|usd|rs\.?|\$|₹)?\s*\d/i.test(
    text
  );
}

/**
 * Returns true ONLY when a clarification question directly asks for the project's
 * budget amount, budget range, cap, or spending limit. Low-cost hosting questions
 * and generic subjective-wording questions (e.g. "what does low-cost hosting mean?")
 * return false so they can never substitute for or replace a missing budget question.
 */
export function isDirectBudgetAmountOrRangeQuestion(
  qOrText: Pick<ClientQuestion, 'question' | 'relatedTopic'> | string
): boolean {
  const questionOnly = typeof qOrText === 'string' ? qOrText : qOrText.question;
  const combined =
    typeof qOrText === 'string' ? qOrText : `${qOrText.relatedTopic} ${qOrText.question}`;
  const qLower = questionOnly.toLowerCase();
  const combinedLower = combined.toLowerCase();

  // A hosting / low-cost hosting question must never satisfy or replace the overall budget question
  if (
    HOSTING_DEPLOYMENT_TOPIC_RE.test(combinedLower) &&
    !OVERALL_PROJECT_BUDGET_ASK_RE.test(qLower)
  ) {
    return false;
  }

  if (
    /\b(?:hosting|server|cloud|domain)\s+(?:budget|cost|price|pricing|fee|tier|plan)\b/i.test(
      qLower
    ) &&
    !OVERALL_PROJECT_BUDGET_ASK_RE.test(qLower)
  ) {
    return false;
  }

  if (
    /\b(budget(?:\s+(?:amount|range|cap|ceiling|limit|allocation|figure|estimate|bracket))?|price\s+range|cost\s+range|spending\s+(?:limit|cap|range)|total\s+(?:project\s+)?(?:cost|budget))\b/i.test(
      qLower
    )
  ) {
    if (
      /\bwhat\s+(?:do\s+you\s+mean|does|specific,?\s+measurable\s+criteria)\b/i.test(qLower) &&
      !/\b(amount|range|cap|ceiling|limit|figure|inr|usd|rupees?|dollars?|₹|\$)\b/i.test(qLower)
    ) {
      return false;
    }
    return true;
  }

  if (
    /\bhow\s+much\b[^?.]{0,35}\b(?:budget|spend|allocate|invest|available\s+for\s+(?:this|the)\s+project)\b/i.test(
      qLower
    )
  ) {
    return true;
  }

  if (
    /\bbudget\b/i.test(combinedLower) &&
    /\b(amount|range|cap|ceiling|limit|figure|inr|usd|rupees?|dollars?|₹|\$)\b/i.test(qLower)
  ) {
    return true;
  }

  return false;
}

/**
 * Classifies a clarification question into a canonical decision intent key so duplicate
 * questions about the exact same underlying decision merge cleanly while distinct
 * decisions (e.g. budget vs timeline, inclusion vs content frequency, payment vs email provider,
 * and low-cost hosting vs overall project budget) stay separate.
 */
export function classifyQuestionDecisionKey(
  q: ClientQuestion,
  activeContradictionTopics: Set<string> = new Set()
): string | null {
  const combined = `${q.relatedTopic} ${q.question}`.toLowerCase();
  const qLower = q.question.toLowerCase();
  const isHostingQuestion = HOSTING_DEPLOYMENT_TOPIC_RE.test(combined);
  const isDirectBudgetAsk = isDirectBudgetAmountOrRangeQuestion(q);

  if (q.decisionKey) {
    if (q.decisionKey === 'decision:budget' && !isDirectBudgetAsk && isHostingQuestion) {
      return 'decision:hosting';
    }
    return q.decisionKey;
  }

  const isDetailFollowUp = DETAIL_FOLLOWUP_QUESTION_RE.test(qLower);

  // 1. Active contradiction scope decisions take highest priority (e.g. blog conflict)
  // Never let an active contradiction topic hijack a direct overall budget amount/range question.
  if (!isDetailFollowUp && !isDirectBudgetAsk) {
    const scopeTopics = extractContradictionSubjectTokens(`${q.relatedTopic} ${q.question}`);
    const matchingActiveContradiction = scopeTopics.find((t) =>
      activeContradictionTopics.has(t)
    );
    if (matchingActiveContradiction) {
      return `scope_decision:${matchingActiveContradiction}`;
    }
  }

  // 2. Distinct canonical planning decisions (kept strictly separate across areas)
  const hasContentDelivery =
    /\b(event\s+details?|content|copy|photos?|images?|media\s+assets?|visual\s+assets?|product\s+(?:details?|list|catalog)|descriptions?|spreadsheets?)\b.*\b(provid(?:e|ed|ing)|deliver(?:y|ed|ing)?|when|date|timeline|suppl(?:y|ied)|ready|share|send)\b|\b(when\b|by\s+when|delivery\s+date|anticipate|expect|provid(?:e|ed|ing)|deliver(?:y|ed|ing)?|suppl(?:y|ied)|share)\b.*\b(event\s+details?|event\s+content|content\s+assets?|copy|photos?|images?|media\s+assets?|visual\s+assets?|assets?|spreadsheets?)\b/i.test(
      combined
    );
  if (hasContentDelivery) {
    return 'decision:content_delivery';
  }

  const hasBudget =
    isDirectBudgetAsk ||
    (!isHostingQuestion &&
      /\b(budget|cost|price|pricing|spend|inr|usd|rupees?|₹|\$)\b/.test(combined));
  const hasTimeline = /\b(deadline|timeline|launch\s+date|target\s+launch|target\s+date|two\s+days|days?|weeks?|months?|asap|schedule|timeframe)\b/.test(combined);
  if (hasBudget && hasTimeline) return 'decision:budget_timeline';
  if (hasBudget && !hasTimeline) return 'decision:budget';
  if (hasTimeline && !hasBudget) return 'decision:timeline';

  const PAYMENT_PROVIDER_RE =
    /\b(payment\s*(?:gateways?|providers?|processors?|integration(?:\s+strateg(?:y|ies))?|solutions?|services?|vendors?|partners?)|checkout\s*(?:gateways?|providers?|processors?)|razorpay|stripe|paypal|payu|cashfree|instamojo|phonepe\s+gateway)\b/;
  const PAYMENT_METHODS_RE =
    /\b(payment\s*(?:methods?|modes?|options?|types?|channels?)|accepted\s+payments?|how\s+(?:should|will)\s+customers?\s+pay|upi|cash\s+on\s+delivery|checkout\s+payment|credit\s+cards?|debit\s+cards?)\b/;
  const qHasPaymentProvider = PAYMENT_PROVIDER_RE.test(qLower);
  const qHasPaymentMethodsOnly = PAYMENT_METHODS_RE.test(qLower);
  const hasPaymentProvider = PAYMENT_PROVIDER_RE.test(combined);
  const hasPaymentMethodsOnly = PAYMENT_METHODS_RE.test(combined);
  const hasEmailProvider =
    /\b((?:email|sms|messaging)\s*(?:services?|providers?|gateways?|confirmations?|notifications?)|sendgrid|ses|mailgun|resend|postmark)\b/.test(
      combined
    );
  const hasDelivery = /\b(delivery|shipping|pick[- ]?up|pickup|courier|logistics)\b/.test(
    combined.replace(/\bcash\s+on\s+delivery\b/g, ' ')
  );
  const isPrimaryDeliveryAsk = hasDelivery && !hasPaymentProvider && !hasPaymentMethodsOnly;
  if (qHasPaymentMethodsOnly && !qHasPaymentProvider && !hasEmailProvider && !isPrimaryDeliveryAsk) {
    return 'decision:payment_methods';
  }
  if (hasPaymentProvider && !hasEmailProvider && !isPrimaryDeliveryAsk) return 'decision:payment_provider';
  if (hasPaymentMethodsOnly && !hasPaymentProvider && !hasEmailProvider && !isPrimaryDeliveryAsk) return 'decision:payment_methods';
  if (hasEmailProvider && !hasPaymentProvider && !hasPaymentMethodsOnly) return 'decision:email_provider';
  if (isPrimaryDeliveryAsk) return 'decision:delivery';

  const hasHostingKeyword = /\b(host|hosting|deploy|deployment|cloud\s+provider|server\s+infrastructure)\b/.test(
    combined
  );
  const hasExplicitEcommerceWord = /\b(e-?commerce\s+platforms?|storefront\s+platforms?)\b/.test(
    combined
  );
  const hasEcommercePlatform =
    hasExplicitEcommerceWord ||
    (!hasHostingKeyword &&
      /\b(technology\s+stack|tech\s+stack|shopify|woocommerce|magento|custom\s+build|platform\s+selection)\b/.test(
        combined
      ));
  if (hasEcommercePlatform && !hasPaymentProvider) {
    return 'decision:ecommerce_platform';
  }
  if (/\b(host|hosting|domain|deploy|deployment|maintenance|updates?\s+after\s+launch|web\s+or\s+mobile|ios|android|target\s+platform|device\s+support)\b/.test(combined)) {
    return 'decision:hosting';
  }
  if (/\b(target\s+audience|target\s+users?|who\s+(?:are|is)\s+the\s+(?:target\s+)?(?:audience|users?|customers?)|expected\s+user\s+(?:scale|volume|base))\b/.test(combined)) {
    return 'decision:target_audience';
  }
  if (/\b(accept(?:ance)?\s+criteria|definition\s+of\s+done|final\s+approval|sign[- ]?off|who\s+approves)\b/.test(combined)) {
    return 'decision:approval';
  }
  if (/\b(revision\s+rounds?|unlimited\s+revisions?|change[- ]?request)\b/.test(combined)) {
    return 'decision:revisions';
  }

  // 3. Generic binary include-vs-exclude scope decisions for specific features
  if (!isDetailFollowUp) {
    const scopeTopics = extractQuestionScopeTopics(`${q.relatedTopic} ${q.question}`);
    if (BINARY_SCOPE_DECISION_RE.test(combined) && scopeTopics.length > 0) {
      const primaryTopic = scopeTopics[0];
      if (
        !/^(budget|cost|price|deadline|timeline|schedule|host|hosting|domain|payment|gateway|email|sms|provider|delivery|shipping|approval|revision|revisions|concrete|target|launch|date)$/.test(
          primaryTopic
        )
      ) {
        return `scope_decision:${primaryTopic}`;
      }
    }
  }

  return null;
}

function parseQuestionNumber(id: string | undefined): number {
  if (!id) return 0;
  const m = /^Q(\d+)$/i.exec(id.trim());
  return m ? Number(m[1]) : 0;
}

function matchPreviousQuestion(
  q: ClientQuestion,
  previousQuestions: PreviousQuestionRef[],
  assignedDisplayIds: Set<string>,
  retiredDisplayIds: Set<string>,
  activeContradictionTopics: Set<string>
): PreviousQuestionRef | undefined {
  if (previousQuestions.length === 0) return undefined;

  const isEligible = (prev: PreviousQuestionRef): boolean =>
    Boolean(prev.id) &&
    !retiredDisplayIds.has(prev.id) &&
    !assignedDisplayIds.has(prev.id);

  // 1. Exact stableId match (strongest, immune to reordering and text edits)
  if (q.stableId) {
    const byStable = previousQuestions.find(
      (p) => isEligible(p) && p.stableId && p.stableId === q.stableId
    );
    if (byStable) return byStable;
  }

  // 2. Canonical decisionKey match (e.g., decision:budget, decision:email_provider)
  const qDecisionKey = q.decisionKey ?? classifyQuestionDecisionKey(q, activeContradictionTopics);
  if (qDecisionKey) {
    const byDecisionKey = previousQuestions.find((p) => {
      if (!isEligible(p)) return false;
      const pKey =
        p.decisionKey ??
        classifyQuestionDecisionKey(
          {
            id: p.id,
            stableId: p.stableId,
            question: p.question,
            priority: 'Medium',
            relatedItemIds: [],
            relatedTopic: p.relatedTopic,
            whyItMatters: '',
          },
          activeContradictionTopics
        );
      return pKey === qDecisionKey;
    });
    if (byDecisionKey) return byDecisionKey;
  }

  // 3. Shared relatedRiskStableIds or relatedRequirementStableIds
  if (q.relatedRiskStableIds && q.relatedRiskStableIds.length > 0) {
    const byRiskStable = previousQuestions.find(
      (p) =>
        isEligible(p) &&
        p.relatedRiskStableIds?.some((sid) => q.relatedRiskStableIds?.includes(sid))
    );
    if (byRiskStable) return byRiskStable;
  }
  if (q.relatedRequirementStableIds && q.relatedRequirementStableIds.length > 0) {
    const byReqStable = previousQuestions.find(
      (p) =>
        isEligible(p) &&
        p.relatedRequirementStableIds?.some((sid) => q.relatedRequirementStableIds?.includes(sid))
    );
    if (byReqStable) return byReqStable;
  }

  // 4. Exact question text or strong domain-token match
  const qNorm = q.question.trim().toLowerCase();
  const byExactText = previousQuestions.find(
    (p) => isEligible(p) && p.question.trim().toLowerCase() === qNorm
  );
  if (byExactText) return byExactText;

  const qSpec = extractSpecificDomainTokens(`${q.relatedTopic} ${q.question}`);
  if (qSpec.length >= 2) {
    const byTokens = previousQuestions.find((p) => {
      if (!isEligible(p)) return false;
      const pSpec = extractSpecificDomainTokens(`${p.relatedTopic} ${p.question}`);
      if (pSpec.length < 2) return false;
      const overlap = tokenSetsOverlap(qSpec, pSpec);
      return overlap >= 2 && overlap / Math.min(qSpec.length, pSpec.length) >= 0.65;
    });
    if (byTokens) return byTokens;
  }

  return undefined;
}

/**
 * Deduplicates clarification questions addressing the same underlying decision across
 * standard requirement questions, downgraded Gate 3/4 questions, and risk questions,
 * while never merging genuinely distinct decisions and filtering out already-resolved
 * questions from decisive submitted answers.
 */
export function deduplicateClientQuestions(
  questions: ClientQuestion[],
  submittedAnswers: ClarificationAnswer[] = [],
  exclusions: ConfirmedRequirement[] = [],
  risks: ProjectRiskItem[] = [],
  questionIdContext?: QuestionIdContext
): ClientQuestion[] {
  const priorityRank: Record<'High' | 'Medium' | 'Low', number> = {
    High: 0,
    Medium: 1,
    Low: 2,
  };

  // Collect concrete feature topics from active Contradictory Requirements risks AND any
  // contradiction-phrased questions (never generic interrogatives like "what", "cannot", "customer").
  const CONTRADICTION_TOPIC_NON_FEATURES = new Set([
    'what', 'which', 'where', 'when', 'who', 'whom', 'how', 'why', 'since',
    'customer', 'customers', 'user', 'users', 'client', 'clients',
    'dependency', 'dependencies', 'conflict', 'conflicting', 'contradict', 'contradiction',
    'risk', 'risks', 'process', 'preferred', 'method', 'approach', 'initial',
  ]);
  const activeContradictionTopics = new Set<string>();
  for (const r of risks) {
    if (r.category === 'Contradictory Requirements' && r.status !== 'Resolved') {
      for (const tok of extractContradictionSubjectTokens(`${r.title} ${r.relatedRequirements.join(' ')}`)) {
        if (!CONTRADICTION_TOPIC_NON_FEATURES.has(tok)) {
          activeContradictionTopics.add(tok);
        }
      }
    }
  }
  for (const q of questions) {
    if (
      /\b(conflict|contradict|both\s+requests?\s+and\s+excludes?|included\s+or\s+excluded)\b/i.test(
        `${q.relatedTopic} ${q.question}`
      )
    ) {
      for (const tok of extractContradictionSubjectTokens(`${q.relatedTopic} ${q.question}`)) {
        if (!CONTRADICTION_TOPIC_NON_FEATURES.has(tok)) {
          activeContradictionTopics.add(tok);
        }
      }
    }
  }

  const decisiveAnswers = submittedAnswers.filter(
    (a) =>
      a.status === 'answered' &&
      a.answerText.trim().length > 0 &&
      !isVagueOrUndecidedClarificationAnswer(a.answerText)
  );

  // Determine which canonical domains have been decisively confirmed across ALL submitted answers
  const confirmedDomainsAcrossDecisiveAnswers = new Set<string>();
  for (const ans of decisiveAnswers) {
    for (const d of extractConfirmedDomainsFromAnswer(ans)) {
      confirmedDomainsAcrossDecisiveAnswers.add(d);
    }
    const fakeAnsQ: ClientQuestion = {
      id: ans.questionId,
      stableId: ans.questionStableId,
      decisionKey: ans.decisionKey,
      question: ans.questionText,
      priority: 'Medium',
      relatedItemIds: [],
      relatedTopic: ans.relatedTopic,
      whyItMatters: '',
    };
    const ansKey = classifyQuestionDecisionKey(fakeAnsQ, activeContradictionTopics);
    const ansUnres = extractUnresolvedDecisionDomains(ans.answerText);
    if (ansKey === 'decision:budget' && !ansUnres.includes('budget')) {
      confirmedDomainsAcrossDecisiveAnswers.add('budget');
    }
    if (ansKey === 'decision:timeline' && !ansUnres.includes('timeline')) {
      confirmedDomainsAcrossDecisiveAnswers.add('timeline');
    }
  }

  // Filter out questions asking to include unambiguous exclusions OR already decisively answered,
  // and narrow compound budget+timeline questions when only one half has been answered.
  const activeQuestions: ClientQuestion[] = [];
  for (const rawQ of questions) {
    let q = rawQ;
    if (exclusions.some((excl) => questionAsksToIncludeExclusion(q.question, excl))) {
      continue;
    }

    let qKey = classifyQuestionDecisionKey(q, activeContradictionTopics);

    // Handle compound budget + timeline questions cleanly across partial or complete answers
    if (qKey === 'decision:budget_timeline') {
      const budgetAnswered = confirmedDomainsAcrossDecisiveAnswers.has('budget');
      const timelineAnswered = confirmedDomainsAcrossDecisiveAnswers.has('timeline');
      if (budgetAnswered && timelineAnswered) {
        continue;
      }
      if (budgetAnswered && !timelineAnswered) {
        q = {
          ...q,
          question: 'What is the target launch date or expected delivery timeline for this project?',
          relatedTopic: 'Timeline & Deadlines',
          decisionKey: 'decision:timeline',
        };
        qKey = 'decision:timeline';
      } else if (timelineAnswered && !budgetAnswered) {
        q = {
          ...q,
          question: 'What is the overall project budget amount or range for this project?',
          relatedTopic: 'Budget',
          decisionKey: 'decision:budget',
        };
        qKey = 'decision:budget';
      }
    }

    const qSpec = extractSpecificDomainTokens(`${q.relatedTopic} ${q.question}`);

    const alreadyDecisivelyAnswered = decisiveAnswers.some((ans) => {
      const fakeAnsQ: ClientQuestion = {
        id: ans.questionId,
        stableId: ans.questionStableId,
        decisionKey: ans.decisionKey,
        question: ans.questionText,
        priority: 'Medium',
        relatedItemIds: [],
        relatedTopic: ans.relatedTopic,
        whyItMatters: '',
      };
      const ansKey = classifyQuestionDecisionKey(fakeAnsQ, activeContradictionTopics);
      const ansUnresolved = extractUnresolvedDecisionDomains(ans.answerText);
      const ansConfirmed = extractConfirmedDomainsFromAnswer(ans);
      // Never suppress a follow-up payment gateway question unless the answer actually specified a gateway/manual QR/exclusion
      if (
        qKey === 'decision:payment_provider' &&
        (!answerSpecifiesPaymentIntegrationStrategy(ans.answerText) ||
          ansUnresolved.includes('payment_provider'))
      ) {
        return false;
      }
      // Never suppress an e-commerce platform question unless the answer actually selected a platform
      if (
        qKey === 'decision:ecommerce_platform' &&
        (!detectPaymentSemantics(ans.answerText).hasPlatformSelected ||
          ansUnresolved.includes('ecommerce_platform'))
      ) {
        return false;
      }
      // Never suppress a question whose canonical domain was explicitly left unresolved in this answer
      if (
        (qKey === 'decision:hosting' &&
          (ansUnresolved.includes('hosting_platform') || ansUnresolved.includes('domain_ownership'))) ||
        (qKey === 'decision:email_provider' && ansUnresolved.includes('email_provider')) ||
        (qKey === 'decision:timeline' && ansUnresolved.includes('timeline')) ||
        (qKey === 'decision:budget' && ansUnresolved.includes('budget'))
      ) {
        return false;
      }
      if (qKey === 'decision:budget' && ansConfirmed.includes('budget')) return true;
      if (qKey === 'decision:timeline' && ansConfirmed.includes('timeline')) return true;
      if (ans.questionStableId && q.stableId && ans.questionStableId === q.stableId) {
        return true;
      }
      if (qKey && ansKey) {
        if (qKey === ansKey) return true;
        // Two explicitly distinct canonical decisions (e.g., email_provider vs payment_provider)
        // must NEVER suppress each other through generic shared words like "Dependency Risks" or "provider"!
        if (qKey.startsWith('decision:') && ansKey.startsWith('decision:')) {
          return false;
        }
      }
      if (q.question.trim().toLowerCase() === ans.questionText.trim().toLowerCase()) {
        return true;
      }
      if (qKey?.startsWith('scope_decision:')) {
        const topic = qKey.slice('scope_decision:'.length);
        const ansScopeTokens = extractQuestionScopeTopics(`${ans.relatedTopic} ${ans.questionText}`);
        const ansSubjTokens = extractContradictionSubjectTokens(ans.answerText);
        const qSubjTokens = extractContradictionSubjectTokens(`${ans.relatedTopic} ${ans.questionText}`);
        const topicMatchesAnswer =
          (ansSubjTokens.length > 0
            ? contradictionTokensAligned([topic], ansSubjTokens)
            : ansScopeTokens.includes(topic) || contradictionTokensAligned([topic], qSubjTokens));
        if (topicMatchesAnswer && !DETAIL_FOLLOWUP_QUESTION_RE.test(ans.questionText)) {
          return true;
        }
      }
      const ansSpec = extractSpecificDomainTokens(`${ans.relatedTopic} ${ans.questionText}`);
      return (
        qSpec.length >= 2 &&
        ansSpec.length >= 2 &&
        tokenSetsOverlap(qSpec, ansSpec) >= Math.min(3, Math.min(qSpec.length, ansSpec.length))
      );
    });

    if (!alreadyDecisivelyAnswered) {
      activeQuestions.push(q);
    }
  }

  // Eliminate redundant compound budget+timeline questions whenever atomic budget and/or
  // timeline questions already exist: transfer the compound question's risk links & priority
  // onto the atomic question(s) and narrow or drop the compound duplicate!
  const hasAtomicBudgetQ = activeQuestions.some(
    (q) => classifyQuestionDecisionKey(q, activeContradictionTopics) === 'decision:budget'
  );
  const hasAtomicTimelineQ = activeQuestions.some(
    (q) => classifyQuestionDecisionKey(q, activeContradictionTopics) === 'decision:timeline'
  );
  const normalizedActiveQuestions: ClientQuestion[] = [];
  const compoundRiskCarryForBudget: ClientQuestion[] = [];
  const compoundRiskCarryForTimeline: ClientQuestion[] = [];

  for (const q of activeQuestions) {
    const qKey = classifyQuestionDecisionKey(q, activeContradictionTopics);
    if (qKey === 'decision:budget_timeline' && (hasAtomicBudgetQ || hasAtomicTimelineQ)) {
      if (hasAtomicBudgetQ && hasAtomicTimelineQ) {
        compoundRiskCarryForBudget.push(q);
        compoundRiskCarryForTimeline.push(q);
        continue;
      }
      if (hasAtomicBudgetQ && !hasAtomicTimelineQ) {
        compoundRiskCarryForBudget.push(q);
        normalizedActiveQuestions.push({
          ...q,
          question: 'What is the target launch date or expected delivery timeline for this project?',
          relatedTopic: 'Timeline & Deadlines',
          decisionKey: 'decision:timeline',
        });
        continue;
      }
      if (hasAtomicTimelineQ && !hasAtomicBudgetQ) {
        compoundRiskCarryForTimeline.push(q);
        normalizedActiveQuestions.push({
          ...q,
          question: 'What is the overall project budget amount or range for this project?',
          relatedTopic: 'Budget',
          decisionKey: 'decision:budget',
        });
        continue;
      }
    }
    normalizedActiveQuestions.push(q);
  }

  const attachCarriedRiskLinks = (target: ClientQuestion, carried: ClientQuestion[]): ClientQuestion => {
    if (carried.length === 0) return target;
    let bestPriority = target.priority;
    const itemIds = new Set(target.relatedItemIds);
    const reqStableIds = new Set(target.relatedRequirementStableIds ?? []);
    const riskIds = new Set([
      ...(target.relatedRiskIds ?? []),
      ...(target.relatedRiskId ? [target.relatedRiskId] : []),
    ]);
    const riskStableIds = new Set(target.relatedRiskStableIds ?? []);
    for (const c of carried) {
      if (priorityRank[c.priority] < priorityRank[bestPriority]) {
        bestPriority = c.priority;
      }
      for (const id of c.relatedItemIds) itemIds.add(id);
      for (const sid of c.relatedRequirementStableIds ?? []) reqStableIds.add(sid);
      for (const rid of [...(c.relatedRiskIds ?? []), ...(c.relatedRiskId ? [c.relatedRiskId] : [])]) {
        riskIds.add(rid);
      }
      for (const rsid of c.relatedRiskStableIds ?? []) riskStableIds.add(rsid);
    }
    const riskIdArr = Array.from(riskIds);
    const riskStableArr = Array.from(riskStableIds);
    const reqStableArr = Array.from(reqStableIds);
    return {
      ...target,
      priority: bestPriority,
      sourceType: riskIdArr.length > 0 ? 'risk' : target.sourceType,
      relatedItemIds: Array.from(itemIds),
      relatedRequirementStableIds: reqStableArr.length > 0 ? reqStableArr : undefined,
      relatedRiskId: target.relatedRiskId ?? riskIdArr[0],
      relatedRiskIds: riskIdArr.length > 0 ? riskIdArr : undefined,
      relatedRiskStableIds: riskStableArr.length > 0 ? riskStableArr : undefined,
    };
  };

  const merged: ClientQuestion[] = [];
  const keyToIndex = new Map<string, number>();

  for (const rawActiveQ of normalizedActiveQuestions) {
    const decisionKey = classifyQuestionDecisionKey(rawActiveQ, activeContradictionTopics);
    const q =
      decisionKey === 'decision:budget'
        ? attachCarriedRiskLinks(rawActiveQ, compoundRiskCarryForBudget)
        : decisionKey === 'decision:timeline'
          ? attachCarriedRiskLinks(rawActiveQ, compoundRiskCarryForTimeline)
          : rawActiveQ;
    let existingIdx: number | undefined = decisionKey ? keyToIndex.get(decisionKey) : undefined;

    if (existingIdx === undefined) {
      const qNorm = q.question.trim().toLowerCase();
      const qSpec = extractSpecificDomainTokens(`${q.relatedTopic} ${q.question}`);

      const foundIdx = merged.findIndex((m) => {
        if (m.stableId && q.stableId && m.stableId === q.stableId) return true;
        if (m.question.trim().toLowerCase() === qNorm) return true;
        const mKey = m.decisionKey ?? classifyQuestionDecisionKey(m, activeContradictionTopics);
        // Never merge two questions that have DIFFERENT explicit canonical keys (e.g., budget vs timeline)
        if (decisionKey && mKey && decisionKey !== mKey) return false;
        // Never merge a detail follow-up question with a binary scope-inclusion question
        if (
          DETAIL_FOLLOWUP_QUESTION_RE.test(q.question) !==
          DETAIL_FOLLOWUP_QUESTION_RE.test(m.question)
        ) {
          return false;
        }
        const mSpec = extractSpecificDomainTokens(`${m.relatedTopic} ${m.question}`);
        if (qSpec.length >= 2 && mSpec.length >= 2) {
          const overlap = tokenSetsOverlap(qSpec, mSpec);
          const minLen = Math.min(qSpec.length, mSpec.length);
          if (overlap >= 2 && overlap / minLen >= 0.65) {
            return true;
          }
        }
        return false;
      });
      if (foundIdx !== -1) {
        existingIdx = foundIdx;
      }
    }

    if (existingIdx !== undefined) {
      const existing = merged[existingIdx];
      const qMentionsConflict = /\b(conflict|contradict|both\s+.+\s+and|included\s+or\s+excluded)\b/i.test(
        q.question
      );
      const existingMentionsConflict = /\b(conflict|contradict|both\s+.+\s+and|included\s+or\s+excluded)\b/i.test(
        existing.question
      );
      const qIsDirectBudget = isDirectBudgetAmountOrRangeQuestion(q);
      const exIsDirectBudget = isDirectBudgetAmountOrRangeQuestion(existing);
      const budgetPreferenceWins =
        decisionKey === 'decision:budget' && qIsDirectBudget && !exIsDirectBudget;
      const keepExistingOverNonBudget =
        decisionKey === 'decision:budget' && exIsDirectBudget && !qIsDirectBudget;
      const keepNewText =
        !keepExistingOverNonBudget &&
        (budgetPreferenceWins ||
          (qMentionsConflict && !existingMentionsConflict) ||
          (q.sourceType === 'risk' && existing.sourceType !== 'risk' && !existingMentionsConflict) ||
          priorityRank[q.priority] < priorityRank[existing.priority]);

      const combinedRiskIds = Array.from(
        new Set([
          ...(existing.relatedRiskIds ?? []),
          ...(existing.relatedRiskId ? [existing.relatedRiskId] : []),
          ...(q.relatedRiskIds ?? []),
          ...(q.relatedRiskId ? [q.relatedRiskId] : []),
        ])
      );
      const combinedRiskStableIds = Array.from(
        new Set([
          ...(existing.relatedRiskStableIds ?? []),
          ...(q.relatedRiskStableIds ?? []),
        ])
      );
      const combinedReqStableIds = Array.from(
        new Set([
          ...(existing.relatedRequirementStableIds ?? []),
          ...(q.relatedRequirementStableIds ?? []),
        ])
      );

      merged[existingIdx] = {
        ...existing,
        stableId: existing.stableId ?? q.stableId,
        question: keepNewText ? q.question : existing.question,
        priority:
          priorityRank[q.priority] < priorityRank[existing.priority]
            ? q.priority
            : existing.priority,
        relatedItemIds: Array.from(new Set([...existing.relatedItemIds, ...q.relatedItemIds])),
        relatedRequirementStableIds:
          combinedReqStableIds.length > 0 ? combinedReqStableIds : undefined,
        relatedRiskId: existing.relatedRiskId ?? q.relatedRiskId ?? combinedRiskIds[0],
        relatedRiskIds: combinedRiskIds.length > 0 ? combinedRiskIds : undefined,
        relatedRiskStableIds:
          combinedRiskStableIds.length > 0 ? combinedRiskStableIds : undefined,
        decisionKey: existing.decisionKey ?? decisionKey ?? undefined,
        sourceType: existing.sourceType === 'risk' || q.sourceType === 'risk' ? 'risk' : 'requirement',
        whyItMatters:
          q.whyItMatters.length > existing.whyItMatters.length
            ? q.whyItMatters
            : existing.whyItMatters,
        answerType: existing.answerType ?? q.answerType,
        suggestedChoices: existing.suggestedChoices ?? q.suggestedChoices,
      };
      if (decisionKey && !keyToIndex.has(decisionKey)) {
        keyToIndex.set(decisionKey, existingIdx);
      }
    } else {
      const nextIdx = merged.length;
      const riskIds = Array.from(
        new Set([
          ...(q.relatedRiskIds ?? []),
          ...(q.relatedRiskId ? [q.relatedRiskId] : []),
        ])
      );
      merged.push({
        ...q,
        decisionKey: decisionKey ?? undefined,
        relatedItemIds: Array.from(new Set(q.relatedItemIds)),
        relatedRiskId: q.relatedRiskId ?? riskIds[0],
        relatedRiskIds: riskIds.length > 0 ? riskIds : undefined,
      });
      if (decisionKey) {
        keyToIndex.set(decisionKey, nextIdx);
      }
    }
  }

  merged.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  // Globally unique, monotonically increasing, non-reused question display ID assignment:
  // - Any question ID decisively answered in an earlier/current cycle is permanently retired.
  // - Carried-forward unanswered questions retain their original display ID (e.g., Q2, Q3)
  //   and stableId across cycles rather than renumbering down to Q1.
  // - Newly created questions receive the next monotonically increasing Q# above all prior IDs.
  const previousQuestions = questionIdContext?.previousQuestions ?? [];
  const retiredDisplayIds = new Set<string>(
    decisiveAnswers.map((a) => a.questionId).filter((id) => parseQuestionNumber(id) > 0)
  );
  let maxUsedNum = questionIdContext?.nextQuestionNumber
    ? Math.max(0, questionIdContext.nextQuestionNumber - 1)
    : 0;
  for (const id of questionIdContext?.usedQuestionIds ?? []) {
    maxUsedNum = Math.max(maxUsedNum, parseQuestionNumber(id));
  }
  for (const pq of previousQuestions) {
    maxUsedNum = Math.max(maxUsedNum, parseQuestionNumber(pq.id));
  }
  for (const ans of submittedAnswers) {
    maxUsedNum = Math.max(maxUsedNum, parseQuestionNumber(ans.questionId));
  }

  const assignedDisplayIds = new Set<string>();
  const usedQuestionStableIds = new Set<string>();

  // First pass: preserve exact prior display IDs for carried-forward open questions
  const preliminaryAssignments: Array<{
    q: ClientQuestion;
    preservedId?: string;
    preservedStableId?: string;
  }> = merged.map((q) => {
    const matchedPrev = matchPreviousQuestion(
      q,
      previousQuestions,
      assignedDisplayIds,
      retiredDisplayIds,
      activeContradictionTopics
    );
    if (matchedPrev) {
      assignedDisplayIds.add(matchedPrev.id);
      maxUsedNum = Math.max(maxUsedNum, parseQuestionNumber(matchedPrev.id));
      return {
        q,
        preservedId: matchedPrev.id,
        preservedStableId: matchedPrev.stableId,
      };
    }
    // If question itself already carries a non-retired, unassigned Q# from a previous cycle (and previousQuestions wasn't empty or retiredDisplayIds has entries)
    const ownNum = parseQuestionNumber(q.id);
    if (
      ownNum > 0 &&
      (retiredDisplayIds.size > 0 || previousQuestions.length > 0) &&
      !retiredDisplayIds.has(q.id) &&
      !assignedDisplayIds.has(q.id) &&
      (questionIdContext?.usedQuestionIds?.includes(q.id) ?? false)
    ) {
      assignedDisplayIds.add(q.id);
      maxUsedNum = Math.max(maxUsedNum, ownNum);
      return { q, preservedId: q.id, preservedStableId: q.stableId };
    }
    return { q };
  });

  // Second pass: allocate strictly increasing never-reused Q# for new/unmatched questions
  return preliminaryAssignments.map(({ q, preservedId, preservedStableId }) => {
    let displayId = preservedId;
    if (!displayId) {
      do {
        maxUsedNum += 1;
        displayId = `Q${maxUsedNum}`;
      } while (retiredDisplayIds.has(displayId) || assignedDisplayIds.has(displayId));
      assignedDisplayIds.add(displayId);
    }

    const candidateWithStable: ClientQuestion = {
      ...q,
      stableId: preservedStableId ?? q.stableId,
    };
    const stableId = computeStableQuestionId(
      candidateWithStable,
      q.decisionKey,
      usedQuestionStableIds
    );
    return {
      ...q,
      id: displayId,
      stableId,
    };
  });
}

/**
 * Deterministic end-to-end cross-reference and consistency validator executed before
 * returning or exporting any BriefAnalysis.
 * Guarantees:
 * - Every Confirmed, Unclear, and Missing requirement has a unique stableId and sequential id.
 * - Every confirmed deliverable links ONLY to valid, non-excluded, topic-aligned confirmed requirements.
 * - No unclear or contradicted requirement appears as a confirmed deliverable.
 * - Every Contradictory Requirements risk is marked Resolved ONLY when no unresolved contradiction
 *   remains in unclearRequirements AND a resolved confirmed requirement exists for that topic.
 * - Every risk and question references valid requirement/risk IDs only.
 * - Readiness score is always exact per the unchanged formula.
 */
export function validateCrossReferencesAndConsistency(
  analysis: BriefAnalysis,
  previousRefs: PreviousRequirementRef[] = [],
  questionIdContext?: QuestionIdContext
): BriefAnalysis {
  const usedStableIds = new Set<string>();
  const oldToNewId = new Map<string, string>();

  // 1a. Deterministic cross-classification semantic deduplication across Confirmed, Unclear, and Missing:
  // - One semantic requirement must NEVER appear in multiple classifications (e.g. Budget in both U1 and M5).
  // - Preserves strongest verified evidence (Confirmed > Unclear > Missing), keeping stable IDs and remapping
  //   dropped duplicate IDs via oldToNewId so questions, risks, and pending decisions stay linked cleanly.
  // - Distinct payment domains (payment_methods vs payment_provider vs ecommerce_platform) are NEVER merged.
  const DEDUPABLE_CANONICAL_DOMAINS = new Set<string>([
    'budget',
    'timeline',
    'target_audience',
    'hosting_platform',
    'payment_provider',
    'payment_methods',
    'ecommerce_platform',
    'email_provider',
    'identity_provider',
    'approval',
    'revisions',
    'visual_design',
  ]);
  const normalizeReqTitleKey = (title: string): string =>
    title
      .toLowerCase()
      .replace(/\b(project|missing|unclear|unconfirmed|selection|environment)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const unresolvedRiskDomains = new Set<string>();
  for (const r of analysis.risks ?? []) {
    if (r.status !== 'Resolved') {
      for (const d of classifyCanonicalRequirementDomains(`${r.title} ${r.explanation}`)) {
        unresolvedRiskDomains.add(d);
      }
    }
  }

  // Deduplicate unclearRequirements internally first (preserving strongest verified quote)
  const dedupedRawUnclear: UnclearRequirement[] = [];
  const droppedUnclearRemap = new Map<string, number>();
  for (const item of analysis.unclearRequirements) {
    const itemTitleKey = normalizeReqTitleKey(item.title);
    const itemDomain = classifyCanonicalRequirementDomain(`${item.title} ${item.explanation}`);
    const dupIdx = dedupedRawUnclear.findIndex((existing) => {
      const exTitleKey = normalizeReqTitleKey(existing.title);
      if (itemTitleKey.length >= 4 && itemTitleKey === exTitleKey) return true;
      const exDomain = classifyCanonicalRequirementDomain(`${existing.title} ${existing.explanation}`);
      if (
        itemDomain &&
        exDomain &&
        itemDomain === exDomain &&
        DEDUPABLE_CANONICAL_DOMAINS.has(itemDomain)
      ) {
        return true;
      }
      return false;
    });
    if (dupIdx !== -1) {
      droppedUnclearRemap.set(item.id, dupIdx);
      const existing = dedupedRawUnclear[dupIdx];
      // Preserve verified quote if the incoming duplicate had stronger quote verification
      if (
        existing.quoteVerification.matchType === 'unverified' &&
        item.quoteVerification.matchType !== 'unverified'
      ) {
        dedupedRawUnclear[dupIdx] = {
          ...item,
          stableId: existing.stableId ?? item.stableId,
        };
      }
    } else {
      dedupedRawUnclear.push(item);
    }
  }

  // Deduplicate identical/equivalent privacy constraints inside confirmedRequirements while preserving
  // strongest verified evidence, provenance, and stableIds (never merging distinct privacy targets).
  const PRIVACY_TARGET_STOP_WORDS = new Set([
    'a', 'an', 'and', 'or', 'the', 'to', 'of', 'in', 'on', 'for', 'from', 'any', 'all',
    'constraint', 'constraints', 'privacy', 'data', 'exclude', 'excluded', 'exclusion',
    'out', 'scope', 'must', 'not', 'never', 'do', 'don', 'does', 'doesn', 'should',
    'shouldn', 'cannot', 'can', 'avoid', 'collect', 'collecting', 'collection', 'store',
    'storing', 'storage', 'share', 'sharing', 'save', 'saving', 'retain', 'retention',
    'keep', 'keeping', 'information', 'info', 'user', 'users', 'customer', 'customers',
    'client', 'clients', 'app', 'website', 'system', 'platform', 'number', 'numbers',
  ]);
  const extractPrivacyTargetTokens = (text: string): string[] => {
    const cleaned = text
      .toLowerCase()
      .replace(/\baadhar\b/g, 'aadhaar')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !PRIVACY_TARGET_STOP_WORDS.has(w))
      .map(normalizeContradictionStem)
      .filter((w) => w.length >= 2 && !PRIVACY_TARGET_STOP_WORDS.has(w));
    return Array.from(new Set(cleaned)).sort();
  };
  const normalizeExactConstraintQuote = (q: string): string =>
    q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const isPrivacyConstraintReq = (c: ConfirmedRequirement): boolean =>
    Boolean(
      c.isExclusion &&
        (c.constraintKind === 'constraint' ||
          detectPrivacyOrDataConstraint(`${c.title} ${c.supportingQuote}`))
    );
  const matchStrengthRank = (c: ConfirmedRequirement): number => {
    const verScore =
      c.quoteVerification.matchType === 'exact'
        ? 3
        : c.quoteVerification.matchType === 'normalized'
          ? 2
          : 1;
    const srcScore = c.evidenceSource === 'clarification_answer' ? 1 : 0;
    return verScore * 10 + srcScore;
  };

  const dedupedRawConfirmed: ConfirmedRequirement[] = [];
  const droppedConfirmedRemap = new Map<string, number>();

  for (const rawItem of analysis.confirmedRequirements) {
    const item: ConfirmedRequirement = rawItem.isExclusion
      ? rawItem
      : {
          ...rawItem,
          title: sanitizeConfirmedRequirementTitle(rawItem.title, rawItem.supportingQuote, false),
        };

    if (isPrivacyConstraintReq(item)) {
      const itemNormQuote = normalizeExactConstraintQuote(item.supportingQuote);
      const itemTitleKey = normalizeReqTitleKey(item.title);
      const itemTitleTargets = extractPrivacyTargetTokens(item.title);
      const itemQuoteTargets = extractPrivacyTargetTokens(item.supportingQuote);
      const itemTargetSig = (itemTitleTargets.length > 0 ? itemTitleTargets : itemQuoteTargets).join('|');

      const dupIdx = dedupedRawConfirmed.findIndex((existing) => {
        if (!isPrivacyConstraintReq(existing)) return false;
        const exNormQuote = normalizeExactConstraintQuote(existing.supportingQuote);
        if (itemNormQuote.length >= 6 && itemNormQuote === exNormQuote) {
          // Same verbatim quote AND same or empty title target (don't merge distinct Location vs Contacts extracted from "Do not collect location or contacts")
          const exTitleTargets = extractPrivacyTargetTokens(existing.title);
          if (
            itemTitleTargets.length > 0 &&
            exTitleTargets.length > 0 &&
            itemTitleTargets.join('|') !== exTitleTargets.join('|')
          ) {
            return false;
          }
          return true;
        }
        const exTitleKey = normalizeReqTitleKey(existing.title);
        if (itemTitleKey.length >= 6 && itemTitleKey === exTitleKey) return true;
        const exTitleTargets = extractPrivacyTargetTokens(existing.title);
        const exQuoteTargets = extractPrivacyTargetTokens(existing.supportingQuote);
        const exTargetSig = (exTitleTargets.length > 0 ? exTitleTargets : exQuoteTargets).join('|');
        return itemTargetSig.length >= 3 && itemTargetSig === exTargetSig;
      });

      if (dupIdx !== -1) {
        droppedConfirmedRemap.set(item.id, dupIdx);
        const existing = dedupedRawConfirmed[dupIdx];
        const preferIncoming =
          matchStrengthRank(item) > matchStrengthRank(existing) ||
          (matchStrengthRank(item) === matchStrengthRank(existing) &&
            item.supportingQuote.trim().length > existing.supportingQuote.trim().length);
        if (preferIncoming) {
          dedupedRawConfirmed[dupIdx] = {
            ...item,
            stableId: existing.stableId ?? item.stableId,
            historicalEvidence: item.historicalEvidence ?? existing.historicalEvidence,
          };
        } else if (!existing.historicalEvidence && item.historicalEvidence) {
          dedupedRawConfirmed[dupIdx] = {
            ...existing,
            historicalEvidence: item.historicalEvidence,
          };
        }
        continue;
      }
    } else {
      // Non-privacy confirmed deduplication: prevent duplicate single-value canonical items
      // (e.g. "Project Timeline" + "Timeline & Deadlines", or duplicate "Accepted Payment Methods")
      // and exact-title duplicates while NEVER merging distinct sibling features extracted from
      // the same multi-feature sentence (e.g. "Company Website", "Product Catalogue", "Contact Page").
      const itemTitleKey = normalizeReqTitleKey(item.title);
      const itemNormQuote = normalizeExactConstraintQuote(item.supportingQuote);
      // Classify canonical single-value domain ONLY from the requirement's title so a long
      // multi-feature supportingQuote never bleeds sibling features into a single-value bucket!
      const itemTitleDomains = classifyCanonicalRequirementDomains(item.title);
      const itemSingleDomain = itemTitleDomains.length === 1 ? itemTitleDomains[0] : null;
      const itemTitleTokens = extractContradictionSubjectTokens(item.title);

      const dupIdx = dedupedRawConfirmed.findIndex((existing) => {
        if (isPrivacyConstraintReq(existing)) return false;
        if (Boolean(existing.isExclusion) !== Boolean(item.isExclusion)) return false;

        const exTitleKey = normalizeReqTitleKey(existing.title);
        if (itemTitleKey.length >= 4 && itemTitleKey === exTitleKey) return true;

        const exTitleDomains = classifyCanonicalRequirementDomains(existing.title);
        const exSingleDomain = exTitleDomains.length === 1 ? exTitleDomains[0] : null;

        if (
          itemSingleDomain &&
          exSingleDomain &&
          itemSingleDomain === exSingleDomain &&
          SINGLE_VALUE_CONFIRMED_DOMAINS.has(itemSingleDomain)
        ) {
          return true;
        }

        // Only merge by identical quote when BOTH come from clarification answers AND their
        // non-generic subject tokens clearly represent the same requirement (subset match).
        const exNormQuote = normalizeExactConstraintQuote(existing.supportingQuote);
        if (
          item.evidenceSource === 'clarification_answer' &&
          existing.evidenceSource === 'clarification_answer' &&
          itemNormQuote.length >= 12 &&
          itemNormQuote === exNormQuote
        ) {
          const exTitleTokens = extractContradictionSubjectTokens(existing.title);
          if (
            itemTitleTokens.length > 0 &&
            exTitleTokens.length > 0 &&
            tokenSetsOverlap(itemTitleTokens, exTitleTokens) >=
              Math.min(itemTitleTokens.length, exTitleTokens.length)
          ) {
            return true;
          }
        }
        return false;
      });

      if (dupIdx !== -1) {
        droppedConfirmedRemap.set(item.id, dupIdx);
        const existing = dedupedRawConfirmed[dupIdx];
        const preferIncoming =
          matchStrengthRank(item) > matchStrengthRank(existing) ||
          (matchStrengthRank(item) === matchStrengthRank(existing) &&
            item.supportingQuote.trim().length > existing.supportingQuote.trim().length);
        if (preferIncoming) {
          dedupedRawConfirmed[dupIdx] = {
            ...item,
            stableId: existing.stableId ?? item.stableId,
            historicalEvidence: item.historicalEvidence ?? existing.historicalEvidence,
          };
        } else if (!existing.historicalEvidence && item.historicalEvidence) {
          dedupedRawConfirmed[dupIdx] = {
            ...existing,
            historicalEvidence: item.historicalEvidence,
          };
        }
        continue;
      }
    }
    dedupedRawConfirmed.push(item);
  }

  // Build normalized confirmedRequirements & unclearRequirements with sequential IDs + stableIds
  const confirmedRequirements: ConfirmedRequirement[] = dedupedRawConfirmed.map(
    (item, idx) => {
      const newId = `C${idx + 1}`;
      oldToNewId.set(item.id, newId);
      const stableId =
        item.stableId && !usedStableIds.has(item.stableId)
          ? (usedStableIds.add(item.stableId), item.stableId)
          : computeStableRequirementId(
              item.category,
              item.title,
              item.supportingQuote,
              previousRefs,
              usedStableIds
            );
      const resolvedSource: EvidenceSource =
        item.evidenceSource ?? item.quoteVerification.source ?? 'original_request';
      const resolvedQuestionId =
        item.evidenceQuestionId ?? item.quoteVerification.sourceQuestionId;
      return {
        ...item,
        id: newId,
        stableId,
        evidenceSource: resolvedSource,
        evidenceQuestionId: resolvedQuestionId,
        quoteVerification: {
          ...item.quoteVerification,
          source: resolvedSource,
          sourceId:
            resolvedSource === 'clarification_answer'
              ? item.evidenceAnswerId ?? resolvedQuestionId
              : 'original_request',
          sourceQuestionId: resolvedQuestionId,
          relatedRequirementId: newId,
        },
      };
    }
  );
  for (const [droppedId, keptIdx] of droppedConfirmedRemap.entries()) {
    if (confirmedRequirements[keptIdx]) {
      oldToNewId.set(droppedId, confirmedRequirements[keptIdx].id);
    }
  }

  const unclearRequirements: UnclearRequirement[] = dedupedRawUnclear.map(
    (item, idx) => {
      const newId = `U${idx + 1}`;
      oldToNewId.set(item.id, newId);
      const stableId =
        item.stableId && !usedStableIds.has(item.stableId)
          ? (usedStableIds.add(item.stableId), item.stableId)
          : computeStableRequirementId(
              item.category,
              item.title,
              item.supportingQuote,
              previousRefs,
              usedStableIds
            );
      const resolvedSource: EvidenceSource =
        item.evidenceSource ?? item.quoteVerification.source ?? 'original_request';
      const resolvedQuestionId =
        item.evidenceQuestionId ?? item.quoteVerification.sourceQuestionId;
      return {
        ...item,
        id: newId,
        stableId,
        evidenceSource: resolvedSource,
        evidenceQuestionId: resolvedQuestionId,
        quoteVerification: {
          ...item.quoteVerification,
          source: resolvedSource,
          sourceId:
            resolvedSource === 'clarification_answer'
              ? item.evidenceAnswerId ?? resolvedQuestionId
              : 'original_request',
          sourceQuestionId: resolvedQuestionId,
          relatedRequirementId: newId,
        },
      };
    }
  );
  for (const [droppedId, keptIdx] of droppedUnclearRemap.entries()) {
    if (unclearRequirements[keptIdx]) {
      oldToNewId.set(droppedId, unclearRequirements[keptIdx].id);
    }
  }

  // Deduplicate missingInformation against confirmedRequirements (strongest verified evidence),
  // unclearRequirements (verified client quote beats generic missing gap), and duplicate missing items.
  const priorityOrder: Record<PriorityLevel, number> = { High: 0, Medium: 1, Low: 2 };
  const dedupedRawMissing: MissingInformation[] = [];
  const droppedMissingRemap = new Map<string, string>();
  const droppedMissingToSurvivingMissingIdx = new Map<string, number>();

  for (const item of analysis.missingInformation) {
    const mTitleKey = normalizeReqTitleKey(item.title);
    const mDomain = classifyCanonicalRequirementDomain(`${item.title} ${item.suggestedQuestion}`);

    // 1. Check if an UnclearRequirement already represents this exact semantic requirement (e.g. U1: Budget vs M5: Budget)
    const matchedUnclear = unclearRequirements.find((u) => {
      const uTitleKey = normalizeReqTitleKey(u.title);
      if (mTitleKey.length >= 4 && mTitleKey === uTitleKey) return true;
      const uDomain = classifyCanonicalRequirementDomain(`${u.title} ${u.explanation}`);
      if (
        mDomain &&
        uDomain &&
        mDomain === uDomain &&
        DEDUPABLE_CANONICAL_DOMAINS.has(mDomain)
      ) {
        return true;
      }
      return false;
    });
    if (matchedUnclear) {
      droppedMissingRemap.set(item.id, matchedUnclear.id);
      continue;
    }

    // 2. Check if a verified, non-excluded ConfirmedRequirement already satisfies this exact single canonical domain
    const DOMAIN_DNS_RE = /\b(domain\s*(?:name|ownership|registration|purchase)|dns)\b/i;
    const mIsDomainOwnership = DOMAIN_DNS_RE.test(`${item.title} ${item.suggestedQuestion}`);
    const matchedConfirmed = confirmedRequirements.find((c) => {
      if (c.isExclusion) return false;
      if (c.quoteVerification.matchType === 'unverified') return false;
      const cText = `${c.title} ${c.description} ${c.supportingQuote}`;
      const cTitleKey = normalizeReqTitleKey(c.title);
      const cDomains = classifyCanonicalRequirementDomains(cText);

      // Strict isolation for payment_provider vs payment_methods vs ecommerce_platform, and hosting vs domain ownership
      if (mDomain === 'payment_provider' && !answerSpecifiesPaymentIntegrationStrategy(cText)) {
        return false;
      }
      if (mDomain === 'ecommerce_platform' && !detectPaymentSemantics(cText).hasPlatformSelected) {
        return false;
      }
      if (mDomain === 'hosting_platform' && mIsDomainOwnership && !DOMAIN_DNS_RE.test(cText)) {
        return false;
      }
      if (mDomain && unresolvedRiskDomains.has(mDomain) && (mDomain === 'payment_provider' || mDomain === 'ecommerce_platform')) {
        return false;
      }
      if (
        mDomain &&
        DEDUPABLE_CANONICAL_DOMAINS.has(mDomain) &&
        cDomains.includes(mDomain)
      ) {
        return true;
      }
      if (
        mTitleKey.length >= 4 &&
        mTitleKey === cTitleKey &&
        mDomain !== 'payment_provider' &&
        mDomain !== 'ecommerce_platform'
      ) {
        return true;
      }
      return false;
    });
    if (matchedConfirmed) {
      droppedMissingRemap.set(item.id, matchedConfirmed.id);
      continue;
    }

    // 3. Check duplicate within missingInformation itself
    const dupMissingIdx = dedupedRawMissing.findIndex((existing) => {
      const exTitleKey = normalizeReqTitleKey(existing.title);
      if (mTitleKey.length >= 4 && mTitleKey === exTitleKey) return true;
      const exDomain = classifyCanonicalRequirementDomain(`${existing.title} ${existing.suggestedQuestion}`);
      if (
        mDomain === 'hosting_platform' &&
        mIsDomainOwnership !== DOMAIN_DNS_RE.test(`${existing.title} ${existing.suggestedQuestion}`)
      ) {
        return false;
      }
      if (
        mDomain &&
        exDomain &&
        mDomain === exDomain &&
        DEDUPABLE_CANONICAL_DOMAINS.has(mDomain)
      ) {
        return true;
      }
      return false;
    });
    if (dupMissingIdx !== -1) {
      droppedMissingToSurvivingMissingIdx.set(item.id, dupMissingIdx);
      const existing = dedupedRawMissing[dupMissingIdx];
      if (priorityOrder[item.priority] < priorityOrder[existing.priority]) {
        dedupedRawMissing[dupMissingIdx] = {
          ...existing,
          priority: item.priority,
        };
      }
      continue;
    }

    dedupedRawMissing.push(item);
  }

  const missingInformation: MissingInformation[] = dedupedRawMissing.map((item, idx) => {
    const newId = `M${idx + 1}`;
    oldToNewId.set(item.id, newId);
    const stableId =
      item.stableId && !usedStableIds.has(item.stableId)
        ? (usedStableIds.add(item.stableId), item.stableId)
        : computeStableRequirementId(
            item.category,
            item.title,
            item.suggestedQuestion,
            previousRefs,
            usedStableIds
          );
    return {
      ...item,
      id: newId,
      stableId,
    };
  });
  for (const [droppedId, targetId] of droppedMissingRemap.entries()) {
    oldToNewId.set(droppedId, targetId);
  }
  for (const [droppedId, keptIdx] of droppedMissingToSurvivingMissingIdx.entries()) {
    if (missingInformation[keptIdx]) {
      oldToNewId.set(droppedId, missingInformation[keptIdx].id);
    }
  }

  const reqIdToStableId = new Map<string, string>();
  for (const c of confirmedRequirements) {
    if (c.stableId) reqIdToStableId.set(c.id, c.stableId);
  }
  for (const u of unclearRequirements) {
    if (u.stableId) reqIdToStableId.set(u.id, u.stableId);
  }
  for (const m of missingInformation) {
    if (m.stableId) reqIdToStableId.set(m.id, m.stableId);
  }

  // 1b. Synchronize pendingDecisions with missingInformation / unclearRequirements / risks so:
  // - Applicable missing project requirements (including hosting/deployment environment, budget,
  //   timeline, target audience, payment gateway, platform, email provider, auth, acceptance criteria)
  //   are ALWAYS included in missingInformation and reflected in the deterministic readiness formula.
  // - Resolved decisions are removed cleanly without cross-domain collisions.
  // - Redundant compound missing items (e.g. "Timeline and Budget" when both Timeline and Budget
  //   already exist individually) are deduplicated so readiness is never double-counted.
  // - Separate implementation-only decisions or outstanding external dependencies (e.g. scheduled
  //   future content delivery) remain visible and are explicitly labeled as outside requirement
  //   readiness rather than silently dropped or artificially inflating missing requirement counts.
  const APPLICABLE_MISSING_REQUIREMENT_DOMAINS = new Set<string>([
    'budget',
    'timeline',
    'target_audience',
    'hosting_platform',
    'payment_provider',
    'ecommerce_platform',
    'email_provider',
    'identity_provider',
    'approval',
  ]);
  const IMPLEMENTATION_DEPENDENCY_RE =
    /\b(implementation\s+dependency|not\s+yet\s+supplied|scheduled\s+delivery|pending\s+delivery|scheduled\s+for|merchant\s+account.*(?:pending|kyc|approval|onboarding)|onboarding\s+pending|outside\s+requirement\s+readiness)\b/i;

  const rawPendingDecisions = [...(analysis.pendingDecisions ?? [])];
  const syncedMissing: MissingInformation[] = [...missingInformation];
  const submittedDecisiveAnswers = (analysis.appliedClarificationAnswers ?? []).filter(
    (a) =>
      a.status === 'answered' &&
      a.answerText.trim().length > 0 &&
      !isVagueOrUndecidedClarificationAnswer(a.answerText)
  );
  const allConfirmedAnswerDomains = new Set<string>();
  for (const ans of submittedDecisiveAnswers) {
    for (const d of extractConfirmedDomainsFromAnswer(ans)) {
      allConfirmedAnswerDomains.add(d);
    }
  }

  const syncedPendingDecisions: string[] = [];
  const addedExtraQuestions: ClientQuestion[] = [];

  const stripPendingLabel = (s: string): string =>
    s
      .replace(/^implementation\s+(?:dependency|decision)\s*\(outside\s+requirement\s+readiness\):\s*/i, '')
      .replace(/^outstanding\s+implementation\s+dependency:\s*/i, '')
      .trim();

  const pushUniquePendingDecision = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const core = stripPendingLabel(trimmed);
    const lower = core.toLowerCase();
    const isDeliveryNote = IMPLEMENTATION_DEPENDENCY_RE.test(trimmed);
    const candDomains = classifyCanonicalRequirementDomains(core);
    const candSingleDomain = candDomains.length === 1 ? candDomains[0] : null;
    const candSpecTokens = extractSpecificDomainTokens(core);

    // If candidate is a compound pending decision (e.g. "Timeline and Budget - not specified")
    // and every constituent domain is already represented in syncedPendingDecisions, skip the redundant duplicate!
    if (candDomains.length >= 2 && !isDeliveryNote) {
      const coveredDomains = new Set<string>();
      for (const existing of syncedPendingDecisions) {
        if (IMPLEMENTATION_DEPENDENCY_RE.test(existing)) continue;
        for (const d of classifyCanonicalRequirementDomains(stripPendingLabel(existing))) {
          coveredDomains.add(d);
        }
      }
      if (candDomains.every((d) => coveredDomains.has(d))) {
        return;
      }
    }

    const dup = syncedPendingDecisions.some((existing) => {
      const exCore = stripPendingLabel(existing);
      const exLower = exCore.toLowerCase();
      if (exLower === lower) return true;
      if (
        (lower.length >= 20 && exLower.includes(lower.slice(0, 42))) ||
        (exLower.length >= 20 && lower.includes(exLower.slice(0, 42)))
      ) {
        return true;
      }

      const exIsDeliveryNote = IMPLEMENTATION_DEPENDENCY_RE.test(existing);
      if (isDeliveryNote !== exIsDeliveryNote) return false;

      const exDomains = classifyCanonicalRequirementDomains(exCore);
      const exSingleDomain = exDomains.length === 1 ? exDomains[0] : null;
      if (candSingleDomain && exSingleDomain) {
        return candSingleDomain === exSingleDomain;
      }
      if (candDomains.length > 0 && exDomains.length > 0) {
        return false;
      }
      return candSpecTokens.length > 0 && tokensOverlapStrong(candSpecTokens, extractSpecificDomainTokens(exCore));
    });

    if (!dup) {
      syncedPendingDecisions.push(trimmed);
    }
  };

  const mapDomainToMissingMeta = (
    domain: string | null,
    cleanTitle: string,
    isPayStrategy: boolean,
    isPlatform: boolean
  ): { category: string; priority: PriorityLevel; suggestedQuestion: string; decisionKey?: string } => {
    if (isPayStrategy || domain === 'payment_provider') {
      return {
        category: 'Tech & Hosting',
        priority: 'High',
        suggestedQuestion:
          'Which payment gateway or payment integration strategy will be used (e.g., Razorpay, Stripe, or manual UPI/COD handling)?',
        decisionKey: 'decision:payment_provider',
      };
    }
    if (isPlatform || domain === 'ecommerce_platform') {
      return {
        category: 'Tech & Hosting',
        priority: 'High',
        suggestedQuestion:
          'Which e-commerce platform or technology stack should be used (for example Shopify, WooCommerce, or a custom build)?',
        decisionKey: 'decision:ecommerce_platform',
      };
    }
    if (domain === 'hosting_platform') {
      return {
        category: 'Tech & Hosting',
        priority: 'Medium',
        suggestedQuestion:
          'Which hosting provider or deployment environment should be used, and who will own the hosting account and domain?',
        decisionKey: 'decision:hosting',
      };
    }
    if (domain === 'email_provider') {
      return {
        category: 'Tech & Hosting',
        priority: 'High',
        suggestedQuestion:
          'Which transactional email service provider will be used, and who owns the verified sender account?',
        decisionKey: 'decision:email_provider',
      };
    }
    if (domain === 'identity_provider') {
      return {
        category: 'Tech & Hosting',
        priority: 'Medium',
        suggestedQuestion:
          'Which authentication or identity provider should be used for user login and access control?',
      };
    }
    if (domain === 'budget') {
      return {
        category: 'Budget & Acceptance',
        priority: 'High',
        suggestedQuestion: 'What is the approved budget or budget range for this project?',
        decisionKey: 'decision:budget',
      };
    }
    if (domain === 'timeline') {
      return {
        category: 'Timeline & Deadlines',
        priority: 'High',
        suggestedQuestion: 'What is the target project launch date or delivery timeline?',
        decisionKey: 'decision:timeline',
      };
    }
    if (domain === 'target_audience') {
      return {
        category: 'Goal & Audience',
        priority: 'Medium',
        suggestedQuestion: 'Who is the primary target audience and key user group for this application?',
      };
    }
    if (domain === 'approval') {
      return {
        category: 'Budget & Acceptance',
        priority: 'Medium',
        suggestedQuestion: 'Who has final sign-off authority and what acceptance criteria define completion?',
        decisionKey: 'decision:approval',
      };
    }
    return {
      category: 'Features & Functionality',
      priority: 'Medium',
      suggestedQuestion: `Could you clarify and confirm "${cleanTitle}" before development begins?`,
    };
  };

  for (const pd of rawPendingDecisions) {
    const trimmedPd = pd.trim();
    if (!trimmedPd) continue;

    const pdDomains = classifyCanonicalRequirementDomains(trimmedPd);
    const pdSingleDomain = pdDomains.length === 1 ? pdDomains[0] : null;
    const pdIsPaymentStrategy = isPaymentIntegrationStrategyText(trimmedPd);
    const pdIsPlatformSelection = isEcommercePlatformSelectionText(trimmedPd);
    const pdSpecTokens = extractSpecificDomainTokens(trimmedPd);
    const isPendingDeliveryNote = IMPLEMENTATION_DEPENDENCY_RE.test(trimmedPd);

    // Check if this pending decision was genuinely resolved (with strict domain isolation!)
    const resolvedByAnswer =
      pdDomains.length >= 2
        ? pdDomains.every((d) => allConfirmedAnswerDomains.has(d))
        : submittedDecisiveAnswers.some((ans) => {
            const ansConfirmed = extractConfirmedDomainsFromAnswer(ans);
            const ansUnresolved = extractUnresolvedDecisionDomains(ans.answerText);
            if (pdSingleDomain && ansUnresolved.includes(pdSingleDomain)) return false;
            if (pdIsPaymentStrategy && !answerSpecifiesPaymentIntegrationStrategy(ans.answerText)) {
              return false;
            }
            if (pdIsPlatformSelection && !detectPaymentSemantics(ans.answerText).hasPlatformSelected) {
              return false;
            }
            if (pdSingleDomain) {
              return ansConfirmed.includes(pdSingleDomain);
            }
            if (ansUnresolved.length > 0) return false;
            const ansTokens = extractSpecificDomainTokens(
              `${ans.relatedTopic} ${ans.questionText} ${ans.answerText}`
            );
            return pdSpecTokens.length > 0 && tokensOverlapStrong(pdSpecTokens, ansTokens);
          });

    const resolvedInConfirmed =
      pdDomains.length >= 2
        ? pdDomains.every((d) =>
            confirmedRequirements.some((c) =>
              classifyCanonicalRequirementDomains(`${c.title} ${c.description} ${c.supportingQuote}`).includes(d)
            )
          )
        : confirmedRequirements.some((c) => {
            const cText = `${c.title} ${c.description} ${c.supportingQuote}`;
            if (pdIsPaymentStrategy && !answerSpecifiesPaymentIntegrationStrategy(cText)) {
              return false;
            }
            if (pdIsPlatformSelection && !detectPaymentSemantics(cText).hasPlatformSelected) {
              return false;
            }
            const cDomains = classifyCanonicalRequirementDomains(cText);
            if (pdSingleDomain) {
              return cDomains.includes(pdSingleDomain);
            }
            if (cDomains.length > 0 && pdDomains.length > 0) {
              return pdDomains.every((d) => cDomains.includes(d));
            }
            const cTokens = extractSpecificDomainTokens(cText);
            return pdSpecTokens.length > 0 && tokensOverlapStrong(pdSpecTokens, cTokens);
          });

    if ((resolvedByAnswer || resolvedInConfirmed) && !isPendingDeliveryNote) {
      // Stale pending decision already resolved -> drop it to keep brief consistent
      continue;
    }

    const coveredInMissing = syncedMissing.some((m) => {
      const mDomains = classifyCanonicalRequirementDomains(`${m.title} ${m.suggestedQuestion}`);
      if (pdSingleDomain && mDomains.includes(pdSingleDomain)) return true;
      if (pdDomains.length >= 2 && pdDomains.every((d) => mDomains.includes(d))) return true;
      if (pdIsPaymentStrategy && isPaymentIntegrationStrategyText(`${m.title} ${m.suggestedQuestion}`)) {
        return true;
      }
      if (pdIsPlatformSelection && isEcommercePlatformSelectionText(`${m.title} ${m.suggestedQuestion}`)) {
        return true;
      }
      const mTokens = extractSpecificDomainTokens(`${m.title} ${m.category} ${m.suggestedQuestion}`);
      return pdSpecTokens.length > 0 && tokensOverlapStrong(pdSpecTokens, mTokens);
    });
    const coveredInUnclear = unclearRequirements.some((u) => {
      const uDomains = classifyCanonicalRequirementDomains(`${u.title} ${u.supportingQuote} ${u.explanation}`);
      if (pdSingleDomain && uDomains.includes(pdSingleDomain)) return true;
      if (pdIsPaymentStrategy && isPaymentIntegrationStrategyText(`${u.title} ${u.explanation}`)) {
        return true;
      }
      const uTokens = extractSpecificDomainTokens(`${u.title} ${u.supportingQuote}`);
      return pdSpecTokens.length > 0 && tokensOverlapStrong(pdSpecTokens, uTokens);
    });

    // Determine whether this unresolved pending decision is an applicable missing project requirement
    // (such as Hosting/Deployment Environment, Budget, Timeline, Target Audience, Payment Gateway,
    // Platform, Email Provider, Identity Provider, or Acceptance Criteria) vs. a separate
    // implementation-only decision / external dependency outside requirement readiness.
    const isApplicableMissingDomain =
      pdDomains.some((d) => APPLICABLE_MISSING_REQUIREMENT_DOMAINS.has(d)) ||
      pdIsPaymentStrategy ||
      pdIsPlatformSelection;
    const flagsUnresolvedGap =
      /\b(missing|not\s+specified|not\s+defined|undecided|unselected|strategy\s+not\s+specified|gateway\s+not\s+selected)\b/i.test(
        trimmedPd
      ) || isApplicableMissingDomain;

    if (isPendingDeliveryNote) {
      const normalizedDep = /^implementation\s+(?:dependency|decision)\s*\(outside\s+requirement\s+readiness\):/i.test(
        trimmedPd
      )
        ? trimmedPd
        : `Implementation dependency (outside requirement readiness): ${trimmedPd.replace(/^Outstanding implementation dependency:\s*/i, '').trim()}`;
      pushUniquePendingDecision(normalizedDep);
      continue;
    }

    if (coveredInMissing || coveredInUnclear) {
      pushUniquePendingDecision(trimmedPd);
      continue;
    }

    if (flagsUnresolvedGap) {
      pushUniquePendingDecision(trimmedPd);
      const cleanTitle =
        trimmedPd
          .replace(/^missing\s+/i, '')
          .replace(/^(?:selection|choice|confirmation|definition)\s+of\s+(?:the\s+)?/i, '')
          .replace(/\s*[—–-]\s*(?:not\s+specified|pending|undecided|unselected).*$/i, '')
          .replace(/\.+$/, '')
          .trim() || 'Pending Project Decision';
      const formattedTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
      const primaryDomain =
        pdSingleDomain ?? pdDomains.find((d) => APPLICABLE_MISSING_REQUIREMENT_DOMAINS.has(d)) ?? null;
      const meta = mapDomainToMissingMeta(
        primaryDomain,
        formattedTitle,
        pdIsPaymentStrategy,
        pdIsPlatformSelection
      );
      const newMissingId = `M${syncedMissing.length + 1}`;
      const newStableId = computeStableRequirementId(
        meta.category,
        formattedTitle,
        trimmedPd,
        previousRefs,
        usedStableIds
      );

      syncedMissing.push({
        id: newMissingId,
        stableId: newStableId,
        title: formattedTitle,
        category: meta.category,
        whyItMatters: `Listed as an unresolved project decision (${trimmedPd}); confirming this requirement avoids implementation rework.`,
        suggestedQuestion: meta.suggestedQuestion,
        priority: meta.priority,
      });
      reqIdToStableId.set(newMissingId, newStableId);

      addedExtraQuestions.push({
        id: `Q${analysis.clientQuestions.length + addedExtraQuestions.length + 1}`,
        question: meta.suggestedQuestion,
        priority: meta.priority,
        relatedItemIds: [newMissingId],
        relatedRequirementStableIds: [newStableId],
        relatedTopic: formattedTitle,
        whyItMatters: `Needed to resolve missing requirement: ${formattedTitle}.`,
        decisionKey: meta.decisionKey,
        sourceType: 'requirement',
      });
    } else {
      // Separate implementation-only decision outside requirement readiness:
      // keep visible so legitimate unresolved decisions are NEVER silently dropped,
      // and explicitly distinguish it from counted missing requirements!
      const labeledImpl = /^implementation\s+decision\s*\(outside\s+requirement\s+readiness\):/i.test(
        trimmedPd
      )
        ? trimmedPd
        : `Implementation decision (outside requirement readiness): ${trimmedPd}`;
      pushUniquePendingDecision(labeledImpl);
    }
  }

  // Deduplicate redundant compound missingInformation entries (e.g., "Timeline and Budget" when
  // both "Project Timeline" and "Project Budget" are already individually tracked in syncedMissing)
  // so the deterministic readiness formula never double-counts the same missing gap!
  const singleDomainMissingSet = new Set<string>();
  for (const m of syncedMissing) {
    const mDomains = classifyCanonicalRequirementDomains(`${m.title} ${m.suggestedQuestion}`);
    if (mDomains.length === 1) {
      singleDomainMissingSet.add(mDomains[0]);
    }
  }
  const dedupedMissing: MissingInformation[] = [];
  for (const m of syncedMissing) {
    const mDomains = classifyCanonicalRequirementDomains(`${m.title} ${m.suggestedQuestion}`);
    if (
      mDomains.length >= 2 &&
      mDomains.every((d) => singleDomainMissingSet.has(d) || allConfirmedAnswerDomains.has(d))
    ) {
      continue;
    }
    const nextId = `M${dedupedMissing.length + 1}`;
    oldToNewId.set(m.id, nextId);
    if (m.stableId) {
      reqIdToStableId.set(nextId, m.stableId);
    }
    dedupedMissing.push({ ...m, id: nextId });
  }
  syncedMissing.length = 0;
  syncedMissing.push(...dedupedMissing);

  // Ensure every syncedMissing item is represented in pendingDecisions (deduplicated semantically)
  for (const m of syncedMissing) {
    pushUniquePendingDecision(`${m.title} — not specified`);
  }

  // Append any outstanding implementation dependency notes from risks (e.g. scheduled future content delivery,
  // pending merchant account approval) clearly labeled as outside requirement readiness!
  for (const risk of analysis.risks ?? []) {
    if (risk.outstandingDependencyNote) {
      const cleanDep = risk.outstandingDependencyNote
        .replace(/^Outstanding implementation dependency:\s*/i, '')
        .replace(/^Implementation dependency \(outside requirement readiness\):\s*/i, '')
        .trim();
      pushUniquePendingDecision(
        `Implementation dependency (outside requirement readiness): ${cleanDep}`
      );
    }
  }

  // 2. Synchronize Risk statuses with final requirement classifications + populate valid relatedRequirementIds & stable IDs
  const RISK_META_TOKEN_RE =
    /^(conflict|conflicting|contradiction|contradictory|regarding|potential|mismatch|clarification|required|requirements|requirement|risk|risks|scope|statement|statements|instructions|instruction|feature|features|unclear|excluded|exclude|included|include|resolved|version|v1|completely)$/;
  const risks: ProjectRiskItem[] = (analysis.risks ?? []).map((risk) => {
    const isContradictionRisk = risk.category === 'Contradictory Requirements';
    const contradictionSubjectTokens = isContradictionRisk
      ? extractContradictionSubjectTokens(`${risk.title} ${risk.relatedRequirements.join(' ')}`)
      : [];
    const primaryRelTokens = extractSpecificDomainTokens(risk.relatedRequirements.join(' ')).filter(
      (t) => !RISK_META_TOKEN_RE.test(t)
    );
    const titleRelTokens = extractSpecificDomainTokens(risk.title).filter(
      (t) => !RISK_META_TOKEN_RE.test(t)
    );
    const riskTopicTokens =
      primaryRelTokens.length > 0
        ? primaryRelTokens
        : titleRelTokens;
    const fallbackRiskTokens =
      isContradictionRisk && contradictionSubjectTokens.length > 0
        ? contradictionSubjectTokens
        : riskTopicTokens.length > 0
          ? riskTopicTokens
          : extractTopicTokens(`${risk.title} ${risk.relatedRequirements.join(' ')}`).filter(
              (t) => !RISK_META_TOKEN_RE.test(t)
            );

    const itemMatchesContradictionRisk = (
      title: string,
      quote: string,
      isConflictHint = false
    ): boolean => {
      if (contradictionSubjectTokens.length === 0) return false;
      const titleSubj = extractContradictionSubjectTokens(title);
      if (titleSubj.length > 0) {
        return contradictionTokensAligned(contradictionSubjectTokens, titleSubj);
      }
      if (isConflictHint) {
        const quoteSubj = extractContradictionSubjectTokens(quote);
        return contradictionTokensAligned(contradictionSubjectTokens, quoteSubj);
      }
      return false;
    };

    // Match valid requirement IDs across C / U / M
    const matchedReqIds: string[] = [];
    for (const c of confirmedRequirements) {
      if (isContradictionRisk) {
        if (itemMatchesContradictionRisk(c.title, c.supportingQuote, Boolean(c.historicalEvidence?.length))) {
          matchedReqIds.push(c.id);
        }
      } else {
        const cTokens = extractSpecificDomainTokens(`${c.title} ${c.supportingQuote}`).filter(
          (t) => !RISK_META_TOKEN_RE.test(t)
        );
        if (fallbackRiskTokens.length > 0 && tokensOverlapStrong(fallbackRiskTokens, cTokens)) {
          matchedReqIds.push(c.id);
        }
      }
    }
    for (const u of unclearRequirements) {
      if (isContradictionRisk) {
        const isConflictHint =
          Boolean(u.cueTags?.includes('Conflicting instructions')) ||
          /\b(conflict|contradict)/i.test(`${u.title} ${u.explanation}`);
        if (itemMatchesContradictionRisk(u.title, u.supportingQuote, isConflictHint)) {
          matchedReqIds.push(u.id);
        }
      } else {
        const uTokens = extractSpecificDomainTokens(`${u.title} ${u.supportingQuote}`).filter(
          (t) => !RISK_META_TOKEN_RE.test(t)
        );
        if (fallbackRiskTokens.length > 0 && tokensOverlapStrong(fallbackRiskTokens, uTokens)) {
          matchedReqIds.push(u.id);
        }
      }
    }
    if (!isContradictionRisk) {
      for (const m of syncedMissing) {
        const mTokens = extractSpecificDomainTokens(`${m.title} ${m.category}`).filter(
          (t) => !RISK_META_TOKEN_RE.test(t)
        );
        if (fallbackRiskTokens.length > 0 && tokensOverlapStrong(fallbackRiskTokens, mTokens)) {
          matchedReqIds.push(m.id);
        }
      }
    }

    let finalStatus = risk.status;
    let finalResolutionNote = risk.resolutionNote;
    let finalResolutionAnswerIds = risk.resolutionAnswerIds;
    let finalResolutionQuestionIds = risk.resolutionQuestionIds;

    if (isContradictionRisk && fallbackRiskTokens.length > 0) {
      const stillInUnclear = unclearRequirements.some((u) => {
        const isConflictHint =
          Boolean(u.cueTags?.includes('Conflicting instructions')) ||
          /\b(conflict|contradict)/i.test(`${u.title} ${u.explanation}`);
        return itemMatchesContradictionRisk(u.title, u.supportingQuote, isConflictHint);
      });
      const resolver = confirmedRequirements.find(
        (c) =>
          c.evidenceSource === 'clarification_answer' &&
          itemMatchesContradictionRisk(c.title, c.supportingQuote, Boolean(c.historicalEvidence?.length))
      );
      const resolvedInConfirmed = Boolean(resolver);

      if (stillInUnclear) {
        // NEVER allow a Contradiction Risk to be marked Resolved while the requirement is still Unclear!
        finalStatus = 'Needs Clarification';
        finalResolutionNote = undefined;
        finalResolutionAnswerIds = undefined;
        finalResolutionQuestionIds = undefined;
      } else if (finalStatus === 'Resolved' && !resolvedInConfirmed) {
        finalStatus = 'Needs Clarification';
        finalResolutionNote = undefined;
        finalResolutionAnswerIds = undefined;
        finalResolutionQuestionIds = undefined;
      } else if (resolvedInConfirmed && !stillInUnclear && resolver) {
        finalStatus = 'Resolved';
        if (!finalResolutionNote) {
          finalResolutionNote = `Resolved via clarification answer${resolver.evidenceQuestionId ? ` (${resolver.evidenceQuestionId})` : ''}: "${resolver.supportingQuote}"`;
        }
        if (resolver.evidenceQuestionId && (!finalResolutionQuestionIds || finalResolutionQuestionIds.length === 0)) {
          finalResolutionQuestionIds = [resolver.evidenceQuestionId];
        }
        if (resolver.evidenceAnswerId && (!finalResolutionAnswerIds || finalResolutionAnswerIds.length === 0)) {
          finalResolutionAnswerIds = [resolver.evidenceAnswerId];
        }
      }
    }

    const dedupedReqIds = Array.from(new Set(matchedReqIds)).slice(0, 6);
    const dedupedReqStableIds = Array.from(
      new Set(dedupedReqIds.map((id) => reqIdToStableId.get(id)).filter((s): s is string => Boolean(s)))
    );

    return {
      ...risk,
      status: finalStatus,
      resolutionNote: finalResolutionNote,
      resolutionAnswerIds: finalResolutionAnswerIds,
      resolutionQuestionIds: finalResolutionQuestionIds,
      relatedRequirementIds: dedupedReqIds,
      relatedRequirementStableIds: dedupedReqStableIds.length > 0 ? dedupedReqStableIds : undefined,
    };
  });

  // 3. Reconcile & validate deliverables against final confirmedRequirements, unclearRequirements, and synced risks
  const deliverables = reconcileDeliverables(
    confirmedRequirements,
    analysis.deliverables,
    unclearRequirements,
    risks
  );

  // 4. Validate all IDs & stable IDs inside clientQuestions, risks, and clarificationTrace
  const validAllIds = new Set<string>([
    ...confirmedRequirements.map((c) => c.id),
    ...unclearRequirements.map((u) => u.id),
    ...syncedMissing.map((m) => m.id),
    ...risks.map((r) => r.id),
  ]);
  const validRiskIds = new Set<string>(risks.map((r) => r.id));
  const riskIdToStableId = new Map<string, string>();
  const riskStableIdToId = new Map<string, string>();
  for (const r of risks) {
    if (r.stableId) {
      riskIdToStableId.set(r.id, r.stableId);
      riskStableIdToId.set(r.stableId, r.id);
    }
  }

  const reqStableIdToId = new Map<string, string>();
  for (const [id, sid] of reqIdToStableId.entries()) {
    reqStableIdToId.set(sid, id);
  }

  // Build effectiveQuestionIdContext preserving all historical IDs + current non-retired open question IDs
  // so deduplication consolidates overlapping questions without bumping existing open question numbers
  // or reusing retired answered question IDs.
  const retiredAnsIds = new Set<string>(
    (analysis.appliedClarificationAnswers ?? [])
      .filter(
        (a) =>
          a.status === 'answered' &&
          a.answerText.trim().length > 0 &&
          !isVagueOrUndecidedClarificationAnswer(a.answerText)
      )
      .map((a) => a.questionId)
  );
  const existingPrevQuestions: PreviousQuestionRef[] = [
    ...(questionIdContext?.previousQuestions ?? []),
  ];
  const prevQIdSet = new Set(existingPrevQuestions.map((pq) => pq.id));
  for (const q of analysis.clientQuestions) {
    if (parseQuestionNumber(q.id) > 0 && !retiredAnsIds.has(q.id) && !prevQIdSet.has(q.id)) {
      existingPrevQuestions.push({
        id: q.id,
        stableId: q.stableId,
        decisionKey: q.decisionKey,
        question: q.question,
        priority: q.priority,
        relatedTopic: q.relatedTopic,
        relatedRiskStableIds: q.relatedRiskStableIds,
        relatedRequirementStableIds: q.relatedRequirementStableIds,
      });
      prevQIdSet.add(q.id);
    }
  }
  const mergedUsedQuestionIds = Array.from(
    new Set([
      ...(questionIdContext?.usedQuestionIds ?? []),
      ...existingPrevQuestions.map((pq) => pq.id),
      ...(analysis.appliedClarificationAnswers ?? []).map((a) => a.questionId),
    ])
  );
  const effectiveQuestionIdContext: QuestionIdContext | undefined =
    questionIdContext || existingPrevQuestions.length > 0 || mergedUsedQuestionIds.length > 0
      ? {
          previousQuestions: existingPrevQuestions,
          usedQuestionIds: mergedUsedQuestionIds,
          nextQuestionNumber: questionIdContext?.nextQuestionNumber ?? analysis.nextQuestionNumber,
        }
      : undefined;

  const ensureActionableQuestions = [...analysis.clientQuestions, ...addedExtraQuestions];
  const questionDomainToDecisionKey: Record<string, string> = {
    budget: 'decision:budget',
    timeline: 'decision:timeline',
    target_audience: 'decision:target_audience',
    hosting_platform: 'decision:hosting',
    payment_provider: 'decision:payment_provider',
    ecommerce_platform: 'decision:ecommerce_platform',
    email_provider: 'decision:email_provider',
    approval: 'decision:approval',
  };

  const findMissingCoverageAdditions = (
    currentQuestions: ClientQuestion[]
  ): ClientQuestion[] => {
    const additions: ClientQuestion[] = [];
    const hasCoveringQuestion = (
      itemId: string,
      stableId: string | undefined,
      domains: string[],
      title: string
    ): boolean => {
      const targetKeys = domains
        .map((d) => questionDomainToDecisionKey[d])
        .filter((k): k is string => Boolean(k));
      const itemTokens = extractSpecificDomainTokens(title);
      const isBudgetDomainCheck = domains.includes('budget');
      return [...currentQuestions, ...additions].some((q) => {
        // Missing/unclear budget items require a direct budget amount or range question;
        // a low-cost hosting or non-amount subjective phrasing question never covers it.
        if (isBudgetDomainCheck && !isDirectBudgetAmountOrRangeQuestion(q)) {
          return false;
        }
        const remapped = q.relatedItemIds.map((id) => oldToNewId.get(id) ?? id);
        if (remapped.includes(itemId)) return true;
        if (stableId && q.relatedRequirementStableIds?.includes(stableId)) return true;
        const qKey = classifyQuestionDecisionKey(q);
        if (qKey && targetKeys.includes(qKey)) return true;
        const qDomains = classifyCanonicalRequirementDomains(`${q.relatedTopic} ${q.question}`);
        if (domains.some((d) => qDomains.includes(d))) return true;
        if (domains.length === 0 && itemTokens.length > 0) {
          const qTokens = extractSpecificDomainTokens(`${q.relatedTopic} ${q.question}`);
          if (tokensOverlapStrong(itemTokens, qTokens)) return true;
        }
        return false;
      });
    };

    for (const m of syncedMissing) {
      const mDomains = classifyCanonicalRequirementDomains(`${m.title} ${m.suggestedQuestion}`);
      const mPrimaryDomain =
        mDomains.find((d) => APPLICABLE_MISSING_REQUIREMENT_DOMAINS.has(d)) ?? null;
      const isPayStrat = isPaymentIntegrationStrategyText(`${m.title} ${m.suggestedQuestion}`);
      const isEcomPlat = isEcommercePlatformSelectionText(`${m.title} ${m.suggestedQuestion}`);
      if (!mPrimaryDomain && !isPayStrat && !isEcomPlat) continue;

      if (!hasCoveringQuestion(m.id, m.stableId, mPrimaryDomain ? [mPrimaryDomain] : [], m.title)) {
        const meta = mapDomainToMissingMeta(mPrimaryDomain, m.title, isPayStrat, isEcomPlat);
        const rawSuggested = m.suggestedQuestion?.trim() ?? '';
        const questionText =
          mPrimaryDomain === 'budget' &&
          !isDirectBudgetAmountOrRangeQuestion({ question: rawSuggested, relatedTopic: m.title })
            ? meta.suggestedQuestion
            : rawSuggested || meta.suggestedQuestion;
        additions.push({
          id: `Q_AUTO_${currentQuestions.length + additions.length + 1}`,
          question: questionText,
          priority: mPrimaryDomain === 'budget' ? 'High' : m.priority,
          relatedItemIds: [m.id],
          relatedRequirementStableIds: m.stableId ? [m.stableId] : undefined,
          relatedTopic: m.title,
          whyItMatters: m.whyItMatters || `Needed to resolve missing requirement: ${m.title}.`,
          decisionKey: meta.decisionKey,
          sourceType: 'requirement',
        });
      }
    }

    for (const u of unclearRequirements) {
      const uDomains = classifyCanonicalRequirementDomains(`${u.title} ${u.explanation}`);
      const uPrimaryDomain =
        uDomains.find((d) => APPLICABLE_MISSING_REQUIREMENT_DOMAINS.has(d)) ?? null;
      if (!uPrimaryDomain) continue;
      if (!hasCoveringQuestion(u.id, u.stableId, [uPrimaryDomain], u.title)) {
        const meta = mapDomainToMissingMeta(
          uPrimaryDomain,
          u.title,
          isPaymentIntegrationStrategyText(`${u.title} ${u.explanation}`),
          isEcommercePlatformSelectionText(`${u.title} ${u.explanation}`)
        );
        additions.push({
          id: `Q_AUTO_${currentQuestions.length + additions.length + 1}`,
          question: meta.suggestedQuestion,
          priority: meta.priority,
          relatedItemIds: [u.id],
          relatedRequirementStableIds: u.stableId ? [u.stableId] : undefined,
          relatedTopic: u.title,
          whyItMatters: `Needed to clarify unresolved requirement: ${u.title}.`,
          decisionKey: meta.decisionKey,
          sourceType: 'requirement',
        });
      }
    }
    return additions;
  };

  const preAdditions = findMissingCoverageAdditions(ensureActionableQuestions);
  const firstPassQuestions = deduplicateClientQuestions(
    [...ensureActionableQuestions, ...preAdditions],
    analysis.appliedClarificationAnswers ?? [],
    confirmedRequirements.filter((c) => c.isExclusion),
    risks,
    effectiveQuestionIdContext
  );

  // Re-verify post-filtering/deduplication so any applicable missing requirement whose raw question
  // was suppressed or dropped still retains a clean actionable question with a monotonic Q# ID.
  const postAdditions = findMissingCoverageAdditions(firstPassQuestions);
  const combinedRawQuestions =
    postAdditions.length > 0
      ? deduplicateClientQuestions(
          [...firstPassQuestions, ...postAdditions],
          [], // already filtered; do not let heuristic answer text suppress newly guaranteed missing-req questions
          confirmedRequirements.filter((c) => c.isExclusion),
          risks,
          effectiveQuestionIdContext
        )
      : firstPassQuestions;

  const usedQuestionStableIds = new Set<string>();
  const clientQuestions: ClientQuestion[] = combinedRawQuestions.map((q) => {
    const remappedIds = q.relatedItemIds
      .map((id) => oldToNewId.get(id) ?? id)
      .filter((id) => validAllIds.has(id));
    const remappedReqStableIds = Array.from(
      new Set([
        ...(q.relatedRequirementStableIds ?? []),
        ...remappedIds.map((id) => reqIdToStableId.get(id)).filter((s): s is string => Boolean(s)),
      ])
    );

    const validLinkedRiskStableIds = Array.from(
      new Set([
        ...(q.relatedRiskStableIds ?? []).filter((sid) => riskStableIdToId.has(sid)),
        ...(q.relatedRiskIds ?? [])
          .map((rid) => riskIdToStableId.get(rid))
          .filter((sid): sid is string => Boolean(sid)),
        ...(q.relatedRiskId && riskIdToStableId.has(q.relatedRiskId)
          ? [riskIdToStableId.get(q.relatedRiskId)!]
          : []),
      ])
    );
    const validLinkedRiskIds = Array.from(
      new Set([
        ...validLinkedRiskStableIds
          .map((sid) => riskStableIdToId.get(sid))
          .filter((rid): rid is string => Boolean(rid)),
        ...(q.relatedRiskIds ?? []).filter((rid) => validRiskIds.has(rid)),
        ...(q.relatedRiskId && validRiskIds.has(q.relatedRiskId) ? [q.relatedRiskId] : []),
      ])
    );

    const stableId = computeStableQuestionId(q, q.decisionKey, usedQuestionStableIds);
    return {
      ...q,
      stableId,
      relatedItemIds: Array.from(new Set(remappedIds)),
      relatedRequirementStableIds:
        remappedReqStableIds.length > 0 ? remappedReqStableIds : undefined,
      relatedRiskId: validLinkedRiskIds[0],
      relatedRiskIds: validLinkedRiskIds.length > 0 ? validLinkedRiskIds : undefined,
      relatedRiskStableIds:
        validLinkedRiskStableIds.length > 0 ? validLinkedRiskStableIds : undefined,
    };
  });

  // Back-link risks -> open clientQuestions via stable IDs
  const syncedRisks: ProjectRiskItem[] = risks.map((risk) => {
    const linkedQuestions = clientQuestions.filter(
      (q) =>
        (risk.stableId && q.relatedRiskStableIds?.includes(risk.stableId)) ||
        q.relatedRiskIds?.includes(risk.id) ||
        q.relatedRiskId === risk.id ||
        q.relatedItemIds.includes(risk.id)
    );
    const linkedQIds = linkedQuestions.map((q) => q.id);
    const linkedQStableIds = linkedQuestions
      .map((q) => q.stableId)
      .filter((sid): sid is string => Boolean(sid));
    return {
      ...risk,
      relatedQuestionIds: linkedQIds.length > 0 ? linkedQIds : undefined,
      relatedQuestionStableIds: linkedQStableIds.length > 0 ? linkedQStableIds : undefined,
    };
  });

  // Synchronize clarificationTrace.linkedRiskIds AND linkedRequirementIds strictly from
  // deterministically validated final provenance & semantic ownership — NEVER relying on
  // stale positional display IDs (which can shift across reordering/renumbering and falsely
  // attach a clarification answer like event-content delivery to an unrelated requirement like QR-code Tickets!).
  const allClarificationLinkedReqs: Array<{
    id: string;
    stableId?: string;
    title: string;
    description?: string;
    category?: string;
    supportingQuote: string;
    evidenceSource?: EvidenceSource;
    evidenceQuestionId?: string;
    evidenceAnswerId?: string;
  }> = [
    ...confirmedRequirements.map((c) => ({
      id: c.id,
      stableId: c.stableId,
      title: c.title,
      description: c.description,
      category: c.category,
      supportingQuote: c.supportingQuote,
      evidenceSource: c.evidenceSource,
      evidenceQuestionId: c.evidenceQuestionId,
      evidenceAnswerId: c.evidenceAnswerId,
    })),
    ...unclearRequirements.map((u) => ({
      id: u.id,
      stableId: u.stableId,
      title: u.title,
      description: u.explanation,
      category: u.category,
      supportingQuote: u.supportingQuote,
      evidenceSource: u.evidenceSource,
      evidenceQuestionId: u.evidenceQuestionId,
      evidenceAnswerId: u.evidenceAnswerId,
    })),
  ];

  const clarificationTrace = analysis.clarificationTrace?.map((tr) => {
    const validatedLinkedRisks = syncedRisks.filter((r) => {
      if (tr.answerId && r.resolutionAnswerIds?.includes(tr.answerId)) return true;
      if (!tr.answerId && r.resolutionQuestionIds?.includes(tr.questionId)) return true;
      return r.supportingEvidence.some(
        (ev) =>
          ev.source === 'clarification_answer' &&
          ((tr.answerId && ev.answerId === tr.answerId) ||
            (!tr.answerId &&
              ev.sourceQuestionId === tr.questionId &&
              ev.quote.trim().toLowerCase() === tr.answerText.trim().toLowerCase()))
      );
    });

    const validatedRiskIds = Array.from(new Set(validatedLinkedRisks.map((r) => r.id)));
    const validatedRiskStableIds = Array.from(
      new Set(
        validatedLinkedRisks
          .map((r) => r.stableId)
          .filter((sid): sid is string => Boolean(sid))
      )
    );

    // Authoritative provenance-based requirement association:
    // ONLY link a requirement if it genuinely carries verified `clarification_answer` provenance
    // owned by THIS answer AND passes semantic domain compatibility (never link `original_request`
    // items like QR-code Tickets or stale positional C# references!).
    const trAnswerText = tr.answerText.trim();
    const trClauses = trAnswerText ? analyzeMixedStatementClauses(trAnswerText) : null;
    const trPositiveQuote =
      trClauses && trClauses.positiveClauses.length > 0
        ? trClauses.positiveClauses.map((c) => c.text.trim()).join('. ')
        : trAnswerText;

    const validatedLinkedReqs =
      tr.status === 'answered' && trAnswerText.length > 0
        ? allClarificationLinkedReqs.filter((req) => {
            if (req.evidenceSource !== 'clarification_answer') return false;
            if (!isRequirementSemanticallyCompatibleWithAnswer(req, tr)) return false;

            // 1. Exact stable answerId ownership
            if (tr.answerId && req.evidenceAnswerId) {
              return req.evidenceAnswerId === tr.answerId;
            }
            // 2. Question ID + verified quote substring ownership
            if (
              req.evidenceQuestionId &&
              req.evidenceQuestionId === tr.questionId &&
              (isQuoteOwnedByAnswer(req.supportingQuote, trAnswerText) ||
                isQuoteOwnedByAnswer(req.supportingQuote, trPositiveQuote))
            ) {
              return true;
            }
            // 3. Direct verbatim quote ownership when answerId is absent on the requirement
            if (
              !req.evidenceAnswerId &&
              (isQuoteOwnedByAnswer(req.supportingQuote, trAnswerText) ||
                isQuoteOwnedByAnswer(req.supportingQuote, trPositiveQuote))
            ) {
              return true;
            }
            return false;
          })
        : [];

    const finalLinkedReqIds = Array.from(new Set(validatedLinkedReqs.map((r) => r.id)));
    const finalLinkedReqStableIds = Array.from(
      new Set(
        validatedLinkedReqs
          .map((r) => r.stableId)
          .filter((sid): sid is string => Boolean(sid))
      )
    );

    return {
      ...tr,
      linkedRequirementIds: finalLinkedReqIds,
      linkedRequirementStableIds:
        finalLinkedReqStableIds.length > 0 ? finalLinkedReqStableIds : undefined,
      linkedRiskIds: validatedRiskIds,
      linkedRiskStableIds: validatedRiskStableIds.length > 0 ? validatedRiskStableIds : undefined,
    };
  });

  // Compute monotonic nextQuestionNumber across all historical + current questions
  let highestQNum = Math.max(
    0,
    (questionIdContext?.nextQuestionNumber ?? 1) - 1,
    (analysis.nextQuestionNumber ?? 1) - 1
  );
  for (const id of questionIdContext?.usedQuestionIds ?? []) {
    highestQNum = Math.max(highestQNum, parseQuestionNumber(id));
  }
  for (const pq of questionIdContext?.previousQuestions ?? []) {
    highestQNum = Math.max(highestQNum, parseQuestionNumber(pq.id));
  }
  for (const ans of analysis.appliedClarificationAnswers ?? []) {
    highestQNum = Math.max(highestQNum, parseQuestionNumber(ans.questionId));
  }
  for (const q of clientQuestions) {
    highestQNum = Math.max(highestQNum, parseQuestionNumber(q.id));
  }
  const nextQuestionNumber = highestQNum + 1;

  // 5. Deduplicate identical/equivalent privacy constraints in analysis.constraints while preserving evidence
  const dedupedConstraints: string[] = [];
  const rawConstraints = analysis.constraints ?? [];
  const coveredPrivacyTokens = new Set<string>();
  const extractConstraintCoreText = (c: string): string =>
    c
      .replace(/^(?:constraint|out\s+of\s+scope\s*\(excluded\)|privacy\s*\/\s*data\s+constraint|excluded):\s*/i, '')
      .replace(/\s*\("[^"]*"\)\s*$/, '')
      .trim();

  for (const rawC of rawConstraints) {
    const trimmed = rawC.trim();
    if (!trimmed) continue;
    const normFull = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const isPrivacyLine = detectPrivacyOrDataConstraint(trimmed);

    if (isPrivacyLine) {
      const coreText = extractConstraintCoreText(trimmed);
      const coreTargets = extractPrivacyTargetTokens(coreText);
      const fullTargets = extractPrivacyTargetTokens(trimmed);
      const primarySig = (coreTargets.length > 0 ? coreTargets : fullTargets).join('|');
      const hasQuotedEvidence = /\("[^"]+"\)/.test(trimmed);

      const dupIdx = dedupedConstraints.findIndex((existing) => {
        if (!detectPrivacyOrDataConstraint(existing)) return false;
        const exNorm = existing.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (exNorm === normFull) return true;
        const exCore = extractConstraintCoreText(existing);
        const exCoreTargets = extractPrivacyTargetTokens(exCore);
        const exFullTargets = extractPrivacyTargetTokens(existing);
        const exPrimarySig = (exCoreTargets.length > 0 ? exCoreTargets : exFullTargets).join('|');
        return primarySig.length >= 3 && primarySig === exPrimarySig;
      });

      if (dupIdx !== -1) {
        const existing = dedupedConstraints[dupIdx];
        const existingHasQuote = /\("[^"]+"\)/.test(existing);
        // Prefer the version that preserves verbatim quoted evidence
        if (hasQuotedEvidence && !existingHasQuote) {
          dedupedConstraints[dupIdx] = trimmed;
        }
        continue;
      }

      // If this is a compound auto-appended constraint (e.g. 'Constraint: Exclude Contact Information ("Do not collect location or contacts")')
      // and every single privacy target token is already covered by existing constraints, skip the redundant duplicate!
      if (
        /^constraint:\s*/i.test(trimmed) &&
        fullTargets.length > 0 &&
        fullTargets.every((t) => coveredPrivacyTokens.has(t))
      ) {
        continue;
      }

      for (const t of coreTargets.length > 0 ? coreTargets : fullTargets) {
        coveredPrivacyTokens.add(t);
      }
      dedupedConstraints.push(trimmed);
    } else {
      const exactDup = dedupedConstraints.some(
        (existing) => existing.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normFull
      );
      if (!exactDup) {
        dedupedConstraints.push(trimmed);
      }
    }
  }

  // 6. Recompute readiness score deterministically using exact unchanged formula
  const readinessScore = calculateReadinessScore(
    confirmedRequirements.length,
    unclearRequirements.length,
    syncedMissing.length
  );

  return {
    ...analysis,
    confirmedRequirements,
    unclearRequirements,
    missingInformation: syncedMissing,
    deliverables,
    risks: syncedRisks,
    clientQuestions,
    clarificationTrace,
    constraints:
      dedupedConstraints.length > 0
        ? dedupedConstraints
        : analysis.constraints,
    pendingDecisions: syncedPendingDecisions,
    nextQuestionNumber,
    readinessScore,
  };
}

export function assembleBriefAnalysis(params: {
  originalRequest: string;
  raw: RawGeminiExtraction;
  gate2And3: Gate2And3Output;
  gate4: ReturnType<typeof applySemanticReviewGate>;
  modelUsed: string;
  modelCallsUsed: number;
  risks?: ProjectRiskItem[];
  riskAssessmentMode?: 'gemini-live' | 'rule-based-limited';
  clientQuestionsOverride?: ClientQuestion[];
  clarificationRound?: number;
  clarificationSummary?: string[];
  clarificationTrace?: ClarificationAnswerTrace[];
  appliedClarificationAnswers?: ClarificationAnswer[];
  previousRequirements?: PreviousRequirementRef[];
  questionIdContext?: QuestionIdContext;
}): BriefAnalysis {
  const {
    originalRequest,
    raw,
    gate2And3,
    gate4,
    modelUsed,
    modelCallsUsed,
    risks = [],
    riskAssessmentMode = 'gemini-live',
    clientQuestionsOverride,
    clarificationRound,
    clarificationSummary,
    clarificationTrace,
    appliedClarificationAnswers = [],
    previousRequirements = [],
    questionIdContext,
  } = params;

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

  // Deduplicate & filter client questions cleanly across requirements and risks
  const baseQuestions = clientQuestionsOverride ?? gate2And3.clientQuestions;
  const filteredQuestions: ClientQuestion[] = deduplicateClientQuestions(
    baseQuestions,
    appliedClarificationAnswers,
    exclusions,
    risks,
    questionIdContext
  );

  // Ensure every confirmed exclusion/constraint is reflected under Constraints (and never under Deliverables)
  const baseConstraints = raw.constraints.filter(
    (c) => !/no explicit constraints stated/i.test(c)
  );
  for (const excl of exclusions) {
    const exclTokens = extractNegatedTopicTokens(excl.supportingQuote);
    const exclTitleTokens = extractTopicTokens(
      excl.title.replace(/^(?:excluded|constraint|privacy\s*\/\s*data\s+constraint|exclude):\s*/i, '')
    );
    const allBaseConstraintTokens = new Set(
      baseConstraints.flatMap((c) => extractTopicTokens(c).map(normalizeContradictionStem))
    );
    const alreadyPresent = baseConstraints.some((c) => {
      const cLower = c.toLowerCase();
      if (cLower.includes(excl.supportingQuote.toLowerCase())) return true;
      const cTokens = extractTopicTokens(c);
      if (exclTokens.length > 0 && tokensOverlapStrong(exclTokens, cTokens)) return true;
      if (exclTitleTokens.length > 0 && tokensOverlapStrong(exclTitleTokens, cTokens)) return true;
      return false;
    }) || (
      exclTokens.length > 0 &&
      exclTokens.every((t) => allBaseConstraintTokens.has(normalizeContradictionStem(t)))
    );
    if (!alreadyPresent) {
      const prefix = excl.constraintKind === 'constraint' ? 'Constraint' : 'Out of scope (Excluded)';
      baseConstraints.push(`${prefix}: ${excl.title} ("${excl.supportingQuote}")`);
    }
  }

  // Record missing-reference-material notes separately (never as excluded features!)
  const missingRefSources: Array<{ text: string; label: string }> = [
    ...analyzeMixedStatementClauses(originalRequest).missingReferenceClauses.map((c) => ({
      text: c.text.trim(),
      label: 'Original Request',
    })),
    ...appliedClarificationAnswers
      .filter((a) => a.status === 'answered' && a.answerText.trim().length > 0)
      .flatMap((a) =>
        analyzeMixedStatementClauses(a.answerText).missingReferenceClauses.map((c) => ({
          text: c.text.trim(),
          label: `Clarification ${a.questionId}`,
        }))
      ),
  ];
  for (const refNote of missingRefSources) {
    const alreadyNoted = baseConstraints.some((c) =>
      c.toLowerCase().includes(refNote.text.toLowerCase()) ||
      /\bno\s+(?:example|reference)\s+websites?\b/i.test(c)
    );
    if (!alreadyNoted) {
      baseConstraints.push(
        `Reference note (${refNote.label}): Client does not currently have example/reference websites ("${refNote.text}").`
      );
    }
  }

  // Record scheduled future client content-delivery commitments cleanly under Constraints
  for (const ans of appliedClarificationAnswers) {
    if (ans.status !== 'answered' || !ans.answerText.trim()) continue;
    if (!isScheduledFutureContentDeliveryAnswer(ans)) continue;
    const ansQuote = ans.answerText.trim();
    const alreadyRecorded = baseConstraints.some((c) =>
      c.toLowerCase().includes(ansQuote.toLowerCase()) ||
      /\b(scheduled\s+(?:for\s+)?delivery|deliver\s+all\s+event\s+details|client\s+content.*delivery\s+schedule)\b/i.test(c)
    );
    if (!alreadyRecorded) {
      baseConstraints.push(
        `Content delivery schedule (${ans.questionId}): "${ansQuote}" (actual content remains pending delivery).`
      );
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

  const assembled: BriefAnalysis = {
    projectTitle: raw.projectTitle,
    projectOverview: raw.projectOverview,
    originalRequest,
    objectives: raw.objectives,
    confirmedRequirements,
    unclearRequirements,
    missingInformation: gate2And3.missingInformation,
    clientQuestions: filteredQuestions,
    deliverables: gate2And3.deliverables,
    constraints,
    pendingDecisions:
      raw.pendingDecisions.length > 0
        ? raw.pendingDecisions
        : gate2And3.missingInformation.map((m) => `${m.title} — not specified in original request`),
    readinessScore,
    recommendedNextSteps: raw.recommendedNextSteps,
    risks,
    riskAssessmentMode,
    clarificationRound,
    clarificationSummary,
    clarificationTrace,
    appliedClarificationAnswers: appliedClarificationAnswers.length > 0 ? appliedClarificationAnswers : undefined,
    analysisMode: 'gemini-live',
    modelUsed,
    reviewStatus: 'ai-draft',
    analyzedAt: new Date().toISOString(),
    validationWarnings: gate4.validationWarnings,
    trustGateSummary,
  };

  return validateCrossReferencesAndConsistency(assembled, previousRequirements, questionIdContext);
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
      const sourceLabel =
        item.evidenceSource === 'clarification_answer'
          ? `Clarification Answer${item.evidenceQuestionId ? ` ${item.evidenceQuestionId}` : ''}`
          : 'Original Client Request';
      lines.push(`- **${item.id} ${item.title}** ${tag} (${item.category})`);
      lines.push(`  ${item.description}`);
      lines.push(`  Evidence (${sourceLabel} · ${item.quoteVerification.matchType}): "${item.supportingQuote}"`);
    });
  }

  if (analysis.clarificationTrace && analysis.clarificationTrace.length > 0) {
    lines.push('', `## Clarification Summary (Round ${analysis.clarificationRound ?? 1})`);
    analysis.clarificationTrace.forEach((tr) => {
      const targets = [...(tr.linkedRequirementIds ?? []), ...(tr.linkedRiskIds ?? [])];
      const suffix = targets.length > 0 ? ` → ${targets.join(', ')}` : '';
      lines.push(
        `- **${tr.questionId}** (${tr.relatedTopic}) [${tr.outcome.toUpperCase()}]: ${tr.answerText || tr.note}${suffix}`
      );
    });
  } else if (analysis.clarificationSummary && analysis.clarificationSummary.length > 0) {
    lines.push('', `## Clarification Summary (Round ${analysis.clarificationRound ?? 1})`);
    analysis.clarificationSummary.forEach((entry) => lines.push(`- ${entry}`));
  }

  lines.push('', `## 5. Unclear Requirements (${analysis.unclearRequirements.length})`);
  if (analysis.unclearRequirements.length === 0) {
    lines.push('- None identified.');
  } else {
    analysis.unclearRequirements.forEach((item) => {
      const sourceLabel =
        item.evidenceSource === 'clarification_answer'
          ? `Clarification Answer${item.evidenceQuestionId ? ` ${item.evidenceQuestionId}` : ''}`
          : 'Original Client Request';
      const quoteNote =
        item.quoteVerification.matchType === 'unverified'
          ? `Unverified quote: "${item.supportingQuote}"`
          : `Quote (${sourceLabel} · ${item.quoteVerification.matchType}): "${item.supportingQuote}"`;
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
      lines.push(
        `- [${d.checked ? 'x' : ' '}] **${d.name}**${maps}: ${d.description}${d.supportingEvidence ? ` (Evidence: "${d.supportingEvidence}")` : ''}`
      );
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
  analysis.clientQuestions.forEach((q) => {
    lines.push(`- **${q.id}** [${q.priority}] ${q.question}`);
    lines.push(`  Relates to: ${q.relatedTopic} — ${q.whyItMatters}`);
  });

  lines.push('', '## 9. Known Constraints');
  analysis.constraints.forEach((c) => lines.push(`- ${c}`));

  lines.push('', '## 10. Pending Decisions');
  analysis.pendingDecisions.forEach((p) => lines.push(`- ${p}`));

  const readinessDependencyDistinctionNote = buildReadinessDependencyDistinctionNote(analysis);
  lines.push(
    '',
    '## 11. Brief Readiness Score',
    `- Score: **${analysis.readinessScore.score} / 100** (${analysis.readinessScore.statusLabel})`,
    `- Counts: ${analysis.readinessScore.confirmedCount} Confirmed, ${analysis.readinessScore.unclearCount} Unclear, ${analysis.readinessScore.missingCount} Missing (${analysis.readinessScore.totalCount} total)`,
    `- Formula: ${analysis.readinessScore.formulaText}`,
    `- Note: ${analysis.readinessScore.disclaimer}`,
    ...(readinessDependencyDistinctionNote
      ? [`- Implementation Dependency Note: ${readinessDependencyDistinctionNote}`]
      : []),
    '',
    '## 12. Recommended Next Steps',
    ...analysis.recommendedNextSteps.map((s, idx) => `${idx + 1}. ${s}`)
  );

  const risks = analysis.risks ?? [];
  lines.push('', `## 13. Scope-Risk & Contradiction Assessment (${risks.length})`);
  if (risks.length === 0) {
    lines.push('- No significant risks identified in the provided information.');
  } else {
    risks.forEach((risk) => {
      const statusText =
        risk.dependencyState === 'decision_resolved_dependency_pending'
          ? /merchant|onboarding/i.test(risk.outstandingDependencyNote ?? '')
            ? 'Open · Provider Selected (Onboarding Pending)'
            : /platform/i.test(risk.outstandingDependencyNote ?? '')
              ? 'Open · Partially Resolved (Platform Pending)'
              : 'Open · Schedule Confirmed'
          : risk.status;
      lines.push(
        `- **${risk.id} ${risk.title}** [${risk.severity} Severity · ${risk.category} · ${statusText}]`
      );
      lines.push(`  Current explanation: ${risk.explanation}`);
      if (risk.originalExplanation && risk.originalExplanation !== risk.explanation) {
        lines.push(`  Original risk context: ${risk.originalExplanation}`);
      }
      lines.push(`  Potential impact: ${risk.potentialImpact}`);
      lines.push(`  Recommended resolution: ${risk.recommendedResolution}`);
      if (risk.resolutionNote) {
        lines.push(`  Resolution status note: ${risk.resolutionNote}`);
      }
      if (risk.outstandingDependencyNote) {
        const cleanNote = risk.outstandingDependencyNote
          .replace(/^Outstanding implementation dependency:\s*/i, '')
          .trim();
        lines.push(`  Outstanding implementation dependency: ${cleanNote}`);
      }
      risk.supportingEvidence.forEach((ev) => {
        const src =
          ev.source === 'clarification_answer'
            ? `Clarification Answer${ev.sourceQuestionId ? ` ${ev.sourceQuestionId}` : ''}`
            : 'Original Client Request';
        lines.push(`  Evidence (${src}): "${ev.quote}"`);
      });
    });
  }

  return lines.join('\n');
}
