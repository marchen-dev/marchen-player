import { atom } from 'jotai'

/**
 * 右下角提示位的占用情况。右下角同一时间只显示一条提示，优先级从高到低：
 * 弹幕匹配提示 > 示例视频的下载提示 > 网页端「下载桌面版」卡片 > 远程通知。
 *
 * 匹配提示是事件触发的，出现时不等别人；示例下载提示等匹配提示收起后再出现；
 * 远程通知不会自动消失，更高优先级的提示出现时先让位隐藏，收起后再回来。
 */

/** 弹幕匹配提示是否正在显示 */
export const matchToastOpenAtom = atom(false)

/** 示例视频的下载提示是否正在显示 */
export const samplePromoOpenAtom = atom(false)

/** 网页端「下载桌面版」卡片是否正在显示 */
export const desktopPromoOpenAtom = atom(false)

/** 远程通知之外的提示是否占着右下角 */
export const bottomRightBusyAtom = atom(
  (get) => get(matchToastOpenAtom) || get(samplePromoOpenAtom) || get(desktopPromoOpenAtom),
)
