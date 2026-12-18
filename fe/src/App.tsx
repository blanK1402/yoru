import { lazy, Suspense } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'

import AdminRoute from './components/AdminRoute'
import AppLogo from './components/AppLogo'
import ErrorBoundary from './components/ErrorBoundary'
import StatusMessage from './components/StatusMessage'
import UserSelector from './components/UserSelector'
import { useUser } from './context/useUser'
import type { MessageKey } from './i18n'
import AnimeLibraryPage from './pages/AnimeLibraryPage'
import AnimeSeriesPage from './pages/AnimeSeriesPage'
import AnimeTitlePage from './pages/AnimeTitlePage'
import AnimeWatchPage from './pages/AnimeWatchPage'
import CrashTestPage, { CRASH_TEST_ENABLED } from './pages/CrashTestPage'
import NotFoundPage from './pages/NotFoundPage'
import { usePreferences } from './preferences/usePreferences'
import { ANIME_PATH, DISCOVER_PATH, DOWNLOADS_PATH, SEARCH_PATH } from './services/animeLibrary'
import './App.css'

// Administrator screens are loaded when first opened: a user never downloads their code.
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const UsersPage = lazy(() => import('./pages/UsersPage'))
const UserEditPage = lazy(() => import('./pages/UserEditPage'))

interface NavEntry {
  to: string
  label: MessageKey
  end?: boolean
  adminOnly?: boolean
}

/** The sections of the top bar: the library for everyone; discovering, searching and downloading for administrators. */
const NAV: NavEntry[] = [
  { to: ANIME_PATH, label: 'nav.library', end: true },
  { to: DISCOVER_PATH, label: 'nav.discover', adminOnly: true },
  { to: SEARCH_PATH, label: 'nav.search', adminOnly: true },
  { to: DOWNLOADS_PATH, label: 'nav.downloads', adminOnly: true },
]

function TopNav() {
  const { t } = usePreferences()
  const { isAdmin } = useUser()
  const entries = NAV.filter((entry) => isAdmin || !entry.adminOnly)
  // A user has only the library: a bar with a single entry says nothing.
  if (entries.length < 2) return null
  return (
    <nav className="app__nav" aria-label={t('nav.label')}>
      {entries.map(({ to, label, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'app__nav-item active' : 'app__nav-item')}>
          {t(label)}
        </NavLink>
      ))}
    </nav>
  )
}

function App() {
  const { t } = usePreferences()
  const { pathname } = useLocation()
  // The player takes the whole width.
  const watching = pathname.startsWith('/watch/')

  return (
    <div className="app">
      <header className={watching ? 'app__header app__header--watch' : 'app__header'} data-testid="app-header">
        <Link to={ANIME_PATH} className="app__home" aria-label={t('app.goHome')}>
          <AppLogo height={34} />
          <span className="app__home-title">Yoru</span>
        </Link>
        <TopNav />
        <div className="app__account">
          <UserSelector />
        </div>
      </header>

      <main className={watching ? 'app__main app__main--watch' : 'app__main'}>
        <ErrorBoundary>
          <Suspense fallback={<StatusMessage role="status">{t('common.loading')}</StatusMessage>}>
            <Routes>
              <Route path={ANIME_PATH} element={<AnimeLibraryPage />} />
              <Route path={DISCOVER_PATH} element={<AdminRoute><AnimeLibraryPage view="discover" /></AdminRoute>} />
              <Route path={SEARCH_PATH} element={<AdminRoute><AnimeLibraryPage view="search" /></AdminRoute>} />
              <Route path={DOWNLOADS_PATH} element={<AdminRoute><AnimeLibraryPage view="downloads" /></AdminRoute>} />
              <Route path="/series/:seriesId" element={<AnimeSeriesPage />} />
              <Route path="/watch/:videoId" element={<AnimeWatchPage />} />
              {/* A title of reanime, from Descubrir or Buscar: what downloads it. */}
              <Route path="/title/:animeId" element={<AdminRoute><AnimeTitlePage /></AdminRoute>} />
              <Route path="/settings" element={<AdminRoute><SettingsPage /></AdminRoute>} />
              <Route path="/users" element={<AdminRoute><UsersPage /></AdminRoute>} />
              <Route path="/users/:userId" element={<AdminRoute><UserEditPage /></AdminRoute>} />
              <Route path="/anime" element={<Navigate to={ANIME_PATH} replace />} />
              {CRASH_TEST_ENABLED && <Route path="/crash-test" element={<CrashTestPage />} />}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  )
}

export default App
