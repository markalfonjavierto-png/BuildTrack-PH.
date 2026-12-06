import React, { useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Eye, GanttChart, Table2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDatePH, formatPHP, statusTextClass, todayManilaISO, addDaysISO } from '../lib/format.ts';
import type { Client, Project } from '../types.ts';
import { Modal } from './AppShell.tsx';
import { ProjectGanttChart } from './ProjectGanttChart.tsx';

const STATUSES: Project['status'][] = ['Planning', 'Ongoing', 'On Hold', 'Completed', 'Cancelled'];

interface ProjectsViewProps {
  canManage: boolean;
  initialOpenCreate?: boolean;
  onInitialOpenConsumed?: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  canManage,
  initialOpenCreate,
  onInitialOpenConsumed,
}) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'table' | 'gantt'>('table');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [form, setForm] = useState({
    project_ref: '',
    client_id: '',
    title: '',
    location: '',
    description: '',
    contract_amount: '',
    start_date: todayManilaISO(),
    target_completion_date: addDaysISO(todayManilaISO(), 90),
    project_manager_name: '',
    status: 'Planning' as Project['status'],
    completion_pct: '0',
    depends_on_project_id: '',
  });

  const [detailData, setDetailData] = useState<any>(null);
  const [msForm, setMsForm] = useState({
    title: '',
    start_date: todayManilaISO(),
    due_date: addDaysISO(todayManilaISO(), 14),
    weight_pct: '25',
    depends_on_milestone_id: '',
    description: '',
  });

  async function load() {
    setLoading(true);
    try {
      const [pList, cList] = await Promise.all([
        apiRequest<Project[]>('/api/projects'),
        apiRequest<Client[]>('/api/clients'),
      ]);
      setProjects(pList);
      setClients(cList);
      if (cList[0]) {
        setForm((prev) => (prev.client_id ? prev : { ...prev, client_id: String(cList[0].id) }));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (initialOpenCreate && canManage) {
      openNew();
      onInitialOpenConsumed?.();
    }
  }, [initialOpenCreate, canManage]);

  function openNew() {
    setEditing(null);
    setError('');
    setForm({
      project_ref: '',
      client_id: clients[0] ? String(clients[0].id) : '',
      title: '',
      location: '',
      description: '',
      contract_amount: '',
      start_date: todayManilaISO(),
      target_completion_date: addDaysISO(todayManilaISO(), 90),
      project_manager_name: '',
      status: 'Planning',
      completion_pct: '0',
      depends_on_project_id: '',
    });
    setModalOpen(true);
  }

  function openEdit(p: Project) {
    setEditing(p);
    setError('');
    setForm({
      project_ref: p.project_ref,
      client_id: String(p.client_id),
      title: p.title,
      location: p.location || '',
      description: p.description || '',
      contract_amount: String(p.contract_amount),
      start_date: p.start_date,
      target_completion_date: p.target_completion_date,
      project_manager_name: p.project_manager_name || '',
      status: p.status,
      completion_pct: String(p.completion_pct || 0),
      depends_on_project_id: p.depends_on_project_id ? String(p.depends_on_project_id) : '',
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...form,
        client_id: Number(form.client_id),
        contract_amount: Number(form.contract_amount || 0),
        completion_pct: Number(form.completion_pct || 0),
        depends_on_project_id: form.depends_on_project_id ? Number(form.depends_on_project_id) : null,
      };
      if (editing) {
        await apiRequest(`/api/projects/${editing.id}`, { method: 'PUT', body: payload });
      } else {
        await apiRequest('/api/projects', { method: 'POST', body: payload });
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(p: Project) {
    setError('');
    try {
      await apiRequest(`/api/projects/${p.id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function openDetail(projectId: number) {
    try {
      const d = await apiRequest(`/api/projects/${projectId}`);
      setDetailData(d);
      const lastMs = d.milestones?.[d.milestones.length - 1];
      const defaultStart = lastMs?.due_date || d.project?.start_date || todayManilaISO();
      setMsForm((prev) => ({
        ...prev,
        start_date: defaultStart,
        due_date: addDaysISO(defaultStart, 14),
        depends_on_milestone_id: lastMs ? String(lastMs.id) : '',
      }));
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function addMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!detailData?.project) return;
    try {
      await apiRequest(`/api/projects/${detailData.project.id}/milestones`, {
        method: 'POST',
        body: {
          ...msForm,
          weight_pct: Number(msForm.weight_pct || 0),
          depends_on_milestone_id: msForm.depends_on_milestone_id ? Number(msForm.depends_on_milestone_id) : null,
        },
      });
      setMsForm({
        title: '',
        start_date: todayManilaISO(),
        due_date: addDaysISO(todayManilaISO(), 14),
        weight_pct: '25',
        depends_on_milestone_id: '',
        description: '',
      });
      await Promise.all([openDetail(detailData.project.id), load()]);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function updateMilestone(msId: number, patch: { status?: string; depends_on_milestone_id?: number | null }) {
    try {
      await apiRequest(`/api/milestones/${msId}`, { method: 'PUT', body: patch });
      if (detailData?.project) {
        await Promise.all([openDetail(detailData.project.id), load()]);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function deleteMilestone(msId: number) {
    try {
      await apiRequest(`/api/milestones/${msId}`, { method: 'DELETE' });
      if (detailData?.project) {
        await Promise.all([openDetail(detailData.project.id), load()]);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = projects.filter((p) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || [p.title, p.project_ref, p.client_name, p.location, p.project_manager_name].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">Projects</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Track construction contracts, timelines, dependencies, milestones, and budgets.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Table View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gantt')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'gantt' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <GanttChart className="w-3.5 h-3.5" />
              <span>Gantt Timeline</span>
            </button>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Project</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project title, ref #, client, location, or PM..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 dark:focus:ring-blue-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {['All', ...STATUSES].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                statusFilter === st ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {viewMode === 'gantt' ? (
        loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading Gantt timeline...
          </div>
        ) : (
          <ProjectGanttChart projects={filtered} onOpenProject={openDetail} />
        )
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading projects...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">No projects found.</p>
            {canManage && clients.length > 0 && projects.length === 0 && (
              <button type="button" onClick={openNew} className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 rounded-lg">
                Create First Project
              </button>
            )}
            {clients.length === 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-400">Register a client first in the Clients tab before creating a project.</p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Project & Reference</th>
                  <th className="text-left font-semibold px-4 py-3">Client & Location</th>
                  <th className="text-left font-semibold px-4 py-3">Schedule</th>
                  <th className="text-right font-semibold px-4 py-3">Contract Amount</th>
                  <th className="text-right font-semibold px-4 py-3">Expenses</th>
                  <th className="text-right font-semibold px-4 py-3">Progress</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-blue-900 dark:text-blue-400">{p.project_ref}</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{p.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">PM: {p.project_manager_name || '-'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900 dark:text-slate-100 font-medium">{p.client_name || '-'}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{p.location || '-'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      <div>{formatDatePH(p.start_date)}</div>
                      <div className="text-slate-400 dark:text-slate-500">to {formatDatePH(p.target_completion_date)}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatPHP(p.contract_amount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatPHP(p.total_expenses || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {p.completion_pct}%
                    </td>
                    <td className={`px-4 py-3 text-xs whitespace-nowrap ${statusTextClass(p.status)}`}>
                      {p.status}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => openDetail(p.id)} title="View Project Details" className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800">
                          <Eye className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <>
                            <button type="button" onClick={() => openEdit(p)} title="Edit Project" className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800">
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => handleDelete(p)} title="Delete Project" className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      )}

      {/* Create / Edit Project Modal */}
      <Modal open={modalOpen} title={editing ? `Edit Project ${editing.project_ref}` : 'Create Construction Project'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project Reference # (Auto if blank)</label>
              <input
                type="text"
                disabled={Boolean(editing)}
                value={form.project_ref}
                onChange={(e) => setForm({ ...form, project_ref: e.target.value })}
                placeholder="PRJ-2026-004"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg disabled:bg-slate-100 dark:disabled:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Client *</label>
              <select
                required
                value={form.client_id}
                onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Select client...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project Location *</label>
              <input
                type="text"
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Makati City, Metro Manila"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Contract Amount (PHP) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={form.contract_amount}
                onChange={(e) => setForm({ ...form, contract_amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Target Completion Date *</label>
              <input
                type="date"
                required
                value={form.target_completion_date}
                onChange={(e) => setForm({ ...form, target_completion_date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project Manager</label>
              <input
                type="text"
                value={form.project_manager_name}
                onChange={(e) => setForm({ ...form, project_manager_name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as Project['status'] })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Completion %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.completion_pct}
                  onChange={(e) => setForm({ ...form, completion_pct: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Depends On (Predecessor Project)</label>
              <select
                value={form.depends_on_project_id}
                onChange={(e) => setForm({ ...form, depends_on_project_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">None — starts independently</option>
                {projects
                  .filter((candidate) => !editing || candidate.id !== editing.id)
                  .map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.project_ref} · {candidate.title}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Scope / Project Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">
              {editing ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Project Workspace Detail Modal */}
      <Modal
        open={Boolean(detailData)}
        title={detailData ? `${detailData.project.project_ref} — ${detailData.project.title}` : 'Project Details'}
        onClose={() => setDetailData(null)}
        maxWidth="max-w-3xl"
      >
        {detailData && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Client</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{detailData.project.client_name}</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Contract</div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatPHP(detailData.project.contract_amount)}</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Target Date</div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatDatePH(detailData.project.target_completion_date)}</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Completion</div>
                <div className="font-mono font-semibold text-blue-900 dark:text-blue-400 mt-0.5">{detailData.project.completion_pct}% ({detailData.project.status})</div>
              </div>
            </div>

            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Milestones &amp; Schedule Dependencies ({detailData.milestones.length})</h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg mb-3">
                {detailData.milestones.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500 dark:text-slate-400">No milestones added yet.</div>
                ) : (
                  detailData.milestones.map((m: any) => {
                    const pred = detailData.milestones.find((x: any) => x.id === m.depends_on_milestone_id);
                    return (
                      <div key={m.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{m.title} ({m.weight_pct}%)</div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {m.start_date ? `${formatDatePH(m.start_date)} → ` : 'Due '}
                            {formatDatePH(m.due_date)}
                            {pred ? ` · After: ${pred.title}` : ''}
                            {m.description ? ` · ${m.description}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {canManage && (
                            <select
                              aria-label={`Predecessor for ${m.title}`}
                              value={m.depends_on_milestone_id || ''}
                              onChange={(e) =>
                                updateMilestone(m.id, {
                                  depends_on_milestone_id: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className="px-2 py-1 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded max-w-[160px]"
                            >
                              <option value="">No dependency</option>
                              {detailData.milestones
                                .filter((other: any) => other.id !== m.id)
                                .map((other: any) => (
                                  <option key={other.id} value={other.id}>
                                    After: {other.title}
                                  </option>
                                ))}
                            </select>
                          )}
                          <select
                            aria-label={`Status for ${m.title}`}
                            value={m.status}
                            disabled={!canManage}
                            onChange={(e) => updateMilestone(m.id, { status: e.target.value })}
                            className="px-2 py-1 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded disabled:bg-slate-100 dark:disabled:bg-slate-800"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                            <option value="Delayed">Delayed</option>
                          </select>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => deleteMilestone(m.id)}
                              title="Remove milestone"
                              className="p-1 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {canManage && (
                <form onSubmit={addMilestone} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <input
                    type="text"
                    required
                    value={msForm.title}
                    onChange={(e) => setMsForm({ ...msForm, title: e.target.value })}
                    placeholder="New milestone title..."
                    className="sm:col-span-4 px-3 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="date"
                    title="Milestone Start Date"
                    value={msForm.start_date}
                    onChange={(e) => setMsForm({ ...msForm, start_date: e.target.value })}
                    className="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="date"
                    required
                    title="Milestone Due Date"
                    value={msForm.due_date}
                    onChange={(e) => setMsForm({ ...msForm, due_date: e.target.value })}
                    className="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <select
                    title="Depends on milestone"
                    value={msForm.depends_on_milestone_id}
                    onChange={(e) => setMsForm({ ...msForm, depends_on_milestone_id: e.target.value })}
                    className="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">Independent</option>
                    {detailData.milestones.map((m: any) => (
                      <option key={m.id} value={m.id}>
                        After: {m.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={msForm.weight_pct}
                    onChange={(e) => setMsForm({ ...msForm, weight_pct: e.target.value })}
                    placeholder="%"
                    title="Weight %"
                    className="sm:col-span-1 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button type="submit" className="sm:col-span-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap">
                    Add
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
