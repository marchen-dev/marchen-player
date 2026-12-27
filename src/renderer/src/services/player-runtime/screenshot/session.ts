import type { ComposedScreenshot } from './compose'
import type { ScreenshotPlatform } from './platform'
import type { ScreenshotAvailability, ScreenshotComposeOptions, ScreenshotLayers } from './types'
import { playerToast } from '@renderer/atoms/player-toast'
import { describeError } from '@renderer/lib/errors'
import { t } from '@renderer/lib/i18n'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { releaseScreenshotLayers } from './capture'
import { composeScreenshot } from './compose'
import { screenshotFileName } from './filename'

/** 预览卡片展示用的状态；素材与合成结果由会话自己持有，不放进状态 */
export interface ScreenshotCardState {
  id: number
  available: ScreenshotAvailability
  /** 这张截图当前的合成选项（已按截图时屏幕上有没有对应内容收窄） */
  options: ScreenshotComposeOptions
  status: 'processing' | 'ready' | 'failed'
  /** 卡片缩略图（缩小后的 JPEG） */
  previewUrl: string | null
  /** 完整 PNG，预览弹窗显示大图用 */
  imageUrl: string | null
  copied: boolean
  saving: boolean
  /** 预览弹窗是否打开；打开期间播放器快捷键不响应 */
  previewOpen: boolean
}

type Listener = () => void

/** 预先解码图片；解码失败不阻塞显示（交给 img 自己加载） */
const decodeImage = async (url: string) => {
  try {
    const image = new Image()
    image.src = url
    await image.decode()
  } catch {}
}

/** 把偏好收窄到截图时屏幕上确实有的内容：开关只能去掉已有的东西 */
export const effectiveComposeOptions = (
  preference: ScreenshotComposeOptions,
  available: ScreenshotAvailability,
): ScreenshotComposeOptions => ({
  danmaku: preference.danmaku && available.danmaku,
  subtitle: preference.subtitle && available.subtitle,
  cropLetterbox: preference.cropLetterbox && available.letterbox,
})

/**
 * 当前截图会话。同一时间只有一张截图：新截图替换旧的，旧素材与缩略图地址立即释放。
 *
 * 剪贴板写入必须在用户手势（按键、点击）内同步发起，所以 open / setOption / copy
 * 都同步调用平台的 writeClipboard，传入的是尚未完成的合成结果。
 */
export class ScreenshotSession {
  private state: ScreenshotCardState | null = null
  private layers: ScreenshotLayers | null = null
  private composed: Promise<ComposedScreenshot> | null = null
  private generation = 0
  private nextId = 1
  private readonly listeners = new Set<Listener>()

  constructor(private readonly platform: () => ScreenshotPlatform) {}

  subscribe = (listener: Listener) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.state

  /** 打开一张新截图，按偏好合成；autoCopy 时同步发起剪贴板写入 */
  open(layers: ScreenshotLayers, preference: ScreenshotComposeOptions, autoCopy: boolean) {
    this.close()
    this.layers = layers
    this.state = {
      id: this.nextId++,
      available: layers.available,
      options: effectiveComposeOptions(preference, layers.available),
      status: 'processing',
      previewUrl: null,
      imageUrl: null,
      copied: false,
      saving: false,
      previewOpen: false,
    }
    this.compose()
    if (autoCopy) this.copy('auto')
    this.emit()
  }

  /** 卡片上切换开关：同一帧重新合成；已经复制过的话重新复制 */
  setOption(key: keyof ScreenshotComposeOptions, value: boolean) {
    const state = this.state
    if (!state) return
    const available = key === 'cropLetterbox' ? state.available.letterbox : state.available[key]
    if (!available) return
    // 合成结果变了：之前复制的是旧图，重新复制成功后再标记为已复制
    this.update({ options: { ...state.options, [key]: value }, status: 'processing' })
    this.compose()
    if (state.copied) this.copy('toggle')
  }

  /**
   * 复制当前合成结果。必须在用户手势内同步调用（剪贴板写入在这里同步发起）。
   * 返回是否写入成功，卡片据此决定是否显示 ✓ 并关闭。
   */
  copy(trigger: 'auto' | 'manual' | 'toggle' = 'manual'): Promise<boolean> {
    const composed = this.composed
    const id = this.state?.id
    if (!composed || id === undefined) return Promise.resolve(false)
    if (trigger !== 'auto') this.update({ copied: false })
    return this.platform()
      .writeClipboard(composed.then((result) => result.blob))
      .then(
        () => {
          captureFeatureUsed('screenshot', 'copy', trigger)
          if (this.state?.id === id) this.update({ copied: true })
          return true
        },
        (error) => {
          // 合成失败已由 compose 提示，这里不重复
          if (this.composed !== composed || this.state?.status === 'failed') return false
          reportOperationalError('player', 'screenshot_clipboard', error, true)
          playerToast.push({
            key: 'screenshot-clipboard_failed',
            kind: 'error',
            message: describeError(error, t('errors:screenshot.clipboard_failed')),
          })
          return false
        },
      )
  }

  /** 保存：弹出保存位置选择；返回是否保存成功（取消、失败为 false），卡片据此决定是否关闭 */
  async save(): Promise<boolean> {
    const state = this.state
    const layers = this.layers
    const composed = this.composed
    if (!state || !layers || !composed || state.saving) return false
    this.update({ saving: true })
    try {
      const result = await composed
      const outcome = await this.platform().save(result.blob, screenshotFileName(layers.meta))
      if (outcome !== 'canceled') captureFeatureUsed('screenshot', 'save', outcome)
      if (this.state?.id === state.id) this.update({ saving: false })
      return outcome !== 'canceled'
    } catch (error) {
      if (this.state?.id === state.id) this.update({ saving: false })
      reportOperationalError('player', 'screenshot_save', error, true)
      if (this.state?.id === state.id)
        playerToast.push({
          key: 'screenshot-save_failed',
          kind: 'error',
          message: describeError(error, t('errors:screenshot.save_failed')),
        })
      return false
    }
  }

  setPreviewOpen(open: boolean) {
    if (this.state && this.state.previewOpen !== open) this.update({ previewOpen: open })
  }

  close() {
    if (!this.state && !this.layers) return
    this.generation++
    if (this.layers) releaseScreenshotLayers(this.layers)
    if (this.state?.previewUrl) URL.revokeObjectURL(this.state.previewUrl)
    if (this.state?.imageUrl) URL.revokeObjectURL(this.state.imageUrl)
    this.layers = null
    this.composed = null
    this.state = null
    this.emit()
  }

  private compose() {
    const layers = this.layers
    const state = this.state
    if (!layers || !state) return
    const generation = ++this.generation
    const { preview, result } = composeScreenshot(layers, state.options)
    this.composed = result
    // 缩略图先到：卡片等它就绪才出现，避免先显示一张黑卡再闪出画面
    // 先解码再交给界面，卡片出现的第一帧就有画面
    preview
      .then(async (blob) => {
        const url = URL.createObjectURL(blob)
        await decodeImage(url)
        return url
      })
      .then(
        (url) => {
          if (generation !== this.generation || !this.state) {
            URL.revokeObjectURL(url)
            return
          }
          const previous = this.state.previewUrl
          this.update({ previewUrl: url })
          if (previous) URL.revokeObjectURL(previous)
        },
        () => {},
      )
    result.then(
      (composed) => {
        if (generation !== this.generation || !this.state) return
        const previous = this.state.imageUrl
        this.update({ status: 'ready', imageUrl: URL.createObjectURL(composed.blob) })
        if (previous) URL.revokeObjectURL(previous)
      },
      (error) => {
        if (generation !== this.generation) return
        this.update({ status: 'failed' })
        reportOperationalError('player', 'screenshot_compose', error, true)
        playerToast.push({
          key: 'screenshot-capture_failed',
          kind: 'error',
          message: describeError(error, t('errors:screenshot.capture_failed')),
        })
      },
    )
  }

  private update(patch: Partial<ScreenshotCardState>) {
    if (!this.state) return
    this.state = { ...this.state, ...patch }
    this.emit()
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }
}
