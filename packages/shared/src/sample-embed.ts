/** 只允许官网和播放器这对来源互通。预览站点使用固定回环端口，线上不接受任意地址参数。 */
const pairs = [
  ['https://marchen.suemor.com', 'https://marchen-play.suemor.com'],
  ['http://localhost:1107', 'http://localhost:1106'],
  ['http://127.0.0.1:1107', 'http://127.0.0.1:1106'],
] as const

export const playerForSite = (origin: string) => pairs.find(([site]) => site === origin)?.[1]
export const siteForPlayer = (origin: string) => pairs.find(([, player]) => player === origin)?.[0]

// 仅通知生命周期，视频地址和剧集始终由播放器本地清单决定。
export const SAMPLE_EMBED = {
  ready: 'marchen:sample:ready',
  start: 'marchen:sample:start',
  close: 'marchen:sample:close',
  unavailable: 'marchen:sample:unavailable',
} as const
