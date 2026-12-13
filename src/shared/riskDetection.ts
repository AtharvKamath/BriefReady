import type {
  ClarificationAnswer,
  ClientQuestion,
  ConfirmedRequirement,
  DependencyResolutionState,
  MissingInformation,
  ProjectRiskItem,
  RiskCategory,
  RiskEvidenceItem,
  RiskSeverity,
  RiskStatus,
  UnclearRequirement,
} from './types.ts';
import type { RawProjectRisk } from './schema.ts';
import {
  analyzeMixedStatementClauses,
  answerSpecifiesPaymentIntegrationStrategy,
  classifyClarificationDecisionStance,
  classifyQuestionDecisionKey,
  contradictionTokensAligned,
  deduplicateClientQuestions,
  detectNegationCue,
  detectOptionalOrConditionalCues,
  detectPaymentSemantics,
  detectPromptInjection,
  extractContradictionSubjectTokens,
  extractNegatedTopicTokens,
  extractSpecificDomainTokens,
  extractTopicTokens,
  extractUnresolvedDecisionDomains,
  findAllContradictionPairs,
  isUnresolvedDecisionClause,
  isVagueOrUndecidedClarificationAnswer,
  resolveContradictionStanceForAnswer,
  splitIntoSentenceSpans,
  verifySourceQuote,
  type QuestionIdContext,
} from './verification.ts';

export interface PreviousRiskRef {
  id: string;
  stableId?: string;
  title: string;
  category: RiskCategory;
  status: RiskStatus;
  dependencyState?: DependencyResolutionState;
}

export type DependencySubtopic =
  | 'payment_gateway'
  | 'ecommerce_platform'
  | 'payment_and_platform'
  | 'email_messaging'
  | 'client_content_details'
  | 'external_approval'
  | 'external_api'
  | 'payment_and_email';

const COMPLEX_SCOPE_REGEX =
  /\b(e-?commerce|online\s+(?:\w+\s+){0,2}store|full\s*store|product\s+catalog(?:ue)?|catalog(?:ue)?|shopping\s*cart|checkout|upi\s+payments?|online\s+payments?|payment\s*(?:gateway|processing|integration|methods?)|blog|cms|customer\s*accounts?|user\s*accounts?|admin\s*(?:panel|dashboard|portal|inventory)|mobile\s*app|android\s*and\s*ios|live\s*tracking|multi[- ]?vendor|marketplace|booking\s*(?:system|platform)|dashboard|inventory\s*management)\b/gi;

const SCOPE_CREEP_PATTERNS: Array<{
  slug: string;
  regex: RegExp;
  title: string;
  domainTopics: string[];
  explanation: string;
  impact: string;
  resolution: string;
  question: string;
  severity: RiskSeverity;
}> = [
  {
    slug: 'REVISIONS',
    regex: /\b(unlimited\s+revisions?|endless\s+changes?|change\s+anything\s+anytime|as\s+many\s+changes\s+as\s+needed)\b/i,
    title: 'Unbounded revision expectations',
    domainTopics: ['revision', 'revisions', 'rounds', 'changes', 'change-request'],
    explanation: 'The request mentions unlimited or open-ended revisions without a fixed revision cap or change-request process.',
    impact: 'Can extend delivery timelines indefinitely and create disputes over unpaid rework.',
    resolution: 'Define a fixed number of design/development revision rounds and a written change-request process for extra changes.',
    question: 'How many structured revision rounds should be included in Version 1, and how should post-approval changes be handled?',
    severity: 'High',
  },
  {
    slug: 'BENCHMARK',
    regex: /\b(all\s+possible\s+features?|everything\s+(?:like|from)\s+\w+|every\s+feature|like\s+(?:zomato|amazon|uber|airbnb|flipkart|swiggy|shopify)|add\s+more\s+features?\s+later\s+as\s+needed|future\s+integrations?\s+included)\b/i,
    title: 'Open-ended or benchmark-based scope boundaries',
    domainTopics: ['version', 'phase', 'mvp', 'boundaries', 'backlog', 'freeze'],
    explanation: 'Broad phrases referencing large benchmark platforms or "all possible features" leave Version 1 boundaries undefined.',
    impact: 'Client and delivery team may hold very different expectations of what is included in the initial build.',
    resolution: 'Lock an explicit Version 1 feature checklist and move future ideas into a clearly separated Phase 2 backlog.',
    question: 'Which specific must-have features belong strictly in Version 1, and which capabilities should be deferred to Phase 2?',
    severity: 'High',
  },
  {
    slug: 'ADDITIONS',
    regex: /\b(anything\s+else\s+we\s+think\s+of|more\s+pages?\s+later|extra\s+modules?\s+if\s+needed|we\s+may\s+add\s+more\s+during\s+development)\b/i,
    title: 'Uncontrolled mid-project scope additions',
    domainTopics: ['freeze', 'scope', 'phase', 'backlog', 'version', 'additions'],
    explanation: 'The request leaves room to add unspecified pages or modules mid-build without defined boundaries.',
    impact: 'Unplanned additions during implementation can derail deadlines and budget alignment.',
    resolution: 'Agree on a baseline scope freeze before development and document how new requests affect schedule and cost.',
    question: 'Should Version 1 freeze a fixed page and feature list before development starts, with new ideas logged for Phase 2?',
    severity: 'Medium',
  },
];

const DEPENDENCY_PATTERNS: Array<{
  subtopic: DependencySubtopic;
  regex: RegExp;
  title: string;
  domainTopics: string[];
  explanation: string;
  impact: string;
  resolution: string;
  question: string;
  severity: RiskSeverity;
}> = [
  {
    subtopic: 'payment_gateway',
    regex: /\b(payment\s*(?:gateway|provider|processor)s?\s*(?:is|are)?\s*(?:not\s+selected|not\s+chosen|not\s+decided|tbd|pending|yet\s+to\s+be\s+(?:selected|chosen))|(?:have\s+not|haven'?t|not\s+yet)\s+(?:chosen|selected|picked|decided\s+on|finalized)\s+(?:a\s+|an\s+|any\s+)?(?:[^.]{0,45}\s+)?payment\s*(?:gateway|provider|processor)|no\s+payment\s*(?:gateway|provider|processor)\s+(?:has\s+been\s+)?(?:selected|chosen)|need\s+online\s+payments?\s+but\s+(?:have\s+not|haven'?t|no)\s+(?:chosen|selected))\b/i,
    title: 'Unselected payment gateway dependency',
    domainTopics: ['payment', 'gateway', 'merchant', 'processor'],
    explanation: 'Online payments are requested, but no payment gateway or merchant account provider has been chosen yet.',
    impact: 'Payment API integration, KYC/merchant onboarding, fees, and checkout testing cannot be finalized until a provider is chosen.',
    resolution: 'Confirm the payment provider (e.g., Razorpay, Stripe, Cashfree) and merchant verification status before building checkout.',
    question: 'Which payment gateway will be used (for example Razorpay or Stripe), and is the merchant account already active?',
    severity: 'High',
  },
  {
    subtopic: 'ecommerce_platform',
    regex: /\b((?:e-?commerce|storefront)\s+platform\s*(?:is|are)?\s*(?:not\s+selected|not\s+chosen|not\s+decided|tbd|pending|yet\s+to\s+be\s+(?:selected|chosen))|(?:have\s+not|haven'?t|not\s+yet)\s+(?:chosen|selected|picked|decided\s+on|finalized)\s+(?:a\s+|an\s+|any\s+)?(?:[^.]{0,55}\s+)?(?:e-?commerce\s+platform|storefront\s+platform)|no\s+(?:e-?commerce\s+)?platform\s+(?:has\s+been\s+)?(?:selected|chosen))\b/i,
    title: 'Unselected e-commerce platform dependency',
    domainTopics: ['ecommerce', 'platform', 'storefront', 'shopify', 'woocommerce'],
    explanation: 'Online ordering is required, but no e-commerce platform or custom technology stack has been selected yet.',
    impact: 'Architecture, plugin/integration costs, checkout implementation, and delivery timeline cannot be locked until the platform is selected.',
    resolution: 'Confirm whether the site will use a hosted platform (e.g., Shopify, WooCommerce) or a custom web application stack.',
    question: 'Which e-commerce platform or technology stack should be used (for example Shopify, WooCommerce, or a custom build)?',
    severity: 'High',
  },
  {
    subtopic: 'email_messaging',
    regex: /\b((?:email|sms|messaging)\s*(?:confirmation|notification|service|provider|gateway)s?[^.]{0,50}(?:not\s+selected|not\s+decided|not\s+chosen|tbd|pending)|(?:have\s+not|haven'?t|not\s+yet)\s+(?:chosen|selected|picked|decided\s+on|finalized)\s+(?:a\s+|an\s+|any\s+)?(?:[^.]{0,45}\s+)?(?:email|sms|messaging)\s*(?:service|provider|gateway)|(?:email|sms)\s+provider\s+yet)\b/i,
    title: 'Unselected email or messaging service provider',
    domainTopics: ['email', 'sms', 'messaging', 'smtp', 'transactional'],
    explanation: 'Automated confirmations or reminders depend on an external email/SMS provider that has not yet been selected.',
    impact: 'Sender domain verification, delivery limits, and integration credentials may delay launch if chosen late.',
    resolution: 'Select the transactional email/SMS provider and confirm who owns the account and API credentials.',
    question: 'Which transactional email or SMS provider should be used for automated confirmations, and who will own the account?',
    severity: 'Medium',
  },
  {
    subtopic: 'client_content_details',
    regex: /\b((?:client|we|organizers?|team)\s+will\s+(?:provide|send|share)\s+[^.]{0,60}\blater\b|details?\s+(?:will\s+be\s+)?(?:shared|provided|sent)\s+later|assets?\s+(?:are\s+)?not\s+ready\s+yet|content\s+(?:will\s+be\s+)?(?:shared|sent|provided)\s+later|datasets?\s+(?:is|are)?\s*(?:not\s+available|unavailable|pending|not\s+ready)|pending\s+(?:client|third[- ]?party|external)\s+(?:approval|assets?|data|dataset|details?))\b/i,
    title: 'Pending client-provided content or external assets',
    domainTopics: ['content', 'assets', 'event', 'details', 'dataset', 'copy', 'media'],
    explanation: 'Project progress depends on content, event details, datasets, or assets that the client plans to supply at an unspecified later time.',
    impact: 'Late content or schema details can block UI layout finalization, data modeling, and launch readiness.',
    resolution: 'Set a clear cutoff date for client-provided data/assets and agree on placeholder structure if details arrive later.',
    question: 'By what specific date will all required client content, event details, or media assets be delivered?',
    severity: 'Medium',
  },
  {
    subtopic: 'external_api',
    regex: /\b(third[- ]?party\s+(?:api|integration|service|system|provider)s?|external\s+(?:api|approval|vendor|crm|erp|dataset)s?|awaiting\s+(?:external|vendor|management|legal|regulatory)\s+approvals?|integrate\s+with\s+(?:existing|external)\s+\w+)\b/i,
    title: 'External third-party integration or approval dependency',
    domainTopics: ['api', 'sandbox', 'credentials', 'vendor', 'approval', 'crm', 'erp'],
    explanation: 'The request relies on external APIs, existing systems, or third-party approvals whose documentation and credentials are not confirmed.',
    impact: 'Missing API docs, sandbox access, or vendor approvals can introduce unexpected engineering delays.',
    resolution: 'Verify API documentation, sandbox credentials, rate limits, and responsible contact persons upfront.',
    question: 'Which exact third-party systems must be integrated, and are API docs and sandbox credentials available now?',
    severity: 'Medium',
  },
];

// Strict domain-specific deterministic validation patterns
const PAYMENT_GATEWAY_SELECTION_RE =
  /\b(razorpay|stripe|paypal|cashfree|payu|phonepe|paytm|instamojo|square|adyen|braintree|billdesk|ccavenue|easebuzz|juspay|worldpay|authorize\.net|mollie|merchant\s+account|hosted\s+checkout|payment\s*(?:gateway|processor|provider)\s+(?:is|will\s+be|:)\s*[a-z0-9]+|use\s+[a-z0-9]+\s+(?:for\s+)?(?:payments?|checkout))\b/i;

const PAYMENT_EXCLUSION_RE =
  /\b(no\s+online\s+payments?|no\s+payment\s+gateway|cash\s+on\s+delivery\s+only|offline\s+payments?\s+only|free\s+(?:events?|tickets?|registration)\s+only|do\s+not\s+need\s+(?:online\s+)?payments?)\b/i;

const EMAIL_PROVIDER_SELECTION_RE =
  /\b(resend|sendgrid|aws\s*ses|\bses\b|mailgun|postmark|mailchimp|mandrill|brevo|sendinblue|sparkpost|mailjet|smtp|zoho\s*mail|google\s+workspace|gmail\s*smtp|microsoft\s*365|outlook\s*smtp|twilio|msg91|gupshup|plivo|vonage|fast2sms|verified\s+email\s+(?:account|domain|sender)|transactional\s+email\s+(?:provider|service)\s+(?:is|will\s+be))\b/i;

const EMAIL_EXCLUSION_RE =
  /\b(no\s+(?:automated\s+)?email(?:\s+confirmations?)?|no\s+sms|do\s+not\s+send\s+(?:emails?|sms)|skip\s+email\s+confirmations?)\b/i;

const CONTENT_ALREADY_READY_RE =
  /\b((?:all\s+)?(?:event\s+details|content|copy|photos|images|assets|data|dataset)(?:[^.]{0,60}?)\b(?:are|is)\s+(?!not\b)(?:already\s+)?(?:ready|available|finalized|supplied|provided|completed|shared|in\s+hand)|already\s+have\s+(?:all\s+)?(?:event\s+details|content|copy|photos|assets)|(?:shared|supplied|provided|uploaded)\s+(?:already|today|now)|available\s+immediately)\b/i;

const FUTURE_DELIVERY_SCHEDULE_RE =
  /\b((?:will\s+)?(?:deliver|provide|share|send|supply|submit|hand\s+over|upload)\s+(?:all\s+)?[^.]{0,60}?\b(?:on|by|before|within|next|in)\s+(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d+\s+(?:days?|weeks?|months?)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|next\s+(?:week|month|monday|friday)|end\s+of\s+(?:the\s+)?(?:week|month))|(?:on|by|before)\s+(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}))\b/i;

const CONTENT_SUBJECT_RE =
  /\b(event\s+details|event\s+info|content|assets?|copy|photos?|images?|media|branding|brand\s+assets?|text|descriptions?|catalog(?:ue)?|dataset|data|schedule|speakers?|lineup|venue|details)\b/i;

const BUDGET_RESOLUTION_RE =
  /\b(budget|cost|inr|usd|₹|\$|rs\.?|rupees?|increase|flexible|fixed\s+budget|reduce\s+scope|narrow\s+scope|phase\s*1|phase\s*2|mvp|priorit(?:ize|y)|core\s+features?\s+only|version\s*1\s+(?:scope|only))\b/i;

const TIMELINE_RESOLUTION_RE =
  /\b(deadline|timeline|launch\s+date|target\s+date|extend|flexible|weeks?|months?|days?|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{4}-\d{2}-\d{2}|phase\s*1|phase\s*2|mvp|milestone)\b/i;

const SCOPE_CREEP_RESOLUTION_RE =
  /\b(revision\s+rounds?|\d+\s+revisions?|fixed\s+(?:scope|pages?|feature\s+list)|scope\s+freeze|freeze\s+scope|phase\s*2|backlog|change[- ]?request|strictly\s+(?:in\s+)?version\s*1|only\s+version\s*1|mvp\s+only)\b/i;

const SECURITY_RESOLUTION_RE =
  /\b(auth|authentication|login|oauth|google\s+login|email\s+and\s+password|otp|rbac|role[- ]?based|admin\s+role|permissions?|hosted\s+checkout|hosted\s+gateway|razorpay\s+checkout|stripe\s+checkout|encrypt|retention|do\s+not\s+store|never\s+store|tokeniz|pci|mfa|2fa|privacy)\b/i;

function fnv1aHex4(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Generates a deterministic stable answer identifier when one wasn't explicitly attached
 * (e.g. from legacy clients or unit-test fixtures).
 */
export function ensureStableAnswerId(answer: ClarificationAnswer): string {
  if (answer.answerId && answer.answerId.trim().length > 0) {
    return answer.answerId.trim();
  }
  const round = answer.roundNumber ?? 1;
  const key = `${round}|${answer.questionStableId ?? ''}|${answer.questionText.trim().toLowerCase()}|${answer.answerText.trim().toLowerCase()}`;
  return `ANS-R${round}-${fnv1aHex4(key)}`;
}

/**
 * Computes a deterministic stable risk identifier (e.g., RISK-DEPPAY-3F1A) that stays constant
 * across reordering, reclassification, and multi-round clarification cycles.
 */
export function computeStableRiskId(
  category: RiskCategory,
  title: string,
  subtopicOrTokens: string,
  previousRisks: PreviousRiskRef[] = [],
  usedIds?: Set<string>
): string {
  const normTitle = title.trim().toLowerCase();
  const subKey = subtopicOrTokens.trim().toLowerCase();

  for (const prev of previousRisks) {
    if (!prev.stableId || usedIds?.has(prev.stableId)) continue;
    if (prev.category !== category) continue;

    if (prev.title.trim().toLowerCase() === normTitle) {
      usedIds?.add(prev.stableId);
      return prev.stableId;
    }

    if (category === 'Budget & Scope Risks' || category === 'Timeline & Scope Risks') {
      usedIds?.add(prev.stableId);
      return prev.stableId;
    }

    if (category === 'Dependency Risks') {
      const prevSub = classifyDependencySubtopicFromText(prev.title, '');
      const currSub = classifyDependencySubtopicFromText(title, subtopicOrTokens);
      if (prevSub && currSub && prevSub === currSub) {
        usedIds?.add(prev.stableId);
        return prev.stableId;
      }
    }

    const prevSpec = extractSpecificDomainTokens(prev.title).filter(
      (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
    );
    const currSpec = extractSpecificDomainTokens(`${title} ${subtopicOrTokens}`).filter(
      (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
    );
    if (prevSpec.length > 0 && currSpec.length > 0 && tokensOverlap(prevSpec, currSpec)) {
      usedIds?.add(prev.stableId);
      return prev.stableId;
    }
  }

  const catPrefixMap: Record<RiskCategory, string> = {
    'Contradictory Requirements': 'CONF',
    'Scope Creep Risks': 'SCOPE',
    'Budget & Scope Risks': 'BUDG',
    'Timeline & Scope Risks': 'TIME',
    'Dependency Risks': 'DEP',
    'Privacy & Security Risks': 'PRIV',
  };
  const catPrefix = catPrefixMap[category] ?? 'RISK';
  const slug =
    subKey
      .replace(/[^a-z0-9]/gi, '')
      .toUpperCase()
      .slice(0, 8) || 'ITEM';
  const baseKey = `${category}|${subKey || normTitle}`;
  let candidate = `RISK-${catPrefix}-${slug}-${fnv1aHex4(baseKey)}`;
  let suffix = 2;
  while (usedIds?.has(candidate)) {
    candidate = `RISK-${catPrefix}-${slug}-${fnv1aHex4(`${baseKey}#${suffix++}`)}`;
  }
  usedIds?.add(candidate);
  return candidate;
}

function extractNumericInrOrUsdBudget(text: string): {
  quote: string;
  currency: 'INR' | 'USD';
  amount: number;
} | null {
  const inrMatch = text.match(
    /(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|lakh|lakhs)?|\b(\d{1,3}(?:,\d{2,3})+|\d+)\s*(k)?\s*(?:inr|rupees?|rs\.?)\b/i
  );
  if (inrMatch) {
    const rawNum = (inrMatch[1] || inrMatch[3] || '').replace(/,/g, '');
    const suffix = (inrMatch[2] || inrMatch[4] || '').toLowerCase();
    let amount = Number(rawNum);
    if (Number.isFinite(amount) && amount > 0) {
      if (suffix === 'k' || suffix === 'thousand') amount *= 1_000;
      else if (suffix === 'lakh' || suffix === 'lakhs') amount *= 100_000;
      return { quote: inrMatch[0].trim(), currency: 'INR', amount };
    }
  }

  const usdMatch = text.match(
    /(?:\$|usd)\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?|\b(\d{1,3}(?:,\d{3})+|\d+)\s*(k)?\s*(?:usd|dollars?)\b/i
  );
  if (usdMatch) {
    const rawNum = (usdMatch[1] || usdMatch[3] || '').replace(/,/g, '');
    const suffix = (usdMatch[2] || usdMatch[4] || '').toLowerCase();
    let amount = Number(rawNum);
    if (Number.isFinite(amount) && amount > 0) {
      if (suffix === 'k') amount *= 1_000;
      return { quote: usdMatch[0].trim(), currency: 'USD', amount };
    }
  }

  return null;
}

function extractVeryShortTimeline(text: string): {
  quote: string;
  days: number;
} | null {
  const wordToNum: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    a: 1,
    couple: 2,
    few: 3,
  };

  const match = text.match(
    /\b(?:within|in|ready\s+in|launch\s+in|complete\s+in|finish\s+in|by|only)\s+(\d+|one|two|three|four|five|a|couple\s+of|few)\s+(day|days|hours?|hrs?)\b|\b(tomorrow|tonight|24\s*hours|48\s*hours|this\s+weekend)\b/i
  );
  if (!match) return null;

  if (match[3]) {
    const lower = match[3].toLowerCase();
    const days = lower.includes('48') || lower.includes('weekend') ? 2 : 1;
    return { quote: match[0].trim(), days };
  }

  const rawCount = (match[1] || '').toLowerCase().replace(/\s+of$/, '');
  const unit = (match[2] || '').toLowerCase();
  const num = /^\d+$/.test(rawCount) ? Number(rawCount) : (wordToNum[rawCount] ?? 0);
  if (num <= 0) return null;

  const days = unit.startsWith('hour') || unit.startsWith('hr') ? Math.max(1, Math.ceil(num / 24)) : num;
  if (days <= 5) {
    return { quote: match[0].trim(), days };
  }
  return null;
}

function tokensOverlap(a: string[], b: string[]): boolean {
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
  const needed = a.length === 1 ? 1 : Math.min(2, a.length);
  return matches >= needed;
}

/**
 * Verifies a risk evidence quote against originalRequest first, then against submitted clarification answers.
 * Never fabricates offsets or misattributes a clarification answer to the original request.
 */
export function verifyRiskQuote(
  quote: string,
  originalRequest: string,
  answers: ClarificationAnswer[] = []
): RiskEvidenceItem {
  const origCheck = verifySourceQuote(originalRequest, quote);
  if (origCheck.matchType !== 'unverified' && origCheck.matchedText) {
    return {
      quote: origCheck.matchedText,
      source: 'original_request',
      sourceId: 'original_request',
      matchType: origCheck.matchType,
      startOffset: origCheck.startOffset,
      endOffset: origCheck.endOffset,
    };
  }

  for (const ans of answers) {
    if (ans.status !== 'answered' || !ans.answerText.trim()) continue;
    const ansCheck = verifySourceQuote(ans.answerText, quote);
    if (ansCheck.matchType !== 'unverified' && ansCheck.matchedText) {
      return {
        quote: ansCheck.matchedText,
        source: 'clarification_answer',
        sourceId: ans.questionId,
        sourceQuestionId: ans.questionId,
        sourceQuestionStableId: ans.questionStableId,
        answerId: ensureStableAnswerId(ans),
        matchType: ansCheck.matchType,
        startOffset: null,
        endOffset: null,
      };
    }
  }

  return {
    quote: quote.trim(),
    source: 'original_request',
    sourceId: 'original_request',
    matchType: 'unverified',
    startOffset: null,
    endOffset: null,
  };
}

/**
 * Finds paired contradictory clauses directly inside the client request (e.g.
 * "The website must include a blog." vs "The website must not include a blog." or
 * intra-sentence: "The blog is mandatory, but we do not want a blog on the website.").
 * Delegates to canonical subject-aligned clause detection so generic words
 * (website, page, company, project, requirement) never trigger false positives.
 */
export function findPairedContradictions(
  originalRequest: string
): Array<{
  topicLabel: string;
  topicTokens: string[];
  positiveSpan: { text: string; startOffset: number; endOffset: number };
  negativeSpan: { text: string; startOffset: number; endOffset: number };
}> {
  return findAllContradictionPairs(originalRequest);
}

const DEPENDENCY_GENERIC_WORDS = new Set([
  'unselected', 'selected', 'chosen', 'dependency', 'dependencies', 'provider',
  'providers', 'service', 'services', 'external', 'pending', 'missing', 'unclear',
  'third', 'party', 'client', 'provided', 'later', 'risk', 'risks', 'yet',
  'account', 'verified', 'active', 'online', 'platform', 'system', 'systems',
  'integration', 'integrations', 'automated', 'confirmations', 'details', 'detail',
  'required', 'clarification', 'question', 'answer', 'used', 'using', 'will',
  'already', 'owns', 'owner', 'deliver', 'provide', 'share', 'send',
]);

export function classifyDependencySubtopicFromText(
  title: string,
  explanation: string
): DependencySubtopic | null {
  const titleAndExpl = `${title} ${explanation}`.toLowerCase();
  const hasPayment =
    /\b(payment\s*(?:gateway|provider|processor|integration|processing)|razorpay|stripe|merchant\s+account|checkout\s+provider)\b/.test(
      titleAndExpl
    );
  const hasPlatform =
    /\b(e-?commerce\s+platform|platform\s+selection|storefront\s+platform|cms\s+or\s+platform|shopify|woocommerce)\b/.test(
      titleAndExpl
    );
  const hasEmail =
    /\b(email|smtp|sms|messaging|sendgrid|mailgun|resend|postmark|transactional\s+email)\b/.test(
      titleAndExpl
    );
  const hasClientContent =
    /\b(client[- ]?provided|event\s+details|content|assets?|dataset|media\s+assets?|provide\s+[^.]{0,30}\blater\b|details?\s+later)\b/.test(
      titleAndExpl
    );
  const hasExternalApproval = /\b(approval|sign[- ]?off|legal|regulatory)\b/.test(titleAndExpl);
  const hasExternalApi =
    /\b(third[- ]?party\s+(?:api|integration|system)|external\s+(?:api|vendor|crm|erp)|sandbox\s+credentials?)\b/.test(
      titleAndExpl
    );

  if (hasPayment && hasPlatform) return 'payment_and_platform';
  if (hasPayment && hasEmail) return 'payment_and_email';
  if (hasPayment) return 'payment_gateway';
  if (hasPlatform) return 'ecommerce_platform';
  if (hasEmail) return 'email_messaging';
  if (hasClientContent) return 'client_content_details';
  if (hasExternalApproval) return 'external_approval';
  if (hasExternalApi) return 'external_api';
  return null;
}

function classifyDependencySubtopic(risk: Pick<ProjectRiskItem, 'title' | 'explanation'>): DependencySubtopic | null {
  return classifyDependencySubtopicFromText(risk.title, risk.explanation);
}

export interface ValidatedRiskResolution {
  answer: ClarificationAnswer;
  answerId: string;
  additionalAnswers?: ClarificationAnswer[];
  targetStatus: RiskStatus;
  dependencyState: DependencyResolutionState;
  resolutionNote: string;
  outstandingDependencyNote?: string;
  updatedExplanation?: string;
  score: number;
}

function buildClarificationAnswerEvidence(ans: ClarificationAnswer): RiskEvidenceItem {
  return {
    quote: ans.answerText.trim(),
    source: 'clarification_answer',
    sourceId: ans.questionId,
    sourceQuestionId: ans.questionId,
    sourceQuestionStableId: ans.questionStableId,
    answerId: ensureStableAnswerId(ans),
    matchType: 'exact',
    startOffset: null,
    endOffset: null,
  };
}

function getExpectedDecisionKeysForRisk(
  category: RiskCategory,
  dependencySubtopic: DependencySubtopic | null
): string[] {
  if (category === 'Budget & Scope Risks') return ['decision:budget'];
  if (category === 'Timeline & Scope Risks') return ['decision:timeline'];
  if (category === 'Scope Creep Risks') return ['decision:revisions'];
  if (category === 'Dependency Risks') {
    if (dependencySubtopic === 'payment_gateway') return ['decision:payment_provider'];
    if (dependencySubtopic === 'ecommerce_platform') return ['decision:ecommerce_platform', 'decision:hosting_platform'];
    if (dependencySubtopic === 'payment_and_platform') {
      return ['decision:payment_provider', 'decision:ecommerce_platform', 'decision:hosting_platform'];
    }
    if (dependencySubtopic === 'email_messaging') return ['decision:email_provider'];
    if (dependencySubtopic === 'client_content_details') return ['decision:content_delivery'];
  }
  return [];
}

/**
 * Deterministic 7-check risk resolution validator.
 *
 * Evaluates a single candidate clarification answer against a specific risk and enforces:
 * 1. Candidate answer exists, has status === 'answered', and is non-empty and non-vague.
 * 2. Strict domain-specific match: an answer for one dependency (e.g. payment gateway)
 *    can NEVER resolve a different dependency (e.g. email provider or pending event details),
 *    even when both dependencies originated from the same sentence or an answer is reordered.
 * 3. Unrelated answers are rejected even if a display ID or loose token overlaps.
 * 4. Distinguishes resolved planning/scheduling decisions (e.g., future event-details delivery date
 *    "20 December 2026") from fully satisfied dependencies (content already supplied), keeping
 *    outstanding implementation dependencies explicitly open and traceable.
 */
export function evaluateRiskResolutionAgainstAnswer(params: {
  riskCategory: RiskCategory;
  riskTitle: string;
  riskTopics: string[];
  dependencySubtopic?: DependencySubtopic | null;
  riskId?: string;
  riskStableId?: string;
  answer: ClarificationAnswer;
}): ValidatedRiskResolution | null {
  const {
    riskCategory,
    riskTitle,
    riskTopics,
    dependencySubtopic = null,
    riskId,
    riskStableId,
    answer,
  } = params;

  const trimmedAns = answer.answerText.trim();
  if (answer.status !== 'answered' || trimmedAns.length < 2) {
    return null;
  }

  // Reject vague, tentative, or undecided answers across ALL risk categories
  if (isVagueOrUndecidedClarificationAnswer(trimmedAns)) {
    return null;
  }
  const stance = classifyClarificationDecisionStance(trimmedAns);
  if (stance === 'vague') {
    return null;
  }

  const answerId = ensureStableAnswerId(answer);
  const qAndTopic = `${answer.questionText} ${answer.relatedTopic}`;
  const fullContext = `${qAndTopic} ${trimmedAns}`;

  // Compute association bonus (ONLY applied after the strict domain check succeeds!)
  let associationBonus = 0;
  const linkedStableIds = answer.relatedRiskStableIds ?? [];
  const linkedIds = [
    ...(answer.relatedRiskId ? [answer.relatedRiskId] : []),
    ...(answer.relatedRiskIds ?? []),
  ];
  if (riskStableId && linkedStableIds.includes(riskStableId)) {
    associationBonus += 100;
  } else if (riskId && linkedIds.includes(riskId)) {
    associationBonus += 40;
  }

  const ansDecisionKey =
    answer.decisionKey ??
    classifyQuestionDecisionKey({
      id: answer.questionId,
      question: answer.questionText,
      priority: 'Medium',
      relatedItemIds: [],
      relatedTopic: answer.relatedTopic,
      whyItMatters: '',
    });
  const expectedKeys = getExpectedDecisionKeysForRisk(riskCategory, dependencySubtopic);
  if (ansDecisionKey && expectedKeys.includes(ansDecisionKey)) {
    associationBonus += 60;
  } else if (
    ansDecisionKey &&
    expectedKeys.length > 0 &&
    ansDecisionKey.startsWith('decision:') &&
    !expectedKeys.includes(ansDecisionKey)
  ) {
    // Answer explicitly belongs to a DIFFERENT canonical decision (e.g. email answer checked against payment risk)
    // Only allow if the answer text itself directly contains explicit evidence for THIS risk's domain!
    associationBonus -= 25;
  }

  // ==================================================
  // CATEGORY-SPECIFIC STRICT DOMAIN VALIDATORS
  // ==================================================

  if (riskCategory === 'Dependency Risks') {
    const subtopic =
      dependencySubtopic ?? classifyDependencySubtopicFromText(riskTitle, riskTopics.join(' '));
    const paySem = detectPaymentSemantics(trimmedAns);
    const unresolvedDomains = extractUnresolvedDecisionDomains(trimmedAns);

    if (subtopic === 'payment_gateway') {
      // Explicit non-selection ("We have not selected a payment gateway yet", "no gateway has been selected")
      // or bare accepted payment methods ("UPI and Cash on Delivery only") MUST NEVER resolve gateway risk!
      if (paySem.hasGatewayExplicitlyUnselected) {
        return null;
      }

      const questionAsksPaymentGateway =
        /\b(payment\s*(?:gateway|provider|processor|integration)|merchant\s+account)\b/i.test(qAndTopic);

      const strategySpecified = answerSpecifiesPaymentIntegrationStrategy(trimmedAns);
      if (!strategySpecified) {
        return null;
      }

      const domainScore = 55 + (questionAsksPaymentGateway ? 25 : 0);

      // Case A: Gateway provider selected, BUT merchant account is NOT yet approved -> provider chosen, onboarding pending!
      if (paySem.hasGatewaySelected && paySem.hasMerchantAccountPending) {
        const providerLabel = paySem.gatewayName ?? 'the payment gateway';
        return {
          answer,
          answerId,
          targetStatus: 'Open',
          dependencyState: 'decision_resolved_dependency_pending',
          resolutionNote: `Payment gateway selected via clarification answer (${answer.questionId}): "${trimmedAns}". Merchant account approval/onboarding remains an open dependency.`,
          outstandingDependencyNote: `Merchant account approval/onboarding is still pending for ${providerLabel} (${answer.questionId}: "${trimmedAns}").`,
          updatedExplanation: `The payment gateway (${providerLabel}) has been selected via clarification (${answer.questionId}), resolving provider choice, while merchant account approval/onboarding and technical checkout integration remain open dependencies.`,
          score: domainScore + associationBonus,
        };
      }

      // Case B: Manual UPI QR-code workflow or explicit exclusion of a third-party gateway
      if (paySem.hasManualUpiQr || paySem.hasGatewayExcluded) {
        return {
          answer,
          answerId,
          targetStatus: 'Resolved',
          dependencyState: 'resolved',
          resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
          updatedExplanation: paySem.hasManualUpiQr
            ? `The client clarified via ${answer.questionId} that payments will use a manual UPI QR-code / offline workflow without a third-party gateway ("${trimmedAns}"), resolving the gateway selection dependency while manual order/payment verification flow will still be implemented.`
            : `The client explicitly excluded a third-party online payment gateway via ${answer.questionId} ("${trimmedAns}"), resolving the gateway selection dependency.`,
          score: domainScore + associationBonus,
        };
      }

      // Case C: Named payment gateway selected (with active merchant account or no pending approval blocker)
      const providerLabel = paySem.gatewayName ?? 'the selected payment provider';
      return {
        answer,
        answerId,
        targetStatus: 'Resolved',
        dependencyState: 'resolved',
        resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
        updatedExplanation: paySem.hasMerchantAccountActive
          ? `The payment gateway selection risk has been resolved via clarification (${answer.questionId}): ${providerLabel} is confirmed with an active merchant account ("${trimmedAns}"). Technical gateway integration and checkout testing will still be implemented during development.`
          : `The payment gateway provider (${providerLabel}) has been confirmed via clarification (${answer.questionId}: "${trimmedAns}"), resolving provider selection. Technical payment integration and checkout verification will still be completed during development.`,
        score: domainScore + associationBonus,
      };
    }

    if (subtopic === 'ecommerce_platform') {
      if (paySem.hasPlatformExplicitlyUnselected || !paySem.hasPlatformSelected) {
        return null;
      }
      const questionAsksPlatform =
        /\b(e-?commerce\s+platform|platform\s+selection|storefront\s+platform|shopify|woocommerce|tech(?:nology)?\s+stack)\b/i.test(
          qAndTopic
        );
      const platformLabel = paySem.platformName ?? 'the selected platform';
      return {
        answer,
        answerId,
        targetStatus: 'Resolved',
        dependencyState: 'resolved',
        resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
        updatedExplanation: `The e-commerce platform decision has been resolved via clarification (${answer.questionId}): ${platformLabel} is confirmed ("${trimmedAns}"). Platform setup and storefront implementation will be completed during development.`,
        score: 55 + (questionAsksPlatform ? 25 : 0) + associationBonus,
      };
    }

    if (subtopic === 'payment_and_platform') {
      const gatewayResolved =
        !paySem.hasGatewayExplicitlyUnselected &&
        answerSpecifiesPaymentIntegrationStrategy(trimmedAns) &&
        !paySem.hasMerchantAccountPending;
      const platformResolved = !paySem.hasPlatformExplicitlyUnselected && paySem.hasPlatformSelected;

      // Neither gateway nor platform was resolved (e.g. "UPI and COD only. We have not selected a gateway or platform yet.")
      if (!gatewayResolved && !platformResolved) {
        return null;
      }

      if (gatewayResolved && platformResolved) {
        return {
          answer,
          answerId,
          targetStatus: 'Resolved',
          dependencyState: 'resolved',
          resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
          updatedExplanation: `Both e-commerce platform (${paySem.platformName ?? 'confirmed'}) and payment integration strategy (${paySem.gatewayName ?? 'confirmed'}) were clarified via ${answer.questionId} ("${trimmedAns}"). Implementation and integration will proceed during development.`,
          score: 80 + associationBonus,
        };
      }

      // Partial resolution (e.g., Razorpay confirmed, but e-commerce platform still unselected)
      if (gatewayResolved && !platformResolved) {
        const providerLabel = paySem.gatewayName ?? 'the payment integration strategy';
        return {
          answer,
          answerId,
          targetStatus: 'Open',
          dependencyState: 'decision_resolved_dependency_pending',
          resolutionNote: `Payment gateway confirmed via ${answer.questionId} ("${trimmedAns}"), while e-commerce platform selection remains unresolved.`,
          outstandingDependencyNote: `E-commerce platform selection remains unresolved (payment gateway confirmed via ${answer.questionId}).`,
          updatedExplanation: `The payment gateway (${providerLabel}) has been confirmed via clarification (${answer.questionId}: "${trimmedAns}"), resolving the payment provider choice, while e-commerce platform selection remains unresolved and technical integration will be implemented during development.`,
          score: 60 + associationBonus,
        };
      }

      // Platform resolved, but payment gateway still unresolved
      return {
        answer,
        answerId,
        targetStatus: 'Open',
        dependencyState: 'decision_resolved_dependency_pending',
        resolutionNote: `E-commerce platform confirmed via ${answer.questionId} ("${trimmedAns}"), while payment gateway selection remains unresolved.`,
        outstandingDependencyNote: `Payment gateway selection remains unresolved (platform confirmed via ${answer.questionId}).`,
        updatedExplanation: `The e-commerce platform (${paySem.platformName ?? 'confirmed'}) has been selected via clarification (${answer.questionId}: "${trimmedAns}"), while payment gateway selection remains unresolved.`,
        score: 60 + associationBonus,
      };
    }

    if (subtopic === 'email_messaging') {
      const answerClauses = analyzeMixedStatementClauses(trimmedAns);
      const confirmedEmailText = [
        ...answerClauses.positiveClauses.map((c) => c.text),
        ...answerClauses.negativeExclusionClauses.map((c) => c.text),
      ].join('. ');

      const answerSelectsEmail =
        EMAIL_PROVIDER_SELECTION_RE.test(confirmedEmailText) ||
        EMAIL_EXCLUSION_RE.test(confirmedEmailText);
      const questionAsksEmail =
        /\b((?:email|sms|messaging)\s*(?:service|provider|gateway|confirmation|notification)|transactional\s+email)\b/i.test(
          qAndTopic
        );
      const shortEmailReply =
        questionAsksEmail &&
        /\b(resend|sendgrid|ses|mailgun|postmark|brevo|smtp|zoho|gmail|twilio|msg91|gupshup|mailchimp|none|no\s+email)\b/i.test(
          confirmedEmailText
        );

      if (!answerSelectsEmail && !shortEmailReply) {
        return null;
      }

      // Guard: Never allow a payment-gateway-only answer to resolve the email provider risk
      if (
        !EMAIL_PROVIDER_SELECTION_RE.test(confirmedEmailText) &&
        !EMAIL_EXCLUSION_RE.test(confirmedEmailText) &&
        PAYMENT_GATEWAY_SELECTION_RE.test(confirmedEmailText)
      ) {
        return null;
      }

      const domainScore = (answerSelectsEmail ? 50 : 30) + (questionAsksEmail ? 25 : 0);

      // If email provider was named but account verification / ownership is explicitly still pending
      if (unresolvedDomains.includes('email_provider')) {
        return {
          answer,
          answerId,
          targetStatus: 'Open',
          dependencyState: 'decision_resolved_dependency_pending',
          resolutionNote: `Email provider preference recorded via ${answer.questionId} ("${trimmedAns}"), while verified email account setup remains pending.`,
          outstandingDependencyNote: `Verified transactional email account / sender domain setup remains pending (${answer.questionId}: "${trimmedAns}").`,
          updatedExplanation: `The email/messaging provider choice was indicated via clarification (${answer.questionId}: "${trimmedAns}"), while verified account ownership/setup and technical integration remain pending.`,
          score: domainScore + associationBonus,
        };
      }

      return {
        answer,
        answerId,
        targetStatus: 'Resolved',
        dependencyState: 'resolved',
        resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
        updatedExplanation: `The email/messaging provider selection risk has been resolved via clarification (${answer.questionId}): "${trimmedAns}". Technical provider integration and sender configuration will still be implemented during development.`,
        score: domainScore + associationBonus,
      };
    }

    if (subtopic === 'client_content_details') {
      const questionAsksContentDelivery =
        /\b(content|event\s+details|media\s+assets?|assets?|dataset|copy|photos?|deliver(?:ed|y)|provide|supplied)\b/i.test(
          qAndTopic
        ) && !/\b(payment\s*gateway|email\s*(?:or\s+sms\s+)?provider|sms\s+provider)\b/i.test(qAndTopic);

      const answerMentionsContent = CONTENT_SUBJECT_RE.test(trimmedAns);
      const answerAlreadyReady = CONTENT_ALREADY_READY_RE.test(trimmedAns);
      const answerHasFutureSchedule = FUTURE_DELIVERY_SCHEDULE_RE.test(trimmedAns);
      const answerHasConcreteDate =
        /\b(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/i.test(
          trimmedAns
        );

      // Must NOT be a payment gateway or email provider answer!
      if (
        !answerMentionsContent &&
        (PAYMENT_GATEWAY_SELECTION_RE.test(trimmedAns) || EMAIL_PROVIDER_SELECTION_RE.test(trimmedAns))
      ) {
        return null;
      }

      // Must actually address content availability or a content delivery date/schedule
      const validContentAnswer =
        answerAlreadyReady ||
        (answerMentionsContent && (answerHasFutureSchedule || answerHasConcreteDate)) ||
        (questionAsksContentDelivery && (answerHasFutureSchedule || answerHasConcreteDate));

      if (!validContentAnswer) {
        return null;
      }

      const domainScore =
        (answerMentionsContent ? 35 : 15) +
        (questionAsksContentDelivery ? 30 : 0) +
        (answerAlreadyReady || answerHasFutureSchedule || answerHasConcreteDate ? 25 : 0);

      if (answerAlreadyReady && !answerHasFutureSchedule) {
        return {
          answer,
          answerId,
          targetStatus: 'Resolved',
          dependencyState: 'resolved',
          resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
          updatedExplanation: `The original request deferred required client content or assets, and the client has now confirmed availability (${answer.questionId}: "${trimmedAns}").`,
          score: domainScore + associationBonus,
        };
      }

      return {
        answer,
        answerId,
        targetStatus: 'Open',
        dependencyState: 'decision_resolved_dependency_pending',
        resolutionNote: `Delivery schedule confirmed via clarification answer (${answer.questionId}): "${trimmedAns}". Actual client content/event details remain an outstanding implementation dependency until delivered.`,
        outstandingDependencyNote: `Required client content / event details are not yet supplied (scheduled delivery: "${trimmedAns}").`,
        updatedExplanation: `The original request noted that client-provided content or event details would be supplied later. The client has now confirmed a delivery schedule (${answer.questionId}: "${trimmedAns}"), resolving the scheduling question, while the actual content remains an outstanding implementation dependency until delivered.`,
        score: domainScore + associationBonus,
      };
    }

    if (subtopic === 'payment_and_email') {
      const hasBoth =
        !paySem.hasGatewayExplicitlyUnselected &&
        answerSpecifiesPaymentIntegrationStrategy(trimmedAns) &&
        (EMAIL_PROVIDER_SELECTION_RE.test(trimmedAns) || EMAIL_EXCLUSION_RE.test(trimmedAns));
      if (!hasBoth) return null;
      return {
        answer,
        answerId,
        targetStatus: 'Resolved',
        dependencyState: 'resolved',
        resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
        updatedExplanation: `Both payment and email provider selections were confirmed via clarification (${answer.questionId}: "${trimmedAns}"). Technical integrations will be implemented during development.`,
        score: 70 + associationBonus,
      };
    }

    // Generic external API / approval dependency — strictly ignore unresolved decision clauses!
    const answerClauses = analyzeMixedStatementClauses(trimmedAns);
    const confirmedOnlyText = [
      ...answerClauses.positiveClauses.map((c) => c.text),
      ...answerClauses.negativeExclusionClauses.map((c) => c.text),
    ].join('. ');
    if (confirmedOnlyText.trim().length < 2) {
      return null;
    }

    const specificRiskTokens = extractSpecificDomainTokens(
      `${riskTitle} ${riskTopics.join(' ')}`
    ).filter((t) => !DEPENDENCY_GENERIC_WORDS.has(t));
    const answerTokens = extractSpecificDomainTokens(confirmedOnlyText).filter(
      (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
    );
    const unresolvedTokens = extractSpecificDomainTokens(
      answerClauses.unresolvedDecisionClauses.map((c) => c.text).join(' ')
    ).filter((t) => !DEPENDENCY_GENERIC_WORDS.has(t));
    const questionTokens = extractSpecificDomainTokens(qAndTopic).filter(
      (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
    );

    if (specificRiskTokens.length === 0) return null;

    // If the risk's own domain tokens appear in an unresolved-decision clause, NEVER resolve it!
    if (unresolvedTokens.length > 0 && tokensOverlap(specificRiskTokens, unresolvedTokens)) {
      return null;
    }

    const answerMatchesRisk = tokensOverlap(specificRiskTokens, answerTokens);
    const questionMatchesRisk = tokensOverlap(specificRiskTokens, questionTokens);
    const hasConcreteExternalInfo =
      /\b(api|docs?|documentation|sandbox|credentials?|key|approved|approval|ready|available|not\s+needed|excluded|will\s+provide)\b/i.test(
        confirmedOnlyText
      );

    if (!answerMatchesRisk && !(questionMatchesRisk && hasConcreteExternalInfo)) {
      return null;
    }

    const isPendingFuture =
      FUTURE_DELIVERY_SCHEDULE_RE.test(confirmedOnlyText) && !CONTENT_ALREADY_READY_RE.test(confirmedOnlyText);
    return {
      answer,
      answerId,
      targetStatus: isPendingFuture ? 'Open' : 'Resolved',
      dependencyState: isPendingFuture ? 'decision_resolved_dependency_pending' : 'resolved',
      resolutionNote: isPendingFuture
        ? `Schedule confirmed via clarification answer (${answer.questionId}): "${trimmedAns}". External dependency remains pending until delivered.`
        : `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      outstandingDependencyNote: isPendingFuture
        ? `External dependency scheduled via ${answer.questionId}: "${trimmedAns}".`
        : undefined,
      updatedExplanation: isPendingFuture
        ? `A future delivery schedule was confirmed (${answer.questionId}: "${trimmedAns}"), resolving the planning timeline, while the actual external dependency remains pending until supplied.`
        : `This external dependency decision was clarified via ${answer.questionId} ("${trimmedAns}"). Implementation and integration will be completed during development.`,
      score: (answerMatchesRisk ? 45 : 25) + (questionMatchesRisk ? 20 : 0) + associationBonus,
    };
  }

  if (riskCategory === 'Contradictory Requirements') {
    const cleanRiskTokens = extractContradictionSubjectTokens(
      `${riskTitle} ${riskTopics.join(' ')}`
    );
    if (cleanRiskTokens.length === 0) {
      return null;
    }
    const effectiveStance = resolveContradictionStanceForAnswer(cleanRiskTokens, trimmedAns);
    if (!effectiveStance) {
      return null;
    }
    const ansSubjectTokens = extractContradictionSubjectTokens(trimmedAns);
    const qSubjectTokens = extractContradictionSubjectTokens(qAndTopic);
    // Strict subject isolation: if the answer explicitly mentions a feature subject,
    // require alignment against the answer's own subject so answering about "blog"
    // never resolves an unrelated contradiction (e.g. "newsletter" or "online payment").
    const matchesContradiction =
      ansSubjectTokens.length > 0
        ? contradictionTokensAligned(cleanRiskTokens, ansSubjectTokens)
        : qSubjectTokens.length > 0 && contradictionTokensAligned(cleanRiskTokens, qSubjectTokens);
    if (!matchesContradiction) {
      return null;
    }
    return {
      answer,
      answerId,
      targetStatus: 'Resolved',
      dependencyState: 'resolved',
      resolutionNote: `Resolved via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      updatedExplanation: `The original contradiction has been resolved via clarification (${answer.questionId}: "${trimmedAns}"), establishing the authoritative Version 1 scope decision.`,
      score: 65 + associationBonus,
    };
  }

  if (riskCategory === 'Budget & Scope Risks') {
    if (extractUnresolvedDecisionDomains(trimmedAns).includes('budget')) {
      return null;
    }
    const answerAddressesBudget = BUDGET_RESOLUTION_RE.test(trimmedAns);
    const questionAddressesBudget = /\b(budget|cost|inr|usd|₹|\$|pricing)\b/i.test(qAndTopic);
    if (!answerAddressesBudget && !(questionAddressesBudget && /\b(yes|no|fixed|flexible|phase|mvp|v1|version\s*1|\d+)\b/i.test(trimmedAns))) {
      return null;
    }
    return {
      answer,
      answerId,
      targetStatus: 'Resolved',
      dependencyState: 'resolved',
      resolutionNote: `Addressed via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      updatedExplanation: `Budget and scope expectations were clarified via ${answer.questionId} ("${trimmedAns}"). Final scope estimates should still be validated before execution.`,
      score: (answerAddressesBudget ? 50 : 30) + (questionAddressesBudget ? 25 : 0) + associationBonus,
    };
  }

  if (riskCategory === 'Timeline & Scope Risks') {
    if (extractUnresolvedDecisionDomains(trimmedAns).includes('timeline')) {
      return null;
    }
    // Guard: A content-delivery schedule ("deliver event details on 20 December 2026") does NOT resolve a project launch timeline risk!
    const isPureContentDelivery =
      CONTENT_SUBJECT_RE.test(trimmedAns) &&
      !/\b(launch|go[- ]?live|deadline|timeline|ready\s+by|release|weeks?|months?)\b/i.test(trimmedAns);
    if (isPureContentDelivery) {
      return null;
    }
    const answerAddressesTimeline = TIMELINE_RESOLUTION_RE.test(trimmedAns);
    const questionAddressesTimeline = /\b(timeline|deadline|launch|days?|weeks?|months?|date|schedule)\b/i.test(
      qAndTopic
    );
    if (!answerAddressesTimeline && !(questionAddressesTimeline && /\b(yes|no|fixed|flexible|phase|mvp|v1|version\s*1|extend)\b/i.test(trimmedAns))) {
      return null;
    }
    return {
      answer,
      answerId,
      targetStatus: 'Resolved',
      dependencyState: 'resolved',
      resolutionNote: `Addressed via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      updatedExplanation: `The timeline expectation was clarified via ${answer.questionId} ("${trimmedAns}"), replacing the earlier vague or compressed deadline wording.`,
      score: (answerAddressesTimeline ? 50 : 30) + (questionAddressesTimeline ? 25 : 0) + associationBonus,
    };
  }

  if (riskCategory === 'Scope Creep Risks') {
    const answerAddressesScope = SCOPE_CREEP_RESOLUTION_RE.test(trimmedAns);
    const questionAddressesScope = /\b(revision|scope\s+freeze|phase\s*2|version\s*1|must[- ]?have|backlog)\b/i.test(
      qAndTopic
    );
    if (!answerAddressesScope && !(questionAddressesScope && /\b(yes|no|\d+\s+rounds?|fixed|freeze|phase|mvp)\b/i.test(trimmedAns))) {
      return null;
    }
    return {
      answer,
      answerId,
      targetStatus: 'Resolved',
      dependencyState: 'resolved',
      resolutionNote: `Addressed via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      updatedExplanation: `Scope boundaries and change-control rules were clarified via ${answer.questionId} ("${trimmedAns}").`,
      score: (answerAddressesScope ? 50 : 30) + (questionAddressesScope ? 25 : 0) + associationBonus,
    };
  }

  if (riskCategory === 'Privacy & Security Risks') {
    const answerAddressesSecurity = SECURITY_RESOLUTION_RE.test(trimmedAns);
    const questionAddressesSecurity =
      /\b(authentication|login|role|permissions?|sensitive\s+data|retained|retention|hosted\s+gateway|privacy|security)\b/i.test(
        qAndTopic
      );
    if (!answerAddressesSecurity) {
      return null;
    }
    // Reject payment-gateway-only or email-only answers unless they actually address hosted checkout / auth / data storage
    if (!questionAddressesSecurity && !/\b(auth|login|rbac|role|permissions?|hosted\s+checkout|encrypt|retention|store|privacy|mfa|2fa)\b/i.test(trimmedAns)) {
      return null;
    }
    return {
      answer,
      answerId,
      targetStatus: 'Resolved',
      dependencyState: 'resolved',
      resolutionNote: `Addressed via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      updatedExplanation: `Authentication, access-control, or data-handling boundaries were clarified via ${answer.questionId} ("${trimmedAns}"). Security controls must still be implemented and verified during development.`,
      score: 50 + (questionAddressesSecurity ? 25 : 0) + associationBonus,
    };
  }

  // Fallback for any unexpected category (strictly requires specific answer token overlap)
  const cleanRiskTokens = extractSpecificDomainTokens(riskTopics.join(' ')).filter(
    (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
  );
  const fullTokens = extractSpecificDomainTokens(fullContext).filter(
    (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
  );
  if (cleanRiskTokens.length > 0 && tokensOverlap(cleanRiskTokens, fullTokens)) {
    return {
      answer,
      answerId,
      targetStatus: 'Resolved',
      dependencyState: 'resolved',
      resolutionNote: `Addressed via clarification answer (${answer.questionId}): "${trimmedAns}"`,
      score: 35 + associationBonus,
    };
  }

  return null;
}

/**
 * Evaluates ALL submitted clarification answers against a risk and selects the highest-scoring
 * deterministically validated answer (never blindly returning the first loose token match).
 */
export function findValidatedResolutionForRisk(params: {
  riskCategory: RiskCategory;
  riskTitle: string;
  riskTopics: string[];
  dependencySubtopic?: DependencySubtopic | null;
  riskId?: string;
  riskStableId?: string;
  answers: ClarificationAnswer[];
}): ValidatedRiskResolution | null {
  const { answers, riskCategory, riskTitle } = params;
  const submitted = answers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length >= 2
  );
  if (submitted.length === 0) return null;

  // Compound Budget + Timeline risks (e.g. "Undefined Budget and Timeline") MUST require BOTH
  // budget AND timeline to be decisively clarified before marking the risk Resolved!
  const isCompoundBudgetTimelineRisk =
    (riskCategory === 'Budget & Scope Risks' || riskCategory === 'Timeline & Scope Risks') &&
    /\b(budget|cost|pricing)\b/i.test(riskTitle) &&
    /\b(timeline|deadline|launch\s+date|schedule|timeframe)\b/i.test(riskTitle);

  if (isCompoundBudgetTimelineRisk) {
    let bestBudget: ValidatedRiskResolution | null = null;
    let bestTimeline: ValidatedRiskResolution | null = null;
    for (const ans of submitted) {
      const bCand = evaluateRiskResolutionAgainstAnswer({
        ...params,
        riskCategory: 'Budget & Scope Risks',
        answer: ans,
      });
      if (bCand && (!bestBudget || bCand.score > bestBudget.score)) {
        bestBudget = bCand;
      }
      const tCand = evaluateRiskResolutionAgainstAnswer({
        ...params,
        riskCategory: 'Timeline & Scope Risks',
        answer: ans,
      });
      if (tCand && (!bestTimeline || tCand.score > bestTimeline.score)) {
        bestTimeline = tCand;
      }
    }

    if (bestBudget && bestTimeline) {
      const sameAnswer = bestBudget.answerId === bestTimeline.answerId;
      return {
        answer: bestBudget.answer,
        answerId: bestBudget.answerId,
        additionalAnswers: sameAnswer ? undefined : [bestTimeline.answer],
        targetStatus: 'Resolved',
        dependencyState: 'resolved',
        resolutionNote: sameAnswer
          ? `Both budget and timeline clarified via ${bestBudget.answer.questionId}: "${bestBudget.answer.answerText.trim()}"`
          : `Budget clarified via ${bestBudget.answer.questionId} ("${bestBudget.answer.answerText.trim()}") and timeline clarified via ${bestTimeline.answer.questionId} ("${bestTimeline.answer.answerText.trim()}").`,
        updatedExplanation: sameAnswer
          ? `Both budget and timeline expectations were clarified via ${bestBudget.answer.questionId} ("${bestBudget.answer.answerText.trim()}"). Final scope feasibility should still be reviewed before execution.`
          : `Both budget (${bestBudget.answer.questionId}: "${bestBudget.answer.answerText.trim()}") and timeline (${bestTimeline.answer.questionId}: "${bestTimeline.answer.answerText.trim()}") have been clarified. Final scope estimates should still be validated before execution.`,
        score: Math.max(bestBudget.score, bestTimeline.score) + 15,
      };
    }

    // Only one half was answered -> do NOT mark Resolved!
    return null;
  }

  let best: ValidatedRiskResolution | null = null;
  for (const ans of submitted) {
    const candidate = evaluateRiskResolutionAgainstAnswer({
      ...params,
      answer: ans,
    });
    if (!candidate) continue;
    if (!best || candidate.score > best.score) {
      best = candidate;
    } else if (
      candidate.score === best.score &&
      (ans.roundNumber ?? 0) >= (best.answer.roundNumber ?? 0)
    ) {
      // Tie-breaker: prefer newer round
      best = candidate;
    }
  }

  return best;
}

/**
 * Deterministic risk detection across all 6 Round 3 categories.
 * Used both as a deterministic safeguard alongside Gemini and as the limited rule-based
 * risk detector when Gemini is unavailable.
 */
export function detectDeterministicRisks(
  originalRequest: string,
  answers: ClarificationAnswer[] = [],
  previousRisks: PreviousRiskRef[] = []
): ProjectRiskItem[] {
  const risks: ProjectRiskItem[] = [];
  const spans = splitIntoSentenceSpans(originalRequest);
  const usedStableIds = new Set<string>();
  let seq = 1;

  // 1. Contradictory Requirements (paired conflicting quotes inside originalRequest)
  const contradictions = findPairedContradictions(originalRequest);
  for (const pair of contradictions) {
    const topicDisplay = pair.topicLabel
      ? pair.topicLabel.charAt(0).toUpperCase() + pair.topicLabel.slice(1)
      : 'Feature scope';
    const title = `Conflicting requirement: ${topicDisplay}`;
    const stableId = computeStableRiskId(
      'Contradictory Requirements',
      title,
      pair.topicTokens.join(' '),
      previousRisks,
      usedStableIds
    );
    const resolution = findValidatedResolutionForRisk({
      riskCategory: 'Contradictory Requirements',
      riskTitle: title,
      riskTopics: pair.topicTokens,
      riskStableId: stableId,
      answers,
    });

    const evidence: RiskEvidenceItem[] = [
      {
        quote: pair.positiveSpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: pair.positiveSpan.startOffset,
        endOffset: pair.positiveSpan.endOffset,
      },
      {
        quote: pair.negativeSpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: pair.negativeSpan.startOffset,
        endOffset: pair.negativeSpan.endOffset,
      },
    ];
    if (resolution) {
      evidence.push(buildClarificationAnswerEvidence(resolution.answer));
    }

    risks.push({
      id: `R${seq++}`,
      stableId,
      title,
      category: 'Contradictory Requirements',
      severity: 'High',
      status: resolution ? resolution.targetStatus : 'Needs Clarification',
      dependencyState: resolution ? resolution.dependencyState : 'unresolved',
      relatedRequirements: [topicDisplay],
      resolutionAnswerIds: resolution ? [resolution.answerId] : undefined,
      resolutionQuestionIds: resolution ? [resolution.answer.questionId] : undefined,
      supportingEvidence: evidence,
      explanation:
        resolution?.updatedExplanation ??
        `The client request contains two directly conflicting instructions about "${pair.topicLabel}": one states it must be included while another states it must be excluded.`,
      originalExplanation: resolution?.updatedExplanation
        ? `The client request contains two directly conflicting instructions about "${pair.topicLabel}": one states it must be included while another states it must be excluded.`
        : undefined,
      potentialImpact:
        'Implementing or omitting the feature without explicit resolution risks rework or delivering the wrong scope.',
      recommendedResolution:
        'Confirm in writing whether this feature should be included in Version 1 or excluded from scope.',
      clarificationQuestion: `Your request both requests and excludes "${pair.topicLabel}". Should "${pair.topicLabel}" be included in Version 1 or excluded?`,
      resolutionNote: resolution?.resolutionNote,
    });
  }

  // 1b. Contradiction introduced by a new clarification answer against an original requirement
  const submittedAnswers = answers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length >= 4
  );
  for (const ans of submittedAnswers) {
    // Skip unresolved-decision-only clauses (e.g. "We have not selected a payment gateway yet") —
    // stating that a tool/gateway is not chosen yet is a Dependency Risk, NOT a contradiction!
    const ansClauseAnalysis = analyzeMixedStatementClauses(ans.answerText);
    if (
      ansClauseAnalysis.negativeExclusionClauses.length === 0 &&
      ansClauseAnalysis.unresolvedDecisionClauses.length > 0
    ) {
      continue;
    }

    const ansIsNegative = detectNegationCue(ans.answerText);
    const ansTopics = ansIsNegative
      ? extractContradictionSubjectTokens(extractNegatedTopicTokens(ans.answerText).join(' '))
      : extractContradictionSubjectTokens(ans.answerText);
    if (ansTopics.length === 0) continue;

    // Ignore if this answer resolves an already-detected original contradiction or dependency risk
    const resolvesExistingContradiction = contradictions.some((c) =>
      contradictionTokensAligned(c.topicTokens, ansTopics)
    );
    if (resolvesExistingContradiction) continue;

    // Ignore dependency-resolution answers (e.g. "We will use Razorpay..." vs "We have not selected a payment gateway yet.")
    if (
      PAYMENT_GATEWAY_SELECTION_RE.test(ans.answerText) ||
      EMAIL_PROVIDER_SELECTION_RE.test(ans.answerText) ||
      FUTURE_DELIVERY_SCHEDULE_RE.test(ans.answerText) ||
      isUnresolvedDecisionClause(ans.answerText)
    ) {
      continue;
    }

    for (const span of spans) {
      if (detectPromptInjection(span.text).length > 0) continue;
      if (detectOptionalOrConditionalCues(span.text).length > 0) continue;
      // Ignore dependency statements ("have not selected ... yet") — resolving them is NOT a conflict!
      if (DEPENDENCY_PATTERNS.some((p) => p.regex.test(span.text))) continue;

      const spanIsNegative = detectNegationCue(span.text);
      if (ansIsNegative === spanIsNegative) continue;

      const spanTopics = spanIsNegative
        ? extractNegatedTopicTokens(span.text)
        : extractTopicTokens(span.text);
      if (!tokensOverlap(ansTopics, spanTopics)) continue;

      const topicLabel = (ansIsNegative ? ansTopics : spanTopics).slice(0, 3).join(' ');
      const title = `Scope change / conflict with original request: ${topicLabel}`;
      const stableId = computeStableRiskId(
        'Contradictory Requirements',
        title,
        topicLabel,
        previousRisks,
        usedStableIds
      );

      risks.push({
        id: `R${seq++}`,
        stableId,
        title,
        category: 'Contradictory Requirements',
        severity: 'Medium',
        status: 'Needs Clarification',
        dependencyState: 'unresolved',
        relatedRequirements: [topicLabel],
        supportingEvidence: [
          {
            quote: span.text,
            source: 'original_request',
            sourceId: 'original_request',
            matchType: 'exact',
            startOffset: span.startOffset,
            endOffset: span.endOffset,
          },
          buildClarificationAnswerEvidence(ans),
        ],
        explanation: `Clarification answer (${ans.questionId}) appears to reverse or conflict with an earlier statement in the original request regarding "${topicLabel}".`,
        potentialImpact:
          'Without confirming that the clarification overrides the original statement, stakeholders may dispute the final scope.',
        recommendedResolution:
          'Confirm explicitly that the updated clarification supersedes the original request statement.',
        clarificationQuestion: `Your clarification answer (${ans.questionId}) differs from the original request regarding "${topicLabel}". Should the new clarification override the original request?`,
      });
      break;
    }
  }

  // Count distinct complex scope signals in original request (excluding negated sentences)
  const positiveText = spans
    .filter((s) => !detectNegationCue(s.text) && detectPromptInjection(s.text).length === 0)
    .map((s) => s.text)
    .join('. ');
  const complexMatches = Array.from(
    new Set((positiveText.match(COMPLEX_SCOPE_REGEX) ?? []).map((m) => m.toLowerCase()))
  );

  // 2. Budget & Scope Risks (potentially tight/unrealistic budget vs broad feature scope)
  const budgetInfo = extractNumericInrOrUsdBudget(originalRequest);
  if (budgetInfo && complexMatches.length >= 2) {
    const isPotentiallyTight =
      (budgetInfo.currency === 'INR' && budgetInfo.amount <= 25_000) ||
      (budgetInfo.currency === 'USD' && budgetInfo.amount <= 500);

    if (isPotentiallyTight) {
      const budgetSpan = spans.find((s) => s.text.includes(budgetInfo.quote));
      const scopeSpan = spans.find(
        (s) =>
          !detectNegationCue(s.text) &&
          new RegExp(COMPLEX_SCOPE_REGEX.source, 'i').test(s.text)
      );
      const evidence: RiskEvidenceItem[] = [];
      if (budgetSpan) {
        evidence.push({
          quote: budgetSpan.text,
          source: 'original_request',
          sourceId: 'original_request',
          matchType: 'exact',
          startOffset: budgetSpan.startOffset,
          endOffset: budgetSpan.endOffset,
        });
      }
      if (scopeSpan && scopeSpan !== budgetSpan) {
        evidence.push({
          quote: scopeSpan.text,
          source: 'original_request',
          sourceId: 'original_request',
          matchType: 'exact',
          startOffset: scopeSpan.startOffset,
          endOffset: scopeSpan.endOffset,
        });
      }

      const title = 'Potential budget and scope mismatch — clarification required';
      const stableId = computeStableRiskId(
        'Budget & Scope Risks',
        title,
        'budget_scope',
        previousRisks,
        usedStableIds
      );
      const resolution = findValidatedResolutionForRisk({
        riskCategory: 'Budget & Scope Risks',
        riskTitle: title,
        riskTopics: ['budget', 'scope', 'phase'],
        riskStableId: stableId,
        answers,
      });
      if (resolution) {
        evidence.push(buildClarificationAnswerEvidence(resolution.answer));
      }

      risks.push({
        id: `R${seq++}`,
        stableId,
        title,
        category: 'Budget & Scope Risks',
        severity: 'High',
        status: resolution ? resolution.targetStatus : 'Needs Clarification',
        dependencyState: resolution ? resolution.dependencyState : 'unresolved',
        relatedRequirements: complexMatches.slice(0, 5),
        resolutionAnswerIds: resolution ? [resolution.answerId] : undefined,
        resolutionQuestionIds: resolution ? [resolution.answer.questionId] : undefined,
        supportingEvidence: evidence,
        explanation: `Potential budget and scope mismatch — clarification required. The stated budget (${budgetInfo.quote}) appears potentially tight relative to the multiple complex features requested (${complexMatches.slice(0, 5).join(', ')}). BriefReady does not estimate fixed costs or invent market prices; confirm Version 1 priorities or budget flexibility with the client.`,
        potentialImpact:
          'Attempting all requested features within a constrained budget could require phasing, simpler tooling, or narrowing Version 1 scope.',
        recommendedResolution:
          'Review must-have Version 1 features with the client, clarify whether the budget covers hosting/third-party fees, or plan phased delivery.',
        clarificationQuestion: `Given the stated budget (${budgetInfo.quote}) and multiple requested features (${complexMatches.slice(0, 4).join(', ')}), which features are strictly required for Version 1, or is the budget flexible?`,
        resolutionNote: resolution?.resolutionNote,
      });
    }
  }

  // 3. Timeline & Scope Risks (very short deadline vs multi-feature scope)
  const timelineInfo = extractVeryShortTimeline(originalRequest);
  if (timelineInfo && complexMatches.length >= 2) {
    const timelineSpan = spans.find((s) =>
      s.text.toLowerCase().includes(timelineInfo.quote.toLowerCase())
    );
    const scopeSpan = spans.find(
      (s) =>
        !detectNegationCue(s.text) &&
        new RegExp(COMPLEX_SCOPE_REGEX.source, 'i').test(s.text)
    );
    const evidence: RiskEvidenceItem[] = [];
    if (timelineSpan) {
      evidence.push({
        quote: timelineSpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: timelineSpan.startOffset,
        endOffset: timelineSpan.endOffset,
      });
    }
    if (scopeSpan && scopeSpan !== timelineSpan) {
      evidence.push({
        quote: scopeSpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: scopeSpan.startOffset,
        endOffset: scopeSpan.endOffset,
      });
    }

    const title = 'Potential timeline and scope mismatch — clarification required';
    const stableId = computeStableRiskId(
      'Timeline & Scope Risks',
      title,
      'timeline_scope',
      previousRisks,
      usedStableIds
    );
    const resolution = findValidatedResolutionForRisk({
      riskCategory: 'Timeline & Scope Risks',
      riskTitle: title,
      riskTopics: ['timeline', 'deadline', 'days', 'launch'],
      riskStableId: stableId,
      answers,
    });
    if (resolution) {
      evidence.push(buildClarificationAnswerEvidence(resolution.answer));
    }

    risks.push({
      id: `R${seq++}`,
      stableId,
      title,
      category: 'Timeline & Scope Risks',
      severity: 'High',
      status: resolution ? resolution.targetStatus : 'Needs Clarification',
      dependencyState: resolution ? resolution.dependencyState : 'unresolved',
      relatedRequirements: complexMatches.slice(0, 5),
      resolutionAnswerIds: resolution ? [resolution.answerId] : undefined,
      resolutionQuestionIds: resolution ? [resolution.answer.questionId] : undefined,
      supportingEvidence: evidence,
      explanation: `Potential timeline and scope mismatch — clarification required. The requested timeframe ("${timelineInfo.quote}") is very compressed relative to the breadth of requested features (${complexMatches.slice(0, 5).join(', ')}). Clarify priority milestones without assuming exact implementation hours.`,
      potentialImpact:
        'A compressed deadline across multiple modules risks incomplete testing, deferred integrations, or missed launch expectations.',
      recommendedResolution:
        'Confirm whether the target date is a hard deadline and agree on a smaller Version 1 launch milestone or revised schedule.',
      clarificationQuestion: `Is "${timelineInfo.quote}" a fixed hard deadline, and if so, which core features must be ready first versus delivered in a follow-up phase?`,
      resolutionNote: resolution?.resolutionNote,
    });
  }

  // 4. Scope Creep Risks
  for (const pattern of SCOPE_CREEP_PATTERNS) {
    const matchSpan = spans.find(
      (s) =>
        detectPromptInjection(s.text).length === 0 &&
        !detectNegationCue(s.text) &&
        pattern.regex.test(s.text)
    );
    if (!matchSpan) continue;

    const stableId = computeStableRiskId(
      'Scope Creep Risks',
      pattern.title,
      pattern.slug,
      previousRisks,
      usedStableIds
    );
    const resolution = findValidatedResolutionForRisk({
      riskCategory: 'Scope Creep Risks',
      riskTitle: pattern.title,
      riskTopics: pattern.domainTopics,
      riskStableId: stableId,
      answers,
    });
    const evidence: RiskEvidenceItem[] = [
      {
        quote: matchSpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: matchSpan.startOffset,
        endOffset: matchSpan.endOffset,
      },
    ];
    if (resolution) {
      evidence.push(buildClarificationAnswerEvidence(resolution.answer));
    }

    risks.push({
      id: `R${seq++}`,
      stableId,
      title: pattern.title,
      category: 'Scope Creep Risks',
      severity: pattern.severity,
      status: resolution ? resolution.targetStatus : 'Needs Clarification',
      dependencyState: resolution ? resolution.dependencyState : 'unresolved',
      relatedRequirements: ['Version 1 scope boundaries'],
      resolutionAnswerIds: resolution ? [resolution.answerId] : undefined,
      resolutionQuestionIds: resolution ? [resolution.answer.questionId] : undefined,
      supportingEvidence: evidence,
      explanation: resolution?.updatedExplanation ?? pattern.explanation,
      originalExplanation: resolution?.updatedExplanation ? pattern.explanation : undefined,
      potentialImpact: pattern.impact,
      recommendedResolution: pattern.resolution,
      clarificationQuestion: pattern.question,
      resolutionNote: resolution?.resolutionNote,
    });
  }

  // 5. Dependency Risks (STRICT domain-scoped subtopics — NEVER contaminate topics with sibling clauses!)
  // Scans BOTH the original request AND submitted clarification answers so newly disclosed unselected
  // dependencies (e.g. "We have not selected a payment gateway or e-commerce platform yet") are surfaced!
  for (const pattern of DEPENDENCY_PATTERNS) {
    const matchSpan = spans.find(
      (s) => detectPromptInjection(s.text).length === 0 && pattern.regex.test(s.text)
    );
    const matchingClarificationAns = !matchSpan
      ? submittedAnswers.find((a) => {
          const unresolvedClauses = analyzeMixedStatementClauses(a.answerText).unresolvedDecisionClauses;
          return unresolvedClauses.some((uc) => pattern.regex.test(uc.text));
        })
      : undefined;

    if (!matchSpan && !matchingClarificationAns) continue;

    const stableId = computeStableRiskId(
      'Dependency Risks',
      pattern.title,
      pattern.subtopic,
      previousRisks,
      usedStableIds
    );
    const resolution = findValidatedResolutionForRisk({
      riskCategory: 'Dependency Risks',
      riskTitle: pattern.title,
      riskTopics: pattern.domainTopics,
      dependencySubtopic: pattern.subtopic,
      riskStableId: stableId,
      answers,
    });
    const evidence: RiskEvidenceItem[] = [];
    if (matchSpan) {
      evidence.push({
        quote: matchSpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: matchSpan.startOffset,
        endOffset: matchSpan.endOffset,
      });
    } else if (matchingClarificationAns) {
      evidence.push(buildClarificationAnswerEvidence(matchingClarificationAns));
    }
    if (
      resolution &&
      !evidence.some(
        (e) => e.source === 'clarification_answer' && e.answerId === resolution.answerId
      )
    ) {
      evidence.push(buildClarificationAnswerEvidence(resolution.answer));
    }

    risks.push({
      id: `R${seq++}`,
      stableId,
      title: pattern.title,
      category: 'Dependency Risks',
      severity: pattern.severity,
      status: resolution ? resolution.targetStatus : 'Needs Clarification',
      dependencyState: resolution ? resolution.dependencyState : 'unresolved',
      relatedRequirements: [pattern.title],
      resolutionAnswerIds: resolution ? [resolution.answerId] : undefined,
      resolutionQuestionIds: resolution ? [resolution.answer.questionId] : undefined,
      supportingEvidence: evidence,
      explanation: resolution?.updatedExplanation ?? pattern.explanation,
      originalExplanation: resolution?.updatedExplanation ? pattern.explanation : undefined,
      potentialImpact: pattern.impact,
      recommendedResolution: pattern.resolution,
      clarificationQuestion: pattern.question,
      resolutionNote: resolution?.resolutionNote,
      outstandingDependencyNote: resolution?.outstandingDependencyNote,
    });
  }

  // 6. Privacy & Security Risks (ONLY for positive handling of sensitive data/auth/payments without clear safeguards — NEVER false-flag explicit privacy exclusions!)
  const positiveSensitiveSpans = spans.filter((s) => {
    if (detectPromptInjection(s.text).length > 0) return false;
    if (detectNegationCue(s.text)) return false;
    return /\b(store\s+(?:credit\s*cards?|passwords?|aadhaar|ssn|medical\s*records?|patient\s*data|personal\s*(?:info|data|details))|save\s+(?:card\s*details?|payment\s*details?)|patient\s*(?:records?|data)|customer\s*accounts?|admin\s*(?:panel|dashboard|inventory\s*editing)|online\s*payments?)\b/i.test(
      s.text
    );
  });

  const hasExplicitSecuritySpec =
    /\b(oauth|jwt|rbac|role[- ]?based\s+access|bcrypt|pci[- ]?dss|tokeniz|hosted\s+checkout|stripe\s+checkout|razorpay\s+checkout|encrypt(?:ed|ion)|mfa|2fa)\b/i.test(
      originalRequest
    );

  if (positiveSensitiveSpans.length > 0 && !hasExplicitSecuritySpec) {
    const primarySpan = positiveSensitiveSpans[0];
    const involvesSensitiveStorage = /\b(store|save)\s+(?:credit\s*cards?|passwords?|aadhaar|ssn|medical|patient|personal)/i.test(
      primarySpan.text
    );
    const title = involvesSensitiveStorage
      ? 'Unclear handling & retention of sensitive personal data'
      : 'Unspecified authentication, access control, or payment security boundaries';
    const stableId = computeStableRiskId(
      'Privacy & Security Risks',
      title,
      involvesSensitiveStorage ? 'sensitive_storage' : 'auth_security',
      previousRisks,
      usedStableIds
    );
    const resolution = findValidatedResolutionForRisk({
      riskCategory: 'Privacy & Security Risks',
      riskTitle: title,
      riskTopics: ['security', 'privacy', 'authentication', 'access', 'data'],
      riskStableId: stableId,
      answers,
    });

    const evidence: RiskEvidenceItem[] = [
      {
        quote: primarySpan.text,
        source: 'original_request',
        sourceId: 'original_request',
        matchType: 'exact',
        startOffset: primarySpan.startOffset,
        endOffset: primarySpan.endOffset,
      },
    ];
    if (resolution) {
      evidence.push(buildClarificationAnswerEvidence(resolution.answer));
    }

    risks.push({
      id: `R${seq++}`,
      stableId,
      title,
      category: 'Privacy & Security Risks',
      severity: involvesSensitiveStorage ? 'High' : 'Medium',
      status: resolution ? resolution.targetStatus : 'Needs Clarification',
      dependencyState: resolution ? resolution.dependencyState : 'unresolved',
      relatedRequirements: ['Authentication, data handling & access control'],
      resolutionAnswerIds: resolution ? [resolution.answerId] : undefined,
      resolutionQuestionIds: resolution ? [resolution.answer.questionId] : undefined,
      supportingEvidence: evidence,
      explanation: involvesSensitiveStorage
        ? 'The request mentions storing sensitive personal or payment details without defining data minimization, encryption, or retention policies.'
        : 'The request includes user accounts, admin controls, or online payments without specifying login methods, role permissions, or hosted payment boundaries.',
      potentialImpact:
        'Ambiguous authentication or data handling increases the risk of unauthorized access or storing data the system does not need.',
      recommendedResolution:
        'Clarify required login methods, admin role permissions, data minimization rules, and confirm whether payments are handled via hosted gateway checkout.',
      clarificationQuestion: involvesSensitiveStorage
        ? 'Which personal or sensitive data fields strictly need to be stored, who can access them, and how long should they be retained?'
        : 'What authentication method and role permissions are required for customer and admin accounts, and should payment handling stay strictly on a hosted gateway?',
      resolutionNote: resolution?.resolutionNote,
    });
  }

  return risks;
}

/**
 * Normalizes AI-assigned risk categories when evidence clearly describes an external/client
 * dependency (unselected payment gateway, email/SMS provider, third-party API, external approval,
 * unavailable dataset, or pending client-provided content) that was misclassified under
 * Budget & Scope, Timeline & Scope, or Scope Creep without corresponding evidence.
 */
export function normalizeRiskCategory(
  raw: Pick<RawProjectRisk, 'title' | 'category' | 'explanation'>,
  verifiedEvidence: RiskEvidenceItem[]
): RiskCategory {
  if (
    raw.category === 'Dependency Risks' ||
    raw.category === 'Contradictory Requirements' ||
    raw.category === 'Privacy & Security Risks'
  ) {
    return raw.category;
  }

  const evidenceText = verifiedEvidence.map((e) => e.quote).join(' ');
  const combined = `${raw.title} ${raw.explanation} ${evidenceText}`;

  const isDependencyEvidence =
    /\b(payment\s*(?:gateway|provider|processor)|email\s*(?:service|provider|gateway)|sms\s*(?:service|provider|gateway)|third[- ]?party\s*(?:api|service|provider|integration)|external\s*(?:api|approval|vendor|dataset)|(?:have\s+not|haven'?t|not\s+yet)\s+(?:selected|chosen|picked|decided)|will\s+(?:provide|send|share)\s+[^.]{0,50}\blater\b|details?\s+(?:later|pending)|assets?\s+not\s+ready|unavailable\s+dataset|pending\s+(?:client|external)\s+(?:details?|content|approval|data))\b/i.test(
      combined
    );

  if (!isDependencyEvidence) {
    return raw.category;
  }

  const hasBudgetEvidence =
    /\b(budget|cost|price|pricing|₹|inr|rs\.?|\$|usd|rupees?|cheap|affordable|low[- ]?cost|limited\s+budget|tight\s+budget)\b/i.test(
      evidenceText
    );
  const hasTimelineEvidence =
    /\b(deadline|asap|urgent|tomorrow|days?|weeks?|months?|festival|launch\s+by|ready\s+by|48\s*hours|24\s*hours)\b/i.test(
      evidenceText
    );
  const hasScopeCreepEvidence =
    /\b(unlimited|revisions?|later\s+as\s+needed|all\s+possible|like\s+(?:zomato|amazon|uber|airbnb|swiggy|flipkart)|extra\s+modules?)\b/i.test(
      evidenceText
    );

  if (raw.category === 'Budget & Scope Risks' && !hasBudgetEvidence) {
    return 'Dependency Risks';
  }
  if (raw.category === 'Timeline & Scope Risks' && !hasTimelineEvidence) {
    return 'Dependency Risks';
  }
  if (raw.category === 'Scope Creep Risks' && !hasScopeCreepEvidence) {
    return 'Dependency Risks';
  }

  return raw.category;
}

function isDuplicateRisk(existing: ProjectRiskItem, candidate: ProjectRiskItem): boolean {
  if (existing.category !== candidate.category) return false;

  if (
    existing.category === 'Budget & Scope Risks' ||
    existing.category === 'Timeline & Scope Risks'
  ) {
    return true;
  }

  if (existing.category === 'Dependency Risks') {
    const existingSub = classifyDependencySubtopic(existing);
    const candidateSub = classifyDependencySubtopic(candidate);
    if (existingSub && candidateSub) {
      if (existingSub === candidateSub) return true;
      if (
        (existingSub === 'payment_gateway' || existingSub === 'email_messaging') &&
        candidateSub === 'payment_and_email'
      ) {
        return true;
      }
      if (
        (existingSub === 'payment_gateway' || existingSub === 'ecommerce_platform') &&
        candidateSub === 'payment_and_platform'
      ) {
        return true;
      }
      return false;
    }

    const existingTitleTokens = extractTopicTokens(existing.title).filter(
      (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
    );
    const candidateTitleTokens = extractTopicTokens(candidate.title).filter(
      (t) => !DEPENDENCY_GENERIC_WORDS.has(t)
    );
    if (existingTitleTokens.length > 0 && candidateTitleTokens.length > 0) {
      return tokensOverlap(existingTitleTokens, candidateTitleTokens);
    }
  }

  const existingTokens = extractTopicTokens(
    `${existing.title} ${existing.supportingEvidence.map((e) => e.quote).join(' ')}`
  );
  const candidateTokens = extractTopicTokens(
    `${candidate.title} ${candidate.supportingEvidence.map((e) => e.quote).join(' ')}`
  );

  return tokensOverlap(existingTokens, candidateTokens);
}

/**
 * Validates AI-extracted risks against verified source/clarification evidence,
 * rejects fabricated evidence and false positives on explicit privacy exclusions,
 * enforces deterministic 7-check risk-to-answer resolution validation (never trusting
 * AI resolution claims or unvalidated answer references), merges deterministic safeguards,
 * deduplicates, assigns stable IDs, and sorts by status/severity.
 */
export function validateAndEnrichRisks(params: {
  originalRequest: string;
  rawRisks?: RawProjectRisk[];
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  clarificationAnswers?: ClarificationAnswer[];
  previousRisks?: PreviousRiskRef[];
}): ProjectRiskItem[] {
  const {
    originalRequest,
    rawRisks = [],
    confirmedRequirements,
    unclearRequirements,
    clarificationAnswers = [],
    previousRisks = [],
  } = params;

  const deterministicRisks = detectDeterministicRisks(
    originalRequest,
    clarificationAnswers,
    previousRisks
  );
  const exclusions = confirmedRequirements.filter((c) => c.isExclusion);
  const usedStableIds = new Set<string>(
    deterministicRisks.map((r) => r.stableId).filter((s): s is string => Boolean(s))
  );

  const verifiedAiRisks: ProjectRiskItem[] = [];

  for (const raw of rawRisks) {
    // Verify supporting quotes; separate original-request evidence from AI-cited clarification quotes
    const verifiedOriginalEvidence: RiskEvidenceItem[] = [];
    const verifiedAiClarificationEvidence: RiskEvidenceItem[] = [];

    for (const q of raw.supportingQuotes ?? []) {
      const check = verifyRiskQuote(q, originalRequest, clarificationAnswers);
      if (check.matchType !== 'unverified') {
        const targetList =
          check.source === 'original_request'
            ? verifiedOriginalEvidence
            : verifiedAiClarificationEvidence;
        if (
          !targetList.some(
            (e) => e.quote.toLowerCase() === check.quote.toLowerCase() && e.source === check.source
          )
        ) {
          targetList.push(check);
        }
      }
    }

    // For non-contradiction risks, require original-request evidence (or verified evidence)
    const baseEvidence: RiskEvidenceItem[] =
      raw.category === 'Contradictory Requirements'
        ? [...verifiedOriginalEvidence, ...verifiedAiClarificationEvidence]
        : verifiedOriginalEvidence.length > 0
          ? [...verifiedOriginalEvidence]
          : [...verifiedAiClarificationEvidence];

    // Never allow a risk with zero verified supporting evidence (eliminates invented risks!)
    if (baseEvidence.length === 0) {
      continue;
    }

    // Contradictory Requirements MUST have at least 2 distinct verified quotes (paired evidence)
    if (raw.category === 'Contradictory Requirements' && baseEvidence.length < 2) {
      continue;
    }

    const normalizedCategory = normalizeRiskCategory(raw, baseEvidence);

    // Guard: Do NOT false-flag an unambiguous explicit privacy exclusion as a Privacy & Security Risk
    if (normalizedCategory === 'Privacy & Security Risks') {
      const allEvidenceAreConfirmedExclusions = baseEvidence.every((ev) =>
        exclusions.some(
          (excl) =>
            excl.supportingQuote.toLowerCase().includes(ev.quote.toLowerCase()) ||
            ev.quote.toLowerCase().includes(excl.supportingQuote.toLowerCase())
        )
      );
      if (allEvidenceAreConfirmedExclusions) {
        continue;
      }
    }

    const depSubtopic =
      normalizedCategory === 'Dependency Risks'
        ? classifyDependencySubtopicFromText(raw.title, raw.explanation)
        : null;

    const stableId = computeStableRiskId(
      normalizedCategory,
      raw.title,
      depSubtopic ?? raw.relatedRequirements.join(' '),
      previousRisks,
      usedStableIds
    );

    // Strictly extract topics from the risk's OWN title & relatedRequirements (NEVER sibling clauses in evidence!)
    const ownTopics = extractTopicTokens(
      `${raw.title} ${(raw.relatedRequirements ?? []).join(' ')}`
    ).filter((t) => !DEPENDENCY_GENERIC_WORDS.has(t));

    // Deterministic resolution validation: NEVER trust Gemini's `status: 'Resolved'` or unvalidated quotes!
    const validatedResolution = findValidatedResolutionForRisk({
      riskCategory: normalizedCategory,
      riskTitle: raw.title,
      riskTopics: ownTopics,
      dependencySubtopic: depSubtopic,
      riskStableId: stableId,
      answers: clarificationAnswers,
    });

    // Build final verified evidence: keep original evidence, and attach ONLY the deterministically validated
    // clarification answer quote (stripping any mismatched AI-cited clarification quote!).
    const finalEvidence: RiskEvidenceItem[] =
      raw.category === 'Contradictory Requirements'
        ? verifiedOriginalEvidence.length >= 2
          ? [...verifiedOriginalEvidence]
          : [...baseEvidence]
        : [...verifiedOriginalEvidence];

    if (finalEvidence.length === 0) {
      // Risk originated solely from a clarification answer
      finalEvidence.push(...baseEvidence);
    }

    let finalStatus: RiskStatus =
      raw.status === 'Resolved' ? 'Needs Clarification' : (raw.status ?? 'Needs Clarification');
    let dependencyState: DependencyResolutionState = 'unresolved';
    let resolutionNote: string | undefined;
    let outstandingDependencyNote: string | undefined;
    let resolutionAnswerIds: string[] | undefined;
    let resolutionQuestionIds: string[] | undefined;

    if (validatedResolution) {
      const allResolvedAnswers = [
        validatedResolution.answer,
        ...(validatedResolution.additionalAnswers ?? []),
      ];
      finalStatus = validatedResolution.targetStatus;
      dependencyState = validatedResolution.dependencyState;
      resolutionNote = validatedResolution.resolutionNote;
      outstandingDependencyNote = validatedResolution.outstandingDependencyNote;
      resolutionAnswerIds = Array.from(
        new Set(allResolvedAnswers.map((a) => ensureStableAnswerId(a)))
      );
      resolutionQuestionIds = Array.from(
        new Set(allResolvedAnswers.map((a) => a.questionId))
      );

      for (const rAns of allResolvedAnswers) {
        const resEv = buildClarificationAnswerEvidence(rAns);
        if (
          !finalEvidence.some(
            (e) =>
              e.source === 'clarification_answer' &&
              (e.answerId === resEv.answerId || e.quote.toLowerCase() === resEv.quote.toLowerCase())
          )
        ) {
          finalEvidence.push(resEv);
        }
      }
    }

    const rawExplanation = raw.explanation.trim();
    verifiedAiRisks.push({
      id: 'R_TMP',
      stableId,
      title: raw.title.trim(),
      category: normalizedCategory,
      severity: raw.severity,
      status: finalStatus,
      dependencyState,
      relatedRequirements: raw.relatedRequirements.slice(0, 5),
      resolutionAnswerIds,
      resolutionQuestionIds,
      supportingEvidence: finalEvidence,
      explanation: validatedResolution?.updatedExplanation ?? rawExplanation,
      originalExplanation: validatedResolution?.updatedExplanation ? rawExplanation : undefined,
      potentialImpact: raw.potentialImpact.trim(),
      recommendedResolution: raw.recommendedResolution.trim(),
      clarificationQuestion: raw.clarificationQuestion.trim(),
      resolutionNote,
      outstandingDependencyNote,
    });
  }

  // Merge deterministic risks first (exact paired spans & strict domain isolation),
  // then append non-duplicate verified AI risks
  const merged: ProjectRiskItem[] = [];
  for (const det of deterministicRisks) {
    if (!merged.some((m) => isDuplicateRisk(m, det))) {
      merged.push(det);
    }
  }
  for (const aiRisk of verifiedAiRisks) {
    if (!merged.some((m) => isDuplicateRisk(m, aiRisk))) {
      merged.push(aiRisk);
    }
  }

  // Bidirectional Contradiction Risk <-> Requirement status sync:
  // A Contradictory Requirements risk can NEVER be Resolved while the underlying requirement remains Unclear.
  // Uses strict subject-aligned matching so sibling features in multi-feature sentences never interfere.
  for (const risk of merged) {
    if (risk.category !== 'Contradictory Requirements') continue;
    const riskTokens = extractContradictionSubjectTokens(
      `${risk.title} ${risk.relatedRequirements.join(' ')}`
    );
    if (riskTokens.length === 0) continue;

    const stillInUnclear = unclearRequirements.some((u) => {
      const uTitleSubj = extractContradictionSubjectTokens(u.title);
      if (uTitleSubj.length > 0) {
        return contradictionTokensAligned(riskTokens, uTitleSubj);
      }
      const isConflictHint =
        Boolean(u.cueTags?.includes('Conflicting instructions')) ||
        /\b(conflict|contradict)/i.test(`${u.title} ${u.explanation}`);
      if (isConflictHint) {
        return contradictionTokensAligned(
          riskTokens,
          extractContradictionSubjectTokens(u.supportingQuote)
        );
      }
      return false;
    });
    const resolvedInConfirmed = confirmedRequirements.some((c) => {
      if (c.evidenceSource !== 'clarification_answer') return false;
      const cTitleSubj = extractContradictionSubjectTokens(c.title);
      if (cTitleSubj.length > 0) {
        return contradictionTokensAligned(riskTokens, cTitleSubj);
      }
      return (
        Boolean(c.historicalEvidence?.length) &&
        contradictionTokensAligned(riskTokens, extractContradictionSubjectTokens(c.supportingQuote))
      );
    });

    if (stillInUnclear) {
      risk.status = 'Needs Clarification';
      risk.dependencyState = 'unresolved';
      risk.resolutionNote = undefined;
      risk.resolutionAnswerIds = undefined;
      risk.resolutionQuestionIds = undefined;
    } else if (risk.status === 'Resolved' && !resolvedInConfirmed) {
      risk.status = 'Needs Clarification';
      risk.dependencyState = 'unresolved';
      risk.resolutionNote = undefined;
      risk.resolutionAnswerIds = undefined;
      risk.resolutionQuestionIds = undefined;
    } else if (resolvedInConfirmed && !stillInUnclear) {
      risk.status = 'Resolved';
      risk.dependencyState = 'resolved';
    }
  }

  const severityOrder: Record<RiskSeverity, number> = { High: 0, Medium: 1, Low: 2 };
  const statusOrder: Record<RiskStatus, number> = {
    Open: 0,
    'Needs Clarification': 1,
    Resolved: 2,
  };

  merged.sort((a, b) => {
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    return severityOrder[a.severity] - severityOrder[b.severity];
  });

  return merged.slice(0, 10).map((r, idx) => ({
    ...r,
    id: `R${idx + 1}`,
  }));
}

/**
 * Merges unresolved risk clarification questions into the clientQuestions list
 * and runs canonical decision-based deduplication so duplicate questions about the
 * same underlying decision (e.g. duplicate blog contradiction questions) merge cleanly
 * while preserving all risk stableIds and never re-asking already-answered risk questions.
 */
export function mergeRiskQuestionsIntoClientQuestions(
  existingQuestions: ClientQuestion[],
  risks: ProjectRiskItem[],
  submittedAnswers: ClarificationAnswer[] = [],
  exclusions: ConfirmedRequirement[] = [],
  questionIdContext?: QuestionIdContext
): ClientQuestion[] {
  const combined: ClientQuestion[] = existingQuestions.map((q) => ({
    ...q,
    sourceType: q.sourceType ?? 'requirement',
  }));

  for (const risk of risks) {
    // Do not re-emit clarification question once the risk is Resolved OR its scheduling question
    // has already been answered (dependencyState === 'decision_resolved_dependency_pending').
    if (
      risk.status === 'Resolved' ||
      risk.dependencyState === 'decision_resolved_dependency_pending'
    ) {
      continue;
    }
    if (!risk.clarificationQuestion || risk.clarificationQuestion.trim().length < 8) continue;

    const depSub =
      risk.category === 'Dependency Risks' ? classifyDependencySubtopic(risk) : null;
    const explicitDecisionKey =
      depSub === 'payment_gateway'
        ? 'decision:payment_provider'
        : depSub === 'ecommerce_platform'
          ? 'decision:ecommerce_platform'
          : depSub === 'email_messaging'
            ? 'decision:email_provider'
            : depSub === 'client_content_details'
              ? 'decision:content_delivery'
              : undefined;

    combined.push({
      id: 'Q_TMP',
      question: risk.clarificationQuestion,
      priority: risk.severity === 'High' ? 'High' : risk.severity === 'Medium' ? 'Medium' : 'Low',
      relatedItemIds: [risk.id, ...(risk.relatedRequirementIds ?? [])],
      relatedRequirementStableIds: risk.relatedRequirementStableIds
        ? [...risk.relatedRequirementStableIds]
        : undefined,
      relatedTopic: `${risk.category}: ${risk.title}`,
      whyItMatters: risk.potentialImpact,
      sourceType: 'risk',
      relatedRiskId: risk.id,
      relatedRiskIds: [risk.id],
      relatedRiskStableIds: risk.stableId ? [risk.stableId] : undefined,
      decisionKey: explicitDecisionKey,
    });
  }

  return deduplicateClientQuestions(
    combined,
    submittedAnswers,
    exclusions,
    risks,
    questionIdContext
  );
}
