import { useEffect, useState } from 'react'

export type ShopQrModalProps = {
  open: boolean
  onClose: () => void
  slug: string
  businessName: string
  tagline?: string | null
  monogram?: string | null
  accentColor?: string | null
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = words[0]
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      lines.push(current)
      current = words[i]
    }
  }
  lines.push(current)
  return lines
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + width - radius, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius)
  ctx.lineTo(x + width, y + height - radius)
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  ctx.lineTo(x + radius, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

/**
 * Reusable modal displaying a live QR Standee Card for any shop slug,
 * with optional Table/Room (?ctx=) context, Copy Link, PNG Standee download,
 * and clean printable Standee popup.
 */
export default function ShopQrModal({
  open,
  onClose,
  slug,
  businessName,
  tagline,
  monogram,
  accentColor,
}: ShopQrModalProps) {
  const [ctx, setCtx] = useState('')
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [actionMsg, setActionMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setCopied(false)
      setActionMsg(null)
    }
  }, [open, slug])

  if (!open || !slug) return null

  const trimmedCtx = ctx.trim()
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const targetUrl = trimmedCtx
    ? `${origin}/s/${slug}?ctx=${encodeURIComponent(trimmedCtx)}`
    : `${origin}/s/${slug}`
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=12&data=${encodeURIComponent(targetUrl)}`

  const brandColor = accentColor || '#D97706'
  const badgeText = (monogram || businessName.slice(0, 2) || 'QR').toUpperCase()
  const displayName = businessName || slug

  const handleCopy = async () => {
    setActionMsg(null)
    try {
      await navigator.clipboard.writeText(targetUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setActionMsg('Copy failed — please select and copy the URL manually.')
    }
  }

  const handleDownloadPng = async () => {
    setDownloading(true)
    setActionMsg(null)
    try {
      const response = await fetch(qrImageUrl, { mode: 'cors' })
      if (!response.ok) throw new Error('QR fetch failed')
      const qrBlob = await response.blob()
      const objectUrl = URL.createObjectURL(qrBlob)

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image()
          image.onload = () => resolve(image)
          image.onerror = () => reject(new Error('QR image decode failed'))
          image.src = objectUrl
        })

        const width = 640
        const height = 880
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const c2d = canvas.getContext('2d')
        if (!c2d) throw new Error('Canvas unsupported')

        // Card background
        c2d.fillStyle = '#F8FAFC'
        c2d.fillRect(0, 0, width, height)

        drawRoundedRect(c2d, 28, 28, width - 56, height - 56, 32)
        c2d.fillStyle = '#FFFFFF'
        c2d.fill()
        c2d.lineWidth = 2
        c2d.strokeStyle = '#E2E8F0'
        c2d.stroke()

        // Accent top banner strip
        c2d.save()
        drawRoundedRect(c2d, 28, 28, width - 56, 18, 12)
        c2d.fillStyle = brandColor
        c2d.fill()
        c2d.restore()

        // Monogram badge
        drawRoundedRect(c2d, width / 2 - 42, 72, 84, 84, 22)
        c2d.fillStyle = brandColor
        c2d.fill()

        c2d.fillStyle = '#FFFFFF'
        c2d.font = '800 30px system-ui, -apple-system, sans-serif'
        c2d.textAlign = 'center'
        c2d.textBaseline = 'middle'
        c2d.fillText(badgeText.slice(0, 4), width / 2, 115)

        // Business Name
        c2d.fillStyle = '#0F172A'
        c2d.font = '800 32px system-ui, -apple-system, sans-serif'
        c2d.textBaseline = 'top'
        const nameLines = wrapText(c2d, displayName, width - 120).slice(0, 2)
        let yCursor = 178
        for (const line of nameLines) {
          c2d.fillText(line, width / 2, yCursor)
          yCursor += 38
        }

        // Tagline
        if (tagline?.trim()) {
          c2d.fillStyle = '#64748B'
          c2d.font = '500 18px system-ui, -apple-system, sans-serif'
          const tagLines = wrapText(c2d, tagline.trim(), width - 140).slice(0, 2)
          for (const line of tagLines) {
            c2d.fillText(line, width / 2, yCursor + 4)
            yCursor += 24
          }
        }

        // Table/Room badge
        if (trimmedCtx) {
          yCursor += 14
          c2d.font = '700 18px system-ui, -apple-system, sans-serif'
          const badgeW = Math.min(width - 140, Math.max(150, c2d.measureText(trimmedCtx).width + 44))
          drawRoundedRect(c2d, width / 2 - badgeW / 2, yCursor, badgeW, 38, 19)
          c2d.fillStyle = '#FEF3C7'
          c2d.fill()
          c2d.strokeStyle = '#F59E0B'
          c2d.lineWidth = 1.5
          c2d.stroke()
          c2d.fillStyle = '#92400E'
          c2d.textBaseline = 'middle'
          c2d.fillText(trimmedCtx, width / 2, yCursor + 19)
          c2d.textBaseline = 'top'
          yCursor += 52
        } else {
          yCursor += 18
        }

        // QR Frame
        const qrSize = 340
        const qrX = (width - qrSize) / 2
        const qrY = Math.max(yCursor + 8, 320)
        drawRoundedRect(c2d, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 24)
        c2d.fillStyle = '#FFFFFF'
        c2d.fill()
        c2d.strokeStyle = '#CBD5E1'
        c2d.lineWidth = 2
        c2d.stroke()

        c2d.drawImage(img, qrX, qrY, qrSize, qrSize)

        // Scan prompt & URL
        const footerY = qrY + qrSize + 40
        c2d.fillStyle = '#0F172A'
        c2d.font = '800 22px system-ui, -apple-system, sans-serif'
        c2d.fillText('SCAN TO VIEW MENU & ORDER', width / 2, footerY)

        c2d.fillStyle = '#64748B'
        c2d.font = '500 14px monospace'
        const urlDisplay = targetUrl.length > 58 ? `${targetUrl.slice(0, 55)}...` : targetUrl
        c2d.fillText(urlDisplay, width / 2, footerY + 34)

        const pngBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png')
        )
        if (!pngBlob) throw new Error('PNG export failed')

        const downloadUrl = URL.createObjectURL(pngBlob)
        const link = document.createElement('a')
        link.href = downloadUrl
        link.download = `${slug}-qr.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(downloadUrl)
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    } catch {
      // Fallback: download raw QR URL directly if canvas/CORS fails
      const link = document.createElement('a')
      link.href = qrImageUrl
      link.download = `${slug}-qr.png`
      link.target = '_blank'
      link.rel = 'noreferrer'
      document.body.appendChild(link)
      link.click()
      link.remove()
    } finally {
      setDownloading(false)
    }
  }

  const handlePrintStandee = () => {
    setActionMsg(null)
    const win = window.open('', '_blank', 'width=560,height=780')
    if (!win) {
      setActionMsg('Pop-up blocked — please allow pop-ups to print the QR standee.')
      return
    }

    const safeName = escapeHtml(displayName)
    const safeTagline = tagline?.trim() ? escapeHtml(tagline.trim()) : ''
    const safeBadge = escapeHtml(badgeText.slice(0, 4))
    const safeCtx = trimmedCtx ? escapeHtml(trimmedCtx) : ''
    const safeUrl = escapeHtml(targetUrl)
    const safeQr = escapeHtml(qrImageUrl)
    const safeColor = escapeHtml(brandColor)

    win.document.open()
    win.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeName} — QR Standee</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f1f5f9;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #0f172a;
        padding: 24px;
      }
      .standee {
        width: 380px;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 28px;
        overflow: hidden;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08);
        text-align: center;
      }
      .accent-bar {
        height: 14px;
        background: ${safeColor};
      }
      .inner {
        padding: 28px 24px 26px;
      }
      .monogram {
        width: 64px;
        height: 64px;
        margin: 0 auto 14px;
        border-radius: 18px;
        background: ${safeColor};
        color: #ffffff;
        font-weight: 800;
        font-size: 22px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 800;
        line-height: 1.2;
      }
      .tagline {
        margin: 6px 0 0;
        font-size: 13px;
        color: #64748b;
      }
      .ctx-badge {
        display: inline-block;
        margin-top: 12px;
        padding: 5px 14px;
        border-radius: 999px;
        background: #fef3c7;
        border: 1px solid #f59e0b;
        color: #92400e;
        font-size: 13px;
        font-weight: 700;
      }
      .qr-box {
        margin: 20px auto 16px;
        padding: 12px;
        display: inline-block;
        border: 1px solid #cbd5e1;
        border-radius: 20px;
        background: #ffffff;
      }
      .qr-box img {
        display: block;
        width: 240px;
        height: 240px;
      }
      .prompt {
        font-size: 14px;
        font-weight: 800;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        margin-bottom: 6px;
      }
      .url {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        color: #64748b;
        word-break: break-all;
      }
      @media print {
        body { background: #ffffff; padding: 0; }
        .standee { box-shadow: none; border: 1px solid #94a3b8; }
      }
    </style>
  </head>
  <body>
    <div class="standee">
      <div class="accent-bar"></div>
      <div class="inner">
        <div class="monogram">${safeBadge}</div>
        <h1>${safeName}</h1>
        ${safeTagline ? `<p class="tagline">${safeTagline}</p>` : ''}
        ${safeCtx ? `<div class="ctx-badge">${safeCtx}</div>` : ''}
        <div class="qr-box">
          <img id="qr-img" src="${safeQr}" alt="QR Code for ${safeName}" />
        </div>
        <div class="prompt">Scan to View Menu &amp; Order</div>
        <div class="url">${safeUrl}</div>
      </div>
    </div>
    <script>
      (function () {
        var img = document.getElementById('qr-img');
        function triggerPrint() {
          setTimeout(function () {
            window.focus();
            window.print();
          }, 150);
        }
        if (img && !img.complete) {
          img.onload = triggerPrint;
          img.onerror = triggerPrint;
        } else {
          triggerPrint();
        }
      })();
    </script>
  </body>
</html>`)
    win.document.close()
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Shop QR Standee &amp; Link</h3>
            <p className="text-xs text-slate-500">Print for tables, rooms, or counter display</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 font-bold"
            aria-label="Close QR modal"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Optional Table / Room Context */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Table / Room Context (optional)
            </label>
            <input
              type="text"
              value={ctx}
              onChange={(e) => setCtx(e.target.value)}
              placeholder="Leave blank for counter, or enter Table 4 / Room 204"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Live Standee Preview Card */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden text-center">
              <div className="h-2.5 w-full" style={{ backgroundColor: brandColor }} />
              <div className="p-5 space-y-2.5">
                <div
                  className="w-12 h-12 mx-auto rounded-2xl text-white font-extrabold text-base flex items-center justify-center shadow-sm"
                  style={{ backgroundColor: brandColor }}
                >
                  {badgeText.slice(0, 4)}
                </div>
                <div>
                  <div className="text-base font-extrabold text-slate-900 leading-tight">
                    {displayName}
                  </div>
                  {tagline?.trim() && (
                    <div className="text-xs text-slate-500 mt-0.5">{tagline}</div>
                  )}
                </div>

                {trimmedCtx && (
                  <div className="inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold">
                    {trimmedCtx}
                  </div>
                )}

                <div className="pt-1 flex justify-center">
                  <div className="p-2.5 rounded-2xl border border-slate-200 bg-white inline-block">
                    <img
                      src={qrImageUrl}
                      alt={`QR Code for ${displayName}`}
                      className="w-48 h-48 block"
                    />
                  </div>
                </div>

                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 pt-1">
                  Scan to View Menu &amp; Order
                </div>
              </div>
            </div>
          </div>

          {/* Copyable URL */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={targetUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs text-slate-700"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shrink-0"
            >
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
          </div>

          {actionMsg && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
              {actionMsg}
            </div>
          )}

          {/* Download / Print Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={downloading}
              className="py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-60"
            >
              {downloading ? 'Preparing PNG...' : 'Download PNG'}
            </button>
            <button
              type="button"
              onClick={handlePrintStandee}
              className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
            >
              Print QR Standee
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
