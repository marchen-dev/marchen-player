// 仅在浮层尺寸变化时生成位移图和静态高光，不读取视频。R/G 分别编码水平、垂直采样偏移。
function createGlassMaps(width: number, height: number, radius: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null

  const image = context.createImageData(width, height)
  const pixels = image.data
  const highlight = context.createImageData(width, height)
  const innerX = width / 2 - radius
  const innerY = height / 2 - radius
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // 到圆角矩形内核最近点的向量。直边沿法线采样，圆角沿半径采样。
      const u = x + 0.5 - width / 2
      const v = y + 0.5 - height / 2
      const dx = Math.sign(u) * Math.max(0, Math.abs(u) - innerX)
      const dy = Math.sign(v) * Math.max(0, Math.abs(v) - innerY)
      const distance = Math.sqrt(dx * dx + dy * dy)
      const t = Math.min(1, distance / radius)
      const strength = distance ? (112 * t * t) / distance : 0
      // 沿长边加入向中心的弧度，边界上归零，让穿过玻璃的竖线自然衔接。
      const bend = 4 * t * (1 - t) * (Math.abs(dy) / radius)
      const index = (y * width + x) * 4
      pixels[index] = 128 - dx * strength - 220 * bend * (u / width)
      pixels[index + 1] = 128 - dy * strength
      pixels[index + 3] = 255

      // 仅计算外侧 4px。左上主光和右下反光沿圆角法线变化，直边向远端渐暗。
      const depth = radius - distance
      if (depth >= 4 || !distance) continue
      const facing = (0.6 * dx + 0.8 * dy) / distance
      const falloff = 0.5 - ((0.65 * u) / width + (0.35 * v) / height)
      const light = facing < 0 ? falloff : (1 - falloff) * 0.8
      const reflection = light * (0.18 + 0.82 * facing ** 4)
      // 细亮边叠加一层柔光，圆角外侧延伸到裁剪边界，交给 CSS 抗锯齿。
      const rim = Math.max(0, 1 - Math.abs(depth - 0.5))
      const glow = Math.min(1, 1 - depth / 4) ** 2
      highlight.data[index] = highlight.data[index + 1] = highlight.data[index + 2] = 255
      highlight.data[index + 3] = 255 * reflection * (0.78 * rim + 0.22 * glow)
    }
  }
  context.putImageData(image, 0, 0)
  const displacement = canvas.toDataURL()
  context.putImageData(highlight, 0, 0)
  return { displacement, highlight: canvas.toDataURL() }
}

// 缓存只保留编码后的 PNG。限制单张面积与字符串总量，避免长提示或连续缩放挤占内存。
const MAX_PIXELS = 64 * 1024
const MAX_CHARS = 256 * 1024
const cache = new Map<string, NonNullable<ReturnType<typeof createGlassMaps>>>()
let cachedChars = 0

export function getGlassMaps(width: number, height: number, radius: number) {
  if (width <= 0 || height <= 0 || width * height > MAX_PIXELS) return null
  const key = `${width}x${height}:${radius}`
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  const maps = createGlassMaps(width, height, radius)
  if (!maps) return null
  cache.set(key, maps)
  cachedChars += maps.displacement.length + maps.highlight.length
  for (const [oldest, entry] of cache) {
    if (cache.size <= 16 && cachedChars <= MAX_CHARS) break
    cache.delete(oldest)
    cachedChars -= entry.displacement.length + entry.highlight.length
  }
  return maps
}
