import { EllipsisVertical } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import './ActionMenu.css'

export interface MenuAction {
  label: string
  /** A second, quieter line that says what the action does. */
  hint?: string
  icon?: ReactNode
  /** Paints the action in the danger colour, for removals. */
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

interface ActionMenuProps {
  /** The accessible name of the button, also its tooltip. */
  label: string
  actions: MenuAction[]
  /** `lg` matches the big buttons of a banner. */
  size?: 'md' | 'lg'
  /** Which edge of the button the list lines up with. */
  align?: 'start' | 'end'
  className?: string
}

/**
 * The ⋮ button that holds a block's less used actions, so the block shows one main button: a list
 * opens under it, closes with Escape, a click outside or a choice, and is walked with the arrows.
 */
function ActionMenu({ label, actions, size = 'md', align = 'end', className }: ActionMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    // The first action takes the focus, so the arrows work at once.
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  if (actions.length === 0) return null

  const close = (focusButton: boolean) => {
    setOpen(false)
    if (focusButton) button.current?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(at + step + items.length) % items.length]?.focus()
  }

  return (
    <div
      ref={root}
      className={['action-menu', `action-menu--${size}`, className].filter(Boolean).join(' ')}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="action-menu__button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
      >
        <EllipsisVertical size={size === 'lg' ? 22 : 18} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={listId}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          className={`action-menu__list action-menu__list--${align}`}
          onKeyDown={onKeyDown}
        >
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              className={action.danger ? 'action-menu__item action-menu__item--danger' : 'action-menu__item'}
              disabled={action.disabled}
              onClick={() => {
                close(true)
                action.onSelect()
              }}
            >
              {action.icon && <span className="action-menu__icon">{action.icon}</span>}
              <span className="action-menu__text">
                {action.label}
                {action.hint && <span className="action-menu__hint">{action.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default ActionMenu
