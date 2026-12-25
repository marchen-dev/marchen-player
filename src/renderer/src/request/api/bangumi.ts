import type { BangumiDetailResponseModel, BangumiShinResponseModel } from '../models/bangumi'
import { Get } from '../ofetch'

function getBangumiDetailById(animeId: number) {
  return Get<BangumiDetailResponseModel>(`/bangumi/${animeId}`, undefined, { silent: true })
}

function getBangumiShin() {
  return Get<BangumiShinResponseModel>('/bangumi/shin', undefined, { silent: true })
}

export const bangumi = {
  getBangumiDetailById,
  getBangumiShin,
}
