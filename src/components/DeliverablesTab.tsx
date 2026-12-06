import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { DeliverableItem, DeliverableStatus } from '../shared/types';
import { formatDeliverablesToText } from '../shared/verification';
import { copyToClipboard } from '../utils/clipboard';

interface DeliverablesTabProps {
  projectTitle: string;
  deliverables: DeliverableItem[];
  onToggleChecked: (id: string) => void;
  onEditDeliverable: (id: string, name: string, description: string) => void;
  onDeleteDeliverable: (id: string) => void;
  onAddDeliverable: (name: string, description: string, status: DeliverableStatus) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function DeliverablesTab({
  projectTitle,
  deliverables,
  onToggleChecked,
  onEditDeliverable,
  onDeleteDeliverable,
  onAddDeliverable,
  onToast,
}: DeliverablesTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newStatus, setNewStatus] = useState<DeliverableStatus>('proposed');

  const confirmedList = deliverables.filter((d) => d.status === 'confirmed');
  const proposedList = deliverables.filter((d) => d.status === 'proposed');

  const startEdit = (item: DeliverableItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditDesc(item.description);
  };

  const saveEdit = (id: string) => {
    const trimmedName = editName.trim();
    const trimmedDesc = editDesc.trim();
    if (!trimmedName) {
      onToast('error', 'Deliverable name cannot be empty.');
      return;
    }
    onEditDeliverable(id, trimmedName, trimmedDesc || 'Deliverable details pending.');
    setEditingId(null);
    onToast('success', 'Deliverable updated.');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onToast('error', 'Please enter a deliverable name.');
      return;
    }
    onAddDeliverable(
      newName.trim(),
      newDesc.trim() || 'Added manually during brief review.',
      newStatus
    );
    setNewName('');
    setNewDesc('');
    setNewStatus('proposed');
    setShowAddForm(false);
    onToast('success', 'Deliverable added to checklist.');
  };

  const handleCopyAll = async () => {
    const text = formatDeliverablesToText(deliverables, projectTitle);
    const result = await copyToClipboard(text);
    onToast(result.ok ? 'success' : 'error', result.ok ? 'Deliverables checklist copied.' : result.message);
  };

  const renderItem = (item: DeliverableItem) => {
    const isEditing = editingId === item.id;

    return (
      <li
        key={item.id}
        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        {isEditing ? (
          <div className="space-y-3">
            <div>
              <label
                htmlFor={`edit-del-name-${item.id}`}
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Deliverable Name
              </label>
              <input
                id={`edit-del-name-${item.id}`}
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-[#0B1120] dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor={`edit-del-desc-${item.id}`}
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Description
              </label>
              <textarea
                id={`edit-del-desc-${item.id}`}
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-[#0B1120] dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => saveEdit(item.id)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
              >
                <Check className="h-3.5 w-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <input
              id={`deliverable-check-${item.id}`}
              type="checkbox"
              checked={item.checked}
              onChange={() => onToggleChecked(item.id)}
              aria-label={`Mark "${item.name}" as checked`}
              className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#0F766E] focus:ring-[#14B8A6]"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`deliverable-check-${item.id}`}
                  className={`cursor-pointer text-sm font-semibold ${
                    item.checked
                      ? 'text-slate-400 line-through dark:text-slate-500'
                      : 'text-[#0F172A] dark:text-white'
                  }`}
                >
                  {item.name}
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(item)}
                    aria-label={`Edit deliverable "${item.name}"`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteDeliverable(item.id);
                      onToast('info', 'Deliverable removed.');
                    }}
                    aria-label={`Delete deliverable "${item.name}"`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{item.description}</p>
              {item.linkedRequirementIds && item.linkedRequirementIds.length > 0 && (
                <p className="mt-1.5 font-mono text-[11px] font-medium text-[#0F766E] dark:text-[#14B8A6]">
                  Maps to confirmed requirement{item.linkedRequirementIds.length > 1 ? 's' : ''}:{' '}
                  {item.linkedRequirementIds.join(', ')}
                </p>
              )}
              {item.supportingEvidence && (
                <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                  Verified evidence: &ldquo;{item.supportingEvidence}&rdquo;
                </p>
              )}
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
            Deliverables Checklist
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tick off items, edit wording, or add deliverables. Proposed items are suggestions and
            are not client-approved commitments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Deliverable
          </button>
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Checklist
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-deliverable-name"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Deliverable Name
              </label>
              <input
                id="new-deliverable-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Menu catalog page"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-[#0B1120] dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="new-deliverable-status"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Category
              </label>
              <select
                id="new-deliverable-status"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as DeliverableStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-[#0B1120] dark:text-white"
              >
                <option value="proposed">Proposed / Pending Client Approval</option>
                <option value="confirmed">Confirmed Deliverable</option>
              </select>
            </div>
          </div>
          <div>
            <label
              htmlFor="new-deliverable-desc"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Description
            </label>
            <input
              id="new-deliverable-desc"
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description of what will be delivered"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F172A] dark:border-slate-700 dark:bg-[#0B1120] dark:text-white"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="min-h-[38px] rounded-lg bg-[#0F766E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
            >
              Save Deliverable
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Confirmed Deliverables */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h4 className="text-sm font-semibold text-[#0F172A] dark:text-white">
            Confirmed Deliverables ({confirmedList.length})
          </h4>
        </div>
        {confirmedList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No deliverables had direct verified quote evidence yet. Review the proposed deliverables
            below with the client.
          </p>
        ) : (
          <ul className="space-y-2.5">{confirmedList.map(renderItem)}</ul>
        )}
      </section>

      {/* Proposed / Pending Deliverables */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <h4 className="text-sm font-semibold text-[#0F172A] dark:text-white">
            Proposed / Pending Deliverables ({proposedList.length})
          </h4>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Suggested based on the request context. Confirm explicitly with the client before adding
          to a formal scope or contract.
        </p>
        {proposedList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No pending proposed deliverables listed.
          </p>
        ) : (
          <ul className="space-y-2.5">{proposedList.map(renderItem)}</ul>
        )}
      </section>
    </div>
  );
}
