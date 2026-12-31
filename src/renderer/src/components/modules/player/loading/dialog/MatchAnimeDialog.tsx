import type { MatchedVideoType } from '@renderer/atoms/player'
import type { MatchResponseV2 } from '@renderer/request/models/match'
import { useSelectionPill } from '@marchen-dev/player-ui'
import { playerToast } from '@renderer/atoms/player-toast'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@renderer/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { importNotice } from '@renderer/features/player/toast/import-notice'
import { describeError } from '@renderer/lib/errors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { cn, isWeb } from '@renderer/lib/utils'
import { createLinkImportController } from '@renderer/services/danmaku'
import { usePauseForDialog } from '@renderer/services/player-runtime/context'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { FileCheck2, FileUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addDanmakuFile } from '../../add-danmaku-file'
import { showMatchAnimeDialog } from './hooks'
import { LinkPreview } from './LinkPreview'
import { MatchSearch } from './MatchSearch'
import { useLinkPreview } from './use-link-preview'
import { useMatchSearch } from './use-match-search'

const tabs = (['search', 'link', 'file'] as const).filter((key) => key !== 'link' || !isWeb)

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
  const [draggingFile, setDraggingFile] = useState(false)
  const [file, setFile] = useState<File>()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [failure, setFailure] = useState('')
  const [progress, setProgress] = useState('')
  const taskRef = useRef<AbortController | null>(null)
  const closedRef = useRef(false)
  const busy = !!progress
  const changeTab = (value: string) => {
    if (busy || value === tab) return
    setDraggingFile(false)
    setFailure('')
    setTab(value)
  }
  const { pill, handlers } = useSelectionPill(
    tabs.findIndex((key) => key === tab),
    (index) => changeTab(tabs[index]),
  )
  const FileIcon = file ? FileCheck2 : FileUp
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
        className="match-dialog flex h-[min(736px,85dvh)] w-[94vw] max-w-[788px] flex-col gap-4 p-4 sm:p-6 [@media(max-height:580px)]:gap-2 [@media(max-height:580px)]:py-3"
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
        <DialogTitle className="pr-9 text-lg leading-7">{t('matchDialog.title')}</DialogTitle>
        <Tabs value={tab} onValueChange={changeTab} className="flex min-h-0 flex-1 flex-col gap-4">
          {allowImport && (
            <TabsList
              {...handlers}
              aria-label={t('matchDialog.purpose')}
              className="player-segments bg-foreground/6 relative isolate h-11 w-full shrink-0 touch-pan-y rounded-full p-1 shadow-[inset_0_1px_2px_rgb(0_0_0/10%)] select-none"
            >
              {pill}
              {tabs.map((key) => (
                <TabsTrigger
                  disabled={busy}
                  key={key}
                  value={key}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    if (event.ctrlKey) return
                    event.currentTarget.focus({ preventScroll: true })
                    changeTab(key)
                  }}
                  className="text-foreground/70 hover:text-foreground data-[state=active]:text-foreground data-[state=inactive]:hover:bg-foreground/6 h-full flex-1 rounded-full px-1 focus-visible:ring-1 focus-visible:ring-offset-0 data-[state=active]:bg-transparent data-[state=active]:shadow-none max-[420px]:text-xs"
                >
                  {t(`matchDialog.${key}`)}
                </TabsTrigger>
              ))}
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
                    className={cn(
                      'border-foreground/25 bg-foreground/4 flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-3 overflow-auto rounded-2xl border border-dashed p-4 text-center text-sm transition-colors',
                      draggingFile && 'bg-primary/12 border-primary',
                    )}
                    onDragEnter={(e) => {
                      if (e.dataTransfer.types.includes('Files')) setDraggingFile(true)
                    }}
                    onDragLeave={(e) => {
                      if (
                        e.relatedTarget instanceof Node &&
                        e.currentTarget.contains(e.relatedTarget)
                      )
                        return
                      setDraggingFile(false)
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setDraggingFile(false)
                      chooseFile(e.dataTransfer.files[0])
                    }}
                  >
                    <span
                      aria-hidden
                      className="border-foreground/12 bg-foreground/8 grid size-14 shrink-0 place-items-center rounded-2xl border shadow-[inset_0_1px_rgb(255_255_255/14%),0_4px_12px_rgb(0_0_0/8%)] [@media(max-height:480px)]:hidden"
                    >
                      <FileIcon className="size-7" strokeWidth={1.6} />
                    </span>
                    {!file && (
                      <strong className="text-base font-medium">
                        {t('matchDialog.dropTitle')}
                      </strong>
                    )}
                    {file && (
                      <strong
                        lang={CONTENT_LANG}
                        className="max-w-full shrink-0 truncate"
                        title={file.name}
                      >
                        {file.name}
                      </strong>
                    )}
                    <p className="text-muted-foreground">{t('matchDialog.dropFormats')}</p>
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
                    <Button
                      variant="outline"
                      className="border-foreground/12 bg-foreground/8 text-foreground hover:bg-foreground/15 hover:text-foreground mt-1 shrink-0 rounded-full px-5"
                      onClick={() => fileInputRef.current?.click()}
                    >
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
              className="bg-foreground/8 hover:bg-foreground/14 h-10 gap-2 rounded-full px-4 max-[420px]:px-3"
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
            className="disabled:bg-foreground/10 disabled:text-foreground/60 ml-auto h-10 rounded-full px-6 text-white disabled:opacity-100 max-[420px]:px-3"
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
