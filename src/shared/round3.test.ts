import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  ReanalyzeRequestSchema,
  STORAGE_SCHEMA_VERSION,
} from './schema.ts';
import {
  analyzeMixedStatementClauses,
  assembleBriefAnalysis,
  calculateReadinessScore,
  classifyClarificationDecisionStance,
  classifyQuestionDecisionKey,
  deduplicateClientQuestions,
  incorporateClarificationAnswers,
  isMissingReferenceMaterialClause,
  runDeterministicGates,
  runDeterministicSemanticGate,
  validateCrossReferencesAndConsistency,
  verifyEvidenceAcrossSources,
} from './verification.ts';
import {
  detectDeterministicRisks,
  normalizeRiskCategory,
  validateAndEnrichRisks,
  mergeRiskQuestionsIntoClientQuestions,
} from './riskDetection.ts';
import {
  computeBeforeAfterComparison,
  computeClarificationProgress,
  reanalyzeRequestRuleBased,
} from './clarification.ts';
import { analyzeRequestRuleBased } from './ruleBasedFallback.ts';
import {
  buildPdfFilename,
  generateProjectBriefPdfBytes,
  preparePdfExportModel,
  sanitizePdfText,
} from '../utils/pdfExport.ts';
import { parseStoredProjectState } from '../utils/storage.ts';
import { reanalyzeClientRequest } from '../../server/geminiService.ts';
import type { ClarificationAnswer, ClientQuestion } from './types.ts';

// ==================================================
// 1. CLARIFICATION PAYLOAD VALIDATION (ZOD)
// ==================================================

test('ReanalyzeRequestSchema rejects submission when zero questions are answered', () => {
  const result = ReanalyzeRequestSchema.safeParse({
    originalRequest:
      'I need a simple bakery website with menu and online ordering ready soon.',
    clarificationRound: 1,
    answers: [
      {
        questionId: 'Q1',
        questionText: 'What is your target launch date?',
        relatedTopic: 'Timeline',
        status: 'not_decided',
        answerText: '',
      },
      {
        questionId: 'Q2',
        questionText: 'What is your budget?',
        relatedTopic: 'Budget',
        status: 'skipped',
        answerText: '',
      },
    ],
  });

  assert.equal(result.success, false);
});

test('ReanalyzeRequestSchema accepts partial answers combined with not_decided and skipped', () => {
  const result = ReanalyzeRequestSchema.safeParse({
    originalRequest:
      'I need a simple bakery website with menu and online ordering ready soon.',
    clarificationRound: 1,
    answers: [
      {
        questionId: 'Q1',
        questionText: 'What is your target launch date?',
        relatedTopic: 'Timeline',
        status: 'answered',
        answerText: 'Launch by 15 January 2027.',
      },
      {
        questionId: 'Q2',
        questionText: 'What is your budget?',
        relatedTopic: 'Budget',
        status: 'not_decided',
        answerText: '',
      },
      {
        questionId: 'Q3',
        questionText: 'Do you have brand colors?',
        relatedTopic: 'Design',
        status: 'skipped',
        answerText: '',
      },
    ],
  });

  assert.equal(result.success, true);
});

// ==================================================
// 2. CLARIFICATION PROGRESS & PROVENANCE
// ==================================================

test('computeClarificationProgress does not count not_decided or skipped as answered', () => {
  const questions: ClientQuestion[] = [
    { id: 'Q1', question: 'Target date?', priority: 'High', relatedTopic: 'Timeline', whyItMatters: 'Planning', relatedItemIds: [] },
    { id: 'Q2', question: 'Budget?', priority: 'High', relatedTopic: 'Budget', whyItMatters: 'Scope', relatedItemIds: [] },
    { id: 'Q3', question: 'Hosting?', priority: 'Medium', relatedTopic: 'Hosting', whyItMatters: 'Deploy', relatedItemIds: [] },
    { id: 'Q4', question: 'Colors?', priority: 'Low', relatedTopic: 'Design', whyItMatters: 'UI', relatedItemIds: [] },
  ];

  const answersMap: Record<string, ClarificationAnswer> = {
    Q1: {
      questionId: 'Q1',
      questionText: 'Target date?',
      relatedTopic: 'Timeline',
      status: 'answered',
      answerText: '15 January 2027',
      updatedAt: '2026-12-12T00:00:00Z',
    },
    Q2: {
      questionId: 'Q2',
      questionText: 'Budget?',
      relatedTopic: 'Budget',
      status: 'not_decided',
      answerText: '',
      updatedAt: '2026-12-12T00:00:00Z',
    },
    Q3: {
      questionId: 'Q3',
      questionText: 'Hosting?',
      relatedTopic: 'Hosting',
      status: 'skipped',
      answerText: '',
      updatedAt: '2026-12-12T00:00:00Z',
    },
  };

  const progress = computeClarificationProgress(questions, answersMap);
  assert.equal(progress.total, 4);
  assert.equal(progress.answered, 1);
  assert.equal(progress.notDecided, 1);
  assert.equal(progress.skipped, 1);
  assert.equal(progress.remaining, 1);
  assert.equal(progress.completionPercent, 25);
});

test('verifyEvidenceAcrossSources separates original_request quotes from clarification_answer quotes', () => {
  const original = 'We need a bakery website showing cakes and pastries.';
  const answers: ClarificationAnswer[] = [
    {
      questionId: 'Q2',
      questionText: 'What is your budget?',
      relatedTopic: 'Budget',
      status: 'answered',
      answerText: 'Our confirmed budget is INR 45,000 and we use Razorpay.',
      updatedAt: '2026-12-12T00:00:00Z',
    },
  ];

  const origCheck = verifyEvidenceAcrossSources(original, 'bakery website showing cakes', answers);
  assert.equal(origCheck.matchType, 'exact');
  assert.equal(origCheck.source, 'original_request');
  assert.notEqual(origCheck.startOffset, null);

  const clarCheck = verifyEvidenceAcrossSources(
    original,
    'confirmed budget is INR 45,000',
    answers
  );
  assert.equal(clarCheck.matchType, 'exact');
  assert.equal(clarCheck.source, 'clarification_answer');
  assert.equal(clarCheck.sourceQuestionId, 'Q2');
  assert.equal(clarCheck.startOffset, null);
  assert.equal(clarCheck.endOffset, null);

  const fakeCheck = verifyEvidenceAcrossSources(
    original,
    'built-in drone delivery tracking system',
    answers
  );
  assert.equal(fakeCheck.matchType, 'unverified');
});

// ==================================================
// 3. SCOPE-RISK & CONTRADICTION DETECTION (ALL 6 CATEGORIES)
// ==================================================

test('TC2 Risk Detection: flags paired blog contradiction quotes + budget & timeline risks', () => {
  const request =
    'Build an e-commerce website for a clothing store with product catalog, cart, payment gateway, user accounts, admin dashboard, and mobile app support. The website must include a blog. The website must not include a blog. Budget is ₹10,000 and everything must be completed in two days.';

  const risks = detectDeterministicRisks(request);
  const categories = new Set(risks.map((r) => r.category));

  assert.ok(categories.has('Contradictory Requirements'), 'Should detect contradiction risk');
  assert.ok(categories.has('Budget & Scope Risks'), 'Should detect budget & scope risk');
  assert.ok(categories.has('Timeline & Scope Risks'), 'Should detect timeline & scope risk');

  const contradiction = risks.find((r) => r.category === 'Contradictory Requirements');
  assert.ok(contradiction, 'Contradiction item should exist');
  assert.ok(
    contradiction.supportingEvidence.length >= 2,
    'Contradiction must carry paired supporting evidence quotes'
  );
  assert.ok(
    contradiction.supportingEvidence.every((e) => e.matchType !== 'unverified'),
    'Both conflicting quotes must be server-verified'
  );
});

test('TC3 Privacy Exclusion Guard: explicit privacy exclusions are NOT false-flagged as Privacy Risks', () => {
  const request =
    'Build a library web portal for students to search and reserve books. Do not collect location or contacts. Do not store Aadhaar numbers. Do not add delivery tracking.';

  const risks = detectDeterministicRisks(request);
  const privacyRisks = risks.filter((r) => r.category === 'Privacy & Security Risks');
  assert.equal(
    privacyRisks.length,
    0,
    'Explicit privacy exclusions ("Do not collect...", "Do not store Aadhaar...") must never be false-flagged as privacy violations'
  );
});

test('TC4 Dependency Risks: detects unspecified third-party payment gateway, email service, and deferred details', () => {
  const request =
    'Create an event booking website with ticket checkout using an online payment gateway and automated confirmation emails via an email service. Branding and vendor details will be shared later.';

  const risks = detectDeterministicRisks(request);
  const depRisks = risks.filter((r) => r.category === 'Dependency Risks');
  assert.ok(depRisks.length >= 1, 'Should detect Dependency Risks for unselected providers/deferred details');
  assert.ok(
    depRisks.every((r) => r.supportingEvidence.every((e) => e.matchType !== 'unverified')),
    'All dependency risk evidence must be verified'
  );
});

test('validateAndEnrichRisks rejects AI risks with fabricated quotes and produces empty state for clean detailed request', () => {
  const cleanRequest =
    'Build a 4-page static portfolio website (Home, Projects, Resume, Contact form) in HTML and CSS. Budget is INR 25,000, launch deadline is 30 March 2027, copy and images are ready, hosting is on our existing Netlify account, and final sign-off is by Maya Nair.';

  const fakeAiRisks = [
    {
      title: 'Imaginary Crypto Wallet Conflict',
      category: 'Contradictory Requirements' as const,
      severity: 'High' as const,
      status: 'Open' as const,
      relatedRequirements: ['Crypto'],
      supportingQuotes: ['must support Bitcoin mining inside browser'],
      explanation: 'Hallucinated conflict.',
      potentialImpact: 'None.',
      recommendedResolution: 'Ignore.',
      clarificationQuestion: 'Do you want crypto?',
    },
  ];

  const validated = validateAndEnrichRisks({
    originalRequest: cleanRequest,
    rawRisks: fakeAiRisks,
    confirmedRequirements: [],
    unclearRequirements: [],
    missingInformation: [],
    clarificationAnswers: [],
  });
  assert.equal(
    validated.length,
    0,
    'Fabricated AI risk must be discarded and clean detailed request must have zero false risks'
  );
});

test('Risk Assessment stays strictly separate from Readiness Score formula', () => {
  const scoreBefore = calculateReadinessScore(4, 2, 2);
  // Readiness formula depends solely on Confirmed, Unclear, Missing counts — never risk count
  assert.equal(scoreBefore.score, 63);
  assert.equal(scoreBefore.totalCount, 8);
});

test('mergeRiskQuestionsIntoClientQuestions adds targeted questions for open risks without duplicates', () => {
  const request =
    'Build a clothing store website. The website must include a blog. The website must not include a blog.';
  const risks = detectDeterministicRisks(request);
  const merged = mergeRiskQuestionsIntoClientQuestions([], risks);

  assert.ok(merged.length >= 1, 'Open contradiction risk must produce a linked clarification question');
  assert.ok(merged.some((q) => Boolean(q.relatedRiskId)));
});

// ==================================================
// 4. INTERACTIVE CLARIFICATION RE-ANALYSIS & RESOLUTION
// ==================================================

test('reanalyzeRequestRuleBased resolves blog contradiction and preserves original request + honest comparison', () => {
  const request =
    'Build an e-commerce website for a clothing store with product catalog and cart. The website must include a blog. The website must not include a blog.';
  const initial = analyzeRequestRuleBased(request, 'Test baseline');

  const initialContradiction = (initial.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.ok(initialContradiction, 'Initial analysis should flag blog contradiction');
  assert.notEqual(initialContradiction.status, 'Resolved');

  const answers: ClarificationAnswer[] = [
    {
      questionId: 'Q1',
      questionText: initialContradiction.clarificationQuestion,
      relatedTopic: 'Contradictory Requirements',
      relatedRiskId: initialContradiction.id,
      status: 'answered',
      answerText: 'Exclude the blog completely from Version 1 scope.',
      updatedAt: '2026-12-12T00:00:00Z',
    },
    {
      questionId: 'Q2',
      questionText: 'What is your target launch deadline?',
      relatedTopic: 'Timeline',
      status: 'not_decided',
      answerText: '',
      updatedAt: '2026-12-12T00:00:00Z',
    },
  ];

  const updated = reanalyzeRequestRuleBased({
    originalRequest: request,
    answers,
    clarificationRound: 1,
    fallbackReason: 'Test fallback',
  });
  assert.equal(updated.originalRequest, request, 'Original client request must remain untouched');

  const resolvedContradiction = (updated.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.ok(resolvedContradiction);
  assert.equal(
    resolvedContradiction.status,
    'Resolved',
    'Contradiction risk should transition to Resolved when explicitly answered in clarification'
  );

  const comparison = computeBeforeAfterComparison(initial, updated, answers);
  assert.equal(
    comparison.readinessDelta,
    updated.readinessScore.score - initial.readinessScore.score,
    'Readiness delta must be exact mathematical difference (never inflated)'
  );
  assert.equal(comparison.answeredQuestionCount, 1);
  assert.equal(comparison.notDecidedCount, 1);
});

// ==================================================
// 5. PDF EXPORT MODEL & UNICODE SANITIZATION
// ==================================================

test('sanitizePdfText converts Rupee symbol and smart punctuation cleanly for jsPDF', () => {
  assert.equal(sanitizePdfText('Budget is ₹40,000 — “strict” limit → confirm.'), 'Budget is INR 40,000 - "strict" limit -> confirm.');
  assert.equal(
    buildPdfFilename('Organic Juice Shop & Bakery!'),
    'BriefReady_Organic_Juice_Shop_Bakery_Project_Brief.pdf'
  );
});

test('TC5 PDF Export Model includes manually edited final brief text separately from AI evidence', () => {
  const request =
    'Build a bakery website showing cakes and pastries with an order form. Budget is ₹40,000. Do not add delivery tracking.';
  const analysis = analyzeRequestRuleBased(request, 'Test');
  const editedBrief =
    'Custom Executive Summary\n\nFinal client review completed by Team NEXORA.\nBudget confirmed at ₹40,000.';

  const model = preparePdfExportModel({
    analysis,
    customBriefText: editedBrief,
  });

  assert.equal(model.hasCustomBriefEdits, true);
  assert.ok(
    model.latestEditedBriefText?.includes('Final client review completed by Team NEXORA.'),
    'Exported PDF model must include the latest manually edited brief text'
  );
  assert.ok(
    model.latestEditedBriefText?.includes('INR 40,000'),
    'Currency in edited brief should be cleanly sanitized for PDF rendering'
  );
});

// ==================================================
// 6. VERSIONED LOCAL STORAGE RECOVERY & CORRUPTION SAFETY
// ==================================================

test('TC9 parseStoredProjectState recovers valid v3 state and safely resets corrupted/outdated storage', () => {
  const request = 'Build a college club event registration portal with schedule and RSVP form.';
  const analysis = analyzeRequestRuleBased(request, 'Test');

  const validPayload = JSON.stringify({
    version: STORAGE_SCHEMA_VERSION,
    savedAt: '2026-12-12T10:00:00.000Z',
    draftText: request,
    originalAnalysis: analysis,
    latestAnalysis: analysis,
    clarificationAnswers: {},
    clarificationHistory: [],
    customBriefText: 'Edited note by Team NEXORA.',
  });

  const ok = parseStoredProjectState(validPayload);
  assert.equal(ok.recoveredFromCorruption, false);
  assert.ok(ok.state);
  assert.equal(ok.state.draftText, request);
  assert.equal(ok.state.customBriefText, 'Edited note by Team NEXORA.');

  // Corrupted JSON
  const badJson = parseStoredProjectState('{not-valid-json');
  assert.equal(badJson.recoveredFromCorruption, true);
  assert.equal(badJson.state, null);

  // Outdated schema version
  const oldVersion = parseStoredProjectState(JSON.stringify({ version: 1, draftText: 'old' }));
  assert.equal(oldVersion.recoveredFromCorruption, true);
  assert.equal(oldVersion.state, null);

  // Corrupted analysis shape inside valid wrapper
  const malformedAnalysis = parseStoredProjectState(
    JSON.stringify({
      version: STORAGE_SCHEMA_VERSION,
      savedAt: '2026-12-12T10:00:00.000Z',
      draftText: request,
      originalAnalysis: { broken: true },
      latestAnalysis: null,
      clarificationAnswers: {},
      clarificationHistory: [],
      customBriefText: null,
    })
  );
  assert.equal(malformedAnalysis.recoveredFromCorruption, true);
  assert.equal(malformedAnalysis.state, null);
});

// ==================================================
// 7. CONTROLLED FAILURE FALLBACK FOR RE-ANALYSIS (TC8)
// ==================================================

test('TC8 reanalyzeClientRequest falls back honestly on simulated Gemini failure', async () => {
  const request =
    'I need a simple website for my bakery showing cakes and prices. Budget is limited and need it soon.';
  const answers: ClarificationAnswer[] = [
    {
      questionId: 'Q1',
      questionText: 'What is your exact budget?',
      relatedTopic: 'Budget',
      status: 'answered',
      answerText: 'Budget is INR 30,000.',
      updatedAt: '2026-12-12T00:00:00Z',
    },
  ];

  const fallback = await reanalyzeClientRequest(
    {
      originalRequest: request,
      clarificationRound: 1,
      priorAnswers: [],
      answers,
    },
    undefined,
    { _forceFailureForTest: new Error('503 Service Unavailable simulated outage') }
  );

  assert.equal(fallback.analysisMode, 'rule-based-fallback');
  assert.equal(fallback.riskAssessmentMode, 'rule-based-limited');
  assert.equal(fallback.originalRequest, request);
  assert.ok(fallback.fallbackLabel?.includes('Rule-Based'));
});

// ==================================================
// 8. ROUND 3 QA REGRESSION SUITE (BLOCKING BUG FIXES)
// ==================================================

const QA_CLOTHING_STORE_PROMPT =
  'Build an online clothing store with a product catalogue, shopping cart and UPI payments. The website must include a blog. The website must not include a blog. The project budget is ₹10,000 and all features must be completed within two days.';

test('QA Scenario A: Clothing store blog contradiction + "Include in Version 1." resolves cleanly end-to-end', () => {
  const initial = analyzeRequestRuleBased(QA_CLOTHING_STORE_PROMPT, 'QA baseline');

  // Verify initial state detects Contradiction, Budget, and Timeline risks distinctly
  const initialRisks = initial.risks ?? [];
  const initContradiction = initialRisks.find((r) => r.category === 'Contradictory Requirements');
  const initBudgetRisk = initialRisks.find((r) => r.category === 'Budget & Scope Risks');
  const initTimelineRisk = initialRisks.find((r) => r.category === 'Timeline & Scope Risks');

  assert.ok(initContradiction, 'Initial clothing store prompt must detect blog contradiction risk');
  assert.ok(initBudgetRisk, 'Initial clothing store prompt (₹10,000) must detect Budget & Scope Risk');
  assert.ok(initTimelineRisk, 'Initial clothing store prompt (two days) must detect Timeline & Scope Risk');
  assert.match(initBudgetRisk.title, /Potential budget and scope mismatch/i);
  assert.match(initTimelineRisk.title, /Potential timeline and scope mismatch/i);
  // Qualified wording only — never invent pricing figures
  assert.doesNotMatch(initBudgetRisk.explanation, /\b(50,000|80,000|1,00,000|typically costs|market price)\b/i);

  // Verify no duplicate blog questions in initial state
  const initialBlogQuestions = initial.clientQuestions.filter((q) => /\bblog\b/i.test(q.question));
  assert.equal(
    initialBlogQuestions.length,
    1,
    `Expected exactly 1 canonical blog contradiction question initially, got ${initialBlogQuestions.length}`
  );

  // Answer the blog contradiction decisively: "Include in Version 1."
  const blogQ = initialBlogQuestions[0];
  const answers: ClarificationAnswer[] = [
    {
      questionId: blogQ.id,
      questionText: blogQ.question,
      relatedTopic: blogQ.relatedTopic,
      relatedRiskId: initContradiction.id,
      status: 'answered',
      answerText: 'Include in Version 1.',
      updatedAt: '2026-12-12T00:00:00Z',
      roundNumber: 1,
    },
  ];

  const previousRefs = [
    ...initial.confirmedRequirements.map((r) => ({ stableId: r.stableId!, id: r.id, category: r.category, title: r.title, status: 'confirmed' as const })),
    ...initial.unclearRequirements.map((r) => ({ stableId: r.stableId!, id: r.id, category: r.category, title: r.title, status: 'unclear' as const })),
    ...initial.missingInformation.map((r) => ({ stableId: r.stableId!, id: r.id, category: r.category, title: r.title, status: 'missing' as const })),
  ];

  const updated = reanalyzeRequestRuleBased({
    originalRequest: QA_CLOTHING_STORE_PROMPT,
    answers,
    clarificationRound: 1,
    fallbackReason: 'QA test',
    previousRequirements: previousRefs,
  });

  // 1. Original request preserved verbatim
  assert.equal(updated.originalRequest, QA_CLOTHING_STORE_PROMPT);

  // 2. Blog is now Confirmed with clarification_answer provenance & historicalEvidence preserving BOTH original conflicting quotes
  const confirmedBlog = updated.confirmedRequirements.find((r) => /\bblog\b/i.test(r.title));
  assert.ok(confirmedBlog, 'Blog must move to Confirmed after "Include in Version 1."');
  assert.equal(confirmedBlog.isExclusion, false, 'Included blog must not be marked as exclusion');
  assert.equal(confirmedBlog.evidenceSource, 'clarification_answer');
  assert.equal(confirmedBlog.quoteVerification.source, 'clarification_answer');
  assert.equal(confirmedBlog.evidenceQuestionId, blogQ.id);
  assert.ok(
    (confirmedBlog.historicalEvidence?.length ?? 0) >= 2,
    'Resolved contradiction must preserve both original conflicting quotes in historicalEvidence'
  );

  // 3. Blog is NOT in Unclear
  const unclearBlog = updated.unclearRequirements.find((r) => /\bblog\b/i.test(r.title));
  assert.equal(unclearBlog, undefined, 'Blog must not remain in Unclear after decisive inclusion');

  // 4. Blog deliverable links ONLY to Blog confirmed requirement ID (never Shopping Cart!)
  const shoppingCartReq = updated.confirmedRequirements.find((r) => /shopping cart/i.test(r.title));
  const blogDeliverable = updated.deliverables.find((d) => /\bblog\b/i.test(d.name));
  assert.ok(blogDeliverable, 'Confirmed Blog should produce a Blog deliverable');
  assert.equal(blogDeliverable.status, 'confirmed');
  assert.ok(
    blogDeliverable.linkedRequirementIds.includes(confirmedBlog.id),
    `Blog deliverable must link to Blog requirement ${confirmedBlog.id}`
  );
  if (shoppingCartReq) {
    assert.ok(
      !blogDeliverable.linkedRequirementIds.includes(shoppingCartReq.id),
      `Blog deliverable must NEVER link to Shopping Cart (${shoppingCartReq.id})`
    );
  }

  // 5. Contradiction risk is Resolved
  const updatedContradiction = (updated.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.ok(updatedContradiction);
  assert.equal(updatedContradiction.status, 'Resolved');

  // 6. Zero duplicate blog questions remain
  const remainingBlogQuestions = updated.clientQuestions.filter((q) => /\bblog\b/i.test(q.question));
  assert.equal(remainingBlogQuestions.length, 0, 'Resolved blog contradiction must not leave duplicate blog questions');

  // 7. Every requirement has a unique stableId
  const allStableIds = [
    ...updated.confirmedRequirements.map((r) => r.stableId),
    ...updated.unclearRequirements.map((r) => r.stableId),
    ...updated.missingInformation.map((r) => r.stableId),
  ];
  assert.ok(allStableIds.every((id) => typeof id === 'string' && id.startsWith('REQ-')));
  assert.equal(new Set(allStableIds).size, allStableIds.length, 'All stableIds must be unique');

  // 8. Comparison reports resolved contradiction accurately
  const comparison = computeBeforeAfterComparison(initial, updated, answers);
  assert.ok(
    (comparison.resolvedContradictions?.length ?? 0) >= 1,
    'Before/after comparison should list resolved contradiction'
  );
  assert.ok(
    comparison.resolvedRisks.some((r) => /blog|contradict/i.test(r)),
    'Before/after comparison should list resolved risk'
  );
});

test('QA Scenario J: Vague/undecided clarification answer ("Maybe later, not sure") keeps Blog Unclear and Contradiction Risk Needs Clarification', () => {
  const initial = analyzeRequestRuleBased(QA_CLOTHING_STORE_PROMPT, 'QA baseline');
  const blogQ = initial.clientQuestions.find((q) => /\bblog\b/i.test(q.question));
  const initContradiction = (initial.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.ok(blogQ && initContradiction);

  const vagueAnswers: ClarificationAnswer[] = [
    {
      questionId: blogQ.id,
      questionText: blogQ.question,
      relatedTopic: blogQ.relatedTopic,
      relatedRiskId: initContradiction.id,
      status: 'answered',
      answerText: 'Maybe later, not sure yet.',
      updatedAt: '2026-12-12T00:00:00Z',
      roundNumber: 1,
    },
  ];

  const updated = reanalyzeRequestRuleBased({
    originalRequest: QA_CLOTHING_STORE_PROMPT,
    answers: vagueAnswers,
    clarificationRound: 1,
    fallbackReason: 'QA vague test',
  });

  // Blog must NOT be Confirmed
  const confirmedBlog = updated.confirmedRequirements.find((r) => /\bblog\b/i.test(r.title));
  assert.equal(confirmedBlog, undefined, 'Vague answer must never confirm Blog');

  // Blog must stay Unclear with clarification_answer provenance
  const unclearBlog = updated.unclearRequirements.find((r) => /\bblog\b/i.test(r.title));
  assert.ok(unclearBlog, 'Blog must stay in Unclear after vague answer');
  assert.equal(
    unclearBlog.evidenceSource,
    'clarification_answer',
    'Vague clarification reply must be attributed to clarification_answer, never original_request'
  );

  // Blog must NOT be a Confirmed deliverable
  const confirmedBlogDeliv = updated.deliverables.find(
    (d) => /\bblog\b/i.test(d.name) && d.status === 'confirmed'
  );
  assert.equal(confirmedBlogDeliv, undefined, 'Unclear blog must never be a Confirmed deliverable');

  // Contradiction Risk must NOT be Resolved
  const updatedContradiction = (updated.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.ok(updatedContradiction);
  assert.notEqual(
    updatedContradiction.status,
    'Resolved',
    'Contradiction risk must NEVER be Resolved while Blog remains Unclear'
  );
  assert.equal(updatedContradiction.status, 'Needs Clarification');
});

test('Evidence provenance stays clarification_answer through Gate 2/3/4 downgrades', () => {
  const original = 'Build a clothing store with a product catalogue.';
  const answers: ClarificationAnswer[] = [
    {
      questionId: 'Q3',
      questionText: 'Should we include a blog?',
      relatedTopic: 'Features',
      status: 'answered',
      answerText: 'Maybe add a blog if time permits.',
      updatedAt: '2026-12-12T00:00:00Z',
    },
  ];

  const gateOutput = runDeterministicGates(
    original,
    {
      projectTitle: 'Clothing Store',
      projectOverview: 'Online clothing store.',
      objectives: ['Launch clothing store'],
      confirmedRequirements: [
        {
          category: 'Features',
          title: 'Include a blog section',
          description: 'Website includes a blog.',
          supportingQuote: 'Maybe add a blog if time permits.',
          isExclusion: false,
          evidenceSource: 'clarification_answer',
          evidenceQuestionId: 'Q3',
        },
      ],
      unclearRequirements: [],
      missingInformation: [],
      clientQuestions: [],
      deliverables: [],
      constraints: [],
      pendingDecisions: [],
      recommendedNextSteps: [],
      risks: [],
    },
    answers
  );

  // Gate 3 must downgrade "Maybe ... if time permits" to Unclear AND keep clarification_answer provenance!
  assert.equal(gateOutput.provisionalConfirmed.length, 0);
  assert.equal(gateOutput.unclearRequirements.length, 1);
  const downgraded = gateOutput.unclearRequirements[0];
  assert.equal(downgraded.evidenceSource, 'clarification_answer');
  assert.equal(downgraded.quoteVerification.source, 'clarification_answer');
  assert.equal(downgraded.evidenceQuestionId, 'Q3');

  // Gate 4 semantic gate must also keep clarification_answer provenance intact
  const afterGate4 = runDeterministicSemanticGate(gateOutput, answers);
  assert.equal(afterGate4.unclearRequirements[0].evidenceSource, 'clarification_answer');
  assert.equal(afterGate4.unclearRequirements[0].quoteVerification.source, 'clarification_answer');
});

test('deduplicateClientQuestions merges duplicate blog contradiction questions while keeping Budget and Timeline separate', () => {
  const rawQuestions: ClientQuestion[] = [
    {
      id: 'Q1',
      question: 'Should the website include a blog or exclude a blog?',
      priority: 'Medium',
      relatedItemIds: ['U1'],
      relatedTopic: 'Features',
      whyItMatters: 'Clarify blog requirement.',
      sourceType: 'requirement',
    },
    {
      id: 'Q2',
      question: 'Your request states both to include a blog and not include a blog — should a blog be included in Version 1?',
      priority: 'High',
      relatedItemIds: ['U1'],
      relatedTopic: 'Contradictory Requirements',
      whyItMatters: 'Conflicting blog requirements block scope.',
      relatedRiskId: 'R1',
      sourceType: 'risk',
    },
    {
      id: 'Q3',
      question: 'Can you confirm whether the INR 10,000 budget covers all requested features or if Version 1 scope should be prioritized?',
      priority: 'High',
      relatedItemIds: ['U2'],
      relatedTopic: 'Budget & Scope Risks',
      whyItMatters: 'Budget alignment.',
      relatedRiskId: 'R2',
      sourceType: 'risk',
    },
    {
      id: 'Q4',
      question: 'Is the two-day deadline fixed for all features, or should core features launch first?',
      priority: 'High',
      relatedItemIds: ['U3'],
      relatedTopic: 'Timeline & Scope Risks',
      whyItMatters: 'Timeline alignment.',
      relatedRiskId: 'R3',
      sourceType: 'risk',
    },
  ];

  const deduped = deduplicateClientQuestions(rawQuestions);
  const blogQs = deduped.filter((q) => /\bblog\b/i.test(q.question));
  assert.equal(blogQs.length, 1, 'Duplicate blog questions must merge into one canonical question');
  assert.equal(blogQs[0].priority, 'High');
  assert.equal(blogQs[0].relatedRiskId, 'R1');
  assert.ok(blogQs[0].relatedItemIds.includes('U1'));

  assert.ok(deduped.some((q) => /budget/i.test(q.question)), 'Budget question must be preserved');
  assert.ok(deduped.some((q) => /deadline|timeline|two-day/i.test(q.question)), 'Timeline question must be preserved');
  assert.equal(deduped.length, 3, 'Should have exactly 3 distinct canonical questions: Blog, Budget, Timeline');
});

test('QA Scenario B & H: Multi-answer bakery clarification & multi-round retention preserve Round 1 answers and stableIds', () => {
  const bakeryRequest =
    'Hi! We need a modern website for our local bakery showing cakes and pastries so customers can order easily before the festival season. Budget is limited.';
  const round0 = analyzeRequestRuleBased(bakeryRequest, 'Bakery baseline');

  const round1Answers: ClarificationAnswer[] = [
    {
      questionId: 'Q1',
      questionText: 'What is your confirmed project budget?',
      relatedTopic: 'Budget',
      status: 'answered',
      answerText: 'Our budget is ₹45,000.',
      updatedAt: '2026-12-12T00:00:00Z',
      roundNumber: 1,
    },
    {
      questionId: 'Q2',
      questionText: 'What is your exact launch deadline?',
      relatedTopic: 'Timeline',
      status: 'answered',
      answerText: 'Launch by 20 January 2027.',
      updatedAt: '2026-12-12T00:00:00Z',
      roundNumber: 1,
    },
    {
      questionId: 'Q3',
      questionText: 'Which online payment methods are needed?',
      relatedTopic: 'Payments',
      status: 'answered',
      answerText: 'Use Razorpay with UPI and debit cards.',
      updatedAt: '2026-12-12T00:00:00Z',
      roundNumber: 1,
    },
    {
      questionId: 'Q4',
      questionText: 'Do you need live delivery tracking?',
      relatedTopic: 'Delivery',
      status: 'answered',
      answerText: 'Do not include delivery tracking; pickup and local courier only.',
      updatedAt: '2026-12-12T00:00:00Z',
      roundNumber: 1,
    },
  ];

  const round1 = reanalyzeRequestRuleBased({
    originalRequest: bakeryRequest,
    answers: round1Answers,
    clarificationRound: 1,
    fallbackReason: 'Round 1 test',
  });

  assert.ok(
    round1.confirmedRequirements.some((r) => /45,000|budget/i.test(`${r.title} ${r.supportingQuote}`)),
    'Round 1 budget answer must be incorporated into confirmed requirements'
  );
  assert.ok(
    round1.confirmedRequirements.some((r) => /20 January 2027|deadline/i.test(`${r.title} ${r.supportingQuote}`)),
    'Round 1 deadline answer must be incorporated into confirmed requirements'
  );
  assert.ok(
    round1.confirmedRequirements.some((r) => /razorpay|upi/i.test(`${r.title} ${r.supportingQuote}`)),
    'Round 1 payment answer must be incorporated'
  );
  assert.ok(
    (round1.clarificationTrace?.length ?? 0) >= 4,
    'clarificationTrace must record how each answer was incorporated'
  );

  // Round 2 submits a brand-new answer while passing Round 1 answers in priorAnswers
  const round2Answers: ClarificationAnswer[] = [
    {
      questionId: 'Q5',
      questionText: 'How many products and categories will be listed, and who supplies photos?',
      relatedTopic: 'Content',
      status: 'answered',
      answerText: 'About 35 products across 4 categories (Cakes, Pastries, Cupcakes, Breads); we will provide all photos.',
      updatedAt: '2026-12-12T01:00:00Z',
      roundNumber: 2,
    },
  ];

  const round1Refs = [
    ...round1.confirmedRequirements.map((r) => ({ stableId: r.stableId!, id: r.id, category: r.category, title: r.title, status: 'confirmed' as const })),
    ...round1.unclearRequirements.map((r) => ({ stableId: r.stableId!, id: r.id, category: r.category, title: r.title, status: 'unclear' as const })),
    ...round1.missingInformation.map((r) => ({ stableId: r.stableId!, id: r.id, category: r.category, title: r.title, status: 'missing' as const })),
  ];

  const round2 = reanalyzeRequestRuleBased({
    originalRequest: bakeryRequest,
    answers: round2Answers,
    priorAnswers: round1Answers,
    clarificationRound: 2,
    fallbackReason: 'Round 2 test',
    previousRequirements: round1Refs,
  });

  // Round 1 budget + deadline answers MUST still be retained in Round 2!
  assert.ok(
    round2.confirmedRequirements.some((r) => /45,000/i.test(`${r.title} ${r.supportingQuote}`)),
    'Round 2 must retain Round 1 budget answer via priorAnswers'
  );
  assert.ok(
    round2.confirmedRequirements.some((r) => /35 products|photos/i.test(`${r.title} ${r.supportingQuote}`)),
    'Round 2 must incorporate new Round 2 content answer'
  );
  assert.ok(
    (round2.appliedClarificationAnswers?.length ?? 0) >= 5,
    'appliedClarificationAnswers must preserve cumulative answers across rounds'
  );

  // Readiness should improve from initial vague baseline
  assert.ok(
    round2.readinessScore.score >= round0.readinessScore.score,
    'Readiness score should stay >= initial baseline after clarifying missing details'
  );
});

test('validateCrossReferencesAndConsistency repairs invalid deliverable links and enforces Contradiction Risk-Requirement sync', () => {
  const base = analyzeRequestRuleBased(QA_CLOTHING_STORE_PROMPT, 'Validator test');

  // Deliberately corrupt: link a confirmed deliverable to a nonexistent ID AND mark Contradiction Risk Resolved while Blog is still Unclear
  const corrupted = {
    ...base,
    deliverables: [
      ...base.deliverables,
      {
        id: 'D99',
        name: 'Blog Feature',
        description: 'Corrupted link test',
        status: 'confirmed' as const,
        linkedRequirementIds: ['C999'],
        supportingEvidence: 'The website must include a blog.',
        evidenceVerified: true,
        checked: false,
      },
    ],
    risks: (base.risks ?? []).map((r) =>
      r.category === 'Contradictory Requirements' ? { ...r, status: 'Resolved' as const } : r
    ),
  };

  const repaired = validateCrossReferencesAndConsistency(corrupted);
  const contradiction = (repaired.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.ok(contradiction);
  assert.notEqual(
    contradiction.status,
    'Resolved',
    'Validator must revert Contradiction Risk from Resolved when underlying Blog requirement is still Unclear'
  );

  const badDeliverable = repaired.deliverables.find((d) => /Blog Feature/i.test(d.name));
  if (badDeliverable) {
    assert.ok(
      !badDeliverable.linkedRequirementIds.includes('C999'),
      'Validator must strip invalid requirement references from deliverables'
    );
    assert.notEqual(
      badDeliverable.status,
      'confirmed',
      'Unclear/unlinked deliverable must not remain confirmed'
    );
  }
});

/** Helper to decompress FlateDecode PDF streams for deterministic binary text inspection */
function extractDecompressedPdfStreams(pdfBytes: Uint8Array): string {
  const buf = Buffer.from(pdfBytes);
  const latin1 = buf.toString('latin1');
  const chunks: string[] = [latin1];
  let idx = 0;
  while (idx < buf.length) {
    const start = buf.indexOf(Buffer.from('stream'), idx);
    if (start === -1) break;
    let dataStart = start + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a) dataStart += 1;
    const end = buf.indexOf(Buffer.from('endstream'), dataStart);
    if (end === -1) break;
    let dataEnd = end;
    while (dataEnd > dataStart && (buf[dataEnd - 1] === 0x0a || buf[dataEnd - 1] === 0x0d)) {
      dataEnd -= 1;
    }
    const slice = buf.subarray(dataStart, dataEnd);
    try {
      const inflated = zlib.inflateSync(slice).toString('latin1');
      chunks.push(inflated);
    } catch {
      // Uncompressed or non-Flate stream — already covered in raw latin1
    }
    idx = end + 9;
  }
  return chunks.join('\n');
}

test('QA Scenario K & L: Real PDF binary inspection verifies %PDF header, edited brief text, INR currency, logo vectors, and multi-page pagination', () => {
  const analysis = analyzeRequestRuleBased(QA_CLOTHING_STORE_PROMPT, 'PDF test');
  const qaMarker = 'Final Round 3 QA verification completed by Team NEXORA.';
  const editedBrief = `Project Scope Summary\n\n${qaMarker}\nBudget reference: ₹10,000 within two days.`;

  const singlePdf = generateProjectBriefPdfBytes({
    analysis,
    customBriefText: editedBrief,
  });

  assert.equal(singlePdf.ok, true);
  assert.ok(singlePdf.bytes && singlePdf.bytes.length > 4000, 'Generated PDF must be a substantial binary');
  assert.ok(singlePdf.pageCount && singlePdf.pageCount >= 1);

  const header = Buffer.from(singlePdf.bytes.subarray(0, 5)).toString('ascii');
  assert.equal(header, '%PDF-', 'Binary must begin with valid %PDF- signature');

  const extracted = extractDecompressedPdfStreams(singlePdf.bytes);
  assert.ok(
    extracted.includes(qaMarker),
    'Decompressed PDF content streams must contain exact edited brief marker text'
  );
  assert.ok(
    extracted.includes('INR 10,000'),
    'PDF must render sanitized "INR 10,000" instead of broken Rupee glyph'
  );
  assert.ok(
    extracted.includes('BriefReady') && extracted.includes('Page 1 of '),
    'PDF must contain BriefReady header branding and running Page X of Y footer'
  );

  // Scenario L: Long multi-page brief
  const longEditedBrief = Array.from(
    { length: 45 },
    (_, i) =>
      `Section ${i + 1}: Detailed project requirement specification for Team NEXORA BriefReady QA pagination test with budget INR ${(i + 1) * 1000}.`
  ).join('\n\n');

  const multiPdf = generateProjectBriefPdfBytes({
    analysis,
    customBriefText: longEditedBrief,
  });
  assert.equal(multiPdf.ok, true);
  assert.ok(
    (multiPdf.pageCount ?? 0) >= 3,
    `Long multi-page brief must span multiple pages, got ${multiPdf.pageCount}`
  );
  const multiExtracted = extractDecompressedPdfStreams(multiPdf.bytes!);
  assert.ok(multiExtracted.includes(`Page 1 of ${multiPdf.pageCount}`));
  assert.ok(multiExtracted.includes(`Page ${multiPdf.pageCount} of ${multiPdf.pageCount}`));
});

// ==================================================
// 11. ROUND 3 FINAL QA REGRESSION: MIXED POSITIVE/NEGATIVE
//     REQUIREMENTS & MISSING REFERENCE MATERIAL (EXAMPLES A–F)
// ==================================================

test('Final QA Regression: Mixed positive/negative clause analyzer handles all 6 mandatory examples A–F accurately', () => {
  // Example A: "Use a modern blue design, but do not include animations."
  const a = analyzeMixedStatementClauses(
    'Use a modern blue design, but do not include animations.'
  );
  assert.equal(a.isMixed, true);
  assert.ok(a.positiveClauses.some((c) => /modern blue design/i.test(c.text)));
  assert.ok(a.negativeExclusionClauses.some((c) => /do not include animations/i.test(c.text)));
  assert.equal(a.missingReferenceClauses.length, 0);
  assert.equal(
    classifyClarificationDecisionStance('Use a modern blue design, but do not include animations.'),
    'mixed'
  );

  // Example B: "Include UPI payments, but do not store card details."
  const b = analyzeMixedStatementClauses(
    'Include UPI payments, but do not store card details.'
  );
  assert.equal(b.isMixed, true);
  assert.ok(b.positiveClauses.some((c) => /UPI payments/i.test(c.text)));
  assert.ok(b.negativeExclusionClauses.some((c) => /do not store card details/i.test(c.text)));
  assert.equal(
    classifyClarificationDecisionStance('Include UPI payments, but do not store card details.'),
    'mixed'
  );

  // Example C: "Build a responsive website. We do not have reference websites."
  const c = analyzeMixedStatementClauses(
    'Build a responsive website. We do not have reference websites.'
  );
  assert.equal(c.isMixed, false);
  assert.ok(c.positiveClauses.some((cl) => /responsive website/i.test(cl.text)));
  assert.equal(c.negativeExclusionClauses.length, 0);
  assert.ok(c.missingReferenceClauses.some((cl) => /do not have reference websites/i.test(cl.text)));
  assert.equal(isMissingReferenceMaterialClause('We do not have reference websites.'), true);

  // Example D: "Premium minimalist style with warm neutral colours; we do not have example websites."
  const d = analyzeMixedStatementClauses(
    'Premium minimalist style with warm neutral colours; we do not have example websites.'
  );
  assert.equal(d.isMixed, false);
  assert.ok(
    d.positiveClauses.some((cl) => /premium minimalist style with warm neutral colours/i.test(cl.text))
  );
  assert.equal(d.negativeExclusionClauses.length, 0);
  assert.ok(d.missingReferenceClauses.some((cl) => /do not have example websites/i.test(cl.text)));
  assert.equal(
    classifyClarificationDecisionStance(
      'Premium minimalist style with warm neutral colours; we do not have example websites.'
    ),
    'concrete'
  );

  // Example E: "Do not collect location or contacts. Do not store Aadhaar numbers."
  const e = analyzeMixedStatementClauses(
    'Do not collect location or contacts. Do not store Aadhaar numbers.'
  );
  assert.equal(e.isMixed, false);
  assert.equal(e.positiveClauses.length, 0);
  assert.equal(e.negativeExclusionClauses.length, 2);
  assert.equal(
    classifyClarificationDecisionStance(
      'Do not collect location or contacts. Do not store Aadhaar numbers.'
    ),
    'exclude'
  );

  // Example F: "Include a product catalogue but do not include online payments."
  const f = analyzeMixedStatementClauses(
    'Include a product catalogue but do not include online payments.'
  );
  assert.equal(f.isMixed, true);
  assert.ok(f.positiveClauses.some((cl) => /product catalogue/i.test(cl.text)));
  assert.ok(f.negativeExclusionClauses.some((cl) => /do not include online payments/i.test(cl.text)));
  assert.equal(
    classifyClarificationDecisionStance(
      'Include a product catalogue but do not include online payments.'
    ),
    'mixed'
  );
});

test('Final QA Regression: Bakery Visual Design answer with missing example websites is Confirmed POSITIVE (never Excluded) and records missing reference separately', () => {
  const originalRequest =
    'I want a modern bakery website where customers can browse cakes and order online soon.';
  const answerText =
    'Premium minimalist style with warm neutral colours; we do not have example websites.';
  const answers: ClarificationAnswer[] = [
    {
      questionId: 'Q1',
      questionText: 'What visual style and brand references should the bakery website follow?',
      relatedTopic: 'Visual Design',
      status: 'answered',
      answerText,
      roundNumber: 1,
      updatedAt: new Date().toISOString(),
    },
  ];

  // 1) Simulate AI misclassifying the answer as an exclusion (exact Round 3 QA bug!)
  const rawAiOutput = {
    projectTitle: 'Bakery Website',
    projectOverview: 'Online bakery website with cake catalogue and ordering.',
    objectives: ['Launch bakery ordering website'],
    confirmedRequirements: [
      {
        title: 'Visual Design',
        description: 'Visual design excluded because no example websites exist.',
        category: 'Design & Branding',
        supportingQuote: answerText,
        isExclusion: true, // AI bug we must deterministically overturn!
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    clientQuestions: [],
    deliverables: [
      {
        name: 'Visual design system',
        description: 'Apply bakery visual styling.',
        status: 'proposed' as const,
      },
    ],
    constraints: [],
    pendingDecisions: [],
    recommendedNextSteps: [],
  };
  const gate23 = runDeterministicGates(originalRequest, rawAiOutput, answers);
  const gate4Base = runDeterministicSemanticGate(gate23);
  const incorporated = incorporateClarificationAnswers({
    originalRequest,
    confirmedRequirements: gate4Base.confirmedRequirements,
    unclearRequirements: gate4Base.unclearRequirements,
    missingInformation: gate23.missingInformation,
    clarificationAnswers: answers,
  });
  const assembled = assembleBriefAnalysis({
    originalRequest,
    raw: rawAiOutput,
    gate2And3: {
      ...gate23,
      missingInformation: incorporated.missingInformation,
    },
    gate4: {
      ...gate4Base,
      confirmedRequirements: incorporated.confirmedRequirements,
      unclearRequirements: incorporated.unclearRequirements,
    },
    modelUsed: 'gemini-3.1-flash-lite',
    modelCallsUsed: 1,
    appliedClarificationAnswers: answers,
    clarificationRound: 1,
  });

  const visualDesignItems = assembled.confirmedRequirements.filter((r) =>
    /visual design|minimalist|warm neutral/i.test(`${r.title} ${r.description} ${r.supportingQuote}`)
  );
  assert.ok(visualDesignItems.length >= 1, 'Visual Design must be present as Confirmed');
  assert.ok(
    visualDesignItems.every((r) => !r.isExclusion),
    `Visual Design must NEVER be marked as Confirmed Excluded: ${JSON.stringify(visualDesignItems)}`
  );
  assert.ok(
    visualDesignItems.some((r) => /warm neutral colours/i.test(`${r.description} ${r.supportingQuote}`)),
    'Warm neutral colours visual preference must be preserved'
  );
  assert.ok(
    assembled.constraints.some((c) => /example websites|reference websites/i.test(c)),
    `Absence of example websites must be recorded separately in constraints: ${JSON.stringify(assembled.constraints)}`
  );

  // 2) Also verify rule-based re-analysis produces the same positive classification
  const ruleReanalyzed = reanalyzeRequestRuleBased({
    originalRequest,
    answers,
    clarificationRound: 1,
    fallbackReason: 'Unit test',
  });
  const ruleVisual = ruleReanalyzed.confirmedRequirements.find((r) =>
    /visual design|minimalist|warm neutral/i.test(`${r.title} ${r.description} ${r.supportingQuote}`)
  );
  assert.ok(ruleVisual, 'Rule-based re-analysis must confirm Visual Design');
  assert.equal(ruleVisual.isExclusion, false, 'Rule-based Visual Design must be positive');
  assert.ok(
    ruleReanalyzed.constraints.some((c) => /example websites|reference websites/i.test(c)),
    'Rule-based re-analysis must record missing reference websites in constraints'
  );
});

test('Final QA Regression: Rule-based fallback splits mixed positive/negative examples A, B, C, E, F cleanly', () => {
  // Example A
  const resA = analyzeRequestRuleBased(
    'Build a bakery website. Use a modern blue design, but do not include animations.',
    'Unit test'
  );
  assert.ok(
    resA.confirmedRequirements.some((r) => !r.isExclusion && /modern blue design/i.test(r.supportingQuote)),
    'Example A must keep positive blue design'
  );
  assert.ok(
    resA.confirmedRequirements.some((r) => r.isExclusion && /do not include animations/i.test(r.supportingQuote)),
    'Example A must keep animations as Confirmed Exclusion'
  );

  // Example B
  const resB = analyzeRequestRuleBased(
    'Build a checkout portal. Include UPI payments, but do not store card details.',
    'Unit test'
  );
  assert.ok(
    resB.confirmedRequirements.some((r) => !r.isExclusion && /UPI payments/i.test(r.supportingQuote)),
    'Example B must confirm UPI payments positively'
  );
  const cardConstraint = resB.confirmedRequirements.find(
    (r) => r.isExclusion && /do not store card details/i.test(r.supportingQuote)
  );
  assert.ok(cardConstraint, 'Example B must confirm card-detail non-storage constraint');
  assert.equal(cardConstraint.constraintKind, 'constraint');

  // Example C
  const resC = analyzeRequestRuleBased(
    'Build a responsive website for our studio. We do not have reference websites.',
    'Unit test'
  );
  assert.ok(
    resC.confirmedRequirements.some((r) => !r.isExclusion && /responsive website/i.test(r.supportingQuote)),
    'Example C must confirm responsive website positively'
  );
  assert.ok(
    !resC.confirmedRequirements.some((r) => r.isExclusion && /reference websites/i.test(r.supportingQuote)),
    'Example C must NOT turn missing reference websites into a feature exclusion'
  );
  assert.ok(
    resC.constraints.some((c) => /reference websites/i.test(c)),
    'Example C must note missing reference websites in constraints'
  );

  // Example E
  const resE = analyzeRequestRuleBased(
    'Build a library app with book search. Do not collect location or contacts. Do not store Aadhaar numbers.',
    'Unit test'
  );
  const privacyConstraints = resE.confirmedRequirements.filter(
    (r) => r.isExclusion && r.constraintKind === 'constraint'
  );
  assert.ok(
    privacyConstraints.some((r) => /location or contacts/i.test(r.supportingQuote)),
    'Example E must preserve location/contacts privacy constraint'
  );
  assert.ok(
    privacyConstraints.some((r) => /Aadhaar/i.test(r.supportingQuote)),
    'Example E must preserve Aadhaar privacy constraint'
  );

  // Example F
  const resF = analyzeRequestRuleBased(
    'Build a store website. Include a product catalogue but do not include online payments.',
    'Unit test'
  );
  assert.ok(
    resF.confirmedRequirements.some((r) => !r.isExclusion && /product catalogue/i.test(r.supportingQuote)),
    'Example F must confirm product catalogue positively'
  );
  assert.ok(
    resF.confirmedRequirements.some((r) => r.isExclusion && /do not include online payments/i.test(r.supportingQuote)),
    'Example F must confirm online payments exclusion'
  );
});

// ==================================================
// 12. ROUND 3 FINAL QA REGRESSION: SEMANTIC QUESTION DEDUPLICATION
//     & BLOG CONTRADICTION INCLUSION / EXCLUSION
// ==================================================

test('Final QA Regression: Duplicate blog contradiction questions merge into 1 unique question while distinct questions stay separate', () => {
  const generalBlogQ: ClientQuestion = {
    id: 'Q1',
    priority: 'Medium',
    question: 'Should the website have a blog?',
    relatedTopic: 'Features & Functionality',
    relatedItemIds: ['U1'],
    whyItMatters: 'Clarifies scope for blog functionality.',
  };
  const riskBlogQ: ClientQuestion = {
    id: 'Q2',
    priority: 'High',
    question:
      'The request both includes and excludes "blog". Should "blog" be included in Version 1 or excluded from scope?',
    relatedTopic: 'Contradictory Requirements',
    relatedItemIds: ['R1'],
    relatedRiskId: 'R1',
    whyItMatters:
      'Resolves the explicit contradiction between including and excluding a blog before work starts.',
  };
  const frequencyBlogQ: ClientQuestion = {
    id: 'Q3',
    priority: 'Low',
    question: 'If included, how many blog posts will be published per week and who writes the blog content?',
    relatedTopic: 'Content & Media',
    relatedItemIds: ['M2'],
    whyItMatters: 'Determines editorial workflow and content readiness.',
  };
  const paymentQ: ClientQuestion = {
    id: 'Q4',
    priority: 'High',
    question: 'Which payment gateway provider (e.g., Razorpay, Stripe) should be integrated?',
    relatedTopic: 'Dependency Risks',
    relatedItemIds: ['R2'],
    whyItMatters: 'Required to estimate integration work.',
  };
  const emailQ: ClientQuestion = {
    id: 'Q5',
    priority: 'High',
    question: 'Which email service provider (e.g., SendGrid, AWS SES) will send confirmation emails?',
    relatedTopic: 'Dependency Risks',
    relatedItemIds: ['R3'],
    whyItMatters: 'Required to configure transactional email confirmations.',
  };

  assert.equal(classifyQuestionDecisionKey(generalBlogQ), 'scope_decision:blog');
  assert.equal(classifyQuestionDecisionKey(riskBlogQ), 'scope_decision:blog');
  assert.notEqual(classifyQuestionDecisionKey(frequencyBlogQ), 'scope_decision:blog');
  assert.equal(classifyQuestionDecisionKey(paymentQ), 'decision:payment_provider');
  assert.equal(classifyQuestionDecisionKey(emailQ), 'decision:email_provider');

  const deduped = deduplicateClientQuestions([
    generalBlogQ,
    riskBlogQ,
    frequencyBlogQ,
    paymentQ,
    emailQ,
  ]);

  const blogScopeQuestions = deduped.filter((q) => q.decisionKey === 'scope_decision:blog');
  assert.equal(
    blogScopeQuestions.length,
    1,
    `Expected exactly 1 unified blog scope decision question, got ${blogScopeQuestions.length}`
  );
  assert.equal(blogScopeQuestions[0].priority, 'High', 'Merged question must preserve highest priority');
  assert.equal(blogScopeQuestions[0].relatedRiskId, 'R1', 'Merged question must preserve relatedRiskId');
  assert.ok(
    blogScopeQuestions[0].relatedItemIds.includes('U1') &&
      blogScopeQuestions[0].relatedItemIds.includes('R1'),
    'Merged question must union relatedItemIds from both questions'
  );

  // Distinct follow-up & distinct provider questions MUST NOT be merged away
  assert.ok(
    deduped.some((q) => /how many blog posts/i.test(q.question)),
    'Distinct blog content-frequency question must remain separate'
  );
  assert.ok(
    deduped.some((q) => q.decisionKey === 'decision:payment_provider'),
    'Payment provider question must remain separate'
  );
  assert.ok(
    deduped.some((q) => q.decisionKey === 'decision:email_provider'),
    'Email provider question must remain separate'
  );
});

test('Final QA Regression: Clothing store blog contradiction produces 1 unique blog question and resolves cleanly for BOTH Include and Exclude answers', () => {
  const prompt =
    'Create an e-commerce website for a clothing store with a product catalog, shopping cart, customer accounts, and admin inventory editing. The website must include a blog. The website must not include a blog. Budget is ₹10,000 and launch must happen within two days.';

  const initial = analyzeRequestRuleBased(prompt, 'Unit test');
  const blogScopeQs = initial.clientQuestions.filter(
    (q) =>
      q.decisionKey === 'scope_decision:blog' ||
      (/\bblog\b/i.test(q.question) && /(include|exclude|have|need|version 1)/i.test(q.question))
  );
  assert.equal(
    blogScopeQs.length,
    1,
    `Initial clothing-store analysis must have exactly 1 blog scope question, got: ${JSON.stringify(
      blogScopeQs.map((q) => q.question)
    )}`
  );

  // Path 1: Include in Version 1
  const includeRes = reanalyzeRequestRuleBased({
    originalRequest: prompt,
    answers: [
      {
        questionId: blogScopeQs[0].id,
        questionText: blogScopeQs[0].question,
        relatedTopic: blogScopeQs[0].relatedTopic,
        status: 'answered',
        answerText: 'Include the blog in Version 1.',
        roundNumber: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
    clarificationRound: 1,
    fallbackReason: 'Unit test',
  });
  const incBlog = includeRes.confirmedRequirements.find(
    (r) => /\bblog\b/i.test(`${r.title} ${r.description}`) && !r.isExclusion
  );
  assert.ok(incBlog, 'Include answer must create a positive Confirmed blog requirement');
  assert.equal(incBlog.evidenceSource, 'clarification_answer');
  const incBlogRisk = (includeRes.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements' && /\bblog\b/i.test(`${r.title} ${r.explanation}`)
  );
  assert.ok(incBlogRisk && incBlogRisk.status === 'Resolved', 'Blog contradiction risk must be Resolved after inclusion');

  // Path 2: Exclude from Version 1
  const excludeRes = reanalyzeRequestRuleBased({
    originalRequest: prompt,
    answers: [
      {
        questionId: blogScopeQs[0].id,
        questionText: blogScopeQs[0].question,
        relatedTopic: blogScopeQs[0].relatedTopic,
        status: 'answered',
        answerText: 'Exclude the blog from Version 1.',
        roundNumber: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
    clarificationRound: 1,
    fallbackReason: 'Unit test',
  });
  const excBlog = excludeRes.confirmedRequirements.find(
    (r) => /\bblog\b/i.test(`${r.title} ${r.description}`) && r.isExclusion
  );
  assert.ok(excBlog, 'Exclude answer must classify blog as a Confirmed Exclusion');
  assert.equal(excBlog.evidenceSource, 'clarification_answer');
  assert.ok(
    !excludeRes.confirmedRequirements.some(
      (r) => /\bblog\b/i.test(`${r.title} ${r.description}`) && !r.isExclusion
    ),
    'Excluded blog must NOT appear as a positive Confirmed requirement'
  );
  assert.ok(
    !excludeRes.deliverables.some(
      (d) => /\bblog\b/i.test(d.name) && d.status === 'confirmed'
    ),
    'Excluded blog must NOT appear as a Confirmed deliverable'
  );
  const excBlogRisk = (excludeRes.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements' && /\bblog\b/i.test(`${r.title} ${r.explanation}`)
  );
  assert.ok(excBlogRisk && excBlogRisk.status === 'Resolved', 'Blog contradiction risk must be Resolved after exclusion');
});

// ==================================================
// 13. ROUND 3 FINAL QA REGRESSION: DEPENDENCY RISK CATEGORIZATION
// ==================================================

test('Final QA Regression: Event Booking unselected payment gateway, email provider, and pending client details categorize under Dependency Risks (never Budget & Scope Risks)', () => {
  const eventBookingPrompt =
    'Create an online event booking platform with payment integration, email confirmations and QR-code tickets. We have not selected a payment gateway or email provider yet. The client will provide event details later.';

  const analysis = analyzeRequestRuleBased(eventBookingPrompt, 'Unit test');
  const depRisks = (analysis.risks ?? []).filter((r) => r.category === 'Dependency Risks');
  const budgetRisks = (analysis.risks ?? []).filter((r) => r.category === 'Budget & Scope Risks');

  assert.ok(
    depRisks.some((r) => /payment gateway/i.test(`${r.title} ${r.explanation}`)),
    `Unselected payment gateway must be under Dependency Risks. Found: ${JSON.stringify(analysis.risks)}`
  );
  assert.ok(
    depRisks.some((r) => /email/i.test(`${r.title} ${r.explanation}`)),
    `Unselected email provider must be under Dependency Risks. Found: ${JSON.stringify(analysis.risks)}`
  );
  assert.ok(
    depRisks.some((r) => /event details|client/i.test(`${r.title} ${r.explanation}`)),
    `Pending client-provided event details must be under Dependency Risks. Found: ${JSON.stringify(analysis.risks)}`
  );
  assert.equal(
    budgetRisks.length,
    0,
    `Event booking prompt with no budget mentions must NOT emit Budget & Scope Risks. Found: ${JSON.stringify(budgetRisks)}`
  );

  // Also test deterministic remapping when AI misclassifies a dependency risk as Budget & Scope Risks
  const remapped = validateAndEnrichRisks({
    originalRequest: eventBookingPrompt,
    confirmedRequirements: analysis.confirmedRequirements,
    unclearRequirements: analysis.unclearRequirements,
    missingInformation: analysis.missingInformation,
    rawRisks: [
      {
        title: 'Unselected payment gateway and email provider',
        category: 'Budget & Scope Risks', // AI misclassification we must fix!
        severity: 'High',
        status: 'Needs Clarification',
        explanation:
          'Payment gateway and email provider have not been selected yet, blocking third-party integration.',
        supportingQuotes: [
          'We have not selected a payment gateway or email provider yet',
        ],
        relatedRequirements: [],
        potentialImpact: 'Cannot complete payment or email confirmation integrations until providers are chosen.',
        recommendedResolution: 'Confirm payment gateway and transactional email provider before starting integration.',
        clarificationQuestion:
          'Which payment gateway and email provider should be integrated?',
      },
    ],
  });

  assert.ok(
    remapped.every((r) => r.category !== 'Budget & Scope Risks'),
    `validateAndEnrichRisks must remap misclassified dependency risk out of Budget & Scope Risks: ${JSON.stringify(remapped)}`
  );
  assert.equal(
    normalizeRiskCategory(
      {
        title: 'Unselected payment gateway',
        category: 'Budget & Scope Risks',
        explanation: 'Client has not selected a payment gateway yet.',
      },
      [
        {
          quote: 'We have not selected a payment gateway or email provider yet',
          source: 'original_request',
          matchType: 'exact',
          startOffset: 0,
          endOffset: 59,
        },
      ]
    ),
    'Dependency Risks'
  );
});


