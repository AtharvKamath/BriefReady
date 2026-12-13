import type {
  AnalysisComparisonSummary,
  BriefAnalysis,
  ClarificationAnswer,
  ClientQuestion,
  ConfirmedRequirement,
  DeliverableItem,
  MissingInformation,
  UnclearRequirement,
} from './types.ts';
import {
  analyzeMixedStatementClauses,
  calculateReadinessScore,
  incorporateClarificationAnswers,
  isScheduledFutureContentDeliveryAnswer,
  reconcileDeliverables,
  reconcileWithAuthoritativePreviousRequirements,
  validateCrossReferencesAndConsistency,
  type PreviousQuestionRef,
  type PreviousRequirementRef,
  type QuestionIdContext,
} from './verification.ts';
import {
  analyzeRequestRuleBased,
  RULE_BASED_FALLBACK_LABEL,
} from './ruleBasedFallback.ts';
import {
  ensureStableAnswerId,
  mergeRiskQuestionsIntoClientQuestions,
  validateAndEnrichRisks,
  type PreviousRiskRef,
} from './riskDetection.ts';

export interface ClarificationProgress {
  total: number;
  answered: number;
  notDecided: number;
  skipped: number;
  remaining: number;
  completionPercent: number;
}

/**
 * Infers helpful quick-reply controls (Yes/No or relevant choices) where appropriate
 * while always keeping a free-text input available.
 */
export function inferQuestionInputMeta(question: ClientQuestion): {
  answerType: 'text' | 'yes_no' | 'choice';
  suggestedChoices: string[];
} {
  if (question.answerType && question.suggestedChoices) {
    return {
      answerType: question.answerType,
      suggestedChoices: question.suggestedChoices,
    };
  }

  const q = question.question.toLowerCase();

  // Contradiction / include vs exclude questions
  if (/\binclude[d]?\b.*\bexclude[d]?\b|\bexclude[d]?\b.*\binclude[d]?\b/.test(q)) {
    return {
      answerType: 'choice',
      suggestedChoices: ['Include in Version 1', 'Exclude from scope', 'Defer to Phase 2'],
    };
  }

  // Payment gateway questions
  if (/\bpayment\s*(?:gateway|provider|method)\b/.test(q)) {
    return {
      answerType: 'choice',
      suggestedChoices: ['Razorpay', 'Stripe', 'UPI / Cash on Delivery only', 'No online payment needed'],
    };
  }

  // Platform / device questions
  if (/\b(platforms?|ios|android|web\s+or\s+mobile)\b/.test(q)) {
    return {
      answerType: 'choice',
      suggestedChoices: ['Responsive Web only', 'Web + Android & iOS', 'Android only', 'iOS & Android'],
    };
  }

  // Yes/No questions
  if (/^(should|do\s+you|is\s+|are\s+|will\s+you|would\s+you|must\s+)/i.test(q.trim())) {
    if (!/\b(which|what|who|when|how\s+many|where)\b/.test(q)) {
      return {
        answerType: 'yes_no',
        suggestedChoices: ['Yes', 'No'],
      };
    }
  }

  return {
    answerType: 'text',
    suggestedChoices: [],
  };
}

/**
 * Computes clarification workspace completion statistics.
 * Only genuinely answered questions count as answered; "Not decided yet" and "Skipped" are tracked separately.
 */
export function computeClarificationProgress(
  questions: ClientQuestion[],
  answersMap: Record<string, ClarificationAnswer>
): ClarificationProgress {
  const total = questions.length;
  let answered = 0;
  let notDecided = 0;
  let skipped = 0;

  const allEntries = Object.values(answersMap);
  for (const q of questions) {
    const entry =
      answersMap[q.id] ??
      (q.stableId ? allEntries.find((a) => a.questionStableId === q.stableId) : undefined);
    if (!entry) continue;
    if (entry.status === 'answered' && entry.answerText.trim().length > 0) {
      answered++;
    } else if (entry.status === 'not_decided') {
      notDecided++;
    } else if (entry.status === 'skipped') {
      skipped++;
    }
  }

  const remaining = Math.max(0, total - answered - notDecided - skipped);
  const completionPercent = total === 0 ? 0 : Math.round((answered / total) * 100);

  return {
    total,
    answered,
    notDecided,
    skipped,
    remaining,
    completionPercent,
  };
}

function reqMatchKey(item: { stableId?: string; title: string }): string {
  return item.stableId ? `stable:${item.stableId}` : `title:${item.title.trim().toLowerCase()}`;
}

/**
 * Merges prior-round clarification answers with the current round's answers,
 * retaining previously answered decisions across multi-round regenerations while
 * letting newer answers for the same question/topic take precedence.
 */
export function mergeMultiRoundAnswers(
  priorAnswers: ClarificationAnswer[] = [],
  currentAnswers: ClarificationAnswer[] = []
): ClarificationAnswer[] {
  const merged: ClarificationAnswer[] = [];
  const keyToIndex = new Map<string, number>();

  const makeKey = (a: ClarificationAnswer): string => {
    if (a.questionStableId && a.questionStableId.trim().length > 0) {
      return `qst:${a.questionStableId.trim()}`;
    }
    if (a.decisionKey && a.decisionKey.trim().length > 0) {
      return `dk:${a.decisionKey.trim().toLowerCase()}`;
    }
    const qNorm = a.questionText.trim().toLowerCase();
    return qNorm.length > 0 ? `q:${qNorm}` : `id:${a.questionId}`;
  };

  for (const rawAns of [...priorAnswers, ...currentAnswers]) {
    const ans: ClarificationAnswer = {
      ...rawAns,
      answerId: ensureStableAnswerId(rawAns),
    };
    const key = makeKey(ans);
    const existingIdx = keyToIndex.get(key);
    if (existingIdx !== undefined) {
      const existing = merged[existingIdx];
      // Do not let a skipped/not_decided entry overwrite an already-answered prior decision
      if (existing.status === 'answered' && ans.status !== 'answered') {
        continue;
      }
      merged[existingIdx] = ans;
    } else {
      keyToIndex.set(key, merged.length);
      merged.push(ans);
    }
  }

  return merged;
}

/**
 * Computes an honest before-and-after comparison between an earlier analysis and a regenerated analysis
 * using stable requirement IDs (with title fallback) across all requirement & risk categories.
 * Never inflates the readiness score; delta is exact (`updated - original`) and may be positive, zero, or negative.
 */
export function computeBeforeAfterComparison(
  previous: BriefAnalysis,
  updated: BriefAnalysis,
  answers: ClarificationAnswer[]
): AnalysisComparisonSummary {
  const prevConfirmedByKey = new Map(previous.confirmedRequirements.map((c) => [reqMatchKey(c), c]));
  const prevConfirmedTitleSet = new Set(
    previous.confirmedRequirements.map((c) => c.title.trim().toLowerCase())
  );
  const prevUnclearByKey = new Map(previous.unclearRequirements.map((u) => [reqMatchKey(u), u]));
  const prevAllKeySet = new Set<string>([
    ...previous.confirmedRequirements.map(reqMatchKey),
    ...previous.unclearRequirements.map(reqMatchKey),
    ...previous.missingInformation.map(reqMatchKey),
  ]);
  const prevAllTitleSet = new Set<string>([
    ...previous.confirmedRequirements.map((c) => c.title.trim().toLowerCase()),
    ...previous.unclearRequirements.map((u) => u.title.trim().toLowerCase()),
    ...previous.missingInformation.map((m) => m.title.trim().toLowerCase()),
  ]);

  const updatedConfirmedKeySet = new Set(updated.confirmedRequirements.map(reqMatchKey));
  const updatedConfirmedTitleSet = new Set(
    updated.confirmedRequirements.map((c) => c.title.trim().toLowerCase())
  );
  const updatedUnclearKeySet = new Set(updated.unclearRequirements.map(reqMatchKey));
  const updatedUnclearTitleSet = new Set(
    updated.unclearRequirements.map((u) => u.title.trim().toLowerCase())
  );

  const newlyConfirmed = updated.confirmedRequirements
    .filter(
      (c) =>
        !prevConfirmedByKey.has(reqMatchKey(c)) &&
        !prevConfirmedTitleSet.has(c.title.trim().toLowerCase())
    )
    .map((c) => `${c.id}: ${c.title}`)
    .slice(0, 12);

  const resolvedAmbiguities = previous.unclearRequirements
    .filter(
      (u) =>
        !updatedUnclearKeySet.has(reqMatchKey(u)) &&
        !updatedUnclearTitleSet.has(u.title.trim().toLowerCase())
    )
    .map((u) => u.title)
    .slice(0, 12);

  const newlyIntroduced = [
    ...updated.confirmedRequirements,
    ...updated.unclearRequirements,
  ]
    .filter(
      (item) =>
        !prevAllKeySet.has(reqMatchKey(item)) &&
        !prevAllTitleSet.has(item.title.trim().toLowerCase()) &&
        item.evidenceSource === 'clarification_answer'
    )
    .map((item) => `${item.id}: ${item.title}`)
    .slice(0, 12);

  const movedToUnclear = previous.confirmedRequirements
    .filter(
      (c) =>
        (updatedUnclearKeySet.has(reqMatchKey(c)) ||
          updatedUnclearTitleSet.has(c.title.trim().toLowerCase())) &&
        !updatedConfirmedKeySet.has(reqMatchKey(c))
    )
    .map((c) => c.title)
    .slice(0, 10);

  const prevExclusionSet = new Set(
    previous.confirmedRequirements
      .filter((c) => c.isExclusion)
      .map((c) => c.title.trim().toLowerCase())
  );
  const updatedExclusions = updated.confirmedRequirements.filter((c) => c.isExclusion);
  const updatedExclusionSet = new Set(
    updatedExclusions.map((c) => c.title.trim().toLowerCase())
  );
  const changedConstraints: string[] = [];
  for (const excl of updatedExclusions) {
    if (!prevExclusionSet.has(excl.title.trim().toLowerCase())) {
      changedConstraints.push(`Added constraint/exclusion: ${excl.title}`);
    }
  }
  for (const prevC of previous.confirmedRequirements.filter((c) => c.isExclusion)) {
    if (!updatedExclusionSet.has(prevC.title.trim().toLowerCase())) {
      changedConstraints.push(`Removed/changed constraint: ${prevC.title}`);
    }
  }

  const remainingMissing = updated.missingInformation.map((m) => m.title).slice(0, 12);

  const prevOpenRisks = (previous.risks ?? []).filter((r) => r.status !== 'Resolved');
  const prevRiskTitles = new Set((previous.risks ?? []).map((r) => r.title.trim().toLowerCase()));
  const updatedOpenRisks = (updated.risks ?? []).filter((r) => r.status !== 'Resolved');
  const resolvedRisks = (updated.risks ?? [])
    .filter((r) => r.status === 'Resolved')
    .map((r) => r.title);
  const resolvedContradictions = (updated.risks ?? [])
    .filter((r) => r.category === 'Contradictory Requirements' && r.status === 'Resolved')
    .map((r) => r.title);
  const newlyIdentifiedRisks = updatedOpenRisks
    .filter((r) => !prevRiskTitles.has(r.title.trim().toLowerCase()))
    .map((r) => r.title);

  // Detect changed or newly conflicting items
  const changedOrConflicting: string[] = [];
  for (const prevC of previous.confirmedRequirements) {
    if (
      !updatedConfirmedKeySet.has(reqMatchKey(prevC)) &&
      !updatedConfirmedTitleSet.has(prevC.title.trim().toLowerCase())
    ) {
      changedOrConflicting.push(`Re-evaluated from previous confirmed: ${prevC.title}`);
    }
  }
  for (const u of updated.unclearRequirements) {
    if (!prevUnclearByKey.has(reqMatchKey(u)) && u.downgradedFromConfirmed) {
      changedOrConflicting.push(`Moved to unclear: ${u.title}`);
    }
  }
  for (const r of updatedOpenRisks) {
    if (r.category === 'Contradictory Requirements') {
      changedOrConflicting.push(`Active conflict: ${r.title}`);
    }
  }

  const answeredQuestionCount = answers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length > 0
  ).length;
  const notDecidedCount = answers.filter((a) => a.status === 'not_decided').length;
  const skippedCount = answers.filter((a) => a.status === 'skipped').length;

  return {
    originalReadinessScore: previous.readinessScore.score,
    updatedReadinessScore: updated.readinessScore.score,
    readinessDelta: updated.readinessScore.score - previous.readinessScore.score,
    originalCounts: {
      confirmed: previous.confirmedRequirements.length,
      unclear: previous.unclearRequirements.length,
      missing: previous.missingInformation.length,
      openRisks: prevOpenRisks.length,
    },
    updatedCounts: {
      confirmed: updated.confirmedRequirements.length,
      unclear: updated.unclearRequirements.length,
      missing: updated.missingInformation.length,
      openRisks: updatedOpenRisks.length,
    },
    answeredQuestionCount,
    notDecidedCount,
    skippedCount,
    newlyConfirmed,
    resolvedAmbiguities,
    newlyIntroduced,
    remainingMissing,
    movedToUnclear,
    changedConstraints: changedConstraints.slice(0, 10),
    resolvedContradictions,
    changedOrConflicting: Array.from(new Set(changedOrConflicting)).slice(0, 10),
    newlyIdentifiedRisks: newlyIdentifiedRisks.slice(0, 10),
    resolvedRisks,
  };
}

/**
 * Deterministic rule-based re-analysis fallback used ONLY when Gemini AI is unavailable
 * during `POST /api/reanalyze`.
 *
 * Guarantees:
 * - Preserves originalRequest verbatim.
 * - Retains prior-round answers across multi-round clarifications.
 * - Never treats "not_decided", "skipped", or vague free-text answers as confirmed requirements.
 * - Labels every clarification-derived item with `evidenceSource: 'clarification_answer'`.
 * - Resolves matching unclear/missing/contradiction items honestly and recomputes readiness & risks.
 */
export function reanalyzeRequestRuleBased(params: {
  originalRequest: string;
  answers: ClarificationAnswer[];
  priorAnswers?: ClarificationAnswer[];
  previousRequirements?: PreviousRequirementRef[];
  previousRisks?: PreviousRiskRef[];
  previousQuestions?: PreviousQuestionRef[];
  nextQuestionNumber?: number;
  usedQuestionIds?: string[];
  clarificationRound: number;
  fallbackReason: string;
}): BriefAnalysis {
  const {
    originalRequest,
    answers,
    priorAnswers = [],
    previousRequirements = [],
    previousRisks = [],
    previousQuestions = [],
    nextQuestionNumber,
    usedQuestionIds = [],
    clarificationRound,
    fallbackReason,
  } = params;

  const base = analyzeRequestRuleBased(originalRequest, fallbackReason);
  const allAnswers = mergeMultiRoundAnswers(priorAnswers, answers);

  const incorporated = incorporateClarificationAnswers({
    originalRequest,
    confirmedRequirements: base.confirmedRequirements,
    unclearRequirements: base.unclearRequirements,
    missingInformation: base.missingInformation,
    clarificationAnswers: allAnswers,
  });

  const reconciled = reconcileWithAuthoritativePreviousRequirements({
    originalRequest,
    previousRequirements,
    confirmedRequirements: incorporated.confirmedRequirements,
    unclearRequirements: incorporated.unclearRequirements,
    missingInformation: incorporated.missingInformation,
    clarificationAnswers: allAnswers,
  });

  const indexedConfirmed: ConfirmedRequirement[] = reconciled.confirmedRequirements.map(
    (c, idx) => ({ ...c, id: `C${idx + 1}` })
  );
  const indexedUnclear: UnclearRequirement[] = reconciled.unclearRequirements.map((u, idx) => ({
    ...u,
    id: `U${idx + 1}`,
  }));
  const indexedMissing: MissingInformation[] = reconciled.missingInformation.map((m, idx) => ({
    ...m,
    id: `M${idx + 1}`,
  }));

  // Reassess risks with the merged multi-round clarification answers and final requirement lists
  const risks = validateAndEnrichRisks({
    originalRequest,
    confirmedRequirements: indexedConfirmed,
    unclearRequirements: indexedUnclear,
    missingInformation: indexedMissing,
    clarificationAnswers: allAnswers,
    previousRisks,
  });

  // Rebuild remaining open client questions (excluding decisively answered ones)
  const submittedAnswers = allAnswers.filter(
    (a) => a.status === 'answered' && a.answerText.trim().length > 0
  );
  const answeredStableIds = new Set(
    submittedAnswers.map((a) => a.questionStableId).filter((s): s is string => Boolean(s))
  );
  const answeredDecisionKeys = new Set(
    submittedAnswers.map((a) => a.decisionKey).filter((s): s is string => Boolean(s))
  );
  const answeredQuestionTexts = new Set(
    submittedAnswers.map((a) => a.questionText.trim().toLowerCase())
  );

  const openQuestions: ClientQuestion[] = [...reconciled.preservedQuestions];

  for (const m of indexedMissing) {
    openQuestions.push({
      id: 'Q_TMP',
      question: m.suggestedQuestion,
      priority: m.priority,
      relatedItemIds: [m.id],
      relatedRequirementStableIds: m.stableId ? [m.stableId] : undefined,
      relatedTopic: m.title,
      whyItMatters: m.whyItMatters,
      sourceType: 'requirement',
    });
  }
  for (const u of indexedUnclear) {
    openQuestions.push({
      id: 'Q_TMP',
      question: u.suggestedQuestion,
      priority: u.cueTags?.includes('Conflicting instructions') ? 'High' : 'Medium',
      relatedItemIds: [u.id],
      relatedRequirementStableIds: u.stableId ? [u.stableId] : undefined,
      relatedTopic: u.title,
      whyItMatters: u.explanation,
      sourceType: 'requirement',
    });
  }

  // Keep any skipped / not_decided questions visible so user can come back to them
  for (const ans of allAnswers) {
    if (ans.status !== 'not_decided' && ans.status !== 'skipped') continue;
    if (ans.questionStableId && answeredStableIds.has(ans.questionStableId)) continue;
    if (ans.decisionKey && answeredDecisionKeys.has(ans.decisionKey)) continue;
    if (answeredQuestionTexts.has(ans.questionText.trim().toLowerCase())) continue;

    openQuestions.push({
      id: ans.questionId,
      stableId: ans.questionStableId,
      decisionKey: ans.decisionKey,
      question: ans.questionText,
      priority: 'Medium',
      relatedItemIds: [],
      relatedTopic: ans.relatedTopic,
      whyItMatters:
        ans.status === 'not_decided'
          ? 'Previously marked "Not decided yet" — still requires client confirmation.'
          : 'Previously skipped — remains open for client confirmation.',
      sourceType: 'requirement',
    });
  }

  const questionIdContext: QuestionIdContext = {
    previousQuestions,
    usedQuestionIds: Array.from(
      new Set([
        ...usedQuestionIds,
        ...previousQuestions.map((q) => q.id),
        ...allAnswers.map((a) => a.questionId),
      ])
    ),
    nextQuestionNumber,
  };

  const exclusions = indexedConfirmed.filter((c) => c.isExclusion);
  const mergedQuestions = mergeRiskQuestionsIntoClientQuestions(
    openQuestions,
    risks,
    allAnswers,
    exclusions,
    questionIdContext
  );
  const deliverables: DeliverableItem[] = reconcileDeliverables(
    indexedConfirmed,
    base.deliverables,
    indexedUnclear,
    risks
  );
  const readinessScore = calculateReadinessScore(
    indexedConfirmed.length,
    indexedUnclear.length,
    indexedMissing.length
  );

  const addedConstraints = exclusions
    .filter((c) => c.evidenceSource === 'clarification_answer')
    .map((c) => `Clarified exclusion (${c.evidenceQuestionId ?? 'Q'}): ${c.title} ("${c.supportingQuote}")`);

  const missingReferenceNotes: string[] = [];
  const contentScheduleNotes: string[] = [];
  for (const ans of submittedAnswers) {
    const clauseAnalysis = analyzeMixedStatementClauses(ans.answerText);
    for (const refClause of clauseAnalysis.missingReferenceClauses) {
      missingReferenceNotes.push(
        `Reference note (${ans.questionId}): Client does not currently have example/reference material ("${refClause.text}").`
      );
    }
    if (isScheduledFutureContentDeliveryAnswer(ans)) {
      contentScheduleNotes.push(
        `Content delivery schedule (${ans.questionId}): "${ans.answerText.trim()}" (actual content remains pending delivery).`
      );
    }
  }

  const constraints = Array.from(
    new Set([
      ...base.constraints.filter((c) => !/no explicit quantitative constraints/i.test(c)),
      ...addedConstraints,
      ...missingReferenceNotes,
      ...contentScheduleNotes,
    ])
  );

  const clarificationSummary = submittedAnswers.map(
    (a) => `${a.questionId} (${a.relatedTopic}): ${a.answerText.trim()}`
  );

  const draft: BriefAnalysis = {
    ...base,
    confirmedRequirements: indexedConfirmed,
    unclearRequirements: indexedUnclear,
    missingInformation: indexedMissing,
    clientQuestions: mergedQuestions,
    deliverables,
    risks,
    riskAssessmentMode: 'rule-based-limited',
    clarificationRound,
    clarificationSummary,
    clarificationTrace: incorporated.clarificationTrace,
    appliedClarificationAnswers: allAnswers,
    constraints:
      constraints.length > 0
        ? constraints
        : ['No explicit quantitative constraints detected (Pending confirmation).'],
    pendingDecisions: [
      ...indexedMissing.map((m) => `${m.title} — not specified`),
      ...allAnswers
        .filter((a) => a.status === 'not_decided')
        .map((a) => `${a.relatedTopic} — marked "Not decided yet" by client`),
    ],
    readinessScore,
    fallbackLabel: RULE_BASED_FALLBACK_LABEL,
    analyzedAt: new Date().toISOString(),
  };

  return validateCrossReferencesAndConsistency(draft, previousRequirements, questionIdContext);
}
