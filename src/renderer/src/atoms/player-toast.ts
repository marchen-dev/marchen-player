import { atom } from 'jotai'

/**
 * 播放器右下角的弹幕匹配提示是否正在显示。
 * 示例视频的下载提示与它共用同一位置，匹配提示还在时先等它收起，同一时间只显示一条。
 */
export const matchToastOpenAtom = atom(false)
