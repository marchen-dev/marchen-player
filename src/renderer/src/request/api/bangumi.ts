import type { BangumiDetailResponseModel, BangumiShinResponseModel } from '../models/bangumi'
import { Get } from '../ofetch'

// 首次匹配时封面同步与最近观看标记可能同时请求详情，只复用进行中的请求。
const pendingDetails = new Map<number, Promise<BangumiDetailResponseModel>>()

function getBangumiDetailById(animeId: number) {
  const pending = pendingDetails.get(animeId)
  if (pending) return pending
  const request = Get<BangumiDetailResponseModel>(`/bangumi/${animeId}`, undefined, {
    silent: true,
  }).finally(() => pendingDetails.delete(animeId))
  pendingDetails.set(animeId, request)
  return request
}

function getBangumiShin() {
  return Get<BangumiShinResponseModel>('/bangumi/shin', undefined, { silent: true })
}

export const bangumi = {
  getBangumiDetailById,
  getBangumiShin,
}
