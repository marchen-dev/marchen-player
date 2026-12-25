import type { Session } from 'electron'

export async function readArtwork(session: Pick<Session, 'fetch'>, src: unknown) {
  if (
    typeof src !== 'string' ||
    !/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w1280|w500)\/[\w-]{1,120}\.(?:jpg|png|webp)$/.test(src)
  )
    return
  const response = await session.fetch(src, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  })
  const limit = 5 * 1024 * 1024
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(?:jpeg|webp|png|avif)\b/i.test(response.headers.get('content-type') ?? '') ||
    Number(response.headers.get('content-length')) > limit
  ) {
    await response.body?.cancel()
    return
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
  const type = response.headers.get('content-type')!.split(';')[0]
  return `data:${type};base64,${Buffer.concat(chunks).toString('base64')}`
}
