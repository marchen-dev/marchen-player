import type { RefObject } from 'react'
import { playerToast } from '@renderer/atoms/player-toast'
import { Button } from '@renderer/components/ui/button'
import { importNotice } from '@renderer/features/player/toast/import-notice'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addDanmakuFile } from '../../../add-danmaku-file'

/** 两处入口共享选择、取消和结果反馈；active 防止关闭弹窗后的迟到读取提交。 */
export function LocalDanmakuFileButton({
  active = true,
  onImported,
  onPendingChange,
  cancelRef,
  className,
}: {
  cancelRef?: RefObject<(() => void) | null>
  active?: boolean
  onImported?: () => void
  onPendingChange?: (pending: boolean) => void
  className?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(false)
  const [pending, setPending] = useState(false)
  const { t } = useTranslation('danmaku')
  useEffect(() => {
    mountedRef.current = true
    if (cancelRef) cancelRef.current = () => pendingRef.current?.abort()
    return () => {
      mountedRef.current = false
      pendingRef.current?.abort()
      if (cancelRef) cancelRef.current = null
      onPendingChange?.(false)
    }
  }, [cancelRef, onPendingChange])
  useEffect(() => {
    if (!active) pendingRef.current?.abort()
  }, [active])

  const importFile = async (file: File) => {
    if (pendingRef.current || !active) return
    const controller = new AbortController()
    pendingRef.current = controller
    setPending(true)
    onPendingChange?.(true)
    try {
      const result = await addDanmakuFile(file, controller.signal)
      if (!result) return
      if (controller.signal.aborted) return
      if (!result.imported || result.skipped) {
        const notice = importNotice([result])
        if (notice) playerToast.push(notice)
      }
      if (result.imported) onImported?.()
    } finally {
      pendingRef.current = null
      if (mountedRef.current) {
        setPending(false)
        onPendingChange?.(false)
      }
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xml,.json"
        className="hidden"
        aria-label={t('localImport.chooseFile')}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void importFile(file)
        }}
      />
      <Button
        size="sm"
        variant="outline"
        className={className}
        disabled={pending || !active}
        onClick={() => inputRef.current?.click()}
      >
        {pending ? t('localImport.importing') : t('localImport.import')}
      </Button>
    </>
  )
}
