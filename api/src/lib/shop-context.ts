import { getShopLocalClock } from './time'

export function toDbFlag(val: 0 | 1 | boolean | undefined, fallback: 0 | 1 = 1): 0 | 1 {
  if (val === undefined) return fallback
  if (typeof val === 'boolean') return val ? 1 : 0
  return val === 1 ? 1 : 0
}

export function normalizeText(val: string | null | undefined): string | null {
  if (val === undefined || val === null) return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function parsePositiveId(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number(raw)
  return Number.isInteger(num) && num > 0 ? num : null
}

export async function getShopClockAndCurrency(db: D1Database, clientId: number) {
  const row = await db
    .prepare(
      `SELECT cl.ClientID, cl.Slug, cl.DefaultLanguageCode, cl.PlanType,
              st.Timezone, st.CurrencyCode, st.CurrencySymbol, st.IsOrdersPaused,
              st.OrderStartTime, st.OrderEndTime, st.OpenDaysJSON
       FROM SHP_Client cl
       JOIN SHP_Settings st ON st.ClientID = cl.ClientID
       WHERE cl.ClientID = ?`
    )
    .bind(clientId)
    .first<{
      ClientID: number
      Slug: string
      DefaultLanguageCode: string
      PlanType: string
      Timezone: string
      CurrencyCode: string
      CurrencySymbol: string
      IsOrdersPaused: number
      OrderStartTime: string
      OrderEndTime: string
      OpenDaysJSON: string
    }>()

  const timezone = row?.Timezone || 'Asia/Kolkata'
  const clock = getShopLocalClock(timezone)
  return { shop: row, clock, timezone }
}
