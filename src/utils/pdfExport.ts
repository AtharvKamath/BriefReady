import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BriefAnalysis, ClarificationRoundSnapshot } from '../shared/types.ts';
import {
  buildReadinessDependencyDistinctionNote,
  formatBriefToMarkdown,
} from '../shared/verification.ts';

/**
 * Normalizes Unicode characters outside jsPDF's built-in WinAnsi (Latin-1) font range
 * into crisp, readable ASCII/Latin-1 equivalents so exported PDFs never contain garbled boxes.
 */
export function sanitizePdfText(input: string): string {
  if (!input) return '';
  return input
    .replace(/₹\s*/g, 'INR ')
    .replace(/€\s*/g, 'EUR ')
    .replace(/£\s*/g, 'GBP ')
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u2013\u2014]/g, ' - ')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Generates a clean, filesystem-safe filename in the format:
 * BriefReady_<ProjectName>_Project_Brief.pdf
 */
export function buildPdfFilename(projectTitle: string): string {
  const cleaned = sanitizePdfText(projectTitle || 'Untitled_Project')
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48)
    .replace(/^_+|_+$/g, '');

  const safeSlug = cleaned.length > 0 ? cleaned : 'Project';
  return `BriefReady_${safeSlug}_Project_Brief.pdf`;
}

export interface PdfExportModel {
  filename: string;
  exportedAtDisplay: string;
  projectTitle: string;
  projectOverview: string;
  analysisEngineLabel: string;
  reviewStatusLabel: string;
  originalRequest: string;
  objectives: string[];
  clarificationRound: number;
  clarificationSummary: string[];
  comparisonSummaryLine: string | null;
  readinessSummary: {
    score: number;
    statusLabel: string;
    confirmedCount: number;
    unclearCount: number;
    missingCount: number;
    totalCount: number;
    formulaText: string;
    disclaimer: string;
    implementationDependencyNote: string | null;
  };
  confirmedRows: Array<[string, string, string, string]>;
  exclusionRows: Array<[string, string, string]>;
  unclearRows: Array<[string, string, string, string]>;
  missingRows: Array<[string, string, string, string]>;
  riskRows: Array<[string, string, string, string, string]>;
  riskModeNote: string | null;
  deliverableRows: Array<[string, string, string, string]>;
  questionRows: Array<[string, string, string, string]>;
  constraints: string[];
  pendingDecisions: string[];
  recommendedNextSteps: string[];
  hasCustomBriefEdits: boolean;
  latestEditedBriefText: string | null;
  reviewerEditAppendix: {
    isIncremental: boolean;
    entries: Array<{ section: string; lines: string[] }>;
  } | null;
  disclaimerText: string;
}

/**
 * Extracts incremental reviewer edits/additions relative to the generated brief markdown
 * so the PDF can display a clean, non-redundant Reviewer-Edited Appendix preserving every
 * manual edit verbatim instead of duplicating all 13 structured sections.
 */
export function extractReviewerEditDelta(
  generatedMarkdown: string,
  customBriefText: string
): { isIncremental: boolean; entries: Array<{ section: string; lines: string[] }> } {
  const genLines = generatedMarkdown
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const genLineSet = new Set(genLines);

  const customRawLines = customBriefText.split(/\r?\n/);

  // Identify the last line index that still belongs to the generated Markdown template so
  // trailing reviewer notes appended at the end of the brief never inherit the final
  // template heading (such as "13. Scope-Risk & Contradiction Assessment").
  let lastGeneratedLineIdx = -1;
  for (let i = 0; i < customRawLines.length; i++) {
    const t = customRawLines[i].trim();
    if (t && genLineSet.has(t)) {
      lastGeneratedLineIdx = i;
    }
  }

  const EXPLICIT_REVIEWER_NOTE_RE =
    /^(?:[-*]\s*)?(?:\*\*)?(?:reviewer\s+note|review\s+note|manual\s+note|editor\s+note|additional\s+note|note\s+from\s+reviewer)\b/i;

  const entries: Array<{ section: string; lines: string[] }> = [];
  let currentSection = 'Reviewer Notes';
  let currentSectionIsCustomHeading = false;
  let unchangedCount = 0;
  let changedCount = 0;

  for (let idx = 0; idx < customRawLines.length; idx++) {
    const raw = customRawLines[idx];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      currentSection = headingMatch[1].replace(/\*\*(.+?)\*\*/g, '$1').trim();
      if (!genLineSet.has(trimmed)) {
        currentSectionIsCustomHeading = true;
        changedCount++;
        entries.push({ section: currentSection, lines: [] });
      } else {
        currentSectionIsCustomHeading = false;
        unchangedCount++;
      }
      continue;
    }

    if (genLineSet.has(trimmed)) {
      unchangedCount++;
      continue;
    }

    // Ignore auto-generated brief status/timestamp metadata lines that flip automatically on edit
    if (
      /^(?:[-*]\s*)?(?:\*\*)?Status:(?:\*\*)?\s*(?:AI Draft|User-Reviewed)/i.test(trimmed) ||
      /^(?:[-*]\s*)?(?:\*\*)?Generated:(?:\*\*)?\s*/i.test(trimmed)
    ) {
      unchangedCount++;
      continue;
    }

    changedCount++;
    const cleanLine = trimmed.replace(/\*\*(.+?)\*\*/g, '$1');
    const isStandaloneTrailingOrNote =
      !currentSectionIsCustomHeading &&
      (EXPLICIT_REVIEWER_NOTE_RE.test(trimmed) ||
        (lastGeneratedLineIdx !== -1 && idx > lastGeneratedLineIdx));
    const targetSection = isStandaloneTrailingOrNote ? 'Reviewer Notes' : currentSection;

    const existing = entries.find((e) => e.section === targetSection);
    if (existing) {
      existing.lines.push(cleanLine);
    } else {
      entries.push({ section: targetSection, lines: [cleanLine] });
    }
  }

  const nonEmptyEntries = entries.filter((e) => e.lines.length > 0);
  const overlapRatio = genLines.length > 0 ? unchangedCount / genLines.length : 0;
  const isIncremental =
    nonEmptyEntries.length > 0 && changedCount <= 25 && overlapRatio >= 0.55;

  return {
    isIncremental,
    entries: nonEmptyEntries,
  };
}

/**
 * Pure, unit-testable builder that prepares structured, sanitized PDF content
 * directly from the active BriefAnalysis and latest user-edited brief text.
 */
export function preparePdfExportModel(params: {
  analysis: BriefAnalysis;
  customBriefText: string | null;
  clarificationHistory?: ClarificationRoundSnapshot[];
  exportedAt?: Date;
}): PdfExportModel {
  const { analysis, customBriefText, clarificationHistory = [], exportedAt = new Date() } = params;
  const generatedMarkdown = formatBriefToMarkdown(analysis);
  const hasCustomBriefEdits =
    customBriefText !== null &&
    customBriefText.trim().length > 0 &&
    customBriefText.trim() !== generatedMarkdown.trim();
  const reviewerEditAppendix =
    hasCustomBriefEdits && customBriefText
      ? extractReviewerEditDelta(generatedMarkdown, customBriefText)
      : null;

  const positiveConfirmed = analysis.confirmedRequirements.filter((c) => !c.isExclusion);
  const explicitExclusions = analysis.confirmedRequirements.filter((c) => c.isExclusion);

  const formatSource = (source?: string, qId?: string) =>
    source === 'clarification_answer'
      ? `Clarification Answer${qId ? ` (${qId})` : ''}`
      : source === 'user_edited'
        ? 'User-Edited Content'
        : 'Original Client Request';

  const confirmedRows: Array<[string, string, string, string]> = positiveConfirmed.map((c) => {
    const src = c.evidenceSource ?? c.quoteVerification.source ?? 'original_request';
    const qId = c.evidenceQuestionId ?? c.quoteVerification.sourceQuestionId;
    const histBlock =
      c.historicalEvidence && c.historicalEvidence.length > 0
        ? `\nPrior conflict quotes: ${c.historicalEvidence.map((h) => `"${h.quote}"`).join(' vs ')}`
        : '';
    return [
      c.id,
      sanitizePdfText(`${c.title}\n${c.description}`),
      sanitizePdfText(c.category),
      sanitizePdfText(`[${formatSource(src, qId)}]\n"${c.supportingQuote}"${histBlock}`),
    ];
  });

  const exclusionRows: Array<[string, string, string]> = explicitExclusions.map((e) => {
    const src = e.evidenceSource ?? e.quoteVerification.source ?? 'original_request';
    const qId = e.evidenceQuestionId ?? e.quoteVerification.sourceQuestionId;
    const histBlock =
      e.historicalEvidence && e.historicalEvidence.length > 0
        ? `\nPrior conflict quotes: ${e.historicalEvidence.map((h) => `"${h.quote}"`).join(' vs ')}`
        : '';
    return [
      `${e.id} (${e.constraintKind === 'constraint' ? 'Constraint' : 'Excluded'})`,
      sanitizePdfText(e.title),
      sanitizePdfText(`[${formatSource(src, qId)}] "${e.supportingQuote}"${histBlock}`),
    ];
  });

  const unclearRows: Array<[string, string, string, string]> = analysis.unclearRequirements.map(
    (u) => {
      const src = u.evidenceSource ?? u.quoteVerification.source ?? 'original_request';
      const qId = u.evidenceQuestionId ?? u.quoteVerification.sourceQuestionId;
      return [
        u.id,
        sanitizePdfText(u.title),
        sanitizePdfText(u.explanation),
        sanitizePdfText(
          u.quoteVerification.matchType === 'unverified'
            ? `[Unverified quote] "${u.supportingQuote}"`
            : `[${formatSource(src, qId)}] "${u.supportingQuote}"`
        ),
      ];
    }
  );

  const missingRows: Array<[string, string, string, string]> = analysis.missingInformation.map(
    (m) => [
      m.id,
      sanitizePdfText(`${m.priority} Priority`),
      sanitizePdfText(`${m.title} (${m.category})`),
      sanitizePdfText(`${m.whyItMatters}\nSuggested Q: ${m.suggestedQuestion}`),
    ]
  );

  const risks = analysis.risks ?? [];
  const riskRows: Array<[string, string, string, string, string]> = risks.map((r) => {
    const statusDisplay =
      r.dependencyState === 'decision_resolved_dependency_pending'
        ? /merchant|onboarding/i.test(r.outstandingDependencyNote ?? '')
          ? 'Open (Gateway Selected - Onboarding Pending)'
          : /platform/i.test(r.outstandingDependencyNote ?? '')
            ? 'Open (Partial Decision - Platform Pending)'
            : 'Open (Schedule Confirmed - Dependency Pending)'
        : r.status;
    return [
      r.id,
      sanitizePdfText(`${r.severity}\n${statusDisplay}`),
      sanitizePdfText(
        `${r.category}\n${r.title}${
          r.relatedRequirementIds && r.relatedRequirementIds.length > 0
            ? `\nLinked: ${r.relatedRequirementIds.join(', ')}`
            : ''
        }`
      ),
      sanitizePdfText(
        `${r.explanation}${
          r.originalExplanation && r.originalExplanation !== r.explanation
            ? `\nOriginal context: ${r.originalExplanation}`
            : ''
        }\nImpact: ${r.potentialImpact}\nResolution: ${r.recommendedResolution}${
          r.resolutionNote ? `\nConfirmed Decision: ${r.resolutionNote}` : ''
        }${
          r.outstandingDependencyNote
            ? `\nOutstanding Dependency: ${r.outstandingDependencyNote.replace(/^Outstanding implementation dependency:\s*/i, '').trim()}`
            : ''
        }`
      ),
      sanitizePdfText(
        r.supportingEvidence
          .map((ev) => `[${formatSource(ev.source, ev.sourceQuestionId)}] "${ev.quote}"`)
          .join('\n')
      ),
    ];
  });

  const deliverableRows: Array<[string, string, string, string]> = analysis.deliverables.map(
    (d) => [
      d.checked ? '[x]' : '[ ]',
      d.status === 'confirmed'
        ? d.linkedRequirementIds.length > 0
          ? `Confirmed (${d.linkedRequirementIds.join(', ')})`
          : 'Confirmed'
        : 'Proposed (Pending)',
      sanitizePdfText(d.name),
      sanitizePdfText(
        d.supportingEvidence
          ? `${d.description}\nEvidence [${formatSource(d.evidenceSource, d.evidenceQuestionId)}]: "${d.supportingEvidence}"`
          : d.description
      ),
    ]
  );

  const questionRows: Array<[string, string, string, string]> = analysis.clientQuestions.map(
    (q) => [
      sanitizePdfText(q.id),
      sanitizePdfText(q.priority),
      sanitizePdfText(q.question),
      sanitizePdfText(`${q.relatedTopic} - ${q.whyItMatters}`),
    ]
  );

  // Build clarification summary lines from clarificationTrace, analysis summary, or history
  const clarificationSummary: string[] =
    analysis.clarificationTrace && analysis.clarificationTrace.length > 0
      ? analysis.clarificationTrace.map((tr) => {
          const targets = [
            ...(tr.linkedRequirementIds ?? []),
            ...(tr.linkedRiskIds ?? []),
          ];
          return sanitizePdfText(
            `${tr.questionId} (${tr.relatedTopic}) [${tr.outcome.toUpperCase()}]: ${
              tr.answerText || tr.note
            }${targets.length > 0 ? ` -> ${targets.join(', ')}` : ''}`
          );
        })
      : analysis.clarificationSummary && analysis.clarificationSummary.length > 0
        ? analysis.clarificationSummary.map(sanitizePdfText)
        : clarificationHistory.flatMap((round) =>
            round.answers
              .filter((a) => a.status === 'answered' && a.answerText.trim().length > 0)
              .map((a) =>
                sanitizePdfText(
                  `Round ${round.roundNumber} - ${a.questionId} (${a.relatedTopic}): ${a.answerText}`
                )
              )
          );

  const comp = analysis.comparisonFromPrevious;
  const comparisonSummaryLine = comp
    ? sanitizePdfText(
        `Readiness Score changed from ${comp.originalReadinessScore}% to ${comp.updatedReadinessScore}% (${
          comp.readinessDelta >= 0 ? `+${comp.readinessDelta}` : comp.readinessDelta
        }%). Confirmed: ${comp.originalCounts.confirmed} -> ${comp.updatedCounts.confirmed}, Unclear: ${comp.originalCounts.unclear} -> ${comp.updatedCounts.unclear}, Missing: ${comp.originalCounts.missing} -> ${comp.updatedCounts.missing}, Open Risks: ${comp.originalCounts.openRisks} -> ${comp.updatedCounts.openRisks}.`
      )
    : null;

  const analysisEngineLabel =
    analysis.analysisMode === 'rule-based-fallback'
      ? sanitizePdfText(analysis.fallbackLabel ?? 'Rule-Based Analysis - Gemini AI Unavailable')
      : sanitizePdfText(`Live Gemini AI (${analysis.modelUsed})`);

  const exportedAtDisplay = exportedAt.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return {
    filename: buildPdfFilename(analysis.projectTitle),
    exportedAtDisplay: sanitizePdfText(exportedAtDisplay),
    projectTitle: sanitizePdfText(analysis.projectTitle),
    projectOverview: sanitizePdfText(analysis.projectOverview),
    analysisEngineLabel,
    reviewStatusLabel:
      hasCustomBriefEdits || analysis.reviewStatus === 'user-reviewed'
        ? 'User-Reviewed & Edited Draft'
        : 'AI-Generated Draft (Verify with Client)',
    originalRequest: sanitizePdfText(analysis.originalRequest),
    objectives: analysis.objectives.map(sanitizePdfText),
    clarificationRound: analysis.clarificationRound ?? clarificationHistory.length,
    clarificationSummary,
    comparisonSummaryLine,
    readinessSummary: {
      score: analysis.readinessScore.score,
      statusLabel: sanitizePdfText(analysis.readinessScore.statusLabel),
      confirmedCount: analysis.readinessScore.confirmedCount,
      unclearCount: analysis.readinessScore.unclearCount,
      missingCount: analysis.readinessScore.missingCount,
      totalCount: analysis.readinessScore.totalCount,
      formulaText: sanitizePdfText(analysis.readinessScore.formulaText),
      disclaimer: sanitizePdfText(analysis.readinessScore.disclaimer),
      implementationDependencyNote: (() => {
        const note = buildReadinessDependencyDistinctionNote(analysis);
        return note ? sanitizePdfText(note) : null;
      })(),
    },
    confirmedRows,
    exclusionRows,
    unclearRows,
    missingRows,
    riskRows,
    riskModeNote:
      analysis.riskAssessmentMode === 'rule-based-limited'
        ? 'Limited Rule-Based Risk Assessment (Gemini AI was unavailable during this run).'
        : null,
    deliverableRows,
    questionRows,
    constraints: analysis.constraints.map(sanitizePdfText),
    pendingDecisions: analysis.pendingDecisions.map(sanitizePdfText),
    recommendedNextSteps: analysis.recommendedNextSteps.map(sanitizePdfText),
    hasCustomBriefEdits,
    latestEditedBriefText: hasCustomBriefEdits && customBriefText ? sanitizePdfText(customBriefText) : null,
    reviewerEditAppendix: reviewerEditAppendix
      ? {
          isIncremental: reviewerEditAppendix.isIncremental,
          entries: reviewerEditAppendix.entries.map((e) => ({
            section: sanitizePdfText(e.section),
            lines: e.lines.map(sanitizePdfText),
          })),
        }
      : null,
    disclaimerText:
      'Human Review Required: This Project Brief was prepared with BriefReady (Team NEXORA, CodeAstra India 2026). AI-assisted extraction and risk flags reduce misunderstandings but do not guarantee technical feasibility, cost accuracy, or legal compliance. Confirm all scope, exclusions, timeline, and budget decisions in writing with the client before starting development.',
  };
}

/**
 * Draws the original BriefReady brand emblem in crisp vector primitives (matching BrandLogo.tsx)
 * inside the PDF header banner without relying on external image requests.
 */
function drawBriefReadyLogoVector(doc: jsPDF, x: number, y: number, size: number): void {
  const s = size / 64;

  // Rounded dark badge border
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(20, 184, 166);
  doc.setLineWidth(0.5);
  doc.roundedRect(x, y, size, size, 12 * s, 12 * s, 'FD');

  // Document card
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(x + 15 * s, y + 12 * s, 26 * s, 36 * s, 3.5 * s, 3.5 * s, 'F');

  // Document text lines
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(2.6 * s);
  doc.line(x + 21 * s, y + 23 * s, x + 35 * s, y + 23 * s);
  doc.setDrawColor(100, 116, 139);
  doc.line(x + 21 * s, y + 30 * s, x + 33 * s, y + 30 * s);
  doc.setDrawColor(148, 163, 184);
  doc.line(x + 21 * s, y + 37 * s, x + 29 * s, y + 37 * s);

  // Teal verified checkmark badge
  doc.setFillColor(15, 118, 110);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.5 * s);
  doc.circle(x + 42 * s, y + 43 * s, 10.5 * s, 'FD');

  // White checkmark inside badge
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(2.4 * s);
  doc.line(x + 37.5 * s, y + 43.5 * s, x + 40.8 * s, y + 46.8 * s);
  doc.line(x + 40.8 * s, y + 46.8 * s, x + 47 * s, y + 39.8 * s);

  // Small teal sparkle dot at top-right
  doc.setFillColor(20, 184, 166);
  doc.circle(x + 49 * s, y + 15 * s, 2.2 * s, 'F');
}

/**
 * Builds a complete A4 Portrait jsPDF document for the given Project Brief.
 * Shared by both browser downloads and automated PDF binary verification.
 */
function buildProjectBriefPdfDoc(params: {
  analysis: BriefAnalysis;
  customBriefText: string | null;
  clarificationHistory?: ClarificationRoundSnapshot[];
  compress?: boolean;
}): { doc: jsPDF; model: PdfExportModel } {
  const model = preparePdfExportModel(params);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: params.compress ?? true,
  });

    const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
    const marginX = 16;
    const contentWidth = pageWidth - marginX * 2;
    const bottomSafeY = pageHeight - 18;

    const NAVY: [number, number, number] = [15, 23, 42];
    const TEAL: [number, number, number] = [15, 118, 110];
    const SLATE: [number, number, number] = [71, 85, 105];
    const LIGHT_BG: [number, number, number] = [248, 250, 252];

    let cursorY = 14;

    const ensureSpace = (neededHeight: number) => {
      if (cursorY + neededHeight > bottomSafeY) {
        doc.addPage();
        cursorY = 20;
      }
    };

    const drawSectionHeading = (num: string, title: string, minFollowHeight = 28) => {
      ensureSpace(minFollowHeight);
      doc.setFillColor(...TEAL);
      doc.rect(marginX, cursorY, 2.5, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...NAVY);
      doc.text(`${num}. ${title}`, marginX + 5, cursorY + 4.7);
      cursorY += 11;
    };

    const estimateTableStartSpace = (
      rows: string[][],
      colWidths: number[],
      fontSize = 7.8
    ): number => {
      if (rows.length === 0) return 24;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fontSize);
      const firstRow = rows[0];
      let maxLines = 1;
      for (let i = 0; i < firstRow.length; i++) {
        const w = Math.max(10, (colWidths[i] ?? 40) - 5);
        const wrapped = doc.splitTextToSize(firstRow[i] || '', w);
        if (wrapped.length > maxLines) maxLines = wrapped.length;
      }
      const lineHeight = fontSize * 0.45;
      const firstRowH = maxLines * lineHeight + 7;
      const headingAndHeaderH = 24;
      return Math.min(bottomSafeY - 24, headingAndHeaderH + firstRowH);
    };

    const drawParagraph = (text: string, opts?: { italic?: boolean; bold?: boolean; fontSize?: number; color?: [number, number, number] }) => {
      const fontSize = opts?.fontSize ?? 9.2;
      doc.setFont('helvetica', opts?.bold ? 'bold' : opts?.italic ? 'italic' : 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(...(opts?.color ?? [30, 41, 59]));
      const lines = doc.splitTextToSize(text, contentWidth - 10);
      const lineHeight = fontSize * 0.46;

      for (const line of lines) {
        ensureSpace(lineHeight + 2);
        doc.text(line, marginX, cursorY);
        cursorY += lineHeight;
      }
      cursorY += 2.5;
    };

    const drawBulletList = (items: string[]) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(30, 41, 59);
      const lineHeight = 4.4;
      for (const item of items) {
        const cleanItem = item.replace(/^\s*(?:[-*•]\s+)+/, '').trim();
        const wrapped = doc.splitTextToSize(`- ${cleanItem}`, contentWidth - 12);
        ensureSpace(wrapped.length * lineHeight + 1.5);
        for (const line of wrapped) {
          doc.text(line, marginX + 2, cursorY);
          cursorY += lineHeight;
        }
        cursorY += 1;
      }
      cursorY += 2;
    };

    // Keeps subheadings like "Known Constraints:" and "Pending Decisions:" attached to at least their first item
    const drawSubheadingWithBullets = (label: string, items: string[]) => {
      if (items.length === 0) return;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      const cleanFirst = items[0].replace(/^\s*(?:[-*•]\s+)+/, '').trim();
      const firstWrapped = doc.splitTextToSize(`- ${cleanFirst}`, contentWidth - 12);
      const neededHeight = 8 + firstWrapped.length * 4.4 + 4;
      ensureSpace(neededHeight);
      drawParagraph(label, { bold: true, fontSize: 9.5, color: NAVY });
      drawBulletList(items);
    };

    // ==================================================
    // BRANDED HEADER BANNER (Page 1)
    // ==================================================
    doc.setFillColor(...NAVY);
    doc.roundedRect(marginX, cursorY, contentWidth, 34, 3, 3, 'F');

    drawBriefReadyLogoVector(doc, marginX + 5, cursorY + 5, 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text('BriefReady', marginX + 24, cursorY + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 226, 213);
    doc.text('AI-Powered Project Requirement Clarification System', marginX + 24, cursorY + 16.5);

    // Readiness Pill on right of banner
    doc.setFillColor(...TEAL);
    doc.roundedRect(pageWidth - marginX - 38, cursorY + 5, 33, 15, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text(`${model.readinessSummary.score}/100`, pageWidth - marginX - 21.5, cursorY + 11.5, {
      align: 'center',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text('Readiness Score', pageWidth - marginX - 21.5, cursorY + 16.5, { align: 'center' });

    // Metadata strip inside banner bottom
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Export Date: ${model.exportedAtDisplay}  |  Status: ${model.reviewStatusLabel}  |  Engine: ${model.analysisEngineLabel}`,
      marginX + 5,
      cursorY + 29
    );

    cursorY += 40;

    // Document Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(...NAVY);
    const titleLines = doc.splitTextToSize(model.projectTitle, contentWidth);
    doc.text(titleLines, marginX, cursorY);
    cursorY += titleLines.length * 6.2 + 3;

    // 1. Project Overview & Objectives
    drawSectionHeading('1', 'Project Overview & Objectives');
    drawParagraph(model.projectOverview);
    if (model.objectives.length > 0) {
      drawBulletList(model.objectives);
    }

    // 2. Original Client Request
    drawSectionHeading('2', 'Original Client Request (Preserved Verbatim)');
    const reqLines = doc.splitTextToSize(model.originalRequest, contentWidth - 8);
    const reqBoxH = Math.min(reqLines.length * 4.3 + 7, 110);
    if (reqLines.length * 4.3 + 7 <= 110) {
      ensureSpace(reqBoxH + 4);
      doc.setFillColor(...LIGHT_BG);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(marginX, cursorY, contentWidth, reqBoxH, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(reqLines, marginX + 4, cursorY + 5.5);
      cursorY += reqBoxH + 5;
    } else {
      drawParagraph(model.originalRequest, { fontSize: 9 });
    }

    // 3. Clarification Summary (when present)
    let sectionNum = 3;
    if (model.clarificationSummary.length > 0) {
      drawSectionHeading(
        String(sectionNum++),
        `Clarification Summary (Round ${model.clarificationRound || 1})`
      );
      if (model.comparisonSummaryLine) {
        drawParagraph(model.comparisonSummaryLine, { fontSize: 9, color: TEAL });
      }
      drawBulletList(model.clarificationSummary);
    }

    // Brief Readiness Summary
    drawSectionHeading(String(sectionNum++), 'Brief Readiness & Requirement Distribution');
    drawParagraph(
      `Score: ${model.readinessSummary.score} / 100 (${model.readinessSummary.statusLabel}) | Confirmed: ${model.readinessSummary.confirmedCount}, Unclear: ${model.readinessSummary.unclearCount}, Missing: ${model.readinessSummary.missingCount} (Total: ${model.readinessSummary.totalCount}).`,
      { fontSize: 9.5, color: NAVY }
    );
    drawParagraph(
      `Formula: ${model.readinessSummary.formulaText}. ${model.readinessSummary.disclaimer}`,
      { fontSize: 8.3, color: SLATE }
    );
    if (model.readinessSummary.implementationDependencyNote) {
      drawParagraph(
        `Implementation Dependency Note: ${model.readinessSummary.implementationDependencyNote}`,
        { fontSize: 8.6, color: [180, 83, 9] }
      );
    }

    const getLastAutoTableY = () => {
      const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
      return (last?.finalY ?? cursorY) + 7;
    };

    // Confirmed Requirements
    drawSectionHeading(
      String(sectionNum++),
      `Confirmed Requirements (${model.confirmedRows.length})`,
      estimateTableStartSpace(model.confirmedRows, [11, 66, 31, 70])
    );
    if (model.confirmedRows.length === 0) {
      drawParagraph('No unambiguously confirmed positive requirements identified yet.', {
        italic: true,
        color: SLATE,
      });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['ID', 'Requirement & Details', 'Category', 'Verified Supporting Evidence']],
        body: model.confirmedRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: TEAL, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        columnStyles: {
          0: { cellWidth: 11, fontStyle: 'bold' },
          1: { cellWidth: 66 },
          2: { cellWidth: 31 },
          3: { cellWidth: 70 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Explicit Exclusions & Privacy Constraints
    drawSectionHeading(
      String(sectionNum++),
      `Explicit Exclusions & Confirmed Constraints (${model.exclusionRows.length})`,
      estimateTableStartSpace(model.exclusionRows, [30, 68, 80])
    );
    if (model.exclusionRows.length === 0) {
      drawParagraph('No explicit scope exclusions or privacy constraints stated.', {
        italic: true,
        color: SLATE,
      });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['ID / Type', 'Confirmed Exclusion or Constraint', 'Verified Evidence Quote']],
        body: model.exclusionRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        columnStyles: {
          0: { cellWidth: 30, fontStyle: 'bold' },
          1: { cellWidth: 68 },
          2: { cellWidth: 80 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Unclear Requirements
    drawSectionHeading(
      String(sectionNum++),
      `Unclear Requirements (${model.unclearRows.length})`,
      estimateTableStartSpace(model.unclearRows, [11, 44, 65, 58])
    );
    if (model.unclearRows.length === 0) {
      drawParagraph('No unclear requirements flagged.', { italic: true, color: SLATE });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['ID', 'Unclear Item', 'Why Clarification Is Needed', 'Supporting Quote']],
        body: model.unclearRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: [180, 83, 9], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        columnStyles: {
          0: { cellWidth: 11, fontStyle: 'bold' },
          1: { cellWidth: 44 },
          2: { cellWidth: 65 },
          3: { cellWidth: 58 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Missing Information
    drawSectionHeading(
      String(sectionNum++),
      `Missing Information (${model.missingRows.length})`,
      estimateTableStartSpace(model.missingRows, [11, 24, 53, 90])
    );
    if (model.missingRows.length === 0) {
      drawParagraph('No critical missing information flagged for this request.', {
        italic: true,
        color: SLATE,
      });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['ID', 'Priority', 'Missing Detail', 'Why It Matters & Suggested Question']],
        body: model.missingRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: [190, 18, 60], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        columnStyles: {
          0: { cellWidth: 11, fontStyle: 'bold' },
          1: { cellWidth: 24 },
          2: { cellWidth: 53 },
          3: { cellWidth: 90 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Scope-Risk & Contradiction Assessment
    drawSectionHeading(
      String(sectionNum++),
      `Scope-Risk & Contradiction Assessment (${model.riskRows.length})`,
      estimateTableStartSpace(model.riskRows, [10, 24, 38, 62, 44])
    );
    if (model.riskModeNote) {
      drawParagraph(model.riskModeNote, { italic: true, fontSize: 8.3, color: [180, 83, 9] });
    }
    if (model.riskRows.length === 0) {
      drawParagraph('No significant risks identified in the provided information.', {
        italic: true,
        color: SLATE,
      });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['ID', 'Severity / Status', 'Category & Risk', 'Analysis & Resolution', 'Verified Evidence']],
        body: model.riskRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.3 },
        columnStyles: {
          0: { cellWidth: 10, fontStyle: 'bold' },
          1: { cellWidth: 24 },
          2: { cellWidth: 38 },
          3: { cellWidth: 62 },
          4: { cellWidth: 44 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Deliverables Checklist
    drawSectionHeading(
      String(sectionNum++),
      `Deliverables Checklist (${model.deliverableRows.length})`,
      estimateTableStartSpace(model.deliverableRows, [12, 34, 46, 86])
    );
    if (model.deliverableRows.length === 0) {
      drawParagraph('No deliverables listed.', { italic: true, color: SLATE });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['Done', 'Status', 'Deliverable', 'Description & Evidence']],
        body: model.deliverableRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: TEAL, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 34 },
          2: { cellWidth: 46 },
          3: { cellWidth: 86 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Client Clarification Questions
    drawSectionHeading(
      String(sectionNum++),
      `Prioritized Client Clarification Questions (${model.questionRows.length})`,
      estimateTableStartSpace(model.questionRows, [11, 19, 82, 66])
    );
    if (model.questionRows.length === 0) {
      drawParagraph('All clarification questions have been resolved.', {
        italic: true,
        color: SLATE,
      });
    } else {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        head: [['#', 'Priority', 'Question to Send to Client', 'Topic & Why It Matters']],
        body: model.questionRows,
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
        columnStyles: {
          0: { cellWidth: 11, fontStyle: 'bold' },
          1: { cellWidth: 19 },
          2: { cellWidth: 82 },
          3: { cellWidth: 66 },
        },
      });
      cursorY = getLastAutoTableY();
    }

    // Constraints & Pending Decisions (keep each subheading together with its list items!)
    drawSectionHeading(String(sectionNum++), 'Project Constraints & Pending Decisions', 36);
    if (model.constraints.length > 0) {
      drawSubheadingWithBullets('Known Constraints:', model.constraints);
    }
    if (model.pendingDecisions.length > 0) {
      drawSubheadingWithBullets('Pending Decisions:', model.pendingDecisions);
    }

    // Reviewer-Edited Content (concise incremental appendix when reviewer added/edited specific lines,
    // avoiding 2-3 pages of redundant full-brief duplication while preserving every manual edit verbatim!)
    if (model.hasCustomBriefEdits && model.latestEditedBriefText) {
      if (model.reviewerEditAppendix?.isIncremental && model.reviewerEditAppendix.entries.length > 0) {
        const introText =
          'Targeted manual edits made in the BriefReady Final Brief editor (kept separate from the server-verified AI structured sections above):';
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.2);
        const introLines = doc.splitTextToSize(introText, contentWidth - 10);
        const introHeight = introLines.length * (8.2 * 0.46) + 2.5;

        const firstEntry = model.reviewerEditAppendix.entries[0];
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.2);
        const firstNoteLines = doc.splitTextToSize(`- ${firstEntry.lines[0] ?? ''}`, contentWidth - 12);
        // Must cover: drawSectionHeading (11mm) + drawParagraph(introText) (introHeight) +
        // drawSubheadingWithBullets's ensureSpace(8 + firstNoteLines * 4.4 + 4) + safety margin (6mm)
        const firstSubheadingBlockHeight = 8 + firstNoteLines.length * 4.4 + 4;
        const requiredAppendixStartHeight = Math.min(
          bottomSafeY - 24,
          11 + introHeight + firstSubheadingBlockHeight + 6
        );

        // Keep appendix heading, introductory note, and first reviewer note together on the same page
        drawSectionHeading(
          String(sectionNum++),
          'Reviewer-Edited Brief Additions & Modifications (User-Edited Appendix)',
          requiredAppendixStartHeight
        );
        drawParagraph(introText, { italic: true, fontSize: 8.2, color: TEAL });
        for (const entry of model.reviewerEditAppendix.entries) {
          drawSubheadingWithBullets(`${entry.section}:`, entry.lines);
        }
      } else {
        drawSectionHeading(
          String(sectionNum++),
          'Latest Manually Edited Project Brief (User-Edited Content)',
          38
        );
        drawParagraph(
          'Note: The content below reflects manual edits made by the reviewer in the BriefReady editor. It is kept distinct from the server-verified AI structured evidence sections above.',
          { italic: true, fontSize: 8.2, color: TEAL }
        );
        const editedLines = model.latestEditedBriefText.split(/\n/);
        for (const rawLine of editedLines) {
          const trimmed = rawLine.trim();
          if (!trimmed) {
            cursorY += 1.5;
            continue;
          }
          const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
          if (headingMatch) {
            ensureSpace(18);
            const cleanHeading = headingMatch[1].replace(/\*\*(.+?)\*\*/g, '$1');
            drawParagraph(cleanHeading, { bold: true, fontSize: 9.2, color: NAVY });
          } else {
            const cleanLine = trimmed.replace(/\*\*(.+?)\*\*/g, '$1');
            drawParagraph(cleanLine, { fontSize: 8.4 });
          }
        }
      }
    }

    // Human-Review Disclaimer Box — measure exact height before checking page fit
    // so short content fits cleanly on the preceding page instead of creating an almost-empty page
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const discLines = doc.splitTextToSize(model.disclaimerText, contentWidth - 16);
    const discH = discLines.length * 4.1 + 7;
    ensureSpace(discH + 3);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(251, 191, 36);
    doc.roundedRect(marginX, cursorY, contentWidth, discH, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 53, 15);
    doc.text(discLines, marginX + 4, cursorY + 5);

    // Running Header (pages 2+) and Footer (all pages) with Page X of Y
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      if (i > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...NAVY);
        doc.text(`BriefReady | ${model.projectTitle.slice(0, 65)}`, marginX, 11);
        doc.setDrawColor(226, 232, 240);
        doc.line(marginX, 13, pageWidth - marginX, 13);
      }

      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...SLATE);
      doc.text(
        'BriefReady - Team NEXORA | CodeAstra India 2026 | Draft - Verify with Client',
        marginX,
        pageHeight - 8.5
      );
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
        align: 'right',
      });
    }

    return { doc, model };
}

/**
 * Generates raw PDF binary bytes (Uint8Array) and page count for programmatic inspection and testing.
 */
export function generateProjectBriefPdfBytes(params: {
  analysis: BriefAnalysis;
  customBriefText: string | null;
  clarificationHistory?: ClarificationRoundSnapshot[];
  compress?: boolean;
}):
  | { ok: true; filename: string; bytes: Uint8Array; pageCount: number }
  | { ok: false; error: string } {
  try {
    const { doc, model } = buildProjectBriefPdfDoc(params);
    const arrayBuffer = doc.output('arraybuffer');
    return {
      ok: true,
      filename: model.filename,
      bytes: new Uint8Array(arrayBuffer),
      pageCount: doc.getNumberOfPages(),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `PDF generation failed: ${err.message}`
          : 'Unable to generate PDF bytes.',
    };
  }
}

/**
 * Generates and triggers a real downloadable A4 Portrait Project Brief PDF in the browser.
 */
export function downloadProjectBriefPdf(params: {
  analysis: BriefAnalysis;
  customBriefText: string | null;
  clarificationHistory?: ClarificationRoundSnapshot[];
}): { ok: true; filename: string } | { ok: false; error: string } {
  try {
    const { doc, model } = buildProjectBriefPdfDoc(params);
    doc.save(model.filename);
    return { ok: true, filename: model.filename };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `PDF export failed: ${err.message}`
          : 'Unable to generate the Project Brief PDF right now. Please try again.',
    };
  }
}
