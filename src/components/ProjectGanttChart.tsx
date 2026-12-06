import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, GitBranch, Calendar, Eye } from 'lucide-react';
import { formatDatePH, statusTextClass, todayManilaISO } from '../lib/format.ts';
import { useTheme } from '../lib/theme.tsx';
import type { Project, ProjectMilestone } from '../types.ts';

type TimeScale = 'weeks' | 'months' | 'quarters';

interface ProjectGanttChartProps {
  projects: Project[];
  onOpenProject: (projectId: number) => void;
}

interface FlatRow {
  rowKey: string;
  kind: 'project' | 'milestone';
  project: Project;
  milestone?: ProjectMilestone;
  startDate: string;
  endDate: string;
  yCenter: number;
  height: number;
}

interface DependencyEdge {
  id: string;
  fromKey: string;
  toKey: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isDelayed: boolean;
}

const PROJECT_ROW_H = 54;
const MILESTONE_ROW_H = 42;
const DAY_MS = 86_400_000;

function parseISODate(iso?: string | null): Date | null {
  if (!iso) return null;
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDaysUTC(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

function diffDays(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function projectBarFillClass(status: Project['status']): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-600 dark:bg-emerald-500';
    case 'On Hold':
      return 'bg-amber-600 dark:bg-amber-500';
    case 'Cancelled':
      return 'bg-slate-400 dark:bg-slate-500';
    default:
      return 'bg-blue-900 dark:bg-blue-600';
  }
}

function milestoneBarClass(status: ProjectMilestone['status']): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-600 border-emerald-700 dark:bg-emerald-600 dark:border-emerald-500';
    case 'In Progress':
      return 'bg-blue-800 border-blue-900 dark:bg-blue-600 dark:border-blue-500';
    case 'Delayed':
      return 'bg-red-600 border-red-700 dark:bg-red-600 dark:border-red-500';
    default:
      return 'bg-slate-400 border-slate-500 dark:bg-slate-600 dark:border-slate-500';
  }
}

export const ProjectGanttChart: React.FC<ProjectGanttChartProps> = ({
  projects,
  onOpenProject,
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [scale, setScale] = useState<TimeScale>('months');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>(() => {
    const init: Record<number, boolean> = {};
    projects.forEach((p, idx) => {
      if (idx < 2 || p.status === 'Ongoing' || p.status === 'Planning') {
        init[p.id] = true;
      }
    });
    return init;
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const todayISO = todayManilaISO();

  const toggleExpand = (projectId: number) => {
    setExpandedIds((prev) => ({ ...prev, [projectId]: !prev[projectId] }));
  };

  const expandAll = () => {
    const next: Record<number, boolean> = {};
    projects.forEach((p) => {
      next[p.id] = true;
    });
    setExpandedIds(next);
  };

  const collapseAll = () => {
    setExpandedIds({});
  };

  const pxPerDay = scale === 'weeks' ? 9 : scale === 'months' ? 4.2 : 2.1;

  const { minDate, totalDays, timelineWidth, ticks, todayX } = useMemo(() => {
    const dates: Date[] = [];
    const todayDate = parseISODate(todayISO);
    if (todayDate) dates.push(todayDate);

    for (const p of projects) {
      const s = parseISODate(p.start_date);
      const e = parseISODate(p.target_completion_date);
      if (s) dates.push(s);
      if (e) dates.push(e);
      for (const m of p.milestones || []) {
        const ms = parseISODate(m.start_date || m.due_date);
        const me = parseISODate(m.due_date);
        if (ms) dates.push(ms);
        if (me) dates.push(me);
      }
    }

    const fallback = todayDate || new Date(Date.UTC(2026, 11, 1));
    const rawMin = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : fallback;
    const rawMax = dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : addDaysUTC(fallback, 90);

    const paddedMin = addDaysUTC(rawMin, -10);
    // Align minDate to start of month for clean calendar headers
    const alignedMin = new Date(Date.UTC(paddedMin.getUTCFullYear(), paddedMin.getUTCMonth(), 1));
    const paddedMax = addDaysUTC(rawMax, 21);

    const spanDays = Math.max(45, diffDays(alignedMin, paddedMax));
    const width = Math.max(780, Math.round(spanDays * pxPerDay));

    const headerTicks: { label: string; x: number; key: string }[] = [];
    if (scale === 'weeks') {
      let cur = alignedMin;
      while (cur.getTime() <= paddedMax.getTime()) {
        const x = diffDays(alignedMin, cur) * pxPerDay;
        const label = cur.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          timeZone: 'UTC',
        });
        headerTicks.push({ key: toISODate(cur), label, x });
        cur = addDaysUTC(cur, 7);
      }
    } else if (scale === 'months') {
      let y = alignedMin.getUTCFullYear();
      let m = alignedMin.getUTCMonth();
      while (true) {
        const cur = new Date(Date.UTC(y, m, 1));
        if (cur.getTime() > paddedMax.getTime()) break;
        const x = diffDays(alignedMin, cur) * pxPerDay;
        const label = cur.toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        });
        headerTicks.push({ key: `${y}-${m}`, label, x });
        m += 1;
        if (m > 11) {
          m = 0;
          y += 1;
        }
      }
    } else {
      let y = alignedMin.getUTCFullYear();
      let q = Math.floor(alignedMin.getUTCMonth() / 3);
      while (true) {
        const cur = new Date(Date.UTC(y, q * 3, 1));
        if (cur.getTime() > paddedMax.getTime()) break;
        const x = diffDays(alignedMin, cur) * pxPerDay;
        headerTicks.push({ key: `${y}-Q${q + 1}`, label: `Q${q + 1} ${y}`, x });
        q += 1;
        if (q > 3) {
          q = 0;
          y += 1;
        }
      }
    }

    const tX = todayDate ? diffDays(alignedMin, todayDate) * pxPerDay : -1;

    return {
      minDate: alignedMin,
      totalDays: spanDays,
      timelineWidth: width,
      ticks: headerTicks,
      todayX: tX >= 0 && tX <= width ? tX : -1,
    };
  }, [projects, pxPerDay, scale, todayISO]);

  // Build visible flat rows and compute exact coordinates for bars & dependency arrows
  const { rows, rowByKey, edges, totalBodyHeight } = useMemo(() => {
    const flat: FlatRow[] = [];
    const lookup = new Map<string, FlatRow>();
    let currentY = 0;

    for (const p of projects) {
      const pKey = `proj-${p.id}`;
      const pRow: FlatRow = {
        rowKey: pKey,
        kind: 'project',
        project: p,
        startDate: p.start_date,
        endDate: p.target_completion_date >= p.start_date ? p.target_completion_date : p.start_date,
        yCenter: currentY + PROJECT_ROW_H / 2,
        height: PROJECT_ROW_H,
      };
      flat.push(pRow);
      lookup.set(pKey, pRow);
      currentY += PROJECT_ROW_H;

      const isExpanded = Boolean(expandedIds[p.id]);
      if (isExpanded && Array.isArray(p.milestones)) {
        for (const m of p.milestones) {
          const mStart = m.start_date || p.start_date || m.due_date;
          const mEnd = m.due_date >= mStart ? m.due_date : mStart;
          const mKey = `ms-${m.id}`;
          const mRow: FlatRow = {
            rowKey: mKey,
            kind: 'milestone',
            project: p,
            milestone: m,
            startDate: mStart,
            endDate: mEnd,
            yCenter: currentY + MILESTONE_ROW_H / 2,
            height: MILESTONE_ROW_H,
          };
          flat.push(mRow);
          lookup.set(mKey, mRow);
          currentY += MILESTONE_ROW_H;
        }
      }
    }

    const getBarSpan = (startIso: string, endIso: string) => {
      const s = parseISODate(startIso) || minDate;
      const e = parseISODate(endIso) || s;
      const xStart = Math.max(0, diffDays(minDate, s) * pxPerDay);
      const rawWidth = Math.max(1, diffDays(s, e) + 1) * pxPerDay;
      return { xStart, width: Math.max(14, rawWidth) };
    };

    const depEdges: DependencyEdge[] = [];
    for (const row of flat) {
      if (row.kind === 'project' && row.project.depends_on_project_id) {
        const predKey = `proj-${row.project.depends_on_project_id}`;
        const pred = lookup.get(predKey);
        if (pred) {
          const pSpan = getBarSpan(pred.startDate, pred.endDate);
          const sSpan = getBarSpan(row.startDate, row.endDate);
          depEdges.push({
            id: `${predKey}->${row.rowKey}`,
            fromKey: predKey,
            toKey: row.rowKey,
            x1: pSpan.xStart + pSpan.width,
            y1: pred.yCenter,
            x2: sSpan.xStart,
            y2: row.yCenter,
            isDelayed: pred.project.status === 'On Hold' || row.project.status === 'On Hold',
          });
        }
      }
      if (row.kind === 'milestone' && row.milestone?.depends_on_milestone_id) {
        const predKey = `ms-${row.milestone.depends_on_milestone_id}`;
        const pred = lookup.get(predKey);
        if (pred) {
          const pSpan = getBarSpan(pred.startDate, pred.endDate);
          const sSpan = getBarSpan(row.startDate, row.endDate);
          depEdges.push({
            id: `${predKey}->${row.rowKey}`,
            fromKey: predKey,
            toKey: row.rowKey,
            x1: pSpan.xStart + pSpan.width,
            y1: pred.yCenter,
            x2: sSpan.xStart,
            y2: row.yCenter,
            isDelayed: pred.milestone?.status === 'Delayed' || row.milestone.status === 'Delayed',
          });
        }
      }
    }

    return {
      rows: flat,
      rowByKey: lookup,
      edges: depEdges,
      totalBodyHeight: currentY,
    };
  }, [projects, expandedIds, minDate, pxPerDay]);

  const computeBar = (startIso: string, endIso: string) => {
    const s = parseISODate(startIso) || minDate;
    const e = parseISODate(endIso) || s;
    const xStart = Math.max(0, diffDays(minDate, s) * pxPerDay);
    const days = Math.max(1, diffDays(s, e) + 1);
    const width = Math.max(14, days * pxPerDay);
    return { xStart, width, days };
  };

  const selectedRow = selectedKey ? rowByKey.get(selectedKey) || null : null;

  const milestoneNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of projects) {
      for (const m of p.milestones || []) {
        map.set(m.id, m.title);
      }
    }
    return map;
  }, [projects]);

  const projectRefMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of projects) {
      map.set(p.id, `${p.project_ref} · ${p.title}`);
    }
    return map;
  }, [projects]);

  if (projects.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        No projects match your current filter. Clear filters or create a project to view its Gantt timeline.
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Project Schedule &amp; Dependency Gantt
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track project durations, milestone dependencies, and critical-path progress ({totalDays} days spanned)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md whitespace-nowrap"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md whitespace-nowrap"
            >
              Collapse All
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['weeks', 'months', 'quarters'] as TimeScale[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setScale(mode)}
                className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap ${
                  scale === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-2.5 rounded-xs bg-blue-900 dark:bg-blue-600 inline-block" />
          Ongoing / Planning
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500 inline-block" />
          Completed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-2.5 rounded-xs bg-red-600 dark:bg-red-500 inline-block" />
          Delayed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rotate-45 bg-blue-900 dark:bg-blue-500 inline-block" />
          Milestone Target
        </span>
        <span className="inline-flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          Dependency Link
        </span>
        {todayX >= 0 && (
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-red-700 dark:text-red-400">
            <span className="w-3 border-t-2 border-dashed border-red-600 dark:border-red-400 inline-block" />
            Today ({formatDatePH(todayISO)})
          </span>
        )}
      </div>

      {/* Scrollable Gantt Canvas */}
      <div className="overflow-x-auto">
        <div className="min-w-max">
          {/* Calendar Header Row */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
            <div className="w-[290px] sm:w-[340px] shrink-0 sticky left-0 z-20 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
              <span>Project / Milestone</span>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">Progress</span>
            </div>
            <div className="relative h-9" style={{ width: timelineWidth }}>
              {ticks.map((t) => (
                <div
                  key={t.key}
                  style={{ left: t.x }}
                  className="absolute top-0 bottom-0 border-l border-slate-200 dark:border-slate-800 px-2 flex items-center text-[11px] font-mono tabular-nums font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
                >
                  {t.label}
                </div>
              ))}
              {todayX >= 0 && (
                <div
                  style={{ left: todayX }}
                  className="absolute top-0 bottom-0 border-l-2 border-dashed border-red-500 pointer-events-none"
                />
              )}
            </div>
          </div>

          {/* Rows + SVG Connector Overlay */}
          <div className="relative flex">
            {/* Sticky Left Task Column */}
            <div className="w-[290px] sm:w-[340px] shrink-0 sticky left-0 z-20 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => {
                const isSelected = selectedKey === row.rowKey;
                if (row.kind === 'project') {
                  const p = row.project;
                  const msCount = p.milestones?.length || 0;
                  const isExp = Boolean(expandedIds[p.id]);
                  const predName = p.depends_on_project_id ? projectRefMap.get(p.depends_on_project_id) : null;
                  return (
                    <div
                      key={row.rowKey}
                      style={{ height: row.height }}
                      onClick={() => setSelectedKey(row.rowKey)}
                      className={`px-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/70 dark:bg-blue-950/50' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(p.id);
                          }}
                          title={isExp ? 'Collapse milestones' : 'Expand milestones'}
                          className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded shrink-0"
                        >
                          {isExp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            <span className="font-mono text-blue-900 dark:text-blue-400 mr-1.5">{p.project_ref}</span>
                            {p.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {msCount} {msCount === 1 ? 'milestone' : 'milestones'}
                            {predName ? ` · After ${predName.split(' · ')[0]}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono tabular-nums text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {p.completion_pct}%
                        </div>
                        <div className={`text-[10px] ${statusTextClass(p.status)}`}>{p.status}</div>
                      </div>
                    </div>
                  );
                }

                const m = row.milestone!;
                const predMsName = m.depends_on_milestone_id ? milestoneNameMap.get(m.depends_on_milestone_id) : null;
                return (
                  <div
                    key={row.rowKey}
                    style={{ height: row.height }}
                    onClick={() => setSelectedKey(row.rowKey)}
                    className={`pl-9 pr-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70 dark:bg-blue-950/50' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{m.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {formatDatePH(row.startDate)} → {formatDatePH(row.endDate)}
                        {predMsName ? ` · After ${predMsName}` : ''}
                      </div>
                    </div>
                    <div className={`text-[11px] shrink-0 ${statusTextClass(m.status)}`}>
                      {m.status}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Timeline Grid & Bars */}
            <div className="relative" style={{ width: timelineWidth, height: totalBodyHeight }}>
              {/* Vertical Tick Gridlines */}
              {ticks.map((t) => (
                <div
                  key={t.key}
                  style={{ left: t.x }}
                  className="absolute top-0 bottom-0 border-l border-slate-100 dark:border-slate-800/80 pointer-events-none"
                />
              ))}

              {/* Today Reference Line */}
              {todayX >= 0 && (
                <div
                  style={{ left: todayX }}
                  className="absolute top-0 bottom-0 border-l-2 border-dashed border-red-500/80 z-10 pointer-events-none"
                />
              )}

              {/* Row Tracks & Bars */}
              {rows.map((row) => {
                const { xStart, width } = computeBar(row.startDate, row.endDate);
                const isSelected = selectedKey === row.rowKey;

                if (row.kind === 'project') {
                  const p = row.project;
                  const pct = Math.min(100, Math.max(0, Number(p.completion_pct || 0)));
                  const fillCls = projectBarFillClass(p.status);
                  return (
                    <div
                      key={row.rowKey}
                      style={{ height: row.height }}
                      onClick={() => setSelectedKey(row.rowKey)}
                      className={`relative border-b border-slate-100 dark:border-slate-800 flex items-center cursor-pointer ${
                        isSelected ? 'bg-blue-50/40 dark:bg-blue-950/30' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedKey(row.rowKey);
                        }}
                        onDoubleClick={() => onOpenProject(p.id)}
                        style={{ left: xStart, width }}
                        title={`${p.project_ref}: ${formatDatePH(row.startDate)} to ${formatDatePH(row.endDate)} (${pct}%) — Double-click to inspect`}
                        className={`absolute h-6 rounded-md bg-slate-200/90 dark:bg-slate-800 border overflow-hidden text-left transition-shadow ${
                          isSelected ? 'border-blue-900 dark:border-blue-400 ring-2 ring-blue-900/20 dark:ring-blue-400/30' : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        <div
                          className={`h-full ${fillCls} transition-all`}
                          style={{ width: `${pct}%` }}
                        />
                        <span className="absolute inset-0 px-2 flex items-center justify-between text-[11px] font-mono tabular-nums font-semibold">
                          <span className={pct > 25 ? 'text-white drop-shadow-xs truncate' : 'text-slate-800 dark:text-slate-200 truncate'}>
                            {p.project_ref}
                          </span>
                          <span className={pct > 82 ? 'text-white' : 'text-slate-700 dark:text-slate-200'}>
                            {pct}%
                          </span>
                        </span>
                      </button>

                      {/* Milestone diamond markers along collapsed project bar */}
                      {!expandedIds[p.id] &&
                        (p.milestones || []).map((m) => {
                          const mDate = parseISODate(m.due_date);
                          if (!mDate) return null;
                          const mX = Math.max(0, diffDays(minDate, mDate) * pxPerDay);
                          return (
                            <div
                              key={m.id}
                              style={{ left: mX - 5 }}
                              title={`Milestone: ${m.title} (${formatDatePH(m.due_date)} · ${m.status})`}
                              className={`absolute w-2.5 h-2.5 rotate-45 border border-white dark:border-slate-900 z-10 ${
                                m.status === 'Completed'
                                  ? 'bg-emerald-600'
                                  : m.status === 'Delayed'
                                  ? 'bg-red-600'
                                  : 'bg-blue-900 dark:bg-blue-500'
                              }`}
                            />
                          );
                        })}
                    </div>
                  );
                }

                const m = row.milestone!;
                const mCls = milestoneBarClass(m.status);
                return (
                  <div
                    key={row.rowKey}
                    style={{ height: row.height }}
                    onClick={() => setSelectedKey(row.rowKey)}
                    className={`relative border-b border-slate-100 dark:border-slate-800 flex items-center cursor-pointer ${
                      isSelected ? 'bg-blue-50/40 dark:bg-blue-950/30' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedKey(row.rowKey);
                      }}
                      onDoubleClick={() => onOpenProject(row.project.id)}
                      style={{ left: xStart, width }}
                      title={`${m.title}: ${formatDatePH(row.startDate)} to ${formatDatePH(row.endDate)} (${m.status})`}
                      className={`absolute h-4 rounded border flex items-center px-1.5 text-[10px] font-medium text-white truncate transition-shadow ${mCls} ${
                        isSelected ? 'ring-2 ring-blue-900/30 dark:ring-blue-400/40' : ''
                      }`}
                    >
                      <span className="truncate">{width > 70 ? m.title : ''}</span>
                    </button>
                    {/* End milestone diamond */}
                    <div
                      style={{ left: xStart + width - 4 }}
                      className={`absolute w-2.5 h-2.5 rotate-45 border border-white dark:border-slate-900 pointer-events-none ${
                        m.status === 'Completed'
                          ? 'bg-emerald-700'
                          : m.status === 'Delayed'
                          ? 'bg-red-700'
                          : 'bg-slate-800 dark:bg-slate-300'
                      }`}
                    />
                  </div>
                );
              })}

              {/* SVG Dependency Arrows Overlay */}
              {edges.length > 0 && (
                <svg
                  width={timelineWidth}
                  height={totalBodyHeight}
                  className="absolute inset-0 pointer-events-none z-10"
                >
                  <defs>
                    <marker
                      id="gantt-arrow-default"
                      markerWidth="6"
                      markerHeight="6"
                      refX="5"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M0,0 L6,3 L0,6 Z" fill={isDark ? '#64748B' : '#64748B'} />
                    </marker>
                    <marker
                      id="gantt-arrow-active"
                      markerWidth="6"
                      markerHeight="6"
                      refX="5"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M0,0 L6,3 L0,6 Z" fill={isDark ? '#60A5FA' : '#1E3A8A'} />
                    </marker>
                    <marker
                      id="gantt-arrow-delayed"
                      markerWidth="6"
                      markerHeight="6"
                      refX="5"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M0,0 L6,3 L0,6 Z" fill={isDark ? '#F87171' : '#DC2626'} />
                    </marker>
                  </defs>
                  {edges.map((edge) => {
                    const isHighlighted = selectedKey === edge.fromKey || selectedKey === edge.toKey;
                    const strokeColor = edge.isDelayed
                      ? (isDark ? '#F87171' : '#DC2626')
                      : isHighlighted
                      ? (isDark ? '#60A5FA' : '#1E3A8A')
                      : (isDark ? '#64748B' : '#94A3B8');
                    const markerId = edge.isDelayed
                      ? 'url(#gantt-arrow-delayed)'
                      : isHighlighted
                      ? 'url(#gantt-arrow-active)'
                      : 'url(#gantt-arrow-default)';

                    let pathD = '';
                    if (edge.x2 >= edge.x1 + 12) {
                      const turnX = edge.x1 + Math.min(16, (edge.x2 - edge.x1) / 2);
                      pathD = `M ${edge.x1} ${edge.y1} L ${turnX} ${edge.y1} L ${turnX} ${edge.y2} L ${edge.x2 - 2} ${edge.y2}`;
                    } else {
                      const midY = (edge.y1 + edge.y2) / 2;
                      const outX = edge.x1 + 10;
                      const inX = Math.max(2, edge.x2 - 12);
                      pathD = `M ${edge.x1} ${edge.y1} L ${outX} ${edge.y1} L ${outX} ${midY} L ${inX} ${midY} L ${inX} ${edge.y2} L ${edge.x2 - 2} ${edge.y2}`;
                    }

                    return (
                      <path
                        key={edge.id}
                        d={pathD}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 2 : 1.35}
                        markerEnd={markerId}
                      />
                    );
                  })}
                </svg>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Selected Item Schedule Inspector Footer */}
      <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-4 text-xs">
        {selectedRow ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
              <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {selectedRow.kind === 'project'
                  ? `${selectedRow.project.project_ref} · ${selectedRow.project.title}`
                  : `${selectedRow.project.project_ref} · ${selectedRow.milestone?.title}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatDatePH(selectedRow.startDate)} to {formatDatePH(selectedRow.endDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {computeBar(selectedRow.startDate, selectedRow.endDate).days} days
              </span>
              {selectedRow.kind === 'milestone' && selectedRow.milestone?.depends_on_milestone_id && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Depends on: <strong className="font-medium text-slate-900 dark:text-slate-100">{milestoneNameMap.get(selectedRow.milestone.depends_on_milestone_id)}</strong>
                  </span>
                </>
              )}
              {selectedRow.kind === 'project' && selectedRow.project.depends_on_project_id && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Depends on: <strong className="font-medium text-slate-900 dark:text-slate-100">{projectRefMap.get(selectedRow.project.depends_on_project_id)}</strong>
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenProject(selectedRow.project.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 dark:text-blue-400 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Manage Milestones &amp; Dependencies</span>
            </button>
          </>
        ) : (
          <div className="text-slate-500 dark:text-slate-400">
            Click any project or milestone bar to inspect dates and highlight dependency links, or double-click to edit milestones.
          </div>
        )}
      </div>
    </div>
  );
};
