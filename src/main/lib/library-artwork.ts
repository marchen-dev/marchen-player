import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { artworkSource } from '@marchen-dev/shared/constants/protocol'

const limit = 5 * 1024 * 1024
const day = 86400000
const headerBytes = 32 + 8 + 1 // SHA-256、下载时间、MIME 编号
const mime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
const digest = (input: string | Buffer) => createHash('sha256').update(input).digest()
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT'

interface Picture {
  bytes: Buffer
  type: number
  saved: number
}

// 一个文件原子保存时间、实际格式、原图及校验值。mtime 单独用于淘汰。
function pack(image: Picture) {
  const header = Buffer.alloc(9)
  header.writeDoubleLE(image.saved)
  header[8] = image.type
  const body = Buffer.concat([header, image.bytes])
  return Buffer.concat([digest(body), body])
}
function unpack(file: Buffer): Picture | undefined {
  if (
    file.length <= headerBytes ||
    !digest(file.subarray(32)).equals(file.subarray(0, 32)) ||
    !mime[file[40]]
  )
    return
  return { saved: file.readDoubleLE(32), type: file[40], bytes: file.subarray(headerBytes) }
}

// 避免将 CDN 返回的错误页以图片 MIME 永久缓存。
function validHeader(bytes: Buffer, type: number) {
  switch (mime[type]) {
    case 'image/jpeg':
      return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    case 'image/png':
      return bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    case 'image/webp':
      return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    case 'image/avif':
      return /^ftypavi[fs]$/.test(bytes.toString('ascii', 4, 12))
    default:
      return false
  }
}

async function download(fetcher: typeof fetch, src: string, signal: AbortSignal) {
  const response = await fetcher(src, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  const type = mime.indexOf(
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '',
  )
  if (
    response.status !== 200 ||
    !response.body ||
    type < 0 ||
    Number(response.headers.get('content-length')) > limit
  ) {
    await response.body?.cancel()
    throw new Error(`图片响应无效 HTTP ${response.status}`)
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
      throw new Error('图片过大')
    }
    chunks.push(value)
  }
  const bytes = Buffer.concat(chunks)
  if (!validHeader(bytes, type)) throw new Error('图片格式无效')
  return { bytes, type, saved: Date.now() }
}

export class ArtworkCache {
  private jobs = new Map<string, Promise<Picture | undefined>>()
  private controller = new AbortController()
  private clearing?: Promise<void>
  private active = 0
  private queue: (() => void)[] = []
  private maintenance = Promise.resolve()
  private total?: number

  constructor(
    private root: string,
    private fetcher: typeof fetch,
    private report: (error: unknown) => void,
    private budget = 1024 ** 3,
  ) {}

  private path(src: string) {
    const key = digest(src).toString('hex')
    return join(this.root, key.slice(0, 2), key)
  }

  async has(src: string) {
    if (!artworkSource(src) || this.clearing) return false
    try {
      return (await stat(this.path(src))).isFile()
    } catch {
      return false
    }
  }

  async handle(url: URL) {
    const src = url.searchParams.get('src')
    if (!src || !artworkSource(src) || this.clearing) return new Response(null, { status: 404 })
    let job = this.jobs.get(src)
    if (!job) {
      job = this.load(src, this.controller.signal).finally(() => this.jobs.delete(src))
      this.jobs.set(src, job)
    }
    const image = await job
    if (!image) return new Response(null, { status: 404 })
    return new Response(new Uint8Array(image.bytes), {
      headers: { 'Content-Type': mime[image.type], 'Cache-Control': 'no-store' },
    })
  }

  private async load(src: string, signal: AbortSignal) {
    const path = this.path(src)
    let previous: Picture | undefined
    try {
      const info = await stat(path)
      if (info.size <= limit + headerBytes) previous = unpack(await readFile(path))
      if (previous && (artworkSource(src) === 'tmdb' || Date.now() - previous.saved < 30 * day)) {
        if (Date.now() - info.mtimeMs > 3600000) {
          const now = new Date()
          await utimes(path, now, now).catch(this.report)
        }
        return previous
      }
    } catch (error) {
      if (!missing(error)) this.report(error)
    }
    if (signal.aborted) return
    if (this.active >= 4) await new Promise<void>((resolve) => this.queue.push(resolve))
    else this.active++
    try {
      if (signal.aborted) return
      const image = await download(this.fetcher, src, signal)
      if (signal.aborted) return
      await this.serialize(async () => {
        if (signal.aborted) return
        const tmp = `${path}.${randomUUID()}.tmp`
        try {
          await mkdir(dirname(path), { recursive: true })
          const data = pack(image)
          await writeFile(tmp, data)
          await rename(tmp, path)
          if (this.total !== undefined) this.total += data.length
          if (this.total === undefined || this.total > this.budget) this.scheduleScan()
        } finally {
          await rm(tmp, { force: true })
        }
      }).catch(this.report)
      return image
    } catch (error) {
      if (!signal.aborted) this.report(error)
      return previous
    } finally {
      const next = this.queue.shift()
      if (next) next()
      else this.active--
    }
  }

  // 只串行化磁盘修改和统计，命中读取不等待目录扫描。
  private serialize<T>(action: () => Promise<T>) {
    const result = this.maintenance.then(action)
    this.maintenance = result.then(
      () => {},
      () => {},
    )
    return result
  }

  private scanning = false
  private scheduleScan() {
    if (this.scanning) return
    this.scanning = true
    void this.size()
      .catch(this.report)
      .finally(() => {
        this.scanning = false
      })
  }

  private async scan() {
    const files: { path: string; size: number; time: number }[] = []
    let total = 0
    const dirs = await readdir(this.root, { withFileTypes: true }).catch((error) => {
      if (!missing(error)) throw error
      return []
    })
    for (const dir of dirs) {
      if (!dir.isDirectory() || !/^[a-f0-9]{2}$/.test(dir.name)) continue
      const folder = join(this.root, dir.name)
      const names = await readdir(folder, { withFileTypes: true })
      await Promise.all(
        names.map(async (entry) => {
          if (!entry.isFile()) return
          const path = join(folder, entry.name)
          if (entry.name.endsWith('.tmp')) return rm(path, { force: true })
          const info = await stat(path)
          total += info.size
          files.push({ path, size: info.size, time: info.mtimeMs })
        }),
      )
    }
    if (total > this.budget) {
      for (const file of files.sort((a, b) => a.time - b.time)) {
        await rm(file.path, { force: true })
        total -= file.size
        if (total <= this.budget * (800 / 1024)) break
      }
    }
    this.total = total
    return total
  }

  size() {
    return this.serialize(() => this.scan())
  }

  clear() {
    if (this.clearing) return this.clearing
    this.controller.abort()
    this.clearing = Promise.allSettled([...this.jobs.values()])
      .then(() =>
        this.serialize(async () => {
          await rm(this.root, { recursive: true, force: true, maxRetries: 3 })
          this.total = 0
        }),
      )
      .finally(() => {
        this.controller = new AbortController()
        this.clearing = undefined
      })
    return this.clearing
  }
}
