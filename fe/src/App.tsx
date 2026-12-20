import { Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'

import AdminRoute from './components/AdminRoute'
import AppLogo from './components/AppLogo'
import ErrorBoundary from './components/ErrorBoundary'
import StatusMessage from './components/StatusMessage'
import UserSelector from './components/UserSelector'
import { useUser } from './context/useUser'
import { isActiveItem } from './hooks/useAnimeQueue'
import { usePolling } from './hooks/usePolling'
import AnimeLibraryPage from './pages/AnimeLibraryPage'
import AnimeSeriesPage from './pages/AnimeSeriesPage'
import AnimeTitlePage from './pages/AnimeTitlePage'
import AnimeWatchPage from './pages/AnimeWatchPage'
import CrashTestPage, { CRASH_TEST_ENABLED } from './pages/CrashTestPage'
import NotFoundPage from './pages/NotFoundPage'
import { usePreferences } from './preferences/usePreferences'
import { listAnimeDownloads } from './services/anime'
import { ANIME_PATH, DISCOVER_PATH, DOWNLOADS_PATH, SEARCH_PATH } from './services/animeLibrary'
import './App.css'

// Administrator screens are loaded when first opened: a user never downloads their code.
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const UsersPage = lazy(() => import('./pages/UsersPage'))
const UserEditPage = lazy(() => import('./pages/UserEditPage'))

/** How often the top bar asks how many episodes are still to download. */
const QUEUE_POLL_MS = 10000

/** The episodes waiting, downloading or paused, for the mark beside Descargas (administrators only). */
function useActiveDownloads(enabled: boolean): number {
  const [count, setCount] = useState(0)
  const read = useCallback(() => {
    listAnimeDownloads().then(
      (items) => setCount(items.filter(isActiveItem).length),
      () => undefined,
    )
  }, [])
  useEffect(() => {
    if (enabled) read()
  }, [enabled, read])
  usePolling(read, QUEUE_POLL_MS, enabled)
  return enabled ? count : 0
}

/**
 * The sections of the top bar: the library for everyone; Descubrir and Descargas for
 * administrators, Descargas with how many episodes are still coming. A line under the open one.
 */
function TopNav({ downloads }: { downloads: number }) {
  const { t, language } = usePreferences()
  const { isAdmin } = useUser()
  // A user has only the library: a bar with a single entry says nothing.
  if (!isAdmin) return null
  const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'app__nav-item active' : 'app__nav-item')
  return (
    <nav className="app__nav" aria-label={t('nav.label')}>
      <NavLink to={ANIME_PATH} end className={navClass}>
        {t('nav.library')}
      </NavLink>
      <NavLink to={DISCOVER_PATH} className={navClass}>
        {t('nav.discover')}
      </NavLink>
      <NavLink to={DOWNLOADS_PATH} className={navClass}>
        {t('nav.downloads')}
        {downloads > 0 && (
          <span className="app__nav-count" aria-label={t('nav.downloadsCount', { count: downloads })}>
            {new Intl.NumberFormat(language).format(downloads)}
          </span>
        )}
      </NavLink>
    </nav>
  )
}

/** Whether the page is scrolled: the bar over a banner turns solid once it is. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 8)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [])
  return scrolled
}

function App() {
  const { t } = usePreferences()
  const { isAdmin } = useUser()
  const { pathname } = useLocation()
  // The player takes the whole width.
  const watching = pathname.startsWith('/watch/')
  const scrolled = useScrolled()
  const downloads = useActiveDownloads(isAdmin)
  const headerClass = ['app__header', watching ? 'app__header--watch' : '', scrolled ? 'app__header--scrolled' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <div className="app">
      <header className={headerClass} data-testid="app-header">
        <Link to={ANIME_PATH} className="app__home" aria-label={t('app.goHome')}>
          <AppLogo height={34} />
          <span className="app__home-title">Yoru</span>
        </Link>
        <TopNav downloads={downloads} />
        <div className="app__account">
          {isAdmin && (
            <NavLink
              to={SEARCH_PATH}
              className={({ isActive }) => (isActive ? 'app__search active' : 'app__search')}
              aria-label={t('nav.search')}
              title={t('nav.search')}
            >
              <Search size={22} strokeWidth={2} aria-hidden="true" />
            </NavLink>
          )}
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
