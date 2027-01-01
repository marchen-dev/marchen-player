import type { BrowseVideoNode, MediaSourceSummary } from '@marchen-dev/shared/media-sources'
import type { SourceFormRequest } from './SourceFormDialog'
import type { SourceCardActions } from './SourcesOverview'
import { useToast } from '@renderer/components/ui/toast'
import { useOpenPlayer } from '@renderer/features/player/navigation/playback'
import { useConfirmationDialog } from '@renderer/hooks/use-dialog'
import { usePageHeader } from '@renderer/hooks/use-page-header'
import { describeError, errorDetail } from '@renderer/lib/errors'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { markNextPlayerImportSource } from '@renderer/services/telemetry/player-loading-observer'
import { useAtom, useSetAtom } from 'jotai'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { useMediaSources, useRemoveMediaSource } from './api'
import { SourceBrowser } from './SourceBrowser'
import { SourceFormDialog } from './SourceFormDialog'
import { SourcePicker, SourcesOverview } from './SourcesOverview'
import { lastSourceAtom, mediaSourceLocationsAtom } from './state'

/**
 * 媒体源 tab（仅桌面端）。当前打开的来源放在 ?source= 查询参数里：
 * 侧栏高亮按路径精确匹配，用子路由会让进入来源后侧栏失去高亮。
 */
export default function MediaSources() {
  const { t } = useTranslation(['mediaSources', 'app'])
  const pageTitle = t('app:routes.mediaSources')
  usePageHeader(useMemo(() => ({ title: pageTitle, actions: null }), [pageTitle]))
  const openPlayer = useOpenPlayer()
  const [params, setParams] = useSearchParams()
  const service = usePlayerLoadingService()
  const confirm = useConfirmationDialog()
  const { toast } = useToast()
  const sources = useMediaSources()
  const remove = useRemoveMediaSource()
  const setLocations = useSetAtom(mediaSourceLocationsAtom)
  const [form, setForm] = useState<SourceFormRequest | null>(null)

  const list = useMemo(() => sources.data ?? [], [sources.data])
  const [managing, setManaging] = useState(false)
  const [lastId, setLastId] = useAtom(lastSourceAtom)
  const openedId = params.get('source') ?? lastId
  const opened = list.find((source) => source.id === openedId) ?? list[0]
  useEffect(() => {
    if (opened) setLastId(opened.id)
  }, [opened, setLastId])
  const add = () => setForm({ mode: 'add' })

  const open = useCallback(
    (source: MediaSourceSummary) => {
      captureFeatureUsed('media_source', 'open_source', source.kind)
      setManaging(false)
      setParams({ source: source.id }, { replace: true })
    },
    [setParams],
  )

  const play = useCallback(
    (node: BrowseVideoNode, startFromBeginning = false) => {
      if (!opened || !openPlayer()) return
      markNextPlayerImportSource('media_source')
      service.loadFromProvider(opened.id, node.ref, startFromBeginning)
    },
    [openPlayer, opened, service],
  )

  const actions = useMemo<SourceCardActions>(
    () => ({
      onOpen: open,
      onEdit: (source) => setForm({ mode: 'edit', source }),
      onRelogin: (source) => setForm({ mode: 'relogin', source }),
      onRemove: (source) =>
        void confirm({
          title: t('overview.removeConfirm', { name: source.name }),
          handleConfirm: () => {
            captureFeatureUsed('media_source', 'remove', source.kind)
            remove.mutate(source.id, {
              onSuccess: () => {
                setLocations(({ [source.id]: _, ...rest }) => rest)
                if (opened?.id === source.id) setParams({}, { replace: true })
                if (list.length === 1) setManaging(false)
              },
              onError: (error) =>
                toast({
                  title: t('overview.removeFailed'),
                  description: errorDetail(error, { domain: 'mediaSource' }) ?? undefined,
                  variant: 'destructive',
                }),
            })
          },
        }),
    }),
    [setParams, list.length, confirm, open, opened?.id, remove, setLocations, t, toast],
  )

  return (
    <div className="bg-background h-full">
      {sources.isPending ? null : sources.isError ? (
        <p role="alert" className="text-destructive p-12 text-center text-sm">
          {describeError(sources.error, t('overview.readFailed'), { domain: 'mediaSource' })}
        </p>
      ) : opened ? (
        <SourceBrowser
          key={opened.id}
          source={opened}
          picker={
            <SourcePicker
              source={opened}
              sources={list}
              onAdd={add}
              onManage={() => setManaging(true)}
              onOpen={open}
            />
          }
          onManage={() => setManaging(true)}
          onRelogin={actions.onRelogin}
          onPlay={play}
        />
      ) : null}
      {sources.isSuccess && (!opened || managing) && (
        <SourcesOverview
          sources={list}
          onAdd={add}
          actions={actions}
          onClose={() => setManaging(false)}
        />
      )}
      <SourceFormDialog
        request={form}
        onClose={() => setForm(null)}
        onSaved={(source) => {
          const added = form?.mode === 'add'
          setForm(null)
          // 新添加的来源直接进入浏览；编辑和重新登录回到原来的位置
          if (added) open(source)
        }}
      />
    </div>
  )
}
