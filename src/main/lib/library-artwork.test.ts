import { describe, expect, it, vi } from 'vitest'
import { readArtwork } from './library-artwork'

const src = 'https://image.tmdb.org/t/p/w1280/test.jpg'
describe('影视库跨域取色', () => {
  it('只允许固定 CDN、尺寸和文件名', async () => {
    const fetch = vi.fn()
    for (const url of [
      null,
      'http://image.tmdb.org/t/p/w500/test.jpg',
      `${src}?query=1`,
      src.replace('w1280', 'original'),
      src.replace('image.tmdb.org', 'example.org'),
    ]) {
      expect(await readArtwork({ fetch }, url)).toBeUndefined()
    }
    expect(fetch).not.toHaveBeenCalled()
  })
  it('不发送凭据、不跟随重定向，按实际响应格式返回图片', async () => {
    const fetch = vi.fn(
      async () => new Response('img', { headers: { 'content-type': 'image/webp' } }),
    )
    expect(await readArtwork({ fetch }, src)).toBe('data:image/webp;base64,aW1n')
    expect(fetch).toHaveBeenCalledWith(
      src,
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    )
  })
  it('拒绝非图片与无长度头的超大响应', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('html'))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(5 * 1024 * 1024 + 1), {
          headers: { 'content-type': 'image/jpeg' },
        }),
      )
    expect(await readArtwork({ fetch }, src)).toBeUndefined()
    expect(await readArtwork({ fetch }, src)).toBeUndefined()
  })
})
