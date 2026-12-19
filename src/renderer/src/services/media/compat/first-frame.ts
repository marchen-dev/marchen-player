import type { CompatReply } from './protocol'

/** 音频失败时视频可能已经返回，也可能稍后才到。失败立即上抛，单独接管未交给呈现器的帧。 */
export async function firstFramePair(video: Promise<CompatReply>, audio?: Promise<CompatReply>) {
  try {
    return await Promise.all([video, audio])
  } catch (error) {
    void video.then(
      (reply) => {
        if (reply.type === 'video') reply.frame?.close()
      },
      () => {},
    )
    throw error
  }
}
