import type { RefObject } from 'react'
import type { Column } from './columns'
import type { BrowseSort } from './view'
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { columnSpecs, columnTracks, resizeColumns } from './columns'

interface Props {
  columns: Column[]
  widths: number[]
  root: RefObject<HTMLDivElement | null>
  sort: BrowseSort
  setSort: (sort: BrowseSort) => void
  save: (widths: number[]) => void
}

const orders: Partial<Record<Column, [BrowseSort, BrowseSort]>> = {
  name: ['ascending', 'descending'],
  size: ['sizeAscending', 'sizeDescending'],
  modified: ['modifiedAscending', 'modifiedDescending'],
  duration: ['durationAscending', 'durationDescending'],
  year: ['yearAscending', 'yearDescending'],
}

export function ColumnHeader({ columns, widths, root, sort, setSort, save }: Props) {
  const { t } = useTranslation('mediaSources')
  const cancelRef = useRef<(() => void) | null>(null)
  const tracks = columnTracks(widths)
  useLayoutEffect(() => () => cancelRef.current?.(), [tracks, columns.length, root])

  function drag(handle: HTMLElement, pointerId: number, start: number, index: number) {
    const el = root.current
    if (!el || cancelRef.current) return
    handle.setPointerCapture(pointerId)
    let next = widths
    function move(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      const delta = event.clientX - start
      if (next === widths && Math.abs(delta) < 3) return
      next = resizeColumns(columns, widths, index, delta)
      // 拖动期间只更新一处 CSS 变量，松手才写入偏好。
      el!.style.setProperty('--browse-preview', columnTracks(next))
    }
    function finish(commit = false) {
      cancelRef.current = null
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('lostpointercapture', abort)
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', abort)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
      el!.style.removeProperty('--browse-preview')
      if (commit && next !== widths) save(next)
    }
    function up(e: PointerEvent) {
      if (e.pointerId === pointerId) finish(true)
    }
    function abort() {
      finish()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        abort()
      }
    }
    cancelRef.current = abort
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('lostpointercapture', abort)
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', abort)
  }

  function autoFit(index: number) {
    const rows = root.current?.querySelectorAll<HTMLElement>('[data-browse-index]')
    if (!rows) return
    const id = columns[index]
    let target: number = columnSpecs[id].min
    if (id === 'name') target = Math.max(target, widths.reduce((sum, w) => sum + w, 0) * 0.36)
    for (const row of rows) {
      const cell = row.children[index]
      const content = cell?.querySelector<HTMLElement>('[data-measure]')
      if (content) {
        const text = content.querySelector<HTMLElement>('[title]')
        const natural = text
          ? text.scrollWidth +
            text.getBoundingClientRect().left -
            content.getBoundingClientRect().left
          : content.offsetWidth
        target = Math.max(target, natural + 24 + (content.children.length === 3 ? 26 : 0))
      }
    }
    save(resizeColumns(columns, widths, index, target - widths[index]))
  }

  return (
    <div className="no-drag-region text-muted-foreground mb-1 grid h-9 shrink-0 grid-cols-[var(--browse-preview,var(--browse-cols))] rounded-t-lg border-y text-[13px] font-medium select-none">
      {columns.map((id, i) => {
        const label = t(`browser.${columnSpecs[id].label}`)
        const order = orders[id]
        const active = order?.includes(sort)
        return (
          <div
            key={id}
            className="relative flex min-w-0 items-center justify-center first:rounded-tl-lg first:border-l last:rounded-tr-lg last:border-r"
          >
            {order ? (
              <button
                type="button"
                className="hover:text-foreground flex size-full items-center justify-center gap-1"
                onClick={() =>
                  setSort(
                    sort === order[0]
                      ? order[1]
                      : sort === order[1] || id === 'name'
                        ? order[0]
                        : order[1],
                  )
                }
              >
                {label}
                {active && (
                  <i
                    aria-hidden="true"
                    className={
                      sort === order[1]
                        ? 'icon-[mingcute--arrow-down-line]'
                        : 'icon-[mingcute--arrow-up-line]'
                    }
                  />
                )}
              </button>
            ) : (
              label
            )}
            {i < columns.length - 1 && (
              <span
                role="separator"
                aria-orientation="vertical"
                aria-label={label}
                aria-valuemin={columnSpecs[id].min}
                aria-valuenow={widths[i]}
                aria-valuemax={
                  widths[i] +
                  widths
                    .slice(i + 1)
                    .reduce((sum, w, j) => sum + w - columnSpecs[columns[i + 1 + j]].min, 0)
                }
                tabIndex={0}
                className="before:bg-border hover:before:bg-muted-foreground/60 active:before:bg-muted-foreground absolute inset-y-0 -right-1.5 z-10 flex w-3 cursor-col-resize touch-none items-stretch justify-center before:w-px active:before:w-0.5"
                onPointerDown={(e) => {
                  if (e.button === 0 && e.isPrimary) {
                    e.preventDefault()
                    drag(e.currentTarget, e.pointerId, e.clientX, i)
                  }
                }}
                onDoubleClick={() => autoFit(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') autoFit(i)
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault()
                    save(
                      resizeColumns(
                        columns,
                        widths,
                        i,
                        (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 24 : 8),
                      ),
                    )
                  }
                }}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
