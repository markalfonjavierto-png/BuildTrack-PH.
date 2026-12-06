import React, { useEffect, useState } from 'react';
import { Plus, Download, Trash2, Upload, Search, Paperclip } from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api.ts';
import { formatDatePH, formatFileSize, statusTextClass, todayManilaISO } from '../lib/format.ts';
import type { Project } from '../types.ts';
import { Modal } from './AppShell.tsx';

export const ProgressView: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProj, setSelectedProj] = useState<string>('');
  const [data, setData] = useState<{ reports: any[]; activities: any[]; milestones: any[] }>({
    reports: [],
    activities: [],
    milestones: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [reportModal, setReportModal] = useState(false);
  const [actModal, setActModal] = useState(false);
  const [repForm, setRepForm] = useState({
    project_id: '', report_date: todayManilaISO(), overall_pct: '50', summary: '', weather_condition: 'Sunny / Fair', workers_count: '15', issues_delays: '',
  });
  const [actForm, setActForm] = useState({
    project_id: '', activity_date: todayManilaISO(), title: '', description: '', status: 'On Track', delay_reason: '',
  });
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  async function load(projFilter = selectedProj) {
    setLoading(true);
    try {
      const [pList, progRes] = await Promise.all([
        apiRequest<Project[]>('/api/projects'),
        apiRequest<{ reports: any[]; activities: any[]; milestones: any[] }>(
          projFilter ? `/api/progress?projectId=${projFilter}` : '/api/progress'
        ),
      ]);
      setProjects(pList);
      setData(progRes);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(selectedProj); }, [selectedProj]);

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/progress', {
        method: 'POST',
        body: {
          ...repForm,
          project_id: Number(repForm.project_id),
          overall_pct: Number(repForm.overall_pct),
          workers_count: Number(repForm.workers_count || 0),
        },
      });
      setReportModal(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function submitActivity(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const fd = new FormData();
      fd.append('project_id', actForm.project_id);
      fd.append('activity_date', actForm.activity_date);
      fd.append('title', actForm.title);
      fd.append('description', actForm.description);
      fd.append('status', actForm.status);
      fd.append('delay_reason', actForm.delay_reason);
      if (photoFile) fd.append('photo', photoFile);
      await apiRequest('/api/activities', { method: 'POST', body: fd, isFormData: true });
      setActModal(false);
      setPhotoFile(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const delayedCount = data.activities.filter((a) => a.status === 'Delayed').length + data.milestones.filter((m) => m.status === 'Delayed').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Project Progress Monitoring</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Track completion percentages, daily site activities, delays, milestones, and export accomplishment PDFs.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedProj && (
            <button
              type="button"
              onClick={() => downloadWithAuth(`/api/progress/${selectedProj}/pdf`, `Accomplishment-Report.pdf`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Accomplishment PDF</span>
            </button>
          )}
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActForm({ project_id: selectedProj || (projects[0] ? String(projects[0].id) : ''), activity_date: todayManilaISO(), title: '', description: '', status: 'On Track', delay_reason: '' });
                  setActModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Log Activity</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRepForm({ project_id: selectedProj || (projects[0] ? String(projects[0].id) : ''), report_date: todayManilaISO(), overall_pct: '50', summary: '', weather_condition: 'Sunny / Fair', workers_count: '15', issues_delays: '' });
                  setReportModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>New Accomplishment Report</span>
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Filter Project:</label>
          <select
            value={selectedProj}
            onChange={(e) => setSelectedProj(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">All Projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-6 text-xs text-slate-700 dark:text-slate-300">
          <span>Reports: <strong className="font-mono text-slate-900 dark:text-white">{data.reports.length}</strong></span>
          <span>Activities: <strong className="font-mono text-slate-900 dark:text-white">{data.activities.length}</strong></span>
          <span className={delayedCount > 0 ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}>
            Delayed Items: <strong className="font-mono">{delayedCount}</strong>
          </span>
        </div>
      </div>

      {/* Project Completion Bars */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">Project Completion & Export</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects
            .filter((p) => !selectedProj || String(p.id) === selectedProj)
            .map((p) => (
              <div key={p.id} className="border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 rounded-lg p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-blue-900 dark:text-blue-400">{p.project_ref}</span>
                  <button
                    type="button"
                    onClick={() => downloadWithAuth(`/api/progress/${p.id}/pdf`, `Accomplishment-${p.project_ref}.pdf`)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-900 dark:text-blue-400 hover:underline"
                  >
                    <Download className="w-3 h-3" /> PDF
                  </button>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.title}</div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-900 dark:bg-blue-500 rounded-full" style={{ width: `${p.completion_pct}%` }} />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{p.completion_pct}%</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Target: {formatDatePH(p.target_completion_date)} · <span className={statusTextClass(p.status)}>{p.status}</span>
                </div>
              </div>
            ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold text-slate-900 dark:text-white">
            Accomplishment Reports
          </div>
          {loading ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading...</div>
          ) : data.reports.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">No accomplishment reports logged yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.reports.map((r) => (
                <div key={r.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-blue-900 dark:text-blue-400">{r.report_no} · {r.project_ref}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{formatDatePH(r.report_date)}</span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white text-sm">{r.project_title} ({r.overall_pct}%)</div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{r.summary}</p>
                  {r.issues_delays && <p className="text-amber-800 dark:text-amber-400">Issues / Delays: {r.issues_delays}</p>}
                  <div className="text-slate-500 dark:text-slate-400 pt-1">
                    Crew: {r.workers_count} · Weather: {r.weather_condition} · By {r.reported_by}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-display text-sm font-bold text-slate-900 dark:text-white">
            Daily Activities & Site Photos
          </div>
          {data.activities.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">No site activities recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.activities.map((a) => (
                <div key={a.id} className="p-4 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white text-sm">{a.title}</span>
                    <span className={statusTextClass(a.status)}>{a.status}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">{a.project_ref} · {formatDatePH(a.activity_date)}</div>
                  {a.description && <p className="text-slate-700 dark:text-slate-300">{a.description}</p>}
                  {a.delay_reason && <p className="text-red-700 dark:text-red-400">Delay Reason: {a.delay_reason}</p>}
                  {a.photo_doc_id && (
                    <button
                      type="button"
                      onClick={() => downloadWithAuth(`/api/documents/${a.photo_doc_id}/download`, a.photo_filename || 'site-photo')}
                      className="inline-flex items-center gap-1 text-blue-900 dark:text-blue-400 hover:underline font-medium pt-1"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Site Photo: {a.photo_filename}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Log Accomplishment Report Modal */}
      <Modal open={reportModal} title="Log Accomplishment Report" onClose={() => setReportModal(false)}>
        <form onSubmit={submitReport} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project *</label>
              <select required value={repForm.project_id} onChange={(e) => setRepForm({ ...repForm, project_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="">Select project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Report Date</label>
              <input type="date" required value={repForm.report_date} onChange={(e) => setRepForm({ ...repForm, report_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Overall Completion (%) *</label>
              <input type="number" min={0} max={100} required value={repForm.overall_pct} onChange={(e) => setRepForm({ ...repForm, overall_pct: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Weather Condition</label>
              <input type="text" value={repForm.weather_condition} onChange={(e) => setRepForm({ ...repForm, weather_condition: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Site Manpower Count</label>
              <input type="number" value={repForm.workers_count} onChange={(e) => setRepForm({ ...repForm, workers_count: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Work Accomplished Summary *</label>
              <textarea rows={3} required value={repForm.summary} onChange={(e) => setRepForm({ ...repForm, summary: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Issues / Delays (If any)</label>
              <input type="text" value={repForm.issues_delays} onChange={(e) => setRepForm({ ...repForm, issues_delays: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setReportModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Save Report</button>
          </div>
        </form>
      </Modal>

      {/* Log Daily Activity Modal */}
      <Modal open={actModal} title="Log Daily Construction Activity" onClose={() => setActModal(false)}>
        <form onSubmit={submitActivity} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project *</label>
              <select required value={actForm.project_id} onChange={(e) => setActForm({ ...actForm, project_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="">Select project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Activity Date</label>
              <input type="date" required value={actForm.activity_date} onChange={(e) => setActForm({ ...actForm, activity_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Status</label>
              <select value={actForm.status} onChange={(e) => setActForm({ ...actForm, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="On Track">On Track</option>
                <option value="Completed">Completed</option>
                <option value="Delayed">Delayed</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Activity Title *</label>
              <input type="text" required value={actForm.title} onChange={(e) => setActForm({ ...actForm, title: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Description</label>
              <textarea rows={2} value={actForm.description} onChange={(e) => setActForm({ ...actForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            {actForm.status === 'Delayed' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Delay Reason</label>
                <input type="text" value={actForm.delay_reason} onChange={(e) => setActForm({ ...actForm, delay_reason: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Progress Photograph (Optional)</label>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setActModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Save Activity</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

const DOC_CATEGORIES = [
  'Contract',
  'Building Permit',
  'Construction Plan',
  'Work Order',
  'Billing Document',
  'Receipt',
  'Progress Photo',
  'Completion Report',
  'Other',
];

export const DocumentsView: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [docs, setDocs] = useState<any[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [projFilter, setProjFilter] = useState('All');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ project_id: '', category: 'Contract', title: '', notes: '' });
  const [file, setFile] = useState<File | null>(null);

  async function load() {
    try {
      const [dList, pList] = await Promise.all([
        apiRequest<any[]>('/api/documents'),
        apiRequest<Project[]>('/api/projects'),
      ]);
      setDocs(dList);
      setProjects(pList);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError('Please choose a file.');
    setError('');
    try {
      const fd = new FormData();
      if (form.project_id) fd.append('project_id', form.project_id);
      fd.append('category', form.category);
      fd.append('title', form.title || file.name);
      fd.append('notes', form.notes);
      fd.append('file', file);
      await apiRequest('/api/documents', { method: 'POST', body: fd, isFormData: true });
      setModalOpen(false);
      setFile(null);
      setForm({ project_id: '', category: 'Contract', title: '', notes: '' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/documents/${id}`, { method: 'DELETE' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filtered = docs.filter((d) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || [d.title, d.original_filename, d.project_title, d.project_ref, d.category].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
    const matchesCat = catFilter === 'All' || d.category === catFilter;
    const matchesProj = projFilter === 'All' || String(d.project_id || '') === projFilter;
    return matchesSearch && matchesCat && matchesProj;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Document Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Organize contracts, building permits, construction plans, work orders, receipts, and site photos.</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg whitespace-nowrap transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        )}
      </div>

      {error && <div className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-sm text-red-700 dark:text-red-300">{error}</div>}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents, filenames, or projects..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
        </div>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <option value="All">All Categories</option>
          {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={projFilter} onChange={(e) => setProjFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <option value="All">All Projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">No documents uploaded yet. Upload contracts, permits, plans, or receipts.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Document Title</th>
                  <th className="text-left font-semibold px-4 py-3">Category</th>
                  <th className="text-left font-semibold px-4 py-3">Project</th>
                  <th className="text-left font-semibold px-4 py-3">File & Size</th>
                  <th className="text-left font-semibold px-4 py-3">Uploaded</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{d.title}</div>
                      {d.notes && <div className="text-xs text-slate-500 dark:text-slate-400">{d.notes}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-blue-900 dark:text-blue-400">{d.category}</td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">{d.project_ref ? `${d.project_ref} · ${d.project_title}` : 'Company-Wide'}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600 dark:text-slate-300">{d.original_filename} ({formatFileSize(d.file_size)})</td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDatePH(d.created_at)} · {d.uploaded_by}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => downloadWithAuth(`/api/documents/${d.id}/download`, d.original_filename)}
                          title="Download File"
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-900 dark:hover:text-blue-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleDelete(d.id)}
                            title="Delete Document"
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      <Modal open={modalOpen} title="Upload Project Document" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Project (Optional)</label>
              <select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="">Company-wide document</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_ref} · {p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Category *</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Document Title *</label>
              <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Signed Construction Contract / Building Permit" className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">File (Max 10MB: PDF, PNG, JPG, DOC, XLS, CSV) *</label>
              <input
                type="file"
                required
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Notes</label>
              <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg">Upload Document</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
