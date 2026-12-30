import type { MatchedVideo } from '@marchen-dev/player-loading'

/**
 * 示例视频清单：Web 空态「播放示例番剧」播放的那一集。
 *
 * 文件放在存储桶 `<VITE_SAMPLE_ASSETS_URL>/<version>/<file>`，带版本号的路径内容不可变
 * （CDN 与浏览器都缓存一年）。换片子或重新转码时新建版本目录并同时修改这里，不要覆盖旧文件。
 * size 必须与存储桶里的文件一致：播放前用 HEAD 核对，不一致时按「内容已变化」失败。
 * match 是弹弹play 上这一集的信息，示例跳过识别与匹配，从 Web 静态资源加载同一集的弹幕快照。
 */
export interface SampleManifest {
  id: string
  version: string
  file: string
  size: number
  match: MatchedVideo
}

/** 官网演示从角色镜头切入，独立播放器仍从片头开始。 */
export const SAMPLE_PREVIEW_SECONDS = 18.264

export const SAMPLE: SampleManifest = {
  id: 'fx-kurumi-04',
  version: 'v2',
  file: 'fx-kurumi-04.mp4',
  size: 41_552_882,
  match: {
    episodeId: 198_470_004,
    animeId: 19_847,
    // eslint-disable-next-line marchen/no-hardcoded-ui-text -- 弹弹play 上的番剧名，属于外部内容，不是界面文字
    animeTitle: 'FX战士久留美',
    // eslint-disable-next-line marchen/no-hardcoded-ui-text -- 弹弹play 上的剧集名，属于外部内容，不是界面文字
    episodeTitle: '第4话 没有未实现损失最棒了',
  },
}
