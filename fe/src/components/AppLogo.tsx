interface AppLogoProps {
  /** Height (and width) in pixels. */
  height?: number
}

/** Yoru's mark: a cyan crescent moon holding a play button, on the night tile. Its colours are fixed, as the icon's. */
function AppLogo({ height = 22 }: AppLogoProps) {
  return (
    <svg className="app-logo" width={height} height={height} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="11" fill="#0a0d14" />
      <circle cx="23" cy="25" r="15" fill="#3ee0ff" />
      <circle cx="29" cy="20" r="12.5" fill="#0a0d14" />
      <path d="M25.5 13.5v13c0 1.1 1.2 1.7 2.1 1.1l9.6-6.5c.8-.5.8-1.7 0-2.2l-9.6-6.5c-.9-.6-2.1 0-2.1 1.1z" fill="#3ee0ff" />
    </svg>
  )
}

export default AppLogo
