import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@renderer/components/ui/dialog'
import { usePauseForDialog } from '@renderer/services/player-runtime/context'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
  container?: Element | null
  open: boolean
  title: string
  description: string
  confirmLabel: string
  pending?: boolean
  error?: string
  onCancel: () => void
  onConfirm: () => void
}

export function PlayerConfirmDialog({
  container,
  open,
  title,
  description,
  confirmLabel,
  pending,
  error,
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useTranslation('common')
  usePauseForDialog(open)
  const triggerRef = useRef<HTMLElement | null>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onCancel()
      }}
    >
      <DialogContent
        container={container}
        data-player-confirm=""
        aria-busy={pending}
        className="no-drag-region player-glass bg-player-surface w-[min(440px,calc(100%-2rem))] gap-5 rounded-2xl border-white/15 p-6 text-[var(--player-fg)] [&_[data-dialog-close]]:text-[var(--player-fg-muted)] aria-busy:[&_[data-dialog-close]]:hidden"
        onOpenAutoFocus={() => {
          triggerRef.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null
        }}
        onCloseAutoFocus={(event) => {
          if (triggerRef.current?.isConnected) {
            event.preventDefault()
            triggerRef.current.focus({ preventScroll: true })
          }
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader className="space-y-2 text-left">
          <DialogTitle className="pr-6 leading-6">{title}</DialogTitle>
          <DialogDescription className="leading-relaxed text-white/75">
            {description}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-[var(--player-fg)]">
            {error}
          </p>
        )}
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button
            variant="ghost"
            className="rounded-[9px] bg-[var(--player-settings-raised)] text-[var(--player-fg-muted)] hover:bg-[var(--player-settings-selected)] hover:text-[var(--player-fg)] focus-visible:ring-1 focus-visible:ring-[var(--player-focus)] focus-visible:ring-offset-0"
            disabled={pending}
            onClick={onCancel}
          >
            {t('action.cancel')}
          </Button>
          <Button
            variant="ghost"
            className="rounded-[9px] border border-[var(--player-settings-border)] bg-[var(--player-settings-selected)] text-[var(--player-fg)] hover:bg-white/20 hover:text-[var(--player-fg)] focus-visible:ring-1 focus-visible:ring-[var(--player-focus)] focus-visible:ring-offset-0"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending && (
              <i
                aria-hidden
                className="icon-[mingcute--loading-line] animate-spin motion-reduce:animate-none"
              />
            )}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
