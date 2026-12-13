import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleBriefAnalysis,
  classifyQuestionDecisionKey,
  deduplicateClientQuestions,
  findAllContradictionPairs,
  findContradictionForRequirement,
  incorporateClarificationAnswers,
  reconcileWithAuthoritativePreviousRequirements,
  runDeterministicGates,
  runDeterministicSemanticGate,
  validateCrossReferencesAndConsistency,
  type PreviousRequirementRef,
} from './verification.ts';
import {
  ensureStableAnswerId,
  mergeRiskQuestionsIntoClientQuestions,
  validateAndEnrichRisks,
  type PreviousRiskRef,
} from './riskDetection.ts';
import { analyzeRequestRuleBased } from './ruleBasedFallback.ts';
import { reanalyzeRequestRuleBased } from './clarification.ts';
import type { BriefAnalysis, ClarificationAnswer, ClientQuestion } from './types.ts';
import type { RawGeminiExtraction } from './schema.ts';

const BLOG_CONTRADICTION_REQUEST =
  'Build a company website with a blog, product catalogue and contact page. The blog is mandatory, but we do not want a blog on the website.';

function buildSimulatedBlogExtraction(): RawGeminiExtraction {
  return {
    projectTitle: 'Company Website Project Brief',
    projectOverview:
      'Build a company website featuring a product catalogue and contact page, with conflicting blog requirements.',
    objectives: ['Launch company website with product catalogue and contact page'],
    confirmedRequirements: [
      {
        title: 'Company Website',
        description: 'Build a company website.',
        category: 'Pages & Screens',
        supportingQuote: 'Build a company website with a blog, product catalogue and contact page',
        isExclusion: false,
      },
      {
        title: 'Product Catalogue',
        description: 'Display company products in a catalogue.',
        category: 'Content & Assets',
        supportingQuote: 'Build a company website with a blog, product catalogue and contact page',
        isExclusion: false,
      },
      {
        title: 'Contact Page',
        description: 'Provide a dedicated contact page.',
        category: 'Pages & Screens',
        supportingQuote: 'Build a company website with a blog, product catalogue and contact page',
        isExclusion: false,
      },
      {
        title: 'Blog Integration',
        description: 'Include a blog on the website.',
        category: 'Features & Functionality',
        supportingQuote: 'The blog is mandatory',
        isExclusion: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [
      {
        title: 'Exact project budget range',
        category: 'Budget & Acceptance',
        whyItMatters: 'Budget determines scope and architecture.',
        suggestedQuestion: 'What is the approved budget range for this project?',
        priority: 'High',
      },
    ],
    clientQuestions: [
      {
        question: 'What is the approved budget range for this project?',
        priority: 'High',
        relatedTopic: 'Budget & Acceptance',
        whyItMatters: 'Budget shapes scope.',
      },
    ],
    deliverables: [
      {
        name: 'Company website',
        description: 'Core responsive company website.',
        status: 'confirmed',
        supportingEvidence: 'Build a company website with a blog, product catalogue and contact page',
      },
      {
        name: 'Product catalogue',
        description: 'Structured product catalogue section.',
        status: 'confirmed',
        supportingEvidence: 'product catalogue',
      },
      {
        name: 'Contact page',
        description: 'Dedicated contact page.',
        status: 'confirmed',
        supportingEvidence: 'contact page',
      },
      {
        name: 'Blog module',
        description: 'Blog publishing section.',
        status: 'confirmed',
        supportingEvidence: 'The blog is mandatory',
      },
    ],
    constraints: [],
    pendingDecisions: ['Budget — not specified'],
    recommendedNextSteps: ['Resolve blog contradiction before development begins.'],
    risks: [],
  };
}

function buildPreviousRefsFromAnalysis(analysis: BriefAnalysis): PreviousRequirementRef[] {
  return [
    ...analysis.confirmedRequirements.map((c) => ({
      id: c.id,
      stableId: c.stableId,
      title: c.title,
      category: c.category,
      status: 'confirmed' as const,
      isExclusion: c.isExclusion,
      constraintKind: c.constraintKind,
      description: c.description,
      supportingQuote: c.supportingQuote,
      evidenceSource: c.evidenceSource,
      evidenceQuestionId: c.evidenceQuestionId,
      evidenceAnswerId: c.evidenceAnswerId,
      historicalEvidence: c.historicalEvidence,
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
      historicalEvidence: u.historicalEvidence,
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

function runSimulatedPipeline(
  originalRequest: string,
  raw: RawGeminiExtraction,
  answers: ClarificationAnswer[] = [],
  prevAnalysis?: BriefAnalysis
): BriefAnalysis {
  const previousRequirements = prevAnalysis ? buildPreviousRefsFromAnalysis(prevAnalysis) : [];
  const previousRisks: PreviousRiskRef[] = (prevAnalysis?.risks ?? []).map((r) => ({
    id: r.id,
    stableId: r.stableId,
    title: r.title,
    category: r.category,
    status: r.status,
    dependencyState: r.dependencyState,
  }));
  const previousQuestions = (prevAnalysis?.clientQuestions ?? []).map((q) => ({
    id: q.id,
    stableId: q.stableId,
    decisionKey: q.decisionKey,
    question: q.question,
    priority: q.priority,
    relatedTopic: q.relatedTopic,
    relatedRiskStableIds: q.relatedRiskStableIds,
    relatedRequirementStableIds: q.relatedRequirementStableIds,
  }));
  const questionIdContext = prevAnalysis
    ? {
        previousQuestions,
        usedQuestionIds: Array.from(
          new Set([...previousQuestions.map((q) => q.id), ...answers.map((a) => a.questionId)])
        ),
        nextQuestionNumber: prevAnalysis.nextQuestionNumber,
      }
    : undefined;

  const gate2And3 = runDeterministicGates(originalRequest, raw, answers);
  const gate4 = runDeterministicSemanticGate(gate2And3, answers);

  const incorporated =
    answers.length > 0
      ? incorporateClarificationAnswers({
          originalRequest,
          confirmedRequirements: gate4.confirmedRequirements,
          unclearRequirements: gate4.unclearRequirements,
          missingInformation: gate2And3.missingInformation,
          clarificationAnswers: answers,
        })
      : {
          confirmedRequirements: gate4.confirmedRequirements,
          unclearRequirements: gate4.unclearRequirements,
          missingInformation: gate2And3.missingInformation,
          clarificationTrace: undefined,
        };

  const reconciled =
    previousRequirements.length > 0
      ? reconcileWithAuthoritativePreviousRequirements({
          originalRequest,
          previousRequirements,
          confirmedRequirements: incorporated.confirmedRequirements,
          unclearRequirements: incorporated.unclearRequirements,
          missingInformation: incorporated.missingInformation,
          clarificationAnswers: answers,
        })
      : {
          confirmedRequirements: incorporated.confirmedRequirements,
          unclearRequirements: incorporated.unclearRequirements,
          missingInformation: incorporated.missingInformation,
          preservedQuestions: [] as ClientQuestion[],
        };

  const risks = validateAndEnrichRisks({
    originalRequest,
    rawRisks: raw.risks,
    confirmedRequirements: reconciled.confirmedRequirements,
    unclearRequirements: reconciled.unclearRequirements,
    missingInformation: reconciled.missingInformation,
    clarificationAnswers: answers,
    previousRisks,
  });

  const mergedQuestions = mergeRiskQuestionsIntoClientQuestions(
    [...gate2And3.clientQuestions, ...reconciled.preservedQuestions],
    risks,
    answers,
    reconciled.confirmedRequirements.filter((c) => c.isExclusion),
    questionIdContext
  );

  return assembleBriefAnalysis({
    originalRequest,
    raw,
    gate2And3: {
      ...gate2And3,
      missingInformation: reconciled.missingInformation,
      clientQuestions: mergedQuestions,
    },
    gate4: {
      ...gate4,
      confirmedRequirements: reconciled.confirmedRequirements,
      unclearRequirements: reconciled.unclearRequirements,
    },
    modelUsed: 'gemini-3.1-flash-lite',
    modelCallsUsed: 1,
    risks,
    riskAssessmentMode: 'gemini-live',
    clientQuestionsOverride: mergedQuestions,
    clarificationRound: answers.length > 0 ? Math.max(...answers.map((a) => a.roundNumber ?? 1)) : undefined,
    clarificationTrace: incorporated.clarificationTrace,
    appliedClarificationAnswers: answers,
    previousRequirements,
    questionIdContext,
  });
}

test('CD-01: Exact blog contradiction detects ONLY blog conflict and keeps company website, product catalogue, and contact page Confirmed (Gate pipeline + rule-based)', () => {
  // 1. Clause-level contradiction detection
  const pairs = findAllContradictionPairs(BLOG_CONTRADICTION_REQUEST);
  assert.equal(pairs.length, 1, `Expected exactly 1 contradiction pair, got: ${JSON.stringify(pairs)}`);
  assert.equal(pairs[0].topicLabel, 'blog');
  assert.equal(pairs[0].positiveSpan.text, 'The blog is mandatory');
  assert.equal(pairs[0].negativeSpan.text, 'we do not want a blog on the website');

  // Generic shared words (website, page, company, project, requirement) must NOT create false contradictions
  assert.equal(
    findAllContradictionPairs(
      'Build a company website for our project. We do not want a newsletter page.'
    ).length,
    0,
    'Shared generic words like website/page/company/project must never trigger false contradictions'
  );
  assert.equal(
    findContradictionForRequirement(
      BLOG_CONTRADICTION_REQUEST,
      'Company Website',
      'Build a company website with a blog, product catalogue and contact page'
    ),
    null,
    'Company Website must not be flagged as contradictory'
  );
  assert.equal(
    findContradictionForRequirement(
      BLOG_CONTRADICTION_REQUEST,
      'Product Catalogue',
      'Build a company website with a blog, product catalogue and contact page'
    ),
    null,
    'Product Catalogue must not be flagged as contradictory'
  );
  assert.equal(
    findContradictionForRequirement(
      BLOG_CONTRADICTION_REQUEST,
      'Contact Page',
      'Build a company website with a blog, product catalogue and contact page'
    ),
    null,
    'Contact Page must not be flagged as contradictory'
  );
  assert.ok(
    findContradictionForRequirement(BLOG_CONTRADICTION_REQUEST, 'Blog Integration', 'The blog is mandatory'),
    'Blog Integration must match the blog contradiction'
  );
  assert.equal(
    classifyQuestionDecisionKey({
      id: 'Q2',
      question: 'To resolve the conflict: would you like to include a blog section on the website or not?',
      priority: 'High',
      relatedItemIds: ['U1'],
      relatedTopic: 'Features & Functionality',
      whyItMatters: 'Resolves conflicting blog instruction.',
    }),
    'scope_decision:blog',
    'Conflict-resolution prefixed blog question must map to scope_decision:blog rather than scope_decision:resolve'
  );

  // 2. Simulated Gemini Gate pipeline
  const before = runSimulatedPipeline(BLOG_CONTRADICTION_REQUEST, buildSimulatedBlogExtraction());
  assert.equal(before.confirmedRequirements.length, 3, 'Company Website, Product Catalogue, Contact Page must stay Confirmed');
  assert.ok(before.confirmedRequirements.some((c) => /company website/i.test(c.title)));
  assert.ok(before.confirmedRequirements.some((c) => /product catalogue/i.test(c.title)));
  assert.ok(before.confirmedRequirements.some((c) => /contact page/i.test(c.title)));

  assert.equal(before.unclearRequirements.length, 1, 'Only blog should be in Unclear Requirements');
  assert.match(before.unclearRequirements[0].title, /blog/i);
  assert.equal(before.unclearRequirements[0].historicalEvidence?.length, 2);

  const contradictionRisks = (before.risks ?? []).filter(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.equal(contradictionRisks.length, 1);
  assert.equal(contradictionRisks[0].status, 'Needs Clarification');
  assert.deepEqual(
    contradictionRisks[0].relatedRequirementIds,
    [before.unclearRequirements[0].id],
    'Contradiction risk must link ONLY to the blog requirement, never to Company Website / Product Catalogue / Contact Page'
  );

  // 3. Rule-based fallback pipeline
  const rb = analyzeRequestRuleBased(BLOG_CONTRADICTION_REQUEST, 'Fallback test');
  assert.ok(rb.confirmedRequirements.some((c) => /website/i.test(c.title)));
  assert.ok(rb.confirmedRequirements.some((c) => /catalog/i.test(c.title)));
  assert.ok(rb.confirmedRequirements.some((c) => /contact/i.test(c.title)));
  assert.equal(rb.unclearRequirements.length, 1);
  assert.match(rb.unclearRequirements[0].title, /blog/i);
});

test('CD-02: Exclude-blog clarification resolves contradiction, removes Unclear blog & question, marks Risk Resolved with traceability, and preserves historical conflicting statements', () => {
  const before = runSimulatedPipeline(BLOG_CONTRADICTION_REQUEST, buildSimulatedBlogExtraction());
  const blogQ = before.clientQuestions.find((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`));
  assert.ok(blogQ, 'Expected a blog clarification question before clarification');

  const rawAnswer: ClarificationAnswer = {
    questionId: blogQ.id,
    questionStableId: blogQ.stableId,
    decisionKey: blogQ.decisionKey,
    questionText: blogQ.question,
    relatedTopic: blogQ.relatedTopic,
    relatedRiskId: blogQ.relatedRiskId,
    relatedRiskStableIds: blogQ.relatedRiskStableIds,
    status: 'answered',
    answerText: 'The blog must be excluded from scope.',
    roundNumber: 1,
    updatedAt: '2026-12-13T10:00:00.000Z',
  };
  const answer: ClarificationAnswer = {
    ...rawAnswer,
    answerId: ensureStableAnswerId(rawAnswer),
  };

  // Test BOTH simulated Gemini re-analysis AND rule-based re-analysis
  const after = runSimulatedPipeline(
    BLOG_CONTRADICTION_REQUEST,
    buildSimulatedBlogExtraction(),
    [answer],
    before
  );

  assert.equal(after.originalRequest, BLOG_CONTRADICTION_REQUEST, 'Original request must be preserved verbatim');
  assert.equal(after.unclearRequirements.length, 0, 'Superseded Unclear blog requirement must be removed');

  const blogExcl = after.confirmedRequirements.find((c) => c.isExclusion && /blog/i.test(c.title));
  assert.ok(blogExcl, 'Blog must be represented as a Confirmed Exclusion');
  assert.equal(blogExcl.evidenceSource, 'clarification_answer');
  assert.equal(blogExcl.evidenceQuestionId, blogQ.id);
  assert.equal(blogExcl.evidenceAnswerId, answer.answerId);
  assert.equal(blogExcl.supportingQuote, 'The blog must be excluded from scope.');
  assert.equal(blogExcl.historicalEvidence?.length, 2, 'Both historical conflicting quotes must be preserved');
  assert.ok(blogExcl.historicalEvidence!.some((e) => /blog is mandatory/i.test(e.quote)));
  assert.ok(blogExcl.historicalEvidence!.some((e) => /do not want a blog/i.test(e.quote)));

  // Unrelated confirmed requirements remain positive and keep their stableIds
  for (const prevC of before.confirmedRequirements) {
    const kept = after.confirmedRequirements.find((c) => c.stableId === prevC.stableId);
    assert.ok(kept, `Previously confirmed requirement ${prevC.title} (${prevC.stableId}) must be preserved`);
    assert.equal(kept.isExclusion, false);
  }

  // Blog is NOT in confirmed deliverables
  assert.ok(
    !after.deliverables.some((d) => d.status === 'confirmed' && /blog/i.test(d.name)),
    'Excluded blog must not appear as a confirmed deliverable'
  );

  // Contradiction risk is Resolved with complete requirement & answer traceability
  const blogRisk = (after.risks ?? []).find((r) => r.category === 'Contradictory Requirements');
  assert.ok(blogRisk);
  assert.equal(blogRisk.status, 'Resolved');
  assert.deepEqual(blogRisk.relatedRequirementIds, [blogExcl.id]);
  assert.deepEqual(blogRisk.relatedRequirementStableIds, [blogExcl.stableId]);
  assert.deepEqual(blogRisk.resolutionQuestionIds, [blogQ.id]);
  assert.deepEqual(blogRisk.resolutionAnswerIds, [answer.answerId]);
  assert.equal(blogRisk.supportingEvidence.length, 3, 'Risk evidence must retain both original conflicting quotes plus clarification answer');

  // Obsolete blog clarification question is removed and its ID is retired
  assert.ok(
    !after.clientQuestions.some((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`)),
    'Obsolete blog clarification question must be removed'
  );
  assert.ok(
    !after.clientQuestions.some((q) => q.id === blogQ.id),
    `Retired question ID ${blogQ.id} must not be reused`
  );

  // Readiness recalculated deterministically: (3C + 0.5*1U) / 5 = 70% -> (4C + 0U) / 5 = 80%
  assert.equal(before.readinessScore.score, 70);
  assert.equal(after.readinessScore.score, 80);

  // Also verify rule-based re-analysis resolves cleanly
  const rbBefore = analyzeRequestRuleBased(BLOG_CONTRADICTION_REQUEST, 'Rule-based test');
  const rbBlogQ = rbBefore.clientQuestions.find((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`))!;
  const rbAfter = reanalyzeRequestRuleBased({
    originalRequest: BLOG_CONTRADICTION_REQUEST,
    answers: [
      {
        questionId: rbBlogQ.id,
        questionStableId: rbBlogQ.stableId,
        decisionKey: rbBlogQ.decisionKey,
        questionText: rbBlogQ.question,
        relatedTopic: rbBlogQ.relatedTopic,
        relatedRiskId: rbBlogQ.relatedRiskId,
        relatedRiskStableIds: rbBlogQ.relatedRiskStableIds,
        status: 'answered',
        answerText: 'The blog must be excluded from scope.',
        roundNumber: 1,
        updatedAt: '2026-12-13T10:00:00.000Z',
      },
    ],
    previousRequirements: buildPreviousRefsFromAnalysis(rbBefore),
    previousRisks: (rbBefore.risks ?? []).map((r) => ({
      id: r.id,
      stableId: r.stableId,
      title: r.title,
      category: r.category,
      status: r.status,
      dependencyState: r.dependencyState,
    })),
    previousQuestions: rbBefore.clientQuestions,
    nextQuestionNumber: rbBefore.nextQuestionNumber,
    usedQuestionIds: rbBefore.clientQuestions.map((q) => q.id),
    clarificationRound: 1,
    fallbackReason: 'Rule-based test',
  });
  assert.equal(rbAfter.unclearRequirements.length, 0);
  assert.ok(rbAfter.confirmedRequirements.some((c) => c.isExclusion && /blog/i.test(c.title)));
  assert.equal(
    (rbAfter.risks ?? []).find((r) => r.category === 'Contradictory Requirements')?.status,
    'Resolved'
  );
  assert.ok(!rbAfter.clientQuestions.some((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`)));
});

test('CD-03: Include-blog clarification confirms blog as positive requirement, marks Risk Resolved, and removes obsolete blog question', () => {
  const before = runSimulatedPipeline(BLOG_CONTRADICTION_REQUEST, buildSimulatedBlogExtraction());
  const blogQ = before.clientQuestions.find((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`))!;
  const rawAns: ClarificationAnswer = {
    questionId: blogQ.id,
    questionStableId: blogQ.stableId,
    decisionKey: blogQ.decisionKey,
    questionText: blogQ.question,
    relatedTopic: blogQ.relatedTopic,
    relatedRiskId: blogQ.relatedRiskId,
    relatedRiskStableIds: blogQ.relatedRiskStableIds,
    status: 'answered',
    answerText: 'The blog must be included in Version 1.',
    roundNumber: 1,
    updatedAt: '2026-12-13T10:05:00.000Z',
  };
  const answer: ClarificationAnswer = { ...rawAns, answerId: ensureStableAnswerId(rawAns) };

  const after = runSimulatedPipeline(
    BLOG_CONTRADICTION_REQUEST,
    buildSimulatedBlogExtraction(),
    [answer],
    before
  );

  assert.equal(after.unclearRequirements.length, 0);
  const blogReq = after.confirmedRequirements.find((c) => !c.isExclusion && /blog/i.test(c.title));
  assert.ok(blogReq, 'Blog must be confirmed as a positive requirement when included');
  assert.equal(blogReq.evidenceSource, 'clarification_answer');
  assert.equal(blogReq.historicalEvidence?.length, 2);
  assert.ok(
    after.deliverables.some((d) => d.status === 'confirmed' && /blog/i.test(d.name)),
    'Included blog must appear in Confirmed Deliverables'
  );

  const blogRisk = (after.risks ?? []).find((r) => r.category === 'Contradictory Requirements');
  assert.equal(blogRisk?.status, 'Resolved');
  assert.deepEqual(blogRisk?.relatedRequirementIds, [blogReq.id]);
  assert.deepEqual(blogRisk?.resolutionAnswerIds, [answer.answerId]);
  assert.ok(!after.clientQuestions.some((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`)));
});

test('CD-04: Undecided clarification keeps blog Unclear and contradiction risk open (Needs Clarification)', () => {
  const before = runSimulatedPipeline(BLOG_CONTRADICTION_REQUEST, buildSimulatedBlogExtraction());
  const blogQ = before.clientQuestions.find((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`))!;
  const rawAns: ClarificationAnswer = {
    questionId: blogQ.id,
    questionStableId: blogQ.stableId,
    decisionKey: blogQ.decisionKey,
    questionText: blogQ.question,
    relatedTopic: blogQ.relatedTopic,
    relatedRiskId: blogQ.relatedRiskId,
    relatedRiskStableIds: blogQ.relatedRiskStableIds,
    status: 'answered',
    answerText: 'Not sure yet, maybe decide later.',
    roundNumber: 1,
    updatedAt: '2026-12-13T10:10:00.000Z',
  };
  const answer: ClarificationAnswer = { ...rawAns, answerId: ensureStableAnswerId(rawAns) };

  const after = runSimulatedPipeline(
    BLOG_CONTRADICTION_REQUEST,
    buildSimulatedBlogExtraction(),
    [answer],
    before
  );

  assert.ok(
    after.unclearRequirements.some((u) => /blog/i.test(u.title)),
    'Undecided answer must keep blog in Unclear Requirements'
  );
  assert.ok(
    !after.confirmedRequirements.some((c) => /blog/i.test(c.title)),
    'Undecided answer must never confirm or exclude blog'
  );
  const blogRisk = (after.risks ?? []).find((r) => r.category === 'Contradictory Requirements');
  assert.equal(blogRisk?.status, 'Needs Clarification');
});

test('CD-05: Resolving one contradiction (blog) does NOT automatically resolve an unrelated contradiction (newsletter)', () => {
  const dualConflictRequest =
    'Build a company website with a product catalogue and contact page. The blog is mandatory, but we do not want a blog on the website. A newsletter is required, but do not include a newsletter.';
  const before = analyzeRequestRuleBased(dualConflictRequest, 'Dual conflict test');

  const conflictRisksBefore = (before.risks ?? []).filter(
    (r) => r.category === 'Contradictory Requirements'
  );
  assert.equal(conflictRisksBefore.length, 2, 'Both blog and newsletter contradictions must be detected');
  assert.ok(conflictRisksBefore.some((r) => /blog/i.test(r.title)));
  assert.ok(conflictRisksBefore.some((r) => /newsletter/i.test(r.title)));

  const blogQ = before.clientQuestions.find((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`))!;
  const after = reanalyzeRequestRuleBased({
    originalRequest: dualConflictRequest,
    answers: [
      {
        questionId: blogQ.id,
        questionStableId: blogQ.stableId,
        decisionKey: blogQ.decisionKey,
        questionText: blogQ.question,
        relatedTopic: blogQ.relatedTopic,
        relatedRiskId: blogQ.relatedRiskId,
        relatedRiskStableIds: blogQ.relatedRiskStableIds,
        status: 'answered',
        answerText: 'The blog must be excluded from scope.',
        roundNumber: 1,
        updatedAt: '2026-12-13T10:15:00.000Z',
      },
    ],
    previousRequirements: buildPreviousRefsFromAnalysis(before),
    previousRisks: (before.risks ?? []).map((r) => ({
      id: r.id,
      stableId: r.stableId,
      title: r.title,
      category: r.category,
      status: r.status,
      dependencyState: r.dependencyState,
    })),
    previousQuestions: before.clientQuestions,
    nextQuestionNumber: before.nextQuestionNumber,
    usedQuestionIds: before.clientQuestions.map((q) => q.id),
    clarificationRound: 1,
    fallbackReason: 'Dual conflict test',
  });

  const blogRisk = (after.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements' && /blog/i.test(r.title)
  );
  const newsletterRisk = (after.risks ?? []).find(
    (r) => r.category === 'Contradictory Requirements' && /newsletter/i.test(r.title)
  );
  assert.equal(blogRisk?.status, 'Resolved', 'Blog contradiction must be Resolved');
  assert.equal(
    newsletterRisk?.status,
    'Needs Clarification',
    'Unrelated newsletter contradiction must remain Needs Clarification'
  );
  assert.ok(
    after.unclearRequirements.some((u) => /newsletter/i.test(u.title)),
    'Unrelated newsletter must remain Unclear'
  );
  assert.ok(
    !after.unclearRequirements.some((u) => /blog/i.test(u.title)),
    'Resolved blog must no longer be Unclear'
  );
});

test('CD-06: Multi-round clarification history preserves stable IDs, Round 1 blog exclusion, and Round 2 budget decision', () => {
  const round0 = runSimulatedPipeline(BLOG_CONTRADICTION_REQUEST, buildSimulatedBlogExtraction());
  const blogQ = round0.clientQuestions.find((q) => /blog/i.test(`${q.relatedTopic} ${q.question}`))!;
  const rawAns1: ClarificationAnswer = {
    questionId: blogQ.id,
    questionStableId: blogQ.stableId,
    decisionKey: blogQ.decisionKey,
    questionText: blogQ.question,
    relatedTopic: blogQ.relatedTopic,
    relatedRiskId: blogQ.relatedRiskId,
    relatedRiskStableIds: blogQ.relatedRiskStableIds,
    status: 'answered',
    answerText: 'The blog must be excluded from scope.',
    roundNumber: 1,
    updatedAt: '2026-12-13T10:20:00.000Z',
  };
  const ans1: ClarificationAnswer = { ...rawAns1, answerId: ensureStableAnswerId(rawAns1) };

  const round1 = runSimulatedPipeline(
    BLOG_CONTRADICTION_REQUEST,
    buildSimulatedBlogExtraction(),
    [ans1],
    round0
  );
  const blogExclR1 = round1.confirmedRequirements.find((c) => c.isExclusion && /blog/i.test(c.title))!;
  const budgetQ = round1.clientQuestions.find((q) => /budget/i.test(`${q.relatedTopic} ${q.question}`))!;
  assert.ok(budgetQ);

  const rawAns2: ClarificationAnswer = {
    questionId: budgetQ.id,
    questionStableId: budgetQ.stableId,
    decisionKey: budgetQ.decisionKey,
    questionText: budgetQ.question,
    relatedTopic: budgetQ.relatedTopic,
    status: 'answered',
    answerText: 'Approved budget is ₹1,50,000.',
    roundNumber: 2,
    updatedAt: '2026-12-13T10:25:00.000Z',
  };
  const ans2: ClarificationAnswer = { ...rawAns2, answerId: ensureStableAnswerId(rawAns2) };

  const round2 = runSimulatedPipeline(
    BLOG_CONTRADICTION_REQUEST,
    buildSimulatedBlogExtraction(),
    [ans1, ans2],
    round1
  );

  // Stable IDs preserved across rounds
  const blogExclR2 = round2.confirmedRequirements.find((c) => c.stableId === blogExclR1.stableId);
  assert.ok(blogExclR2, 'Round 1 blog exclusion must keep its stableId in Round 2');
  assert.equal(blogExclR2.historicalEvidence?.length, 2);

  // Round 2 budget confirmed and missing budget cleared
  assert.ok(round2.confirmedRequirements.some((c) => /1,50,000|budget/i.test(`${c.title} ${c.supportingQuote}`)));
  assert.equal(round2.missingInformation.length, 0);
  assert.equal(round2.readinessScore.score, 100);

  // Clarification trace preserves BOTH rounds cleanly
  assert.equal(round2.clarificationTrace?.length, 2);
  const tr1 = round2.clarificationTrace!.find((t) => t.questionId === blogQ.id);
  const tr2 = round2.clarificationTrace!.find((t) => t.questionId === budgetQ.id);
  assert.ok(tr1?.linkedRequirementIds?.includes(blogExclR2.id));
  assert.ok(tr1?.linkedRiskIds?.length === 1);
  assert.ok((tr2?.linkedRequirementIds?.length ?? 0) >= 1);
});

test('CD-07: Bakery payment clarification questions consolidate true duplicates while keeping payment_methods, payment_provider, and ecommerce_platform distinct', () => {
  const rawQuestions: ClientQuestion[] = [
    {
      id: 'Q1',
      question: 'Which payment processors do you prefer to use for your online ordering system?',
      priority: 'High',
      relatedItemIds: ['M1'],
      relatedTopic: 'Features & Functionality',
      whyItMatters: 'Payment processor choice impacts checkout integration.',
      sourceType: 'requirement',
    },
    {
      id: 'Q2',
      question: 'Have you considered which payment processors you would like to integrate?',
      priority: 'High',
      relatedItemIds: ['R1'],
      relatedRiskId: 'R1',
      relatedTopic: 'Dependency Risks: Missing Payment Integration Strategy',
      whyItMatters: 'Unselected payment gateway blocks checkout engineering.',
      sourceType: 'risk',
    },
    {
      id: 'Q3',
      question: 'Which payment methods should customers be able to use (e.g., UPI, cards, Cash on Delivery)?',
      priority: 'High',
      relatedItemIds: ['M2'],
      relatedTopic: 'Payment Gateway',
      whyItMatters: 'Determines supported customer checkout options.',
      sourceType: 'requirement',
    },
    {
      id: 'Q4',
      question: 'What accepted payment methods (such as UPI or Cash on Delivery) do you want on the bakery site?',
      priority: 'Medium',
      relatedItemIds: ['M2'],
      relatedTopic: 'Checkout Payments',
      whyItMatters: 'Needed to design checkout options.',
      sourceType: 'requirement',
    },
    {
      id: 'Q5',
      question: 'Which e-commerce platform or technology stack should be used (for example Shopify, WooCommerce, or a custom build)?',
      priority: 'High',
      relatedItemIds: ['M3'],
      relatedTopic: 'E-Commerce Platform Selection',
      whyItMatters: 'Platform selection shapes hosting and storefront architecture.',
      sourceType: 'requirement',
    },
  ];

  assert.equal(classifyQuestionDecisionKey(rawQuestions[0]), 'decision:payment_provider');
  assert.equal(classifyQuestionDecisionKey(rawQuestions[1]), 'decision:payment_provider');
  assert.equal(classifyQuestionDecisionKey(rawQuestions[2]), 'decision:payment_methods');
  assert.equal(classifyQuestionDecisionKey(rawQuestions[3]), 'decision:payment_methods');
  assert.equal(classifyQuestionDecisionKey(rawQuestions[4]), 'decision:ecommerce_platform');

  const deduped = deduplicateClientQuestions(rawQuestions);
  assert.equal(
    deduped.length,
    3,
    `Expected exactly 3 distinct questions (payment_provider, payment_methods, ecommerce_platform), got: ${JSON.stringify(
      deduped.map((q) => ({ id: q.id, key: q.decisionKey, q: q.question }))
    )}`
  );
  const keys = new Set(deduped.map((q) => q.decisionKey));
  assert.ok(keys.has('decision:payment_provider'));
  assert.ok(keys.has('decision:payment_methods'));
  assert.ok(keys.has('decision:ecommerce_platform'));
});

test('CD-08: Identical/equivalent privacy constraints are deduplicated in confirmedRequirements and constraints while preserving verified evidence and distinct privacy targets', () => {
  const originalRequest =
    'Build a library app with book search. Do not collect location or contacts. Do not store Aadhaar numbers. Do not store card details.';

  const rawAnalysis: BriefAnalysis = {
    projectTitle: 'Library App Brief',
    projectOverview: 'Library web portal with strict privacy constraints.',
    originalRequest,
    objectives: ['Enable book search with strict data privacy'],
    confirmedRequirements: [
      {
        id: 'C1',
        title: 'Book Search',
        description: 'Allow users to search books.',
        category: 'Features & Functionality',
        supportingQuote: 'book search',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'book search',
          matchedText: 'book search',
          startOffset: 23,
          endOffset: 34,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: false,
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C2',
        title: 'Exclude Location Data',
        description: 'Do not collect location data.',
        category: 'Tech & Hosting',
        supportingQuote: 'Do not collect location or contacts',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'Do not collect location or contacts',
          matchedText: 'Do not collect location or contacts',
          startOffset: 36,
          endOffset: 71,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: true,
        constraintKind: 'constraint',
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C3',
        title: 'Exclude Contact Information',
        description: 'Do not collect contact information.',
        category: 'Tech & Hosting',
        supportingQuote: 'Do not collect location or contacts',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'Do not collect location or contacts',
          matchedText: 'Do not collect location or contacts',
          startOffset: 36,
          endOffset: 71,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: true,
        constraintKind: 'constraint',
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C4',
        title: 'Privacy / data constraint: Do not store card details',
        description: 'Do not store card details.',
        category: 'Tech & Hosting',
        supportingQuote: 'Do not store card details',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'Do not store card details',
          matchedText: 'Do not store card details',
          startOffset: 103,
          endOffset: 128,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: true,
        constraintKind: 'constraint',
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C5',
        title: 'Exclude Card Details Storage',
        description: 'Duplicate card details privacy constraint.',
        category: 'Tech & Hosting',
        supportingQuote: 'Do not store card details.',
        quoteVerification: {
          matchType: 'normalized',
          originalQuote: 'Do not store card details.',
          matchedText: 'Do not store card details.',
          startOffset: 103,
          endOffset: 129,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: true,
        constraintKind: 'constraint',
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C6',
        title: 'Exclude Aadhaar Storage',
        description: 'Do not store Aadhaar numbers.',
        category: 'Tech & Hosting',
        supportingQuote: 'Do not store Aadhaar numbers',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'Do not store Aadhaar numbers',
          matchedText: 'Do not store Aadhaar numbers',
          startOffset: 73,
          endOffset: 101,
          source: 'original_request',
          sourceId: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: true,
        constraintKind: 'constraint',
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    clientQuestions: [],
    deliverables: [],
    constraints: [
      'Must not collect location data.',
      'Must not collect contact information.',
      'Must not store Aadhaar numbers.',
      'Constraint: Exclude Contact Information ("Do not collect location or contacts")',
      'Must not store card details.',
      'Constraint: Privacy / data constraint: Do not store card details ("Do not store card details")',
    ],
    pendingDecisions: [],
    readinessScore: {
      score: 100,
      statusLabel: 'Ready for Scoping',
      statusBand: 'high',
      confirmedCount: 6,
      unclearCount: 0,
      missingCount: 0,
      totalCount: 6,
      formulaText: '100%',
      disclaimer: 'Test',
    },
    recommendedNextSteps: [],
    risks: [],
    analysisMode: 'gemini-live',
    modelUsed: 'gemini-3.1-flash-lite',
    reviewStatus: 'ai-draft',
    analyzedAt: '2026-12-13T10:30:00.000Z',
    validationWarnings: [],
    trustGateSummary: {
      gate1SchemaValid: true,
      gate2ExactMatches: 5,
      gate2NormalizedMatches: 1,
      gate2UnverifiedCount: 0,
      gate3DowngradedCount: 0,
      gate3ExclusionsDetected: 5,
      gate4Ran: true,
      gate4PassedCount: 6,
      gate4DowngradedCount: 0,
      modelCallsUsed: 1,
    },
  };

  const validated = validateCrossReferencesAndConsistency(rawAnalysis);

  // Duplicate card-details confirmed privacy constraint merged into 1, keeping exact-match verified evidence
  const cardReqs = validated.confirmedRequirements.filter((c) => /card/i.test(`${c.title} ${c.supportingQuote}`));
  assert.equal(cardReqs.length, 1, 'Duplicate card-details privacy constraints must merge into 1');
  assert.equal(cardReqs[0].quoteVerification.matchType, 'exact', 'Strongest verified quote must be preserved');

  // Distinct privacy constraints (location, contacts, Aadhaar, card details) all preserved
  assert.equal(validated.confirmedRequirements.length, 5, 'Book Search + 4 distinct privacy constraints must remain');
  assert.ok(validated.confirmedRequirements.some((c) => /location/i.test(c.title)));
  assert.ok(validated.confirmedRequirements.some((c) => /contact/i.test(c.title)));
  assert.ok(validated.confirmedRequirements.some((c) => /aadhaar/i.test(c.title)));

  // Constraints list has zero duplicate contact or card-details entries, and preserves quoted evidence on card details
  assert.equal(
    validated.constraints.filter((c) => /contact/i.test(c)).length,
    1,
    `Duplicate contact privacy constraint must be removed: ${JSON.stringify(validated.constraints)}`
  );
  const cardConstraints = validated.constraints.filter((c) => /card/i.test(c));
  assert.equal(
    cardConstraints.length,
    1,
    `Duplicate card-details privacy constraint must be removed: ${JSON.stringify(validated.constraints)}`
  );
  assert.match(
    cardConstraints[0],
    /"Do not store card details"/,
    'Deduplicated privacy constraint must preserve verbatim quoted evidence'
  );
});
