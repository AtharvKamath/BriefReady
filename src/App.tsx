import { useCallback, useEffect, useState } from 'react';
import { Navbar, type PageRoute } from './components/Navbar';
import { Footer } from './components/Footer';
import { ToastContainer, type ToastItem } from './components/ToastContainer';
import { HomePage } from './pages/HomePage';
import { AnalyzerPage } from './pages/AnalyzerPage';
import { ExamplesPage } from './pages/ExamplesPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { AboutPage } from './pages/AboutPage';
import { SAMPLE_REQUESTS, type SampleRequest } from './shared/examples';
import type { BriefAnalysis, DeliverableStatus } from './shared/types';
import { calculateReadinessScore } from './shared/verification';

const STORAGE_THEME_KEY = 'briefready_theme';
const STORAGE_DRAFT_KEY = 'briefready_draft_text';

function getRouteFromLocation(): PageRoute {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#\/?/, '');
  const candidate = hash || path.replace(/^\//, '');

  switch (candidate) {
    case 'analyzer':
      return 'analyzer';
    case 'examples':
      return 'examples';
    case 'how-it-works':
      return 'how-it-works';
    case 'about':
      return 'about';
    default:
      return 'home';
  }
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'light';
}

function getInitialDraft(): string {
  try {
    return window.localStorage.getItem(STORAGE_DRAFT_KEY) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageRoute>(getRouteFromLocation);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [requestText, setRequestText] = useState<string>(getInitialDraft);

  const [originalAnalysis, setOriginalAnalysis] = useState<BriefAnalysis | null>(null);
  const [analysis, setAnalysis] = useState<BriefAnalysis | null>(null);
  const [customBriefText, setCustomBriefText] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [hasLocalData, setHasLocalData] = useState<boolean>(() => {
    try {
      return Boolean(
        window.localStorage.getItem(STORAGE_DRAFT_KEY) ||
          window.localStorage.getItem(STORAGE_THEME_KEY)
      );
    } catch {
      return false;
    }
  });

  // Sync theme with <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
      setHasLocalData(true);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  // Persist input draft in browser localStorage for convenience
  useEffect(() => {
    try {
      if (requestText.trim().length > 0) {
        window.localStorage.setItem(STORAGE_DRAFT_KEY, requestText);
        setHasLocalData(true);
      } else {
        window.localStorage.removeItem(STORAGE_DRAFT_KEY);
      }
    } catch {
      // Ignore storage write errors
    }
  }, [requestText]);

  // Listen for browser back/forward navigation
  useEffect(() => {
    const onPopState = () => setCurrentPage(getRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const addToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts([{ id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((page: PageRoute) => {
    setCurrentPage(page);
    const nextUrl = page === 'home' ? '/' : `/${page}`;
    try {
      window.history.pushState({}, '', nextUrl);
    } catch {
      // Fallback safely in restricted iframe origins
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleSilentClearAnalysis = useCallback(() => {
    setOriginalAnalysis(null);
    setAnalysis(null);
    setCustomBriefText(null);
  }, []);

  const handleUseExample = useCallback(
    (sample: SampleRequest) => {
      setOriginalAnalysis(null);
      setAnalysis(null);
      setCustomBriefText(null);
      setRequestText(sample.requestText);
      navigate('analyzer');
      addToast('info', `Loaded "${sample.title}" into Brief Analyzer. Click Analyze Request to run live AI analysis.`);
    },
    [navigate, addToast]
  );

  const handleTryExampleFromHome = useCallback(() => {
    handleUseExample(SAMPLE_REQUESTS[0]);
  }, [handleUseExample]);

  const handleAnalysisComplete = useCallback((result: BriefAnalysis) => {
    setOriginalAnalysis(result);
    setAnalysis(result);
    setCustomBriefText(null);
  }, []);

  const handleMoveConfirmedToUnclear = useCallback(
    (id: string) => {
      setAnalysis((prev) => {
        if (!prev) return prev;
        const target = prev.confirmedRequirements.find((c) => c.id === id);
        if (!target) return prev;

        const nextConfirmed = prev.confirmedRequirements.filter((c) => c.id !== id);
        const nextUnclear = [
          ...prev.unclearRequirements,
          {
            id: `U${prev.unclearRequirements.length + 1}`,
            title: target.title,
            supportingQuote: target.supportingQuote,
            quoteVerification: target.quoteVerification,
            explanation: `Reclassified as Unclear during human review (originally: ${target.description}).`,
            suggestedQuestion: `Can you clarify the exact expectations for "${target.title}"?`,
            category: target.category,
            needsHumanReview: false,
            userEdited: true,
          },
        ];

        const nextScore = calculateReadinessScore(
          nextConfirmed.length,
          nextUnclear.length,
          prev.missingInformation.length
        );

        return {
          ...prev,
          confirmedRequirements: nextConfirmed,
          unclearRequirements: nextUnclear,
          readinessScore: nextScore,
          reviewStatus: 'user-reviewed',
        };
      });
      setCustomBriefText(null);
      addToast('info', 'Moved requirement to Unclear and recalculated readiness score.');
    },
    [addToast]
  );

  const handlePromoteUnclearToConfirmed = useCallback(
    (id: string) => {
      setAnalysis((prev) => {
        if (!prev) return prev;
        const target = prev.unclearRequirements.find((u) => u.id === id);
        if (!target || target.quoteVerification.matchType === 'unverified') return prev;

        const nextUnclear = prev.unclearRequirements.filter((u) => u.id !== id);
        const nextConfirmed = [
          ...prev.confirmedRequirements,
          {
            id: `C${prev.confirmedRequirements.length + 1}`,
            title: target.title,
            description: `Confirmed after human review. Original note: ${target.explanation}`,
            category: target.category,
            supportingQuote: target.supportingQuote,
            quoteVerification: target.quoteVerification,
            isExclusion: false,
            semanticCheck: {
              verdict: 'supports' as const,
              reason: 'Confirmed manually by human reviewer.',
            },
            needsHumanReview: false,
            userEdited: true,
          },
        ];

        const nextScore = calculateReadinessScore(
          nextConfirmed.length,
          nextUnclear.length,
          prev.missingInformation.length
        );

        return {
          ...prev,
          confirmedRequirements: nextConfirmed,
          unclearRequirements: nextUnclear,
          readinessScore: nextScore,
          reviewStatus: 'user-reviewed',
        };
      });
      setCustomBriefText(null);
      addToast('success', 'Marked requirement as Confirmed and recalculated readiness score.');
    },
    [addToast]
  );

  const handleEditQuestion = useCallback((id: string, newText: string) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        reviewStatus: 'user-reviewed',
        clientQuestions: prev.clientQuestions.map((q) =>
          q.id === id ? { ...q, question: newText, userEdited: true } : q
        ),
      };
    });
    setCustomBriefText(null);
  }, []);

  const handleToggleDeliverable = useCallback((id: string) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        reviewStatus: 'user-reviewed',
        deliverables: prev.deliverables.map((d) =>
          d.id === id ? { ...d, checked: !d.checked } : d
        ),
      };
    });
  }, []);

  const handleEditDeliverable = useCallback((id: string, name: string, description: string) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        reviewStatus: 'user-reviewed',
        deliverables: prev.deliverables.map((d) =>
          d.id === id ? { ...d, name, description, userEdited: true } : d
        ),
      };
    });
    setCustomBriefText(null);
  }, []);

  const handleDeleteDeliverable = useCallback((id: string) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        reviewStatus: 'user-reviewed',
        deliverables: prev.deliverables.filter((d) => d.id !== id),
      };
    });
    setCustomBriefText(null);
  }, []);

  const handleAddDeliverable = useCallback(
    (name: string, description: string, status: DeliverableStatus) => {
      setAnalysis((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          reviewStatus: 'user-reviewed',
          deliverables: [
            ...prev.deliverables,
            {
              id: `D${prev.deliverables.length + 1}-${Date.now().toString(36).slice(-3)}`,
              name,
              description,
              status,
              linkedRequirementIds: [],
              supportingEvidence: null,
              evidenceVerified: false,
              checked: false,
              userAdded: true,
            },
          ],
        };
      });
      setCustomBriefText(null);
    },
    []
  );

  const handleUpdateBriefText = useCallback((text: string | null) => {
    setCustomBriefText(text);
    if (text !== null) {
      setAnalysis((prev) => (prev ? { ...prev, reviewStatus: 'user-reviewed' } : prev));
    }
  }, []);

  const handleRestoreOriginalDraft = useCallback(() => {
    if (originalAnalysis) {
      setAnalysis(originalAnalysis);
      setCustomBriefText(null);
      addToast('info', 'Restored original AI-generated draft.');
    }
  }, [originalAnalysis, addToast]);

  const handleResetAnalysis = useCallback(() => {
    setOriginalAnalysis(null);
    setAnalysis(null);
    setCustomBriefText(null);
    addToast('info', 'Analysis reset. Ready for a new request.');
  }, [addToast]);

  const handleClearLocalData = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_DRAFT_KEY);
      window.localStorage.removeItem(STORAGE_THEME_KEY);
    } catch {
      // Ignore storage errors
    }
    setRequestText('');
    setTheme('light');
    setHasLocalData(false);
    addToast('info', 'Cleared local draft and saved theme preference.');
  }, [addToast]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0B1120] dark:text-slate-100">
      <Navbar
        currentPage={currentPage}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="flex-1">
        {currentPage === 'home' && (
          <HomePage onNavigate={navigate} onTryExample={handleTryExampleFromHome} />
        )}

        {currentPage === 'analyzer' && (
          <AnalyzerPage
            requestText={requestText}
            onChangeRequestText={setRequestText}
            analysis={analysis}
            customBriefText={customBriefText}
            hasUnsavedEdits={Boolean(
              analysis && (customBriefText !== null || analysis.reviewStatus === 'user-reviewed')
            )}
            onAnalysisComplete={handleAnalysisComplete}
            onClearAnalysis={handleSilentClearAnalysis}
            onUpdateBriefText={handleUpdateBriefText}
            onRestoreOriginalDraft={handleRestoreOriginalDraft}
            onResetAnalysis={handleResetAnalysis}
            onMoveConfirmedToUnclear={handleMoveConfirmedToUnclear}
            onPromoteUnclearToConfirmed={handlePromoteUnclearToConfirmed}
            onEditQuestion={handleEditQuestion}
            onToggleDeliverable={handleToggleDeliverable}
            onEditDeliverable={handleEditDeliverable}
            onDeleteDeliverable={handleDeleteDeliverable}
            onAddDeliverable={handleAddDeliverable}
            onToast={addToast}
          />
        )}

        {currentPage === 'examples' && <ExamplesPage onUseExample={handleUseExample} />}

        {currentPage === 'how-it-works' && <HowItWorksPage onNavigate={navigate} />}

        {currentPage === 'about' && <AboutPage />}
      </main>

      <Footer
        onNavigate={navigate}
        hasLocalData={hasLocalData}
        onClearLocalData={handleClearLocalData}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
