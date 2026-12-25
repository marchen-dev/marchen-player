import type { PropsWithChildren } from 'react'
export function LibraryShell({ children }: PropsWithChildren) {
  // 仅标题栏声明拖拽区域。滚动内容上的 no-drag 会在 Electron 中抵消标题栏拖拽。
  return (
    <div data-page="library" className="library-shell">
      {children}
    </div>
  )
}
