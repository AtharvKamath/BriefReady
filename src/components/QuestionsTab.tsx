import { useState } from 'react';
import { Check, Copy, Edit2 } from 'lucide-react';
import type { ClientQuestion, PriorityLevel } from '../shared/types';
import { formatQuestionsToText } from '../shared/verification';
import { copyToClipboard } from '../utils/clipboard';

interface QuestionsTabProps {
  projectTitle: string;
  questions: ClientQuestion[];
  onEditQuestion: (id: string, newText: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PRIORITY_FILTERS: Array<'All' | PriorityLevel> = ['All', 'High', 'Medium', 'Low'];

export function QuestionsTab({
  projectTitle,
  questions,
  onEditQuestion,
  onToast,
}: QuestionsTabProps) {
  const [priorityFilter, setPriorityFilter] = useState<'All' | PriorityLevel>('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered =
    priorityFilter === 'All'
      ? questions
      : questions.filter((q) => q.priority === priorityFilter);

  const handleCopyOne = async (q: ClientQuestion) => {
    const res = await copyToClipboard(q.question);
    if (res.ok) {
      setCopiedId(q.id);
      onToast('success', 'Question copied to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === q.id ? null : prev)), 1800);
    } else {
      onToast('error', res.message);
    }
  };

  const handleCopyAll = async () => {
    const text = formatQuestionsToText(filtered, projectTitle);
    const res = await copyToClipboard(text);
    onToast(res.ok ? 'success' : 'error', res.ok ? 'All questions copied to clipboard.' : res.message);
  };

  const startEdit = (q: ClientQuestion) => {
    setEditingId(q.id);
    setDraftText(q.question);
  };

  const saveEdit = (id: string) => {
    const trimmed = draftText.trim();
    if (!trimmed) {
      onToast('error', 'Question text cannot be empty.');
      return;
    }
    onEditQuestion(id, trimmed);
    setEditingId(null);
    onToast('success', 'Question updated.');
  };

  const getPriorityStyle = (priority: PriorityLevel) => {
    if (priority === 'High') return 'text-rose-700 dark:text-rose-400';
    if (priority === 'Medium') return 'text-amber-700 dark:text-amber-400';
    return 'text-slate-600 dark:text-slate-400';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
            Client Clarification Questions ({filtered.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Prioritized questions to send to your client before writing code or quoting effort.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyAll}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
        >
          <Copy className="h-3.5 w-3.5" />
          Copy All Questions
        </button>
      </div>

      {/* Priority Segmented Filter */}
      <div
        role="group"
        aria-label="Filter questions by priority"
        className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80"
      >
        {PRIORITY_FILTERS.map((level) => {
          const count =
            level === 'All'
              ? questions.length
              : questions.filter((q) => q.priority === level).length;
          const active = priorityFilter === level;
          return (
            <button
              key={level}
              type="button"
              onClick={() => setPriorityFilter(level)}
              className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? 'bg-white text-[#0F172A] shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {level}{' '}
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
          No questions match the selected priority filter.
        </p>
      ) : (
        <ul className="space-y-3">
          {filtered.map((q) => {
            const isEditing = editingId === q.id;
            return (
              <li
                key={q.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#0F172A] dark:text-slate-200">
                      {q.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${getPriorityStyle(q.priority)}`}>
                      {q.priority} Priority
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.relatedTopic}</span>
                    {q.relatedItemIds.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{q.relatedItemIds.join(', ')}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(q)}
                      aria-label={`Edit question ${q.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyOne(q)}
                      aria-label={`Copy question ${q.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      {copiedId === q.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-3 space-y-2.5">
                    <label htmlFor={`edit-q-${q.id}`} className="sr-only">
                      Edit question text
                    </label>
                    <textarea
                      id={`edit-q-${q.id}`}
                      rows={2}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] p-2.5 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-[#0B1120] dark:text-white"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => saveEdit(q.id)}
                        className="min-h-[36px] rounded-lg bg-[#0F766E] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
                      >
                        Save Question
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-sm font-medium leading-relaxed text-[#0F172A] dark:text-white">
                    {q.question}
                  </p>
                )}

                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Why it matters: {q.whyItMatters}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
