import coverage from '@renderer/styles/fonts/subtitle-coverage.txt?raw'

interface LocalFace {
  family: string
  fullName: string
  postscriptName: string
  style: string
  blob: () => Promise<Blob>
}

type QueryFonts = () => Promise<LocalFace[]>
// 仅记录随包字体的覆盖范围，不扫描或索引系统字体文件。
const bits = atob(coverage.trim())
const normalize = (name: string) => name.trim().replace(/^@/, '').toLowerCase()

// 只索引名称，不缓存字体数据或临时 URL。定期刷新以发现新安装的字体。
let catalog: { expires: number; faces: Promise<LocalFace[]> } | undefined
function localFaces() {
  const host = window as Window & { queryLocalFonts?: QueryFonts }
  if (!host.electron || !host.queryLocalFonts) return Promise.resolve([])
  if (!catalog || Date.now() >= catalog.expires) {
    const faces = host.queryLocalFonts().catch((error: unknown) => {
      if (catalog?.faces === faces) catalog = undefined
      throw error
    })
    catalog = { expires: Date.now() + 60000, faces }
  }
  return catalog.faces
}

export function inspectSubtitleFonts(content: string) {
  const names = new Set<string>()
  const missing = new Set<string>()
  let fontIndex = 1
  let section = ''
  const add = (value?: string) => {
    if (!value || value.length > 256 || names.size >= 64) return
    const name = normalize(value)
    if (name && name !== 'noto sans sc') names.add(name)
  }
  for (const [line] of content.matchAll(/[^\r\n]+/g)) {
    if (/^\s*\[/.test(line)) {
      section = line.trim().toLowerCase()
      fontIndex = 1
    } else if (section === '[v4+ styles]' || section === '[v4 styles]') {
      if (/^\s*format:/i.test(line))
        fontIndex = line
          .slice(line.indexOf(':') + 1)
          .split(',')
          .findIndex((field) => normalize(field) === 'fontname')
      if (/^\s*style:/i.test(line))
        add(line.slice(line.indexOf(':') + 1).split(',', fontIndex + 1)[fontIndex])
    } else if (section === '[events]' && /^\s*dialogue:/i.test(line)) {
      const text = line.replace(/^(?:[^,]*,){9}/, '').replace(/\{[^{}]*\}/g, (block) => {
        for (const match of block.matchAll(/\\fn([^\\}]+)/g)) add(match[1])
        return ''
      })
      for (const char of text) {
        if (missing.size >= 1024) break
        const code = char.codePointAt(0)!
        if (code > 127 && !(bits.charCodeAt(code >> 3) & (1 << (code & 7)))) missing.add(char)
      }
    }
  }
  return { names, missing: [...missing].join('') }
}

interface FontOptions {
  query?: QueryFonts
  fallback: (text: string) => Promise<string[]>
  onError: (error: unknown) => void
  converted: boolean
}

// 只加载匹配的字体。优先常规字形，粗体和斜体可由 libass 合成。
export async function prepareSubtitleFonts(
  content: string,
  signal: AbortSignal,
  { query = localFaces, fallback, onError, converted }: FontOptions,
) {
  const { names, missing } = inspectSubtitleFonts(content)
  if (converted) names.clear()
  signal.throwIfAborted()
  const blobs: Blob[] = []
  let bytes = 0
  if (names.size || missing) {
    try {
      const faces = await query()
      signal.throwIfAborted()
      const selected = new Set<LocalFace>()
      for (const name of names) {
        const family = faces.filter((face) => normalize(face.family) === name)
        const face =
          family.find((item) => /^(?:regular|normal|book|roman)$/i.test(item.style)) ??
          faces.find(
            (item) => normalize(item.fullName) === name || normalize(item.postscriptName) === name,
          ) ??
          family[0]
        if (face) selected.add(face)
        if (selected.size >= 8) break
      }
      if (missing && faces.length && selected.size < 8) {
        try {
          const matches = await fallback(missing)
          for (const id of matches) {
            const face = faces.find((item) => item.postscriptName === id)
            if (face) selected.add(face)
            if (selected.size >= 8) break
          }
        } catch (error) {
          if (!signal.aborted) onError(error)
        }
      }
      for (const face of selected) {
        signal.throwIfAborted()
        try {
          const blob = await face.blob()
          if (!blob.size || bytes + blob.size > 32 * 1024 * 1024) continue
          blobs.push(blob)
          bytes += blob.size
        } catch (error) {
          if (!signal.aborted) onError(error)
        }
      }
    } catch (error) {
      if (!signal.aborted) onError(error)
    }
  }
  signal.throwIfAborted()
  const urls = blobs.map((blob) => URL.createObjectURL(blob))
  return {
    fonts: urls,
    close: () => {
      for (const url of urls.splice(0)) URL.revokeObjectURL(url)
    },
  }
}
