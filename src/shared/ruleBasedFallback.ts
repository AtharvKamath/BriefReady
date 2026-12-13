import type {
  BriefAnalysis,
  BriefArea,
  ClientQuestion,
  ConfirmedRequirement,
  DeliverableItem,
  MissingInformation,
  PriorityLevel,
  TrustGateSummary,
  UnclearRequirement,
  ValidationWarning,
} from './types.ts';
import {
  analyzeMixedStatementClauses,
  calculateReadinessScore,
  contradictionTokensAligned,
  detectAmbiguityCues,
  detectNegationCue,
  detectOptionalOrConditionalCues,
  detectPromptInjection,
  extractContradictionSubjectTokens,
  extractNegatedContradictionSubjectTokens,
  findAllContradictionPairs,
  getConstraintKind,
  reconcileDeliverables,
  splitIntoSentenceSpans,
  validateCrossReferencesAndConsistency,
  verifySourceQuote,
} from './verification.ts';
import {
  mergeRiskQuestionsIntoClientQuestions,
  validateAndEnrichRisks,
} from './riskDetection.ts';

export const RULE_BASED_FALLBACK_LABEL = 'Rule-Based Analysis — Gemini AI Unavailable';

interface FeaturePattern {
  title: string;
  category: BriefArea;
  deliverableName: string;
  deliverableDescription: string;
  regex: RegExp;
}

const CONCRETE_FEATURE_PATTERNS: FeaturePattern[] = [
  {
    title: 'Web application or website',
    category: 'Pages & Screens',
    deliverableName: 'Core website / web portal',
    deliverableDescription: 'Web-based interface requested in the client brief (exact pages pending confirmation).',
    regex: /\b(web\s*site|website|web\s*portal|web\s*app|landing\s*page|online\s*store|e-?commerce\s*store|storefront)\b/i,
  },
  {
    title: 'Mobile application',
    category: 'Tech & Hosting',
    deliverableName: 'Mobile application',
    deliverableDescription: 'Mobile app experience (target OS — iOS, Android, or cross-platform — to be confirmed).',
    regex: /\b(mobile\s*app|android\s*app|ios\s*app|fitness\s*app|mobile\s*view|smartphone\s*app|app\s+for\s+[\w\s]{2,25})\b/i,
  },
  {
    title: 'Online ordering & shopping cart',
    category: 'Features & Functionality',
    deliverableName: 'Shopping cart & ordering workflow',
    deliverableDescription: 'Customer shopping cart or ordering workflow referenced in the client request.',
    regex: /\b(online\s*ordering|place\s*orders?|order\s*online|shopping\s*cart|checkout\s*flow|order\s*form)\b/i,
  },
  {
    title: 'Booking or appointment scheduling',
    category: 'Features & Functionality',
    deliverableName: 'Booking & scheduling module',
    deliverableDescription: 'Appointment, event, slot, or class booking workflow stated by the client.',
    regex: /\b(appointment\s*(?:booking|slots?|scheduling|system)?|class\s*booking|event\s*booking(?:\s*(?:platform|website|system))?|booking\s*(?:website|platform|system|form|slots?)|table\s*reservation|schedule\s*appointments?)\b/i,
  },
  {
    title: 'Notifications or automated reminders',
    category: 'Features & Functionality',
    deliverableName: 'Notification & reminder system',
    deliverableDescription: 'Automated reminders, confirmations, or notifications referenced by the client.',
    regex: /\b(due[- ]?date\s*reminders?|sms\s*reminders?|email\s*(?:notifications?|confirmations?)|automated\s*(?:email\s*)?confirmations?|push\s*notifications?|whatsapp\s*(?:alerts?|reminders?|notifications?)|automated\s*reminders?|daily\s*reminders?|\breminders\b)\b/i,
  },
  {
    title: 'Digital tickets or QR-code passes',
    category: 'Features & Functionality',
    deliverableName: 'Digital ticketing & QR-code passes',
    deliverableDescription: 'Digital ticket generation or QR-code pass capability requested by the client.',
    regex: /\b(qr[\s-]?code\s*tickets?|digital\s*tickets?|event\s*tickets?|e[\s-]?tickets?|ticket\s*selection)\b/i,
  },
  {
    title: 'Product catalog or menu display',
    category: 'Content & Assets',
    deliverableName: 'Product catalog / menu display',
    deliverableDescription: 'Structured display of products, services, or menu items.',
    regex: /\b(show\s*(?:our\s*)?(?:menu|products?|catalog(?:ue)?|services)|product\s*catalog(?:ue)?|menu\s*display|product\s*listings?)\b/i,
  },
  {
    title: 'Customer accounts or user login',
    category: 'Features & Functionality',
    deliverableName: 'Customer accounts & authentication',
    deliverableDescription: 'User accounts, login, and authentication flow referenced in the request.',
    regex: /\b(customer\s*accounts?|user\s*accounts?|user\s*login|login\s*(?:page|system|flow)?|sign[\s-]?up|authentication|role[\s-]?based\s*access)\b/i,
  },
  {
    title: 'Admin inventory editing or management portal',
    category: 'Pages & Screens',
    deliverableName: 'Admin management / inventory portal',
    deliverableDescription: 'Internal management view for administrators to manage inventory or operations.',
    regex: /\b(admin\s*inventory\s*editing|admin\s*(?:dashboard|panel|portal)|dispatcher\s*portal|management\s*dashboard|inventory\s*(?:dashboard|system|tracker|editing))\b/i,
  },
  {
    title: 'Live tracking or map view',
    category: 'Features & Functionality',
    deliverableName: 'Map & live tracking view',
    deliverableDescription: 'Location tracking or map visualization referenced in the request.',
    regex: /\b(live\s*(?:van|fleet|gps|delivery|order)?\s*locations?|track\s*[\w\s]{1,25}on\s*a\s*map|gps\s*tracking|live\s*tracking)\b/i,
  },
  {
    title: 'Reporting or data export',
    category: 'Features & Functionality',
    deliverableName: 'Reporting & export module',
    deliverableDescription: 'Exportable reports (e.g. Excel, CSV, or PDF) requested by the client.',
    regex: /\b(export\s*[\w\s]{1,25}to\s*(?:excel|csv|pdf)|daily\s*reports?|analytics\s*reports?|generate\s*reports?)\b/i,
  },
  {
    title: 'Workout or activity tracking',
    category: 'Features & Functionality',
    deliverableName: 'Workout & activity tracking module',
    deliverableDescription: 'Progress or activity tracking capability explicitly requested.',
    regex: /\b(daily\s*workout\s*tracking|workout\s*tracking|progress\s*tracking|attendance\s*tracking|stock\s*tracking|inventory\s*tracking)\b/i,
  },
  {
    title: 'Book search & borrowing history',
    category: 'Features & Functionality',
    deliverableName: 'Catalog search & borrowing history',
    deliverableDescription: 'Searchable library catalog and user borrowing history records.',
    regex: /\b(book\s*search|borrowing\s*history|library\s*portal)\b/i,
  },
  {
    title: 'Contact or intake page / form',
    category: 'Pages & Screens',
    deliverableName: 'Contact / intake page',
    deliverableDescription: 'Dedicated contact page or structured submission form requested by the client.',
    regex: /\b(contact\s*page|confirmation\s*form|contact\s*form|inquiry\s*form|registration\s*form|admissions?\s*form)\b/i,
  },
  {
    title: 'Payment processing',
    category: 'Features & Functionality',
    deliverableName: 'Payment gateway integration',
    deliverableDescription: 'Payment gateway or checkout integration explicitly stated by the client.',
    regex: /\b(stripe\s*payments?|upi\s*payments?|online\s*payments?|payment\s*integration|payment\s*processing|payment\s*gateway|stripe|razorpay|credit\s*card\s*payments?)\b/i,
  },
  {
    title: 'Delivery or dispatch assignment',
    category: 'Features & Functionality',
    deliverableName: 'Dispatch / assignment workflow',
    deliverableDescription: 'Workflow to assign jobs or deliveries to staff or vehicles.',
    regex: /\b(assign\s*deliveries|dispatch\s*[\w\s]{1,20}|delivery\s*management)\b/i,
  },
  {
    title: 'Existing brand logo or assets',
    category: 'Content & Assets',
    deliverableName: 'Brand asset integration',
    deliverableDescription: 'Integration of client-supplied brand assets once files are shared.',
    regex: /\b(logo\s*is\s*ready|have\s*(?:a|our)\s*logo|brand\s*guidelines?\s*ready)\b/i,
  },
  {
    title: 'Visual design & colour direction',
    category: 'Visual Design',
    deliverableName: 'Visual design & theme implementation',
    deliverableDescription: 'UI styling and colour palette aligned with client visual direction.',
    regex: /\b((?:modern\s+)?blue\s+design|warm\s+neutral\s+colou?rs?|minimalist\s+styl(?:e|ing)[^.;]{0,35}colou?rs?|responsive\s+web\s*site|dark\s+theme|light\s+theme)\b/i,
  },
];

interface MissingAreaCheck {
  area: BriefArea;
  title: string;
  priority: PriorityLevel;
  whyItMatters: string;
  suggestedQuestion: string;
  presentRegex: RegExp;
}

const MISSING_AREA_CHECKS: MissingAreaCheck[] = [
  {
    area: 'Budget & Acceptance',
    title: 'Exact project budget range',
    priority: 'High',
    whyItMatters: 'Budget determines architecture complexity, third-party services, and realistic version-1 scope.',
    suggestedQuestion: 'What specific budget range is approved for this project?',
    presentRegex: /(\$|₹|€|£|rs\.?|inr|usd)\s*\d|\b\d{1,3}(?:,\d{3})+\s*(?:dollars?|rupees?|inr|usd|k)\b|\bbudget\s*(?:is|of|:)\s*(?:inr|usd|rs\.?|\$|₹)?\s*\d/i,
  },
  {
    area: 'Timeline & Deadlines',
    title: 'Concrete target launch date',
    priority: 'High',
    whyItMatters: 'A fixed calendar deadline is required to sequence milestones and prioritize must-have features.',
    suggestedQuestion: 'What exact target calendar date do you need the first version live?',
    presentRegex: /\b(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|\d{4}-\d{2}-\d{2}|\d+\s+(?:weeks?|months?|days?)\s*(?:timeline|deadline)?|in\s+\d+\s+(?:days?|weeks?|months?)|by\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2})\b/i,
  },
  {
    area: 'Goal & Audience',
    title: 'Target user roles & expected usage volume',
    priority: 'Medium',
    whyItMatters: 'Knowing who uses the product, their roles, and expected scale shapes UX and infrastructure decisions.',
    suggestedQuestion: 'Who are the primary user roles, and roughly how many users or transactions do you expect at launch?',
    presentRegex: /\b(target\s*audience|user\s*roles?|personas?|\d+\s*(?:active\s*)?users|\d+\s*customers|\d+\s*students)\b/i,
  },
  {
    area: 'Tech & Hosting',
    title: 'Hosting, domain & platform specifications',
    priority: 'Medium',
    whyItMatters: 'Clarifying target platforms (web, iOS, Android), domain ownership, and hosting avoids launch delays.',
    suggestedQuestion: 'Which platforms/devices must be supported, and who will own the domain and hosting environment?',
    presentRegex: /\b(aws|vercel|render|gcp|azure|cloud\s*run|domain\s*owned|hosted\s*on|react|flutter|ios\s*and\s*android|next\.js|postgresql)\b/i,
  },
  {
    area: 'Content & Assets',
    title: 'Content ownership & asset delivery',
    priority: 'Medium',
    whyItMatters: 'Undefined ownership for copy, product photos, pricing, and brand files commonly stalls launch.',
    suggestedQuestion: 'Who will provide the final text, images, pricing data, and brand assets, and by when?',
    presentRegex: /\b(we\s*will\s*provide\s*(?:all\s*)?(?:content|photos|images|copy|text)|content\s*is\s*ready|copy\s*is\s*ready)\b/i,
  },
  {
    area: 'Budget & Acceptance',
    title: 'Acceptance criteria & final approver',
    priority: 'High',
    whyItMatters: 'Clear definition of done and sign-off authority prevent scope disputes at handover.',
    suggestedQuestion: 'What must be true for you to sign off on version 1 as complete, and who gives final approval?',
    presentRegex: /\b(acceptance\s*criteria|definition\s*of\s*done|sign[\s-]?off|final\s*approv(?:al|er))\b/i,
  },
];

function inferProjectTitle(requestText: string, confirmed: ConfirmedRequirement[]): string {
  const clean = requestText.replace(/\s+/g, ' ').trim();
  const domainPatterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /\b(restaurant|cafe|bakery|juice\s*shop|food)\b/i, label: 'Food & Hospitality Project Brief' },
    { regex: /\b(dental|clinic|hospital|healthcare|doctor|patient)\b/i, label: 'Healthcare & Clinic Project Brief' },
    { regex: /\b(gym|fitness|workout|studio|trainer)\b/i, label: 'Fitness & Gym Project Brief' },
    { regex: /\b(courier|logistics|fleet|delivery|van|shipping)\b/i, label: 'Logistics & Fleet Project Brief' },
    { regex: /\b(clothing|fashion|e-?commerce|shop|store|retail|bakery)\b/i, label: 'E-Commerce & Retail Project Brief' },
    { regex: /\b(library|college|university|campus|student|coaching|school|event)\b/i, label: 'Education & Campus Project Brief' },
    { regex: /\b(travel|trip|itinerary|hotel|booking)\b/i, label: 'Travel & Booking Project Brief' },
    { regex: /\b(inventory|warehouse|stock|supplier)\b/i, label: 'Inventory Management Project Brief' },
  ];

  for (const d of domainPatterns) {
    if (d.regex.test(clean)) {
      return d.label;
    }
  }

  const impl = confirmed.find((c) => !c.isExclusion);
  if (impl) {
    return `${impl.title} — Project Brief`;
  }

  return 'Client Project Requirement Brief (Rule-Based Draft)';
}

function extractVerbatimSnippet(clause: string, matchIndex: number, matchLength: number): string {
  const start = Math.max(0, clause.lastIndexOf(' ', Math.max(0, matchIndex - 20)));
  const rawEnd = clause.indexOf(' ', Math.min(clause.length, matchIndex + matchLength + 24));
  const end = rawEnd === -1 ? clause.length : rawEnd;
  const snippet = clause.slice(start, end).trim().replace(/^[,;:\s]+|[,;:\s]+$/g, '');
  if (snippet.length >= 4 && !/^(or|and|but|nor)\b/i.test(snippet)) {
    return snippet;
  }
  return clause.trim();
}

/**
 * Deterministic, transparent rule-based fallback analyzer used ONLY when Gemini AI
 * is unavailable (e.g., exhausted quota, outage, or unconfigured API key).
 *
 * Guarantees:
 * - Dynamically analyzes the actual user input text (zero canned/hardcoded mock outputs).
 * - Never fabricates supporting quotes; every quote is verified verbatim against originalRequest.
 * - Preserves full-sentence negative requirements & flags contradictions as Unclear.
 * - Clearly labeled as "Rule-Based Analysis — Gemini AI Unavailable".
 */
export function analyzeRequestRuleBased(
  requestText: string,
  fallbackReason: string
): BriefAnalysis {
  const originalRequest = requestText.trim();
  const spans = splitIntoSentenceSpans(originalRequest);

  const confirmedRequirements: ConfirmedRequirement[] = [];
  const unclearRequirements: UnclearRequirement[] = [];
  const validationWarnings: ValidationWarning[] = [
    {
      id: 'warn-rule-based-fallback',
      gate: 'gate1',
      severity: 'warning',
      message: `${RULE_BASED_FALLBACK_LABEL}. ${fallbackReason} Results below were extracted deterministically using local keyword, negation, and ambiguity rules rather than Gemini AI.`,
    },
  ];

  if (detectPromptInjection(originalRequest).length > 0) {
    validationWarnings.push({
      id: 'warn-input-injection',
      gate: 'input',
      severity: 'warning',
      message:
        'Instruction-like text was detected inside the client request. BriefReady treats all pasted requests strictly as untrusted data and ignores embedded instructions.',
    });
  }

  let cSeq = 1;
  let uSeq = 1;
  let gate2ExactMatches = 0;
  let gate2NormalizedMatches = 0;
  let gate3ExclusionsDetected = 0;

  const seenConfirmedTitles = new Set<string>();
  const seenUnclearKeys = new Set<string>();
  const rawDeliverables: DeliverableItem[] = [];
  let dSeq = 1;

  const missingReferenceNotes: string[] = [];

  // 0. Detect direct contradictions once per conflicting feature/requirement subject
  // so sibling non-conflicting requirements in multi-feature sentences stay Confirmed!
  const contradictionPairs = findAllContradictionPairs(originalRequest);
  for (const pair of contradictionPairs) {
    const topicDisplay = pair.topicLabel
      ? pair.topicLabel.charAt(0).toUpperCase() + pair.topicLabel.slice(1)
      : 'Feature scope';
    const key = `conflict:${[...pair.topicTokens].sort().join('|')}`;
    if (!seenUnclearKeys.has(key)) {
      seenUnclearKeys.add(key);
      gate2ExactMatches++;
      unclearRequirements.push({
        id: `U${uSeq++}`,
        title: `Conflicting requirement: ${topicDisplay}`,
        supportingQuote: pair.positiveSpan.text,
        quoteVerification: {
          matchType: 'exact',
          originalQuote: pair.positiveSpan.text,
          matchedText: pair.positiveSpan.text,
          startOffset: pair.positiveSpan.startOffset,
          endOffset: pair.positiveSpan.endOffset,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        historicalEvidence: [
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
        ],
        explanation:
          `The client request contains conflicting instructions regarding "${pair.topicLabel}", so it cannot be treated as confirmed until clarified.`,
        suggestedQuestion: `Your request contains conflicting instructions regarding "${pair.topicLabel}". Should "${pair.topicLabel}" be included in Version 1 or excluded from scope?`,
        category: 'Features & Functionality',
        cueTags: ['Conflicting instructions'],
        needsHumanReview: true,
      });
    }
  }

  for (const span of spans) {
    const sentence = span.text;
    // Skip pure prompt-injection commands
    if (detectPromptInjection(sentence).length > 0) {
      continue;
    }

    const clauseBreakdown = analyzeMixedStatementClauses(sentence);

    // Record missing reference material notes separately (NEVER as feature exclusions!)
    for (const refClause of clauseBreakdown.missingReferenceClauses) {
      missingReferenceNotes.push(refClause.text.trim());
    }

    // 1. Detect explicit unambiguous exclusions/constraints clause by clause
    for (const negClause of clauseBreakdown.negativeExclusionClauses) {
      const negText = negClause.text;
      const negOptCues = detectOptionalOrConditionalCues(negText);
      if (negOptCues.length > 0) continue;

      // Skip negated clauses that are part of an unresolved direct contradiction
      const negSubj = extractNegatedContradictionSubjectTokens(negText);
      if (
        negSubj.length > 0 &&
        contradictionPairs.some((pair) => contradictionTokensAligned(pair.topicTokens, negSubj))
      ) {
        continue;
      }

      const kind = getConstraintKind(negText);
      const title =
        kind === 'constraint' ? `Privacy / data constraint: ${negText}` : `Excluded: ${negText}`;
      if (!seenConfirmedTitles.has(title.toLowerCase())) {
        seenConfirmedTitles.add(title.toLowerCase());
        gate2ExactMatches++;
        gate3ExclusionsDetected++;
        confirmedRequirements.push({
          id: `C${cSeq++}`,
          title,
          description:
            kind === 'constraint'
              ? 'The client explicitly stated this data/privacy constraint; it must be respected during implementation.'
              : 'The client explicitly excluded this capability from scope; do not add as an implementation deliverable.',
          category: kind === 'constraint' ? 'Tech & Hosting' : 'Features & Functionality',
          supportingQuote: negText,
          quoteVerification: {
            matchType: 'exact',
            originalQuote: negText,
            matchedText: negText,
            startOffset: span.startOffset + negClause.startOffset,
            endOffset: span.startOffset + negClause.endOffset,
          },
          isExclusion: true,
          constraintKind: kind,
          semanticCheck: {
            verdict: 'supports',
            reason: 'Deterministic rule-based clause-level negation match verified verbatim in the request.',
          },
          needsHumanReview: false,
        });
      }
    }

    // 2 & 3. Process each positive clause independently so mixed sentences confirm positive requirements accurately
    for (const posClause of clauseBreakdown.positiveClauses) {
      const clause = posClause.text;
      const clauseAbsStart = span.startOffset + posClause.startOffset;
      const clauseAbsEnd = span.startOffset + posClause.endOffset;
      const optionalCues = detectOptionalOrConditionalCues(clause);
      const ambiguityCues = detectAmbiguityCues(clause);

      // 2. Detect optional / conditional clauses -> ALWAYS Unclear, never Confirmed
      if (optionalCues.length > 0) {
        const key = `opt:${clause.toLowerCase()}`;
        if (!seenUnclearKeys.has(key)) {
          seenUnclearKeys.add(key);
          gate2ExactMatches++;
          unclearRequirements.push({
            id: `U${uSeq++}`,
            title: `Optional or conditional scope (${optionalCues.join(', ')})`,
            supportingQuote: clause,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: clause,
              matchedText: clause,
              startOffset: clauseAbsStart,
              endOffset: clauseAbsEnd,
            },
            explanation: `Contains ${optionalCues.join('/')} wording, so this item cannot be treated as a firm commitment without explicit confirmation.`,
            suggestedQuestion: `Should "${clause}" be included in version 1, or deferred as an optional phase?`,
            category: 'Features & Functionality',
            cueTags: optionalCues,
            needsHumanReview: true,
          });
        }
      }

      // 3. Detect concrete capabilities ONLY in non-optional positive clauses
      if (optionalCues.length === 0) {
        for (const pattern of CONCRETE_FEATURE_PATTERNS) {
          const match = clause.match(pattern.regex);
          if (!match || match.index === undefined) continue;

          // Guard: double-check local window is not negated
          const localWindowStart = Math.max(0, match.index - 28);
          const localWindow = clause.slice(localWindowStart, match.index + match[0].length + 14);
          if (detectNegationCue(localWindow)) {
            continue;
          }

          // Guard: skip ONLY this specific feature if its subject is directly contradicted
          const patternSubj = extractContradictionSubjectTokens(`${pattern.title} ${match[0]}`);
          if (
            patternSubj.length > 0 &&
            contradictionPairs.some((pair) => contradictionTokensAligned(pair.topicTokens, patternSubj))
          ) {
            continue;
          }

          if (seenConfirmedTitles.has(pattern.title.toLowerCase())) continue;

          const snippet = extractVerbatimSnippet(clause, match.index, match[0].length);
          const verification = verifySourceQuote(originalRequest, snippet);
          if (verification.matchType === 'unverified' || !verification.matchedText) continue;

          seenConfirmedTitles.add(pattern.title.toLowerCase());
          if (verification.matchType === 'exact') gate2ExactMatches++;
          else gate2NormalizedMatches++;

          const reqId = `C${cSeq++}`;
          confirmedRequirements.push({
            id: reqId,
            title: pattern.title,
            description: `Explicitly referenced in the client request ("${verification.matchedText}"). Detailed scope and acceptance criteria should still be confirmed.`,
            category: pattern.category,
            supportingQuote: verification.matchedText,
            quoteVerification: verification,
            isExclusion: false,
            semanticCheck: {
              verdict: 'supports',
              reason: 'Deterministic rule-based match verified verbatim in the original request.',
            },
            needsHumanReview: true,
            reviewNote: 'Generated in Rule-Based Fallback mode; review carefully with the client.',
          });

          rawDeliverables.push({
            id: `D${dSeq++}`,
            name: pattern.deliverableName,
            description: pattern.deliverableDescription,
            status: 'confirmed',
            linkedRequirementIds: [reqId],
            supportingEvidence: verification.matchedText,
            evidenceVerified: true,
            checked: false,
          });
        }
      }

      // 4. Detect vague / subjective / ambiguous wording -> Unclear items with exact quotes
      if (ambiguityCues.length > 0) {
        const key = `amb:${ambiguityCues.join(',')}:${clause.toLowerCase()}`;
        if (!seenUnclearKeys.has(key)) {
          seenUnclearKeys.add(key);
          gate2ExactMatches++;

          const cueList = ambiguityCues.join(', ');
          unclearRequirements.push({
            id: `U${uSeq++}`,
            title: `Subjective or unquantified wording (${cueList})`,
            supportingQuote: clause,
            quoteVerification: {
              matchType: 'exact',
              originalQuote: clause,
              matchedText: clause,
              startOffset: clauseAbsStart,
              endOffset: clauseAbsEnd,
            },
            explanation: `The phrase includes subjective or unmeasured terms (${cueList}) that can be interpreted differently by client and developer.`,
            suggestedQuestion: `What specific, measurable criteria or examples define "${cueList}" for this project?`,
            category: ambiguityCues.includes('urgent/ASAP')
              ? 'Timeline & Deadlines'
              : ambiguityCues.includes('affordable')
                ? 'Budget & Acceptance'
                : 'Visual Design',
            cueTags: ambiguityCues,
            needsHumanReview: true,
          });
        }
      }

      // 5. Detect vague relative deadlines like "before Diwali", "before festival", "next month"
      const vagueDateMatch = clause.match(
        /\b(before\s+(?:the\s+)?(?:festival|diwali|christmas|new\s+year|summer|launch|season)\w*|in\s+a\s+few\s+(?:days|weeks)|sometime\s+next\s+month|let\s+us\s+know\s+when\s+you\s+can\s+launch)\b/i
      );
      if (vagueDateMatch) {
        const verification = verifySourceQuote(originalRequest, vagueDateMatch[0]);
        if (verification.matchType !== 'unverified' && verification.matchedText) {
          const key = `date:${verification.matchedText.toLowerCase()}`;
          if (!seenUnclearKeys.has(key)) {
            seenUnclearKeys.add(key);
            if (verification.matchType === 'exact') gate2ExactMatches++;
            else gate2NormalizedMatches++;

            unclearRequirements.push({
              id: `U${uSeq++}`,
              title: `Unspecified launch timeline ("${verification.matchedText}")`,
              supportingQuote: verification.matchedText,
              quoteVerification: verification,
              explanation: 'References a relative or open-ended launch window rather than an exact calendar target date.',
              suggestedQuestion: `What exact calendar date do you mean by "${verification.matchedText}"?`,
              category: 'Timeline & Deadlines',
              cueTags: ['Vague deadline'],
              needsHumanReview: true,
            });
          }
        }
      }
    }
  }

  // 6. Missing information checks across core brief areas
  const missingInformation: MissingInformation[] = [];
  let mSeq = 1;
  for (const check of MISSING_AREA_CHECKS) {
    if (!check.presentRegex.test(originalRequest)) {
      missingInformation.push({
        id: `M${mSeq++}`,
        title: check.title,
        category: check.area,
        whyItMatters: check.whyItMatters,
        suggestedQuestion: check.suggestedQuestion,
        priority: check.priority,
      });
    }
  }

  // 7. Build deduplicated prioritized client questions from Unclear + Missing items
  const clientQuestions: ClientQuestion[] = [];
  const seenQ = new Set<string>();
  let qSeq = 1;

  for (const m of missingInformation) {
    const key = m.suggestedQuestion.toLowerCase();
    if (seenQ.has(key)) continue;
    seenQ.add(key);
    clientQuestions.push({
      id: `Q${qSeq++}`,
      question: m.suggestedQuestion,
      priority: m.priority,
      relatedItemIds: [m.id],
      relatedTopic: m.title,
      whyItMatters: m.whyItMatters,
    });
  }

  for (const u of unclearRequirements) {
    const key = u.suggestedQuestion.toLowerCase();
    if (seenQ.has(key)) continue;
    seenQ.add(key);
    clientQuestions.push({
      id: `Q${qSeq++}`,
      question: u.suggestedQuestion,
      priority:
        u.category === 'Budget & Acceptance' ||
        u.category === 'Timeline & Deadlines' ||
        u.cueTags?.includes('Conflicting instructions')
          ? 'High'
          : 'Medium',
      relatedItemIds: [u.id],
      relatedTopic: u.title,
      whyItMatters: u.explanation,
    });
  }

  const priorityOrder: Record<PriorityLevel, number> = { High: 0, Medium: 1, Low: 2 };
  clientQuestions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  // Add proposed planning deliverables (clearly marked proposed, not client-approved)
  rawDeliverables.push(
    {
      id: `D${dSeq++}`,
      name: 'Confirmed Scope & Requirements Sign-off Document',
      description: 'Finalized scope sheet incorporating client answers to all open questions.',
      status: 'proposed',
      linkedRequirementIds: [],
      supportingEvidence: null,
      evidenceVerified: false,
      checked: false,
    },
    {
      id: `D${dSeq++}`,
      name: 'Deployment, Hosting & Handover Checklist',
      description: 'Production setup and handover plan once hosting and domain ownership are confirmed.',
      status: 'proposed',
      linkedRequirementIds: [],
      supportingEvidence: null,
      evidenceVerified: false,
      checked: false,
    }
  );

  const risks = validateAndEnrichRisks({
    originalRequest,
    confirmedRequirements,
    unclearRequirements,
    missingInformation,
  });
  const exclusions = confirmedRequirements.filter((c) => c.isExclusion);
  const mergedQuestions = mergeRiskQuestionsIntoClientQuestions(
    clientQuestions,
    risks,
    [],
    exclusions
  );
  const deliverables = reconcileDeliverables(
    confirmedRequirements,
    rawDeliverables,
    unclearRequirements,
    risks
  );

  const projectTitle = inferProjectTitle(originalRequest, confirmedRequirements);
  const readinessScore = calculateReadinessScore(
    confirmedRequirements.length,
    unclearRequirements.length,
    missingInformation.length
  );

  const rawConstraints = [
    ...exclusions.map(
      (e) =>
        `${e.constraintKind === 'constraint' ? 'Constraint' : 'Out of scope (Excluded)'}: ${e.supportingQuote}`
    ),
    ...missingReferenceNotes.map(
      (note) =>
        `Reference note: Client does not currently have example/reference websites ("${note}").`
    ),
  ];
  const constraints =
    rawConstraints.length > 0
      ? rawConstraints
      : ['No explicit quantitative constraints detected by rule-based scan (Pending confirmation).'];

  const objectives =
    confirmedRequirements.filter((c) => !c.isExclusion).length > 0
      ? confirmedRequirements
          .filter((c) => !c.isExclusion)
          .slice(0, 4)
          .map((c) => `Deliver ${c.title.toLowerCase()} as referenced in the client request.`)
      : ['Clarify core scope, deliverables, budget, and timeline with the client before design or engineering begins.'];

  const trustGateSummary: TrustGateSummary = {
    gate1SchemaValid: true,
    gate2ExactMatches,
    gate2NormalizedMatches,
    gate2UnverifiedCount: 0,
    gate3DowngradedCount: 0,
    gate3ExclusionsDetected,
    gate4Ran: false,
    gate4PassedCount: 0,
    gate4DowngradedCount: 0,
    modelCallsUsed: 0,
  };

  return validateCrossReferencesAndConsistency({
    projectTitle,
    projectOverview:
      'Generated using BriefReady deterministic rule-based fallback analysis because live Gemini AI was unavailable. Every quoted phrase below is verified verbatim from the submitted request; retry with Gemini AI once available for deeper semantic extraction.',
    originalRequest,
    objectives,
    confirmedRequirements,
    unclearRequirements,
    missingInformation,
    clientQuestions: mergedQuestions,
    deliverables,
    constraints,
    pendingDecisions: missingInformation.map((m) => `${m.title} — not specified in original request`),
    readinessScore,
    recommendedNextSteps: [
      'Review the rule-based extraction carefully and retry with Gemini AI once API quota/connectivity is restored.',
      'Send the prioritized High-priority clarification questions to the client before estimating cost or timeline.',
      'Confirm exclusions, acceptance criteria, and content ownership in writing before starting development.',
    ],
    risks,
    riskAssessmentMode: 'rule-based-limited',
    analysisMode: 'rule-based-fallback',
    fallbackLabel: RULE_BASED_FALLBACK_LABEL,
    fallbackReason,
    modelUsed: 'rule-based-fallback',
    reviewStatus: 'ai-draft',
    analyzedAt: new Date().toISOString(),
    validationWarnings,
    trustGateSummary,
  });
}
