import { cn } from '@renderer/lib/utils'
import { X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import * as React from 'react'
import { useTranslation } from 'react-i18next'
import { useDialogShake } from './use-dialog-shake'
import { DIALOG_OVERLAY_CLASS_NAME } from './visual'

/** 关闭按钮给读屏用的名称；单独成组件是为了在不带函数体的组件里也能取到当前语言的文案 */
const CloseLabel = () => useTranslation('common').t('action.close')

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = ({
  ref,
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay> & {
  ref?: React.RefObject<React.ElementRef<typeof DialogPrimitive.Overlay>>
}) => (
  <DialogPrimitive.Overlay
    ref={ref}
    // 供局部场景（如播放器弹层）按属性调整遮罩，不必改动共用的遮罩 token
    data-dialog-overlay=""
    className={cn(
      'fixed inset-0 z-(--z-dialog) !cursor-default',
      DIALOG_OVERLAY_CLASS_NAME,
      'data-[state=open]:animate-dialog-overlay-in data-[state=closed]:animate-dialog-overlay-out motion-reduce:animate-none',
      className,
    )}
    {...props}
  />
)
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

const DialogContent = ({
  ref,
  onClosed,
  shakeOnOutsideClick,
  container,
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  shakeOnOutsideClick?: boolean
  onClosed?: () => void
  container?: Element | DocumentFragment | null
  ref?: React.RefObject<React.ElementRef<typeof DialogPrimitive.Content>>
}) => {
  const { shellRef, remindToClose } = useDialogShake(ref)
  return (
    <DialogPortal container={container}>
      <DialogOverlay onClick={shakeOnOutsideClick ? remindToClose : undefined} />
      <DialogPrimitive.Content
        ref={shellRef}
        // 与遮罩相同：供局部场景按属性调整面板材质，且不会误伤同为 role=dialog 的 Sheet、Popover
        data-dialog-content=""
        className={cn(
          'fixed top-[50%] left-[50%] z-(--z-dialog) grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] cursor-default gap-4',
          // 实心面板保证表单可读性；柔和大阴影替代硬边框，突出层级
          'bg-popover text-popover-foreground border-border/60 rounded-xl border p-6 shadow-2xl shadow-black/20',
          // 仅缩放 + 轻微上浮，不再叠加旧式 slide-in-from-* 导致的斜向滑入
          'data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out motion-reduce:animate-none',
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          data-dialog-close=""
          onClick={onClosed}
          className="ring-offset-background focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-4 right-4 cursor-default rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none"
        >
          <X className="size-4" />
          <span className="sr-only">
            <CloseLabel />
          </span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex cursor-default flex-col space-y-1.5 text-center sm:text-left', className)}
    {...props}
  />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)}
    {...props}
  />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = ({
  ref,
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title> & {
  ref?: React.RefObject<React.ElementRef<typeof DialogPrimitive.Title>>
}) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg leading-none font-semibold tracking-tight', className)}
    {...props}
  />
)
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = ({
  ref,
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description> & {
  ref?: React.RefObject<React.ElementRef<typeof DialogPrimitive.Description>>
}) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-muted-foreground text-sm', className)}
    {...props}
  />
)
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
