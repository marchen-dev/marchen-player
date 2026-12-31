import type { MatchedVideoType } from '@renderer/atoms/player'
import type { MatchResponseV2 } from '@renderer/request/models/match'
import { playerToast } from '@renderer/atoms/player-toast'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@renderer/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { importNotice } from '@renderer/features/player/toast/import-notice'
import { describeError } from '@renderer/lib/errors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { isWeb } from '@renderer/lib/utils'
import { createLinkImportController } from '@renderer/services/danmaku'
import { usePauseForDialog } from '@renderer/services/player-runtime/context'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addDanmakuFile } from '../../add-danmaku-file'
import { showMatchAnimeDialog } from './hooks'
import { LinkPreview } from './LinkPreview'
import { MatchSearch } from './MatchSearch'
import { useLinkPreview } from './use-link-preview'
import { useMatchSearch } from './use-match-search'

interface MatchAnimeDialogProps {
  allowImport?: boolean
  matchData?: MatchResponseV2
  onSelected: (params?: MatchedVideoType, action?: 'playDirectly') => void
  waitingForMatch?: boolean
  container?: Element | DocumentFragment | null
}

export function MatchAnimeDialog({
  allowImport,
  matchData,
  onSelected,
  waitingForMatch,
  container,
}: MatchAnimeDialogProps) {
  const { t } = useTranslation(['player', 'common', 'danmaku'])
  const [tab, setTab] = useState('search')
  const [open, setOpen] = useState(true)
  usePauseForDialog(open)
  const search = useMatchSearch(matchData)
  const link = useLinkPreview(open && tab === 'link')
  const [file, setFile] = useState<File>()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [failure, setFailure] = useState('')
  const [progress, setProgress] = useState('')
  const taskRef = useRef<AbortController | null>(null)
  const closedRef = useRef(false)
  const busy = !!progress
  const canAdd =
    tab === 'search' ? !!search.selected : allowImport && (tab === 'file' ? !!file : !!link.chosen)
  useEffect(() => () => taskRef.current?.abort(), [])
  function close() {
    if (closedRef.current) return false
    closedRef.current = true
    taskRef.current?.abort()
    setOpen(false)
    if (!waitingForMatch) showMatchAnimeDialog(false)
    return true
  }
  function dismiss() {
    if (close() && waitingForMatch) onSelected()
  }
  function chooseFile(next?: File) {
    if (!next || busy) return
    const valid = /\.(?:xml|json)$/i.test(next.name)
    setFile(valid ? next : undefined)
    setFailure(valid ? '' : t('matchDialog.invalidFile'))
  }
  async function submit() {
    if (taskRef.current || closedRef.current) return
    if (tab === 'link' && link.error) {
      link.reload()
      return
    }
    if (!canAdd) return
    if (tab === 'search') {
      const match = search.selected
      if (!match || !close()) return
      onSelected(match)
      return
    }
    const abort = new AbortController()
    taskRef.current = abort
    setFailure('')
    setProgress(t('matchDialog.adding'))
    try {
      if (tab === 'file' && file) {
        const result = await addDanmakuFile(file, abort.signal)
        if (!result) return
        if (!result.imported) {
          setFailure(result.message)
          return
        }
        const notice = importNotice([result])
        if (notice) playerToast.push(notice)
      } else if (tab === 'link' && link.chosen) {
        const controller = createLinkImportController()
        const unsubscribe = controller.subscribe(() =>
          setProgress(controller.getSnapshot().message || t('matchDialog.adding')),
        )
        abort.signal.addEventListener('abort', controller.cancel, { once: true })
        try {
          await controller.start(link.chosen, 0)
          const result = controller.getSnapshot()
          if (abort.signal.aborted) return
          if (result.status !== 'success') {
            setFailure(result.message || t('danmaku:link.status.failed'))
            return
          }
          const notice = importNotice([
            { imported: true, total: result.total ?? 0, skipped: result.skipped ?? 0 },
          ])
          if (notice) playerToast.push(notice)
        } finally {
          abort.signal.removeEventListener('abort', controller.cancel)
          unsubscribe()
          controller.dispose()
        }
      }
      close()
    } catch (error) {
      if (!abort.signal.aborted) {
        reportOperationalError('player', 'match_dialog_import', error)
        setFailure(describeError(error, t('danmaku:link.status.failed')))
      }
    } finally {
      taskRef.current = null
      setProgress('')
    }
  }
  const retryPreview = tab === 'link' && !!link.error
  const content = 'mt-0 flex min-h-0 flex-1 flex-col gap-3 data-[state=inactive]:hidden'
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) dismiss()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          const field = (event.target as HTMLElement).querySelector('input[type=search]')
          if (field instanceof HTMLInputElement) {
            event.preventDefault()
            field.focus()
          }
        }}
        onDragEnter={(event) => event.stopPropagation()}
        onDragOver={(event) => {
          event.preventDefault()
          event.stopPropagation()
        }}
        onDrop={(event) => {
          event.preventDefault()
          event.stopPropagation()
        }}
        shakeOnOutsideClick
        container={container}
        className="flex h-[min(736px,85dvh)] w-[94vw] max-w-[788px] flex-col gap-4 p-4 sm:p-6 [@media(max-height:580px)]:gap-2 [@media(max-height:580px)]:py-3"
        onInteractOutside={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (
            e.key === 'Enter' &&
            !e.nativeEvent.isComposing &&
            e.target instanceof HTMLInputElement &&
            e.target.type !== 'file'
          ) {
            e.preventDefault()
            void submit()
          }
        }}
      >
        <DialogTitle className="text-xl">{t('matchDialog.title')}</DialogTitle>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setFailure('')
            setTab(value)
          }}
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          {allowImport && (
            <TabsList
              aria-label={t('matchDialog.purpose')}
              className="h-11 w-full shrink-0 border p-0.5"
            >
              {(['search', 'link', 'file'] as const).map((key) =>
                key === 'link' && isWeb ? null : (
                  <TabsTrigger
                    disabled={busy}
                    key={key}
                    value={key}
                    className="h-full flex-1 px-1 max-[420px]:text-xs"
                  >
                    {t(`matchDialog.${key}`)}
                  </TabsTrigger>
                ),
              )}
            </TabsList>
          )}
          {busy ? (
            <div
              role="status"
              className="text-muted-foreground my-auto text-center text-sm break-all"
            >
              <i className="icon-[mingcute--loading-line] mr-2 animate-spin align-middle" />
              {progress}
            </div>
          ) : (
            <>
              <TabsContent value="search" className={content}>
                <MatchSearch search={search} />
              </TabsContent>
              {allowImport && !isWeb && (
                <TabsContent value="link" className={content} onChange={() => setFailure('')}>
                  <LinkPreview link={link} />
                </TabsContent>
              )}
              {allowImport && (
                <TabsContent value="file" className={content}>
                  <div
                    className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-auto rounded-lg border border-dashed p-4 text-center text-sm"
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      chooseFile(e.dataTransfer.files[0])
                    }}
                  >
                    {file && (
                      <strong lang={CONTENT_LANG} className="break-all">
                        {file.name}
                      </strong>
                    )}
                    <p className="text-muted-foreground">{t('matchDialog.drop')}</p>
                    <input
                      hidden
                      type="file"
                      ref={fileInputRef}
                      accept=".xml,.json"
                      onChange={(e) => {
                        chooseFile(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                    <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                      {t('danmaku:localImport.chooseFile')}
                    </Button>
                  </div>
                </TabsContent>
              )}
            </>
          )}
        </Tabs>
        {failure && (
          <p role="alert" className="text-destructive max-h-20 overflow-auto text-sm break-all">
            {failure}
          </p>
        )}
        <div className="flex shrink-0 justify-between gap-2 pt-1">
          {waitingForMatch && (
            <Button
              className="hover:bg-foreground/10 h-9 gap-2 rounded-lg px-5"
              variant="secondary"
              onClick={() => {
                if (close()) onSelected(undefined, 'playDirectly')
              }}
            >
              <i className="icon-[mingcute--play-fill] text-base" />
              {t('matchDialog.playNow')}
            </Button>
          )}
          <Button
            className="bg-foreground/90 text-background hover:bg-foreground ml-auto h-9 rounded-lg px-5"
            disabled={!busy && !canAdd && !retryPreview}
            onClick={() => {
              if (busy) taskRef.current?.abort()
              else void submit()
            }}
          >
            {busy
              ? t('common:action.cancel')
              : retryPreview || (failure && canAdd)
                ? t('common:action.retry')
                : t('matchDialog.add')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
