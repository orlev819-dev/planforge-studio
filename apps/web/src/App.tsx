import { useEffect } from 'react';
import { go, loadProjects, useStore, getState, type Route } from './store';
import { useT, type TKey } from './i18n';
import { Dashboard } from './views/Dashboard';
import { Editor } from './views/Editor';
import { LibraryPage, ReportsPage, SettingsPage } from './views/Pages';
import { Icon, type IconName } from './components/Icon';

const NAV: { key: TKey; route?: Route['page']; icon: IconName; ready: boolean }[] = [
  { key: 'dashboard', route: 'dashboard', icon: 'home', ready: true },
  { key: 'floorPlans', route: 'editor', icon: 'plan', ready: true },
  { key: 'library', route: 'library', icon: 'library', ready: true },
  { key: 'reports', route: 'reports', icon: 'reports', ready: true },
  { key: 'estimates', icon: 'estimates', ready: false },
  { key: 'team', icon: 'team', ready: false },
  { key: 'settings', route: 'settings', icon: 'settings', ready: true },
];

function routeFromHash(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  const m = h.match(/^project\/([\w-]+)/);
  if (m) return { page: 'editor', projectId: m[1] };
  if (h === 'library' || h === 'reports' || h === 'settings') return { page: h };
  return { page: 'dashboard' };
}

export function App() {
  const { t, dir, lang } = useT();
  const route = useStore((s) => s.route);
  const theme = useStore((s) => s.theme);
  const toast = useStore((s) => s.toast);
  const project = useStore((s) => s.project);

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = theme;
  }, [dir, lang, theme]);

  useEffect(() => {
    loadProjects().then(() => {
      const r = routeFromHash();
      if (r.page === 'editor' && !getState().projects.some((p) => p.id === r.projectId)) go({ page: 'dashboard' });
      else go(r);
    });
  }, []);

  return (
    <div className="app">
      <nav className="nav" aria-label="main">
        <div className="brand" title="PlanForge Studio">
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
              <path d="M5 4.6h9l5 5v9.8H5z" /><path d="M14 4.6v5h5M9 13.2h6M9 16.4h4" />
            </svg>
          </span>
          <span>PlanForge</span>
        </div>
        {NAV.map((n) => {
          const active = n.route === route.page;
          const disabled = !n.ready || (n.route === 'editor' && !project);
          return (
            <button key={n.key} className={`nav-item ${active ? 'on' : ''}`} disabled={disabled} data-testid={`nav-${n.key}`}
              title={!n.ready ? t('notImplemented') : t(n.key)}
              onClick={() => { if (n.route === 'editor' && project) go({ page: 'editor', projectId: project.id }); else if (n.route && n.route !== 'editor') go({ page: n.route } as Route); }}>
              <span className="ni"><Icon name={n.icon} /></span><span className="nl">{t(n.key)}</span>{!n.ready && <small className="soon">—</small>}
            </button>
          );
        })}
        <div className="grow" />
        <div className="nav-foot" aria-hidden>
          <svg className="nav-art" viewBox="0 0 220 140" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M24 76 110 22l86 54" /><path d="M44 68v52h132V68" /><path d="M26 120h168" />
            <path d="M98 120V94h24v26" />
            <path d="M60 84h28v22H60zM74 84v22M60 95h28" /><path d="M134 84h24v22h-24zM146 84v22" />
            <path d="M196 120v-20" strokeOpacity=".55" /><circle cx="196" cy="88" r="12" strokeOpacity=".55" />
            <path d="M32 120v-14" strokeOpacity=".55" /><circle cx="32" cy="96" r="10" strokeOpacity=".55" />
          </svg>
          <div className="nav-tag"><span>{t('tagline')}</span><i /></div>
        </div>
      </nav>
      <main className="main">
        {route.page === 'dashboard' && <Dashboard />}
        {route.page === 'editor' && <Editor />}
        {route.page === 'library' && <LibraryPage />}
        {route.page === 'reports' && <ReportsPage />}
        {route.page === 'settings' && <SettingsPage />}
      </main>
      {toast && <div className={`toast ${toast.kind}`} role="status" data-testid="toast">{toast.text}</div>}
    </div>
  );
}
