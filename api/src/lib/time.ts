// Timezone-safe helpers for shop-local dates, order windows, and restock windows

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

export type LocalClock = {
  date: string      // YYYY-MM-DD
  time: string      // HH:MM (24h)
  weekday: number   // 0=Sun..6=Sat
}

export function getShopLocalClock(timezone: string, now: Date = new Date()): LocalClock {
  const tz = timezone || 'Asia/Kolkata'
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(now)

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    const year = get('year')
    const month = get('month')
    const day = get('day')
    const rawHour = get('hour')
    const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0')
    const minute = get('minute').padStart(2, '0')
    const weekday = WEEKDAY_MAP[get('weekday')] ?? now.getUTCDay()

    return {
      date: `${year}-${month}-${day}`,
      time: `${hour}:${minute}`,
      weekday,
    }
  } catch {
    // Fallback to UTC ISO if invalid TZ string
    const iso = now.toISOString()
    return {
      date: iso.slice(0, 10),
      time: iso.slice(11, 16),
      weekday: now.getUTCDay(),
    }
  }
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays))
  return dt.toISOString().slice(0, 10)
}

export function isTimeInsideWindow(currentHHMM: string, startHHMM: string, endHHMM: string): boolean {
  if (startHHMM === endHHMM) return true
  if (startHHMM < endHHMM) {
    // Same-day window (e.g. 09:00 .. 22:00)
    return currentHHMM >= startHHMM && currentHHMM <= endHHMM
  }
  // Overnight window (e.g. 18:00 .. 01:00)
  return currentHHMM >= startHHMM || currentHHMM <= endHHMM
}

export function evaluateOrderWindow(params: {
  clientIsActive: number
  planType: string
  expiresAt: string | null
  isOrdersPaused: number
  orderStartTime: string
  orderEndTime: string
  openDaysJson: string
  timezone: string
}): {
  isOpen: boolean
  reason: 'ok' | 'inactive' | 'expired' | 'free_plan' | 'paused' | 'closed_day' | 'outside_hours'
  localClock: LocalClock
} {
  const localClock = getShopLocalClock(params.timezone)

  if (params.clientIsActive !== 1) {
    return { isOpen: false, reason: 'inactive', localClock }
  }
  if (params.expiresAt && params.expiresAt < localClock.date) {
    return { isOpen: false, reason: 'expired', localClock }
  }
  if (params.planType === 'free') {
    return { isOpen: false, reason: 'free_plan', localClock }
  }
  if (params.isOrdersPaused === 1) {
    return { isOpen: false, reason: 'paused', localClock }
  }

  let openDays: number[] = [0, 1, 2, 3, 4, 5, 6]
  try {
    const parsed = JSON.parse(params.openDaysJson)
    if (Array.isArray(parsed)) openDays = parsed.map(Number)
  } catch {
    // fallback all days
  }

  if (!openDays.includes(localClock.weekday)) {
    return { isOpen: false, reason: 'closed_day', localClock }
  }

  if (!isTimeInsideWindow(localClock.time, params.orderStartTime, params.orderEndTime)) {
    return { isOpen: false, reason: 'outside_hours', localClock }
  }

  return { isOpen: true, reason: 'ok', localClock }
}
