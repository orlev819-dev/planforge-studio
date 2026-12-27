import { useMemo, useState } from 'react';
import type { Project } from '../../../../packages/shared-types/src/index';
import { projectMetrics, formatArea, duplicateProject, parseProject } from '../../../../packages/geometry/src/index';
import { buildDrawing, toSVG, readProjectJSON } from '../../../../packages/cad-io/src/index';
import { go, newProject, persistProject, removeProjectForever, toast, useStore } from '../store';
import { useT } from '../i18n';
import { Modal } from '../components/fields';
import { Icon, type IconName } from '../components/Icon';
import { uid } from '../../../../packages/geometry/src/model';

const thumbCache = new WeakMap<Project, string>();
function thumbnail(p: Project): string | null {
  const f = p.floors.find((x) => Object.keys(x.rooms).length);
  if (!f) return null;
  if (!thumbCache.has(p)) {
    const svg = toSVG(buildDrawing(f, { assets: p.assets, unit: p.settings.unit, precision: 1, dimensions: false, labels: false, annotations: false }), { background: '#fbfbfa', fit: true });
    thumbCache.set(p, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  }
  return thumbCache.get(p)!;
}

/** "2 days ago" in the user's language, from the real timestamp. */
function relTime(ts: number, lang: string): string {
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536e6], ['month', 2592e6], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
  const diff = ts - Date.now();
  const rtf = new Intl.RelativeTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { numeric: 'auto' });
  for (const [unit, ms] of units) if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  return rtf.format(0, 'minute');
}

export function Dashboard() {
  const { t, lang } = useT();
  const projects = useStore((s) => s.projects);
  const loaded = useStore((s) => s.loaded);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Project['status']>('active');
  const [sort, setSort] = useState<'modified' | 'name'>('modified');
  const [range, setRange] = useState<'all' | '7' | '30'>('all');
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [mode, setModeState] = useState<'grid' | 'list'>(() => (localStorage.getItem('planforge.cards') === 'list' ? 'list' : 'grid'));
  const setMode = (m: 'grid' | 'list') => { setModeState(m); try { localStorage.setItem('planforge.cards', m); } catch { /* storage unavailable */ } };

  const list = useMemo(() => {
    const now = Date.now();
    return projects
      .filter((p) => p.status === tab)
      .filter((p) => `${p.name} ${p.address} ${p.description}`.toLowerCase().includes(q.toLowerCase()))
      .filter((p) => range === 'all' || now - p.updatedAt <= Number(range) * 86400000)
      .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, lang) : b.updatedAt - a.updatedAt));
  }, [projects, q, tab, sort, range, lang]);

  const setStatus = (p: Project, status: Project['status']) => persistProject({ ...p, status, updatedAt: Date.now() });

  async function importJson(file: File) {
    try {
      const p = parseProject(readProjectJSON(await file.text())) as Project;
      const exists = projects.some((x) => x.id === p.id);
      await persistProject(exists ? { ...p, id: uid(), name: `${p.name} (imported)` } : p);
      toast(`Imported "${p.name}"`);
    } catch (e) { toast(`Import failed: ${(e as Error).message.slice(0, 200)}`, 'error'); }
  }

  const stats = useMemo(() => {
    const live = projects.filter((p) => p.status !== 'deleted');
    const act = live.filter((p) => p.status === 'active');
    return { total: live.length, active: act.length, area: act.reduce((n, p) => n + projectMetrics(p).grossArea, 0) };
  }, [projects]);
  const unit = projects[0]?.settings.unit ?? 'm';

  const TABS: { s: Project['status']; icon: IconName }[] = [{ s: 'active', icon: 'bolt' }, { s: 'archived', icon: 'check' }, { s: 'deleted', icon: 'bin' }];

  return (
    <div className="dashboard" data-testid="dashboard">
      <div className="dash-bar">
        <div className="searchbox">
          <Icon name="search" size={18} />
          <input className="search" data-testid="project-search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="btn" data-testid="import-json"><Icon name="import" size={18} /><span className="lbl">{t('importJson')}</span>
          <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} /></label>
        <button className="btn primary" data-testid="new-project" onClick={() => setCreating(true)}><Icon name="plus" size={18} /><span className="lbl">{t('newProject')}</span></button>
      </div>

      <header className="dash-head">
        <i className="accent-bar" aria-hidden />
        <h1>{t('projects')}</h1>
        <p className="muted">{t('projectsSub')}</p>
      </header>

      <div className="dash-filters">
        <div className="chips">
          {TABS.map(({ s, icon }) => (
            <button key={s} className={`chip ${tab === s ? 'on' : ''}`} data-testid={`tab-${s}`} onClick={() => setTab(s)}>
              <Icon name={icon} size={16} /> {t(s === 'deleted' ? 'trash' : s)} ({projects.filter((p) => p.status === s).length})
            </button>
          ))}
        </div>
        <label className="sel-pill"><Icon name="filter" size={16} />
          <select value={range} onChange={(e) => setRange(e.target.value as typeof range)} aria-label={t('modified')}>
            <option value="all">{t('modified')}: {t('all')}</option><option value="7">≤ 7d</option><option value="30">≤ 30d</option>
          </select></label>
        <label className="sel-pill"><Icon name="calendar" size={16} />
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="sort"><option value="modified">{t('sortModified')}</option><option value="name">{t('sortName')}</option></select></label>
        <div className="grow" />
        <div className="seg view-seg">
          <button className={mode === 'grid' ? 'on' : ''} data-testid="view-grid" aria-label={t('gridView')} title={t('gridView')} onClick={() => setMode('grid')}><Icon name="gridView" size={18} /></button>
          <button className={mode === 'list' ? 'on' : ''} data-testid="view-list" aria-label={t('listView')} title={t('listView')} onClick={() => setMode('list')}><Icon name="listView" size={18} /></button>
        </div>
      </div>

      <div className="dash-grid">
        <div className="dash-col">
          {loaded && !list.length && <p className="empty">{tab === 'active' && !q ? t('noProjects') : '—'}</p>}
          <div className={`cards ${mode}`}>
            {list.map((p) => {
              const m = projectMetrics(p);
              const th = thumbnail(p);
              return (
                <article key={p.id} className="card" data-testid="project-card">
                  <button className="thumb" onClick={() => p.status !== 'deleted' && go({ page: 'editor', projectId: p.id })} aria-label={`${t('open')} ${p.name}`}>
                    {th ? <img src={th} alt="" /> : <span className="muted">∅</span>}
                    <span className={`thumb-badge ${p.status}`}><Icon name={p.status === 'active' ? 'check' : p.status === 'archived' ? 'archiveBox' : 'bin'} size={14} /> {t(p.status === 'active' ? 'stActive' : p.status === 'archived' ? 'stArchived' : 'stDeleted')}</span>
                  </button>
                  <div className="card-body">
                    <h3 title={p.name}>{p.name} {p.isDemo && <span className="badge">{t('demo')}</span>}</h3>
                    {p.address && <div className="muted ellipsis">{p.address}</div>}
                    <div className="card-meta">
                      <span><Icon name="stack" size={15} /> {p.floors.length} {t('floors')}</span>
                      <span data-testid="card-area"><Icon name="areaSq" size={15} /> {formatArea(m.grossArea, p.settings.unit, 2)}</span>
                      <span><Icon name="calendar" size={15} /> {new Date(p.updatedAt).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB')}</span>
                    </div>
                    <div className="card-note">
                      <span className="nb"><Icon name="check" size={18} /></span>
                      <span><b>{t('upToDate')}</b><small>{t('lastModified')}: {relTime(p.updatedAt, lang)}</small></span>
                    </div>
                    <div className="card-actions">
                      {p.status !== 'deleted' && <button className="btn sm primary" data-testid="open-project" onClick={() => go({ page: 'editor', projectId: p.id })}><Icon name="play" size={16} /> {t('open')}</button>}
                      {p.status !== 'deleted' && <button className="btn sm" onClick={() => setRenaming(p)}><Icon name="pencil" size={16} /> {t('rename')}</button>}
                      {p.status !== 'deleted' && <button className="btn sm" onClick={() => persistProject(duplicateProject(p))}><Icon name="copy" size={16} /> {t('duplicate')}</button>}
                      {p.status === 'active' && <button className="btn sm" onClick={() => setStatus(p, 'archived')}><Icon name="archiveBox" size={16} /> {t('archive')}</button>}
                      {p.status === 'archived' && <button className="btn sm" onClick={() => setStatus(p, 'active')}><Icon name="undo" size={16} /> {t('unarchive')}</button>}
                      {p.status !== 'deleted' && <button className="btn sm danger" onClick={() => setStatus(p, 'deleted')}><Icon name="bin" size={16} /> {t('delete')}</button>}
                      {p.status === 'deleted' && <button className="btn sm" onClick={() => setStatus(p, 'active')}><Icon name="undo" size={16} /> {t('restore')}</button>}
                      {p.status === 'deleted' && <button className="btn sm danger" onClick={() => { if (confirm(`${t('deleteForever')}: ${p.name}?`)) void removeProjectForever(p.id); }}><Icon name="bin" size={16} /> {t('deleteForever')}</button>}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {tab === 'active' && (
            <section className="cta" data-testid="dash-cta">
              <svg className="cta-art" viewBox="0 0 260 150" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M20 98c0-9 6-16 15-16h30v32H35c-9 0-15-7-15-16Z" /><path d="M35 82c8 0 14 7 14 16s-6 16-14 16" strokeOpacity=".55" />
                <path d="M72 122V70l46-33 46 33v52z" /><path d="M104 122V98h26v24" /><path d="M136 78h20v17h-20zM146 78v17M136 86h20" />
                <path d="M58 122h178" />
                <path d="M212 122v-22" strokeOpacity=".55" /><circle cx="212" cy="88" r="14" strokeOpacity=".55" />
                <circle cx="196" cy="40" r="15" strokeOpacity=".6" /><path d="M196 33v14M189 40h14" strokeOpacity=".6" />
              </svg>
              <h2>{t('startNext')}</h2>
              <p className="muted">{t('startNextSub')}</p>
              <button className="btn primary" data-testid="cta-new-project" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> {t('newProject')}</button>
            </section>
          )}
        </div>

        <aside className="stat-rail" aria-label={t('projects')}>
          <div className="stat-card blue"><span className="si"><Icon name="folder" size={20} /></span><div><b data-testid="stat-total">{stats.total}</b><small>{t('totalProjects')}</small></div></div>
          <div className="stat-card green"><span className="si"><Icon name="check" size={20} /></span><div><b data-testid="stat-active">{stats.active}</b><small>{t('activeProjects')}</small></div></div>
          <div className="stat-card violet"><span className="si"><Icon name="areaSq" size={20} /></span><div><b data-testid="stat-area">{formatArea(stats.area, unit, 2)}</b><small>{t('totalArea')}</small></div></div>
        </aside>
      </div>

      {creating && <ProjectForm title={t('newProject')} onClose={() => setCreating(false)} onSubmit={async (v) => { const p = await newProject(v.name, v.address, v.description); setCreating(false); go({ page: 'editor', projectId: p.id }); }} />}
      {renaming && <ProjectForm title={t('rename')} initial={renaming} onClose={() => setRenaming(null)} onSubmit={async (v) => { await persistProject({ ...renaming, ...v, updatedAt: Date.now() }); setRenaming(null); }} />}
    </div>
  );
}

function ProjectForm({ title, initial, onClose, onSubmit }: { title: string; initial?: Project; onClose: () => void; onSubmit: (v: { name: string; address: string; description: string }) => void }) {
  const { t } = useT();
  const [name, setName] = useState(initial?.name ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const submit = () => { if (!name.trim()) { toast(t('projectName'), 'error'); return; } onSubmit({ name: name.trim(), address, description }); };
  return (
    <Modal title={title} onClose={onClose} testId="project-form" footer={<><button className="btn" onClick={onClose}>{t('cancel')}</button><button className="btn primary" data-testid="project-submit" onClick={submit}>{initial ? t('save') : t('create')}</button></>}>
      <label className="field"><span>{t('projectName')}</span><input autoFocus data-testid="project-name-input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} /></label>
      <label className="field"><span>{t('address')}</span><input value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <label className="field"><span>{t('description')}</span><textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
    </Modal>
  );
}
