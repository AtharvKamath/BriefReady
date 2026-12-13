import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMixedStatementClauses,
  answerSpecifiesPaymentIntegrationStrategy,
  assembleBriefAnalysis,
  calculateReadinessScore,
  classifyCanonicalRequirementDomains,
  detectPaymentSemantics,
  extractUnresolvedDecisionDomains,
  formatBriefToMarkdown,
  incorporateClarificationAnswers,
  isUnresolvedDecisionClause,
  reconcileDeliverables,
  reconcileWithAuthoritativePreviousRequirements,
  runDeterministicGates,
  runDeterministicSemanticGate,
  type PreviousRequirementRef,
} from './verification.ts';
import {
  detectDeterministicRisks,
  ensureStableAnswerId,
  evaluateRiskResolutionAgainstAnswer,
  validateAndEnrichRisks,
} from './riskDetection.ts';
import {
  mergeMultiRoundAnswers,
  reanalyzeRequestRuleBased,
} from './clarification.ts';
import { analyzeRequestRuleBased } from './ruleBasedFallback.ts';
import {
  extractReviewerEditDelta,
  generateProjectBriefPdfBytes,
  preparePdfExportModel,
  sanitizePdfText,
} from '../utils/pdfExport.ts';
import type {
  BriefAnalysis,
  ClarificationAnswer,
  ConfirmedRequirement,
  DeliverableItem,
} from './types.ts';
import type { RawGeminiExtraction } from './schema.ts';

const BAKERY_REQUEST =
  'I need a website for my bakery with a product catalogue, online cake ordering and a contact page. It should look premium and be ready as soon as possible.';

const MIXED_PAYMENT_ANSWER =
  'Accepted payment methods: UPI and Cash on Delivery only. We have not selected a payment gateway or e-commerce platform yet.';

const EVENT_BOOKING_REQUEST =
  'Build an event booking website with ticket selection, online payments, QR-code tickets, and automated email confirmations. We have not selected a payment gateway or email provider yet, and the client will provide event details later.';

const CLOTHING_BLOG_REQUEST =
  'Build an online clothing store with a product catalogue, shopping cart and UPI payments. The website must include a blog. The website must not include a blog.';

function makeAnswer(
  overrides: Partial<ClarificationAnswer> & {
    questionId: string;
    questionText: string;
    relatedTopic: string;
    answerText: string;
  }
): ClarificationAnswer {
  const base: ClarificationAnswer = {
    status: 'answered',
    updatedAt: '2026-12-12T06:00:00.000Z',
    roundNumber: 1,
    ...overrides,
  };
  return {
    ...base,
    answerId: ensureStableAnswerId(base),
  };
}

function toPreviousRequirements(analysis?: BriefAnalysis): PreviousRequirementRef[] {
  if (!analysis) return [];
  return [
    ...analysis.confirmedRequirements.map((c) => ({
      id: c.id,
      stableId: c.stableId,
      title: c.title,
      category: c.category,
      status: 'confirmed' as const,
      isExclusion: c.isExclusion,
      supportingQuote: c.supportingQuote,
      description: c.description,
    })),
    ...analysis.unclearRequirements.map((u) => ({
      id: u.id,
      stableId: u.stableId,
      title: u.title,
      category: u.category,
      status: 'unclear' as const,
      supportingQuote: u.supportingQuote,
      explanation: u.explanation,
      suggestedQuestion: u.suggestedQuestion,
      cueTags: u.cueTags,
    })),
    ...analysis.missingInformation.map((m) => ({
      id: m.id,
      stableId: m.stableId,
      title: m.title,
      category: m.category,
      status: 'missing' as const,
      whyItMatters: m.whyItMatters,
      suggestedQuestion: m.suggestedQuestion,
      priority: m.priority,
    })),
  ];
}

function runGeminiPipelineReanalysis(params: {
  originalRequest: string;
  rawExtraction: RawGeminiExtraction;
  answers: ClarificationAnswer[];
  previousAnalysis?: BriefAnalysis;
  clarificationRound?: number;
}): BriefAnalysis {
  const gate2And3 = runDeterministicGates(
    params.originalRequest,
    params.rawExtraction,
    params.answers
  );
  const gate4 = runDeterministicSemanticGate(gate2And3, params.answers);
  const previousRequirements = toPreviousRequirements(params.previousAnalysis);

  const incorporated = incorporateClarificationAnswers({
    originalRequest: params.originalRequest,
    confirmedRequirements: gate4.confirmedRequirements,
    unclearRequirements: gate4.unclearRequirements,
    missingInformation: gate2And3.missingInformation,
    clarificationAnswers: params.answers,
  });

  const reconciled = reconcileWithAuthoritativePreviousRequirements({
    originalRequest: params.originalRequest,
    previousRequirements,
    confirmedRequirements: incorporated.confirmedRequirements,
    unclearRequirements: incorporated.unclearRequirements,
    missingInformation: incorporated.missingInformation,
    clarificationAnswers: params.answers,
  });

  const postGate2And3 = {
    ...gate2And3,
    missingInformation: reconciled.missingInformation,
    clientQuestions: [...gate2And3.clientQuestions, ...reconciled.preservedQuestions],
  };
  const postGate4 = {
    ...gate4,
    confirmedRequirements: reconciled.confirmedRequirements,
    unclearRequirements: reconciled.unclearRequirements,
  };

  const risks = validateAndEnrichRisks({
    originalRequest: params.originalRequest,
    rawRisks: [],
    confirmedRequirements: postGate4.confirmedRequirements,
    unclearRequirements: postGate4.unclearRequirements,
    missingInformation: postGate2And3.missingInformation,
    clarificationAnswers: params.answers,
  });

  return assembleBriefAnalysis({
    originalRequest: params.originalRequest,
    raw: params.rawExtraction,
    gate2And3: postGate2And3,
    gate4: postGate4,
    modelUsed: 'gemini-3.1-flash-lite',
    modelCallsUsed: 1,
    risks,
    riskAssessmentMode: 'gemini-live',
    clarificationRound: params.clarificationRound ?? 1,
    appliedClarificationAnswers: params.answers,
    previousRequirements,
  });
}

// ---------------------------------------------------------------------------
// Test 1: Mixed payment clarification (Bakery workflow)
// ---------------------------------------------------------------------------
test('QA8-01: Mixed payment answer confirms UPI & COD only while keeping payment gateway and e-commerce platform unresolved across rule-based and AI pipelines', () => {
  const mixed = analyzeMixedStatementClauses(MIXED_PAYMENT_ANSWER);
  assert.equal(mixed.positiveClauses.length, 1);
  assert.match(mixed.positiveClauses[0].text, /UPI and Cash on Delivery only/i);
  assert.equal(mixed.unresolvedDecisionClauses.length, 1);
  assert.match(
    mixed.unresolvedDecisionClauses[0].text,
    /not selected a payment gateway or e-commerce platform yet/i
  );
  assert.equal(mixed.negativeExclusionClauses.length, 0);

  const unresolvedDomains = extractUnresolvedDecisionDomains(MIXED_PAYMENT_ANSWER);
  assert.ok(unresolvedDomains.includes('payment_provider'));
  assert.ok(unresolvedDomains.includes('ecommerce_platform'));

  // Previous analysis has compound requirement "Platform Selection and Payment Integration"
  const prevAnalysis = analyzeRequestRuleBased(BAKERY_REQUEST, 'Baseline');
  prevAnalysis.missingInformation.push({
    id: 'M9',
    stableId: 'REQ-MISSING-PLATPAY',
    category: 'Tech & Hosting',
    title: 'Platform Selection and Payment Integration',
    whyItMatters: 'Need to know e-commerce platform and payment gateway before development.',
    suggestedQuestion: 'Which e-commerce platform and payment gateway will be used?',
    priority: 'High',
  });

  const mixedAnswer = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which e-commerce platform and payment gateway will be used for online cake ordering?',
    relatedTopic: 'Platform Selection and Payment Integration',
    answerText: MIXED_PAYMENT_ANSWER,
  });

  // Simulate an overly aggressive AI output that mistakenly marks Platform Selection & Payment Integration as confirmed
  const aggressiveRaw: RawGeminiExtraction = {
    projectTitle: 'Bakery Website & Online Cake Ordering Brief',
    projectOverview: 'A bakery website with product catalogue, online cake ordering, and a contact page.',
    objectives: ['Launch a bakery website with catalogue and online cake ordering.'],
    confirmedRequirements: [
      {
        title: 'Product Catalogue',
        description: 'Display bakery products in a catalogue.',
        category: 'Content & Assets',
        supportingQuote: 'product catalogue',
        isExclusion: false,
      },
      {
        title: 'Online Cake Ordering',
        description: 'Customers can order cakes online.',
        category: 'Features & Functionality',
        supportingQuote: 'online cake ordering',
        isExclusion: false,
      },
      {
        title: 'Contact Page',
        description: 'Dedicated contact page for bakery inquiries.',
        category: 'Pages & Screens',
        supportingQuote: 'contact page',
        isExclusion: false,
      },
      {
        title: 'Platform Selection and Payment Integration',
        description: 'Accepted payment methods: UPI and Cash on Delivery only.',
        category: 'Features & Functionality',
        supportingQuote: MIXED_PAYMENT_ANSWER,
        isExclusion: false,
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q5',
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    deliverables: [
      {
        name: 'Product Catalogue',
        description: 'Catalogue of bakery items.',
        status: 'confirmed',
        supportingEvidence: 'product catalogue',
      },
      {
        name: 'Online Cake Ordering',
        description: 'Online cake ordering workflow.',
        status: 'confirmed',
        supportingEvidence: 'online cake ordering',
      },
      {
        name: 'Contact Page',
        description: 'Bakery contact page.',
        status: 'confirmed',
        supportingEvidence: 'contact page',
      },
    ],
    clientQuestions: [],
    constraints: [],
    pendingDecisions: [],
    recommendedNextSteps: ['Confirm payment gateway and e-commerce platform.'],
  };

  const result = runGeminiPipelineReanalysis({
    originalRequest: BAKERY_REQUEST,
    rawExtraction: aggressiveRaw,
    answers: [mixedAnswer],
    previousAnalysis: prevAnalysis,
    clarificationRound: 1,
  });

  // 1. Accepted payment methods (UPI and COD) MUST be confirmed positively, with quote NOT claiming unresolved gateway/platform
  const confirmedPaymentMethod = result.confirmedRequirements.find(
    (c) => /upi|cash on delivery|accepted payment methods/i.test(`${c.title} ${c.supportingQuote}`) && !c.isExclusion
  );
  assert.ok(confirmedPaymentMethod, 'UPI and Cash on Delivery must be confirmed');
  assert.ok(
    !/not selected a payment gateway/i.test(confirmedPaymentMethod.supportingQuote),
    'Confirmed payment-method quote must trim away the unresolved gateway/platform clause'
  );
  assert.ok(
    !result.confirmedRequirements.some((c) => /platform selection/i.test(c.title)),
    'Unselected e-commerce platform must NOT appear as Confirmed'
  );

  // 2. Payment gateway AND e-commerce platform MUST remain unresolved in missingInformation
  const missingTitles = result.missingInformation.map((m) => m.title);
  assert.ok(
    missingTitles.some((t) => /payment\s*gateway|payment\s*integration/i.test(t)),
    `Payment gateway must remain missing; got: ${missingTitles.join(' | ')}`
  );
  assert.ok(
    missingTitles.some((t) => /e-?commerce\s*platform|platform\s*selection/i.test(t)),
    `E-commerce platform must remain missing; got: ${missingTitles.join(' | ')}`
  );

  // 3. Payment gateway / e-commerce platform Dependency Risk(s) MUST remain open (NOT Resolved)
  const paymentOrPlatformRisks = (result.risks ?? []).filter((r) =>
    /payment\s*gateway|e-?commerce\s*platform/i.test(`${r.title} ${r.explanation}`)
  );
  assert.ok(paymentOrPlatformRisks.length >= 1, 'Must surface open dependency risk for unselected gateway/platform');
  for (const risk of paymentOrPlatformRisks) {
    assert.notEqual(
      risk.status,
      'Resolved',
      `Risk "${risk.title}" must NOT be Resolved when gateway/platform is unselected`
    );
  }

  // 4. Readiness score MUST be < 100% and obey exact formula
  const expectedScore = calculateReadinessScore(
    result.confirmedRequirements.length,
    result.unclearRequirements.length,
    result.missingInformation.length
  );
  assert.equal(result.readinessScore.score, expectedScore.score);
  assert.ok(result.readinessScore.score < 100, 'Readiness must remain below 100% while gateway & platform are missing');
});

// ---------------------------------------------------------------------------
// Test 2: Payment methods only ("UPI and Cash on Delivery only")
// ---------------------------------------------------------------------------
test('QA8-02: Payment methods only ("UPI and Cash on Delivery only") confirms methods without auto-resolving payment gateway selection risk', () => {
  const answerText = 'UPI and Cash on Delivery only';
  const sem = detectPaymentSemantics(answerText);
  assert.equal(sem.hasPaymentMethods, true);
  assert.equal(sem.hasGatewaySelected, false);
  assert.equal(sem.hasManualUpiQr, false);
  assert.equal(sem.hasGatewayExcluded, false);
  assert.equal(answerSpecifiesPaymentIntegrationStrategy(answerText), false);

  const gatewayRisk = detectDeterministicRisks(EVENT_BOOKING_REQUEST, []).find((r) =>
    /payment\s*gateway/i.test(r.title)
  );
  assert.ok(gatewayRisk, 'Baseline gateway risk must exist');

  const ans = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText,
  });

  const evaluation = evaluateRiskResolutionAgainstAnswer({
    riskCategory: gatewayRisk.category,
    riskTitle: gatewayRisk.title,
    riskTopics: gatewayRisk.relatedRequirements,
    dependencySubtopic: 'payment_gateway',
    riskId: gatewayRisk.id,
    riskStableId: gatewayRisk.stableId,
    answer: ans,
  });
  assert.equal(
    evaluation,
    null,
    'Bare payment methods ("UPI and Cash on Delivery only") must NOT resolve payment gateway selection risk'
  );
});

// ---------------------------------------------------------------------------
// Test 3: Payment methods + explicit non-selection
// ---------------------------------------------------------------------------
test('QA8-03: Payment methods plus explicit gateway non-selection ("UPI and COD, no gateway has been selected") keeps gateway risk unresolved', () => {
  const answerText = 'UPI and COD, no gateway has been selected.';
  const sem = detectPaymentSemantics(answerText);
  assert.equal(sem.hasPaymentMethods, true);
  assert.equal(sem.hasGatewayExplicitlyUnselected, true);
  assert.equal(answerSpecifiesPaymentIntegrationStrategy(answerText), false);

  const ans = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-03 test',
  });

  const gatewayRisk = (result.risks ?? []).find((r) => /payment\s*gateway/i.test(r.title));
  assert.ok(gatewayRisk);
  assert.notEqual(gatewayRisk.status, 'Resolved');
  assert.ok(
    result.missingInformation.some((m) => /payment\s*gateway/i.test(m.title)),
    'Unselected payment gateway must stay in Missing Information'
  );
});

// ---------------------------------------------------------------------------
// Test 4: Manual UPI QR-code + explicit gateway exclusion
// ---------------------------------------------------------------------------
test('QA8-04: Manual UPI QR-code with explicit gateway exclusion resolves payment gateway selection risk and records exclusion', () => {
  const answerText =
    'Customers will pay via manual UPI QR-code and Cash on Delivery. No payment gateway is required.';
  const sem = detectPaymentSemantics(answerText);
  assert.equal(sem.hasManualUpiQr, true);
  assert.equal(sem.hasGatewayExcluded, true);
  assert.equal(answerSpecifiesPaymentIntegrationStrategy(answerText), true);
  assert.equal(
    isUnresolvedDecisionClause('No payment gateway is required.'),
    false,
    'Explicit scope exclusion must NOT be misclassified as an unresolved decision'
  );

  const ans = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-04 test',
  });

  const gatewayRisk = (result.risks ?? []).find((r) => /payment\s*gateway/i.test(r.title));
  assert.ok(gatewayRisk);
  assert.equal(gatewayRisk.status, 'Resolved');
  assert.equal(gatewayRisk.dependencyState, 'resolved');
  assert.match(gatewayRisk.explanation, /manual UPI QR|not required/i);
  assert.ok(gatewayRisk.originalExplanation, 'originalExplanation must be preserved');
  assert.notEqual(gatewayRisk.originalExplanation, gatewayRisk.explanation);

  const exclusion = result.confirmedRequirements.find(
    (c) => c.isExclusion && /payment\s*gateway/i.test(`${c.title} ${c.supportingQuote}`)
  );
  assert.ok(exclusion, 'Explicit gateway exclusion must be recorded as a Confirmed Exclusion');
});

// ---------------------------------------------------------------------------
// Test 5: Explicit payment gateway + active merchant account
// ---------------------------------------------------------------------------
test('QA8-05: Explicit payment gateway with active merchant account resolves risk with updated explanation and preserved original context', () => {
  const answerText = 'We will use Razorpay and our merchant account is already active.';
  const ans = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used and is the merchant account ready?',
    relatedTopic: 'Dependency Risks',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-05 test',
  });

  const gatewayRisk = (result.risks ?? []).find((r) => /payment\s*gateway/i.test(r.title));
  assert.ok(gatewayRisk);
  assert.equal(gatewayRisk.status, 'Resolved');
  assert.equal(gatewayRisk.dependencyState, 'resolved');
  assert.match(gatewayRisk.explanation, /Razorpay/i);
  assert.match(gatewayRisk.explanation, /resolved|confirmed/i);
  assert.ok(
    !/implementation is complete|already built|already integrated/i.test(gatewayRisk.explanation),
    'Updated explanation must NEVER imply implementation/integration is already built'
  );
  assert.ok(gatewayRisk.originalExplanation, 'Original explanation must be preserved for auditability');
  assert.ok(
    gatewayRisk.supportingEvidence.some(
      (e) => e.source === 'original_request' && /not selected a payment gateway/i.test(e.quote)
    ),
    'Original supporting evidence must remain verbatim'
  );
});

// ---------------------------------------------------------------------------
// Test 6: Explicit payment gateway + unapproved merchant account
// ---------------------------------------------------------------------------
test('QA8-06: Explicit payment gateway with unapproved merchant account confirms provider while keeping merchant onboarding dependency Open', () => {
  const answerText = 'We will use Razorpay, but our merchant account is not yet approved.';
  const sem = detectPaymentSemantics(answerText);
  assert.equal(sem.hasGatewaySelected, true);
  assert.equal(sem.gatewayName, 'Razorpay');
  assert.equal(sem.hasMerchantAccountPending, true);
  assert.equal(sem.hasMerchantAccountActive, false);

  const ans = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used and is the merchant account ready?',
    relatedTopic: 'Dependency Risks',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-06 test',
  });

  const gatewayRisk = (result.risks ?? []).find((r) => /payment\s*gateway/i.test(r.title));
  assert.ok(gatewayRisk);
  assert.equal(gatewayRisk.status, 'Open', 'Risk must remain Open while merchant account approval is pending');
  assert.equal(gatewayRisk.dependencyState, 'decision_resolved_dependency_pending');
  assert.match(gatewayRisk.resolutionNote ?? '', /Razorpay/i);
  assert.match(gatewayRisk.outstandingDependencyNote ?? '', /merchant|approval|onboarding/i);
  assert.ok(gatewayRisk.originalExplanation, 'Original risk context must be preserved');
});

// ---------------------------------------------------------------------------
// Test 7: Compound requirement partial resolution (Razorpay only -> platform stays open)
// ---------------------------------------------------------------------------
test('QA8-07: Answering a compound payment+platform requirement with Razorpay only resolves payment gateway while preserving e-commerce platform as unresolved', () => {
  const domains = classifyCanonicalRequirementDomains('Platform Selection and Payment Integration');
  assert.ok(domains.includes('ecommerce_platform'));
  assert.ok(domains.includes('payment_provider'));

  // Build Round 1 state where both payment gateway and e-commerce platform are unresolved
  const ansMixed = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which payment gateway and e-commerce platform will be used?',
    relatedTopic: 'Platform Selection and Payment Integration',
    answerText: MIXED_PAYMENT_ANSWER,
    roundNumber: 1,
  });
  const round1 = reanalyzeRequestRuleBased({
    originalRequest: BAKERY_REQUEST,
    answers: [ansMixed],
    clarificationRound: 1,
    fallbackReason: 'QA8-07 round 1',
  });

  // Round 2: client selects Razorpay with active account ONLY (still no e-commerce platform)
  const ansRazorpay = makeAnswer({
    questionId: 'Q6',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Payment Gateway Selection',
    answerText: 'We will use Razorpay and our merchant account is already active.',
    roundNumber: 2,
  });
  const round2 = reanalyzeRequestRuleBased({
    originalRequest: BAKERY_REQUEST,
    answers: mergeMultiRoundAnswers([ansMixed], [ansRazorpay]),
    clarificationRound: 2,
    previousRequirements: toPreviousRequirements(round1),
    previousQuestions: round1.clientQuestions,
    fallbackReason: 'QA8-07 round 2',
  });

  const gatewayRisk = (round2.risks ?? []).find((r) => /unselected payment gateway/i.test(r.title));
  assert.ok(gatewayRisk, 'Payment gateway risk should exist');
  assert.equal(gatewayRisk.status, 'Resolved', 'Payment gateway risk must resolve with Razorpay + active account');

  const platformRisk = (round2.risks ?? []).find((r) => /e-?commerce\s*platform/i.test(r.title));
  assert.ok(platformRisk, 'E-commerce platform risk must remain tracked');
  assert.notEqual(platformRisk.status, 'Resolved', 'E-commerce platform risk must NOT resolve when only Razorpay was answered');

  assert.ok(
    round2.missingInformation.some((m) => /e-?commerce\s*platform|platform/i.test(m.title)),
    'E-commerce platform selection must remain in Missing Information'
  );
  assert.ok(
    !round2.missingInformation.some((m) => /^payment\s*gateway\s*selection$/i.test(m.title)),
    'Payment Gateway Selection should be removed from Missing Information once Razorpay + active account is confirmed'
  );
});

// ---------------------------------------------------------------------------
// Test 8: Cross-domain mixed answer — Hosting preference + unselected domain
// ---------------------------------------------------------------------------
test('QA8-08: Cross-domain mixed answer (Vercel hosting confirmed + domain not purchased yet) confirms hosting and keeps domain missing', () => {
  const answerText = 'We prefer Vercel for hosting, but we have not purchased a domain name yet.';
  const mixed = analyzeMixedStatementClauses(answerText);
  assert.equal(mixed.positiveClauses.length, 1);
  assert.match(mixed.positiveClauses[0].text, /Vercel/i);
  assert.equal(mixed.unresolvedDecisionClauses.length, 1);
  assert.match(mixed.unresolvedDecisionClauses[0].text, /not purchased a domain/i);
  assert.ok(extractUnresolvedDecisionDomains(answerText).includes('domain_ownership'));

  const ans = makeAnswer({
    questionId: 'Q4',
    questionText: 'What hosting environment and domain will be used?',
    relatedTopic: 'Tech & Hosting',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: BAKERY_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-08 test',
  });

  const hostingConfirmed = result.confirmedRequirements.find(
    (c) => !c.isExclusion && /vercel/i.test(`${c.title} ${c.supportingQuote}`)
  );
  assert.ok(hostingConfirmed, 'Vercel hosting preference must be confirmed positively');
  assert.ok(
    result.missingInformation.some((m) => /domain/i.test(m.title)),
    'Unpurchased domain ownership must remain tracked in Missing Information'
  );
});

// ---------------------------------------------------------------------------
// Test 9: Cross-domain mixed answer — Email provider + unverified account
// ---------------------------------------------------------------------------
test('QA8-09: Cross-domain mixed answer (Resend selected, email account not verified yet) keeps email dependency Open pending verification', () => {
  const answerText = 'We plan to use Resend, but our email account is not verified yet.';
  const ans = makeAnswer({
    questionId: 'Q2',
    questionText: 'Which email provider will send confirmations and is the account verified?',
    relatedTopic: 'Dependency Risks',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-09 test',
  });

  const emailRisk = (result.risks ?? []).find((r) => /email.*provider/i.test(r.title));
  assert.ok(emailRisk);
  assert.equal(emailRisk.status, 'Open', 'Email risk must remain Open until account verification is completed');
  assert.equal(emailRisk.dependencyState, 'decision_resolved_dependency_pending');
  assert.match(emailRisk.resolutionNote ?? '', /Resend/i);
  assert.match(emailRisk.outstandingDependencyNote ?? '', /verif/i);
});

// ---------------------------------------------------------------------------
// Test 10: Cross-domain mixed answer — Design style + no reference sites
// ---------------------------------------------------------------------------
test('QA8-10: Mixed visual design answer with no example websites confirms design direction positively (never excluded)', () => {
  const answerText = 'Warm minimalist cream and gold styling, but we do not have example websites yet.';
  const ans = makeAnswer({
    questionId: 'Q3',
    questionText: 'What visual design direction and reference websites do you prefer?',
    relatedTopic: 'Visual Design',
    answerText,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: BAKERY_REQUEST,
    answers: [ans],
    clarificationRound: 1,
    fallbackReason: 'QA8-10 test',
  });

  const visualPositive = result.confirmedRequirements.find(
    (c) => !c.isExclusion && /warm minimalist|cream and gold/i.test(`${c.title} ${c.supportingQuote}`)
  );
  assert.ok(visualPositive, 'Visual design preference must be confirmed as a positive requirement');
  assert.ok(
    !result.confirmedRequirements.some(
      (c) => c.isExclusion && /visual design|warm minimalist|cream and gold/i.test(`${c.title} ${c.supportingQuote}`)
    ),
    'Visual design must NEVER be misclassified as an Exclusion'
  );
});

// ---------------------------------------------------------------------------
// Test 11: Event-booking 3-cycle regression (Razorpay -> Resend -> 20 Dec 2026)
// ---------------------------------------------------------------------------
test('QA8-11: Event-booking 3-cycle workflow preserves stable IDs, keeps launch timeline missing, updates resolved explanations, and preserves original context', () => {
  const initial = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'Baseline');
  const findQuestionId = (analysis: BriefAnalysis, pattern: RegExp) =>
    analysis.clientQuestions.find((q) => pattern.test(`${q.question} ${q.relatedTopic}`))?.id;

  const qPayId = findQuestionId(initial, /payment\s*gateway/i) ?? 'Q1';
  const qEmailId = findQuestionId(initial, /email.*provider|transactional\s*email/i) ?? 'Q2';
  const qContentId = findQuestionId(initial, /event\s*details|content|assets|when\s+will/i) ?? 'Q3';

  // Cycle 1: Razorpay
  const a1 = makeAnswer({
    questionId: qPayId,
    questionText: 'Which payment gateway will be used and is the merchant account active?',
    relatedTopic: 'Dependency Risks',
    answerText: 'We will use Razorpay and our merchant account is already active.',
    roundNumber: 1,
  });
  const r1 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [a1],
    clarificationRound: 1,
    previousRequirements: toPreviousRequirements(initial),
    previousQuestions: initial.clientQuestions,
    fallbackReason: 'Cycle 1',
  });

  // Cycle 2: Resend
  const a2 = makeAnswer({
    questionId: qEmailId,
    questionText: 'Which email provider will send confirmations?',
    relatedTopic: 'Dependency Risks',
    answerText: 'We will use Resend and the client already owns a verified account.',
    roundNumber: 2,
  });
  const answers2 = mergeMultiRoundAnswers([a1], [a2]);
  const r2 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: answers2,
    clarificationRound: 2,
    previousRequirements: toPreviousRequirements(r1),
    previousQuestions: r1.clientQuestions,
    fallbackReason: 'Cycle 2',
  });

  // Cycle 3: Event details scheduled delivery date (NOT project launch date!)
  const a3 = makeAnswer({
    questionId: qContentId,
    questionText: 'When will the client provide the event details?',
    relatedTopic: 'Dependency Risks',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
  });
  const answers3 = mergeMultiRoundAnswers(answers2, [a3]);
  const r3 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: answers3,
    clarificationRound: 3,
    previousRequirements: toPreviousRequirements(r2),
    previousQuestions: r2.clientQuestions,
    fallbackReason: 'Cycle 3',
  });

  // Payment & Email risks must be Resolved with updated explanations + preserved originalExplanation
  const payRisk = (r3.risks ?? []).find((r) => /payment\s*gateway/i.test(r.title));
  const emailRisk = (r3.risks ?? []).find((r) => /email.*provider/i.test(r.title));
  const contentRisk = (r3.risks ?? []).find((r) => /client[- ]?provided|event\s*details/i.test(r.title));

  assert.ok(payRisk && emailRisk && contentRisk);
  assert.equal(payRisk.status, 'Resolved');
  assert.match(payRisk.explanation, /Razorpay/i);
  assert.ok(payRisk.originalExplanation && payRisk.originalExplanation !== payRisk.explanation);

  assert.equal(emailRisk.status, 'Resolved');
  assert.match(emailRisk.explanation, /Resend/i);
  assert.ok(emailRisk.originalExplanation && emailRisk.originalExplanation !== emailRisk.explanation);

  assert.equal(contentRisk.status, 'Open');
  assert.equal(contentRisk.dependencyState, 'decision_resolved_dependency_pending');
  assert.match(contentRisk.resolutionNote ?? '', /20 December 2026/i);

  // Project launch date / timeline MUST NOT be removed by 20 December 2026 content delivery schedule!
  assert.ok(
    r3.missingInformation.some((m) => /launch\s*date|timeline/i.test(`${m.title} ${m.category}`)),
    'Confirmed content delivery date (20 December 2026) must NEVER remove Project launch date / timeline'
  );

  // Historical question IDs answered in cycles 1-3 must NOT be reused for brand-new unrelated open questions
  const answeredIds = new Set([qPayId, qEmailId, qContentId]);
  for (const q of r3.clientQuestions) {
    if (answeredIds.has(q.id)) {
      const prevMatch = initial.clientQuestions.find((pq) => pq.id === q.id);
      assert.ok(prevMatch, `Answered historical ID ${q.id} must not be reassigned to an unrelated new question`);
    }
  }
});

// ---------------------------------------------------------------------------
// Test 12: Pending decisions consistency
// ---------------------------------------------------------------------------
test('QA8-12: Pending decisions remove genuinely resolved items, deduplicate equivalents, and never confuse content delivery date with launch date', () => {
  const initial = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'Baseline');
  const a1 = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: 'We will use Razorpay and our merchant account is already active.',
    roundNumber: 1,
  });
  const a2 = makeAnswer({
    questionId: 'Q2',
    questionText: 'Which email provider will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: 'We will use Resend and the client already owns a verified account.',
    roundNumber: 2,
  });
  const a3 = makeAnswer({
    questionId: 'Q3',
    questionText: 'When will the client provide event details?',
    relatedTopic: 'Dependency Risks',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [a1, a2, a3],
    clarificationRound: 3,
    previousRequirements: toPreviousRequirements(initial),
    previousQuestions: initial.clientQuestions,
    fallbackReason: 'QA8-12 test',
  });

  const pending = result.pendingDecisions;
  // Resolved Razorpay & Resend gateway/email selections must NOT linger in pending decisions
  assert.ok(
    !pending.some((p) => /unselected\s+payment\s+gateway|payment\s+gateway\s+selection/i.test(p)),
    `Resolved payment gateway should be removed from pendingDecisions; got: ${pending.join(' | ')}`
  );
  assert.ok(
    !pending.some((p) => /unselected\s+email|email\s+provider\s+selection/i.test(p)),
    `Resolved email provider should be removed from pendingDecisions; got: ${pending.join(' | ')}`
  );
  // Launch date MUST still be in pendingDecisions
  assert.ok(
    pending.some((p) => /launch\s*date|timeline/i.test(p)),
    `Project launch date must remain in pendingDecisions; got: ${pending.join(' | ')}`
  );
  // No exact or case-insensitive duplicates
  const normalized = pending.map((p) => p.toLowerCase().trim());
  assert.equal(new Set(normalized).size, normalized.length, 'Pending decisions must not contain duplicates');
});

// ---------------------------------------------------------------------------
// Test 13: Deliverable deduplication
// ---------------------------------------------------------------------------
test('QA8-13: Related payment-methods and online cake ordering requirements merge cleanly into one ordering deliverable without merging Catalogue or Contact Page', () => {
  const confirmed: ConfirmedRequirement[] = [
    {
      id: 'C1',
      title: 'Product Catalogue',
      description: 'Display bakery cakes and pastries.',
      category: 'Content & Assets',
      supportingQuote: 'product catalogue',
      quoteVerification: { matchType: 'exact', originalQuote: 'product catalogue', matchedText: 'product catalogue', startOffset: 0, endOffset: 17 },
      semanticCheck: { verdict: 'supports', reason: 'Verified verbatim.' },
      isExclusion: false,
      needsHumanReview: false,
    },
    {
      id: 'C2',
      title: 'Online Cake Ordering',
      description: 'Customers can place cake orders online.',
      category: 'Features & Functionality',
      supportingQuote: 'online cake ordering',
      quoteVerification: { matchType: 'exact', originalQuote: 'online cake ordering', matchedText: 'online cake ordering', startOffset: 19, endOffset: 39 },
      semanticCheck: { verdict: 'supports', reason: 'Verified verbatim.' },
      isExclusion: false,
      needsHumanReview: false,
    },
    {
      id: 'C3',
      title: 'Contact Page',
      description: 'Contact page for bakery inquiries.',
      category: 'Pages & Screens',
      supportingQuote: 'contact page',
      quoteVerification: { matchType: 'exact', originalQuote: 'contact page', matchedText: 'contact page', startOffset: 44, endOffset: 56 },
      semanticCheck: { verdict: 'supports', reason: 'Verified verbatim.' },
      isExclusion: false,
      needsHumanReview: false,
    },
    {
      id: 'C4',
      title: 'Accepted Payment Methods (UPI and Cash on Delivery)',
      description: 'Customers can pay via UPI or Cash on Delivery.',
      category: 'Features & Functionality',
      supportingQuote: 'Accepted payment methods: UPI and Cash on Delivery only.',
      quoteVerification: { matchType: 'exact', originalQuote: 'Accepted payment methods: UPI and Cash on Delivery only.', matchedText: 'Accepted payment methods: UPI and Cash on Delivery only.', startOffset: 0, endOffset: 56 },
      semanticCheck: { verdict: 'supports', reason: 'Verified verbatim.' },
      isExclusion: false,
      needsHumanReview: false,
    },
  ];

  const rawDeliverables: DeliverableItem[] = [
    { id: 'D1', name: 'Product Catalogue', description: 'Catalogue of bakery items.', linkedRequirementIds: ['C1'], status: 'confirmed', supportingEvidence: 'product catalogue', evidenceVerified: true, checked: false },
    { id: 'D2', name: 'Online Cake Ordering', description: 'Online cake ordering workflow.', linkedRequirementIds: ['C2'], status: 'confirmed', supportingEvidence: 'online cake ordering', evidenceVerified: true, checked: false },
    { id: 'D3', name: 'Online Cake Ordering & Checkout System', description: 'Checkout workflow supporting UPI and COD.', linkedRequirementIds: ['C4'], status: 'confirmed', supportingEvidence: 'Accepted payment methods: UPI and Cash on Delivery only.', evidenceVerified: true, checked: false },
    { id: 'D4', name: 'Contact Page', description: 'Bakery contact page.', linkedRequirementIds: ['C3'], status: 'confirmed', supportingEvidence: 'contact page', evidenceVerified: true, checked: false },
  ];

  const reconciled = reconcileDeliverables(confirmed, rawDeliverables, []);
  const names = reconciled.map((d) => d.name);

  assert.equal(reconciled.length, 3, `Expected 3 distinct deliverables (Catalogue, Online Ordering, Contact), got: ${names.join(' | ')}`);
  assert.ok(reconciled.some((d) => /product\s*catalogue/i.test(d.name)));
  assert.ok(reconciled.some((d) => /contact\s*page/i.test(d.name)));

  const orderingDeliv = reconciled.find((d) => /cake\s*ordering/i.test(d.name));
  assert.ok(orderingDeliv, 'Online Cake Ordering deliverable must exist');
  assert.ok(orderingDeliv.linkedRequirementIds.includes('C2'));
  assert.ok(
    orderingDeliv.linkedRequirementIds.includes('C4'),
    'Payment methods requirement C4 must link to the existing Online Cake Ordering deliverable instead of duplicating it'
  );
});

// ---------------------------------------------------------------------------
// Test 14: PDF pagination & concise incremental reviewer-edit appendix
// ---------------------------------------------------------------------------
test('QA8-14: PDF incremental reviewer edits render as concise delta appendix without duplicating all 13 sections and preserve crisp INR currency', () => {
  const analysis = analyzeRequestRuleBased(BAKERY_REQUEST, 'Baseline');
  const generatedMd = formatBriefToMarkdown(analysis);
  const customBriefText = `${generatedMd}\n\nReviewer Note (QA 8): Confirmed bakery budget is ₹40,000 and payment gateway remains pending.`;

  const delta = extractReviewerEditDelta(generatedMd, customBriefText);
  assert.equal(delta.isIncremental, true, 'Appending a reviewer note must render as concise incremental appendix without duplicating all 13 sections');
  assert.equal(delta.entries.length, 1);
  assert.match(delta.entries[0].lines[0], /Reviewer Note \(QA 8\)/);

  const pdfModel = preparePdfExportModel({
    analysis,
    clarificationHistory: [],
    customBriefText,
  });
  assert.ok(pdfModel.reviewerEditAppendix);
  assert.equal(pdfModel.reviewerEditAppendix.isIncremental, true);
  assert.ok(
    (pdfModel.latestEditedBriefText ?? '').includes('INR 40,000'),
    'Rupee symbol must normalize cleanly to INR 40,000'
  );
  assert.equal(sanitizePdfText('Budget: ₹40,000 — confirmed'), 'Budget: INR 40,000 - confirmed');

  const pdfResult = generateProjectBriefPdfBytes({
    analysis,
    clarificationHistory: [],
    customBriefText,
  });
  assert.equal(pdfResult.ok, true);
  if (!pdfResult.ok) return;
  const header = new TextDecoder('latin1').decode(pdfResult.bytes.slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(pdfResult.pageCount >= 2, 'Structured PDF should span clean multi-page layout');
});

// ---------------------------------------------------------------------------
// Test 15: Contradiction resolution regression (blog inclusion/exclusion)
// ---------------------------------------------------------------------------
test('QA8-15: Blog contradiction resolves cleanly for both Include and Exclude answers with updated explanation and preserved original context', () => {
  const baselineRisks = detectDeterministicRisks(CLOTHING_BLOG_REQUEST, []);
  const blogRisk = baselineRisks.find((r) => r.category === 'Contradictory Requirements');
  assert.ok(blogRisk, 'Blog contradiction must be detected');
  assert.ok(blogRisk.supportingEvidence.length >= 2, 'Paired conflicting quotes must be present');

  const includeAns = makeAnswer({
    questionId: 'Q1',
    questionText: 'Should the blog section be included in Version 1 or excluded?',
    relatedTopic: 'Contradictory Requirements',
    answerText: 'Include the blog section in Version 1.',
  });
  const includeResult = reanalyzeRequestRuleBased({
    originalRequest: CLOTHING_BLOG_REQUEST,
    answers: [includeAns],
    clarificationRound: 1,
    fallbackReason: 'QA8-15 include test',
  });
  const resolvedInclude = (includeResult.risks ?? []).find((r) => r.category === 'Contradictory Requirements');
  assert.ok(resolvedInclude);
  assert.equal(resolvedInclude.status, 'Resolved');
  assert.ok(resolvedInclude.originalExplanation, 'Original contradiction explanation must be preserved');
  assert.notEqual(resolvedInclude.originalExplanation, resolvedInclude.explanation);
  assert.ok(
    resolvedInclude.supportingEvidence.filter((e) => e.source === 'original_request').length >= 2,
    'Original conflicting quotes must remain preserved after resolution'
  );

  const excludeAns = makeAnswer({
    questionId: 'Q1',
    questionText: 'Should the blog section be included in Version 1 or excluded?',
    relatedTopic: 'Contradictory Requirements',
    answerText: 'Exclude the blog from Version 1.',
  });
  const excludeResult = reanalyzeRequestRuleBased({
    originalRequest: CLOTHING_BLOG_REQUEST,
    answers: [excludeAns],
    clarificationRound: 1,
    fallbackReason: 'QA8-15 exclude test',
  });
  const resolvedExclude = (excludeResult.risks ?? []).find((r) => r.category === 'Contradictory Requirements');
  assert.ok(resolvedExclude);
  assert.equal(resolvedExclude.status, 'Resolved');
  assert.ok(
    excludeResult.confirmedRequirements.some((c) => c.isExclusion && /blog/i.test(`${c.title} ${c.supportingQuote}`)),
    'Excluded blog must be recorded as a Confirmed Exclusion'
  );
});
