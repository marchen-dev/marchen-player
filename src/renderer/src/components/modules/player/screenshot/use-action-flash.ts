import { useEffect, useRef, useState } from 'react'

/** 操作成功后按钮显示 ✓ 的时长 */
const FLASH_MS = 1200

/**
 * 复制、保存共用的完成反馈：成功后按钮短暂显示 ✓ 再恢复，卡片与弹窗都不关闭，
 * 用户可以继续调整、再复制或保存。
 *
 * trigger 必须在点击事件内同步调用：剪贴板写入、保存对话框都依赖这次用户手势。
 */
export function useActionFlash(run: () => Promise<boolean>) {
  const [done, setDone] = useState(false)
  const timerRef = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timerRef.current), [])
  const trigger = () => {
    void run().then((ok) => {
      if (!ok) return
      setDone(true)
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(setDone, FLASH_MS, false)
    })
  }
  return [done, trigger] as const
}
