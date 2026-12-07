import { TROPHY_META, arabicNumber, podiumOrder, shortDate, weeklyResultsTitle, type Competition, type CompetitionStanding, type CompetitionWeek, type Trophy } from '@/lib/competitions'
import { mediaUrl } from '@/lib/format'

/** Poster rendering for sharing a competition's standings as a PNG (drawn on a canvas, no DOM screenshotting). */

const W = 1080
const PAD = 64
const MAX_LIST_ROWS = 40
const GOLD = ['#fff6d5', '#ffd75e', '#f5b301', '#b87400']

export type PosterNames = 'full' | 'short'

/** Mirrors the API's display_name(): first name plus the next name's initial. */
export function posterName(name: string, mode: PosterNames): string {
  const parts = name.trim().split(/\s+/)
  if (mode === 'full' || !parts[0]) return name.trim()
  return parts.length > 1 ? `${parts[0]} ${parts[1].charAt(0)}.` : parts[0]
}

const TROPHY_PATHS = {
  fill: ['M18 10h28v14c0 9-6 16-14 16s-14-7-14-16V10Z', 'M28 40h8v8h-8z', 'M20 48h24a3 3 0 0 1 3 3v5H17v-5a3 3 0 0 1 3-3Z'],
  handles: 'M18 14H9v4c0 7 5 12 11 12M46 14h9v4c0 7-5 12-11 12',
  shine: 'M24 14c0 8 2 14 6 18',
}

function drawTrophy(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(size / 64, size / 64)
  ctx.shadowColor = color
  ctx.shadowBlur = 18
  ctx.fillStyle = color
  TROPHY_PATHS.fill.forEach(d => ctx.fill(new Path2D(d)))
  ctx.shadowBlur = 0
  ctx.lineCap = 'round'
  ctx.strokeStyle = color
  ctx.lineWidth = 4
  ctx.stroke(new Path2D(TROPHY_PATHS.handles))
  ctx.strokeStyle = 'rgba(255,255,255,.5)'
  ctx.lineWidth = 3
  ctx.stroke(new Path2D(TROPHY_PATHS.shine))
  ctx.restore()
}

/** Eight-pointed star (two overlapping squares), the classic Islamic geometric motif. */
function starPath(cx: number, cy: number, r: number): Path2D {
  const path = new Path2D()
  for (const offset of [0, Math.PI / 4]) {
    for (let i = 0; i < 4; i++) {
      const a = offset + (i * Math.PI) / 2 - Math.PI / 2
      const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a)
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y)
    }
    path.closePath()
  }
  return path
}

function goldGradient(ctx: CanvasRenderingContext2D, y0: number, y1: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  GOLD.forEach((color, i) => g.addColorStop(i / (GOLD.length - 1), color))
  return g
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let out = text
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1)
  return `${out.trimEnd()}…`
}

/** Greedy word wrap into at most `maxLines`, truncating the last line. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= maxWidth || !line) line = next
    else { lines.push(line); line = word }
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  return [...lines.slice(0, maxLines - 1), fit(ctx, lines.slice(maxLines - 1).join(' '), maxWidth)]
}

function divider(ctx: CanvasRenderingContext2D, y: number, half: number) {
  const cx = W / 2
  const g = ctx.createLinearGradient(cx - half, 0, cx + half, 0)
  g.addColorStop(0, 'rgba(245,179,1,0)'); g.addColorStop(0.5, 'rgba(245,179,1,.9)'); g.addColorStop(1, 'rgba(245,179,1,0)')
  ctx.fillStyle = g
  ctx.fillRect(cx - half, y - 1, half * 2, 2)
  ctx.fillStyle = GOLD[2]
  for (const [dx, s] of [[0, 9], [-28, 5], [28, 5]] as const) {
    ctx.beginPath(); ctx.moveTo(cx + dx, y - s); ctx.lineTo(cx + dx + s, y); ctx.lineTo(cx + dx, y + s); ctx.lineTo(cx + dx - s, y); ctx.closePath(); ctx.fill()
  }
}

async function fontFamily(): Promise<string> {
  const family = getComputedStyle(document.body).fontFamily || 'Arial, sans-serif'
  try { await Promise.all(['400', '700', '900'].map(w => document.fonts.load(`${w} 40px ${family}`, 'مسابقة ١٢٣'))) } catch { /* fall back to whatever is loaded */ }
  return family
}

export async function renderStandingsPoster(competition: Competition, standings: CompetitionStanding[], names: PosterNames): Promise<HTMLCanvasElement> {
  const font = await fontFamily()
  const canvas = document.createElement('canvas')
  const measure = canvas.getContext('2d')!
  const anyPoints = standings.some(row => row.points > 0)
  const podium = anyPoints ? podiumOrder(standings) : []
  const podiumIds = new Set(podium.map(row => row.participant_id))
  const rest = anyPoints ? standings.filter(row => !podiumIds.has(row.participant_id)) : []
  const listed = rest.slice(0, MAX_LIST_ROWS)
  const hidden = rest.length - listed.length

  measure.font = `900 96px ${font}`
  let titleSize = 96
  while (titleSize > 56 && wrap(measure, competition.title, W - 2 * PAD - 40, 2).some(l => measure.measureText(l).width > W - 2 * PAD - 40)) {
    titleSize -= 4; measure.font = `900 ${titleSize}px ${font}`
  }
  const titleLines = wrap(measure, competition.title, W - 2 * PAD - 40, 2)

  const emblemY = 190
  const titleTop = emblemY + 150
  const lineH = titleSize * 1.25
  const headerEnd = titleTop + titleLines.length * lineH + 110
  const podiumH = podium.length ? 500 : 140
  const rowH = 78
  const listH = listed.length ? listed.length * rowH + 40 : 0
  const H = Math.round(headerEnd + podiumH + listH + (hidden ? 50 : 0) + 150)

  const scale = 2
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.direction = 'rtl'
  ctx.textBaseline = 'middle'

  // Background: deep night-blue with a warm glow behind the emblem and a faint star lattice.
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#061428'); bg.addColorStop(0.45, '#0b2c4a'); bg.addColorStop(1, '#04101f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W / 2, emblemY, 0, W / 2, emblemY, 560)
  glow.addColorStop(0, 'rgba(245,179,1,.28)'); glow.addColorStop(1, 'rgba(245,179,1,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, 900)
  ctx.strokeStyle = 'rgba(255,215,94,.06)'
  ctx.lineWidth = 1.5
  for (let y = 0; y < H + 90; y += 90) for (let x = (y / 90) % 2 ? 45 : 0; x < W + 90; x += 90) ctx.stroke(starPath(x, y, 26))

  // Frame.
  ctx.strokeStyle = 'rgba(245,179,1,.55)'
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.roundRect(24, 24, W - 48, H - 48, 36); ctx.stroke()
  ctx.strokeStyle = 'rgba(245,179,1,.2)'
  ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.roundRect(36, 36, W - 72, H - 72, 28); ctx.stroke()

  // Emblem: layered gold stars around a trophy.
  ctx.save()
  ctx.shadowColor = 'rgba(245,179,1,.6)'; ctx.shadowBlur = 40
  ctx.fillStyle = goldGradient(ctx, emblemY - 120, emblemY + 120)
  ctx.fill(starPath(W / 2, emblemY, 118))
  ctx.restore()
  ctx.fillStyle = '#0a2440'
  ctx.fill(starPath(W / 2, emblemY, 104))
  ctx.strokeStyle = goldGradient(ctx, emblemY - 100, emblemY + 100)
  ctx.lineWidth = 3
  ctx.stroke(starPath(W / 2, emblemY, 92))
  ctx.beginPath(); ctx.arc(W / 2, emblemY, 70, 0, Math.PI * 2); ctx.stroke()
  drawTrophy(ctx, W / 2, emblemY + 2, 96, TROPHY_META.gold.color)
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    ctx.fillStyle = `rgba(255,215,94,${0.9 - i * 0.25})`
    ctx.fill(starPath(W / 2 + side * (170 + i * 42), emblemY + i * 14 - 10, 10 - i * 2))
  }

  // Title as the logo: gold gradient lettering with a dark outline and a soft glow.
  ctx.textAlign = 'center'
  ctx.font = `900 ${titleSize}px ${font}`
  ctx.lineJoin = 'round'
  titleLines.forEach((line, i) => {
    const y = titleTop + i * lineH + lineH / 2
    ctx.save()
    ctx.shadowColor = 'rgba(245,179,1,.55)'; ctx.shadowBlur = 30
    ctx.strokeStyle = '#2a1700'; ctx.lineWidth = 12
    ctx.strokeText(line, W / 2, y + 4)
    ctx.restore()
    ctx.fillStyle = goldGradient(ctx, y - titleSize / 2, y + titleSize / 2)
    ctx.fillText(line, W / 2, y)
  })
  let y = titleTop + titleLines.length * lineH + 30
  divider(ctx, y, 300)
  y += 44
  ctx.font = `700 28px ${font}`
  ctx.fillStyle = '#ffe9a8'
  ctx.fillText(competition.status === 'ended' ? '🏆 النتائج النهائية 🏆' : 'لوحة الشرف', W / 2, y)
  y += 36

  // Podium.
  if (podium.length) {
    const colW = 280, gap = 24
    const total = podium.length * colW + (podium.length - 1) * gap
    const blockH: Record<Trophy, number> = { gold: 190, silver: 140, bronze: 100 }
    const base = y + podiumH - 30
    // podiumOrder is left-to-right visual order [2nd, 1st, 3rd]; draw it as is so 1st is centred.
    podium.forEach((row, i) => {
      const trophy = row.trophy as Trophy
      const x = W / 2 - total / 2 + i * (colW + gap)
      const cx = x + colW / 2
      const top = base - blockH[trophy]
      const color = TROPHY_META[trophy].color
      const block = ctx.createLinearGradient(0, top, 0, base)
      block.addColorStop(0, trophy === 'gold' ? '#ffd75e' : trophy === 'silver' ? '#e2e8f0' : '#f4a460')
      block.addColorStop(1, trophy === 'gold' ? '#b87400' : trophy === 'silver' ? '#64748b' : '#8b4513')
      ctx.fillStyle = block
      ctx.beginPath(); ctx.roundRect(x, top, colW, blockH[trophy], [22, 22, 0, 0]); ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,.18)'
      ctx.fillRect(x, top, colW, 6)
      ctx.font = `900 ${trophy === 'gold' ? 84 : 64}px ${font}`
      ctx.fillStyle = 'rgba(0,0,0,.35)'
      ctx.fillText(arabicNumber(row.rank), cx, top + blockH[trophy] / 2 + 4)
      ctx.font = `700 26px ${font}`
      ctx.fillStyle = color
      ctx.fillText(`${arabicNumber(row.points)} نقطة`, cx, top - 28)
      ctx.font = `900 ${trophy === 'gold' ? 38 : 32}px ${font}`
      ctx.fillStyle = '#ffffff'
      const nameLines = wrap(ctx, posterName(row.name, names) + (row.completed ? ' ⭐' : ''), colW - 12, 2)
      nameLines.forEach((line, n) => ctx.fillText(line, cx, top - 74 - (nameLines.length - 1 - n) * 42))
      drawTrophy(ctx, cx, top - 74 - (nameLines.length - 1) * 42 - (trophy === 'gold' ? 90 : 74), trophy === 'gold' ? 110 : 80, color)
    })
    y = base + 30
  } else {
    ctx.font = `700 30px ${font}`
    ctx.fillStyle = 'rgba(255,255,255,.75)'
    ctx.fillText('لم تُسجل أي نقاط بعد', W / 2, y + 60)
    y += podiumH
  }

  // Remaining ranks.
  if (listed.length) {
    y += 20
    const left = PAD, right = W - PAD
    listed.forEach((row, i) => {
      const top = y + i * rowH
      const mid = top + (rowH - 12) / 2
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.09)'
      ctx.beginPath(); ctx.roundRect(left, top, right - left, rowH - 12, 18); ctx.fill()
      ctx.fillStyle = 'rgba(245,179,1,.16)'
      ctx.beginPath(); ctx.arc(right - 42, mid, 24, 0, Math.PI * 2); ctx.fill()
      ctx.textAlign = 'center'
      ctx.font = `900 26px ${font}`
      ctx.fillStyle = '#ffd75e'
      ctx.fillText(arabicNumber(row.rank), right - 42, mid + 2)
      // Label sits left of the number so it reads "٢١ نقطة · ٩ أيام" right-to-left.
      ctx.textAlign = 'left'
      ctx.font = `400 20px ${font}`
      ctx.fillStyle = 'rgba(255,255,255,.6)'
      const label = `نقطة · ${arabicNumber(row.days)} ${row.days >= 3 && row.days <= 10 ? 'أيام' : 'يوم'}`
      ctx.fillText(label, left + 28, mid + 4)
      const labelW = ctx.measureText(label).width
      ctx.font = `900 32px ${font}`
      ctx.fillStyle = '#ffd75e'
      ctx.fillText(arabicNumber(row.points), left + 28 + labelW + 12, mid + 2)
      ctx.textAlign = 'right'
      ctx.font = `700 30px ${font}`
      ctx.fillStyle = '#ffffff'
      ctx.fillText(fit(ctx, posterName(row.name, names) + (row.completed ? ' ⭐' : ''), right - left - 330), right - 84, mid + 2)
    })
    y += listed.length * rowH
    if (hidden) {
      ctx.textAlign = 'center'
      ctx.font = `700 24px ${font}`
      ctx.fillStyle = 'rgba(255,255,255,.6)'
      ctx.fillText(`و${arabicNumber(hidden)} متسابقين آخرين`, W / 2, y + 20)
    }
  }

  // Footer.
  ctx.textAlign = 'center'
  divider(ctx, H - 120, 220)
  ctx.font = `700 24px ${font}`
  ctx.fillStyle = 'rgba(255,233,168,.85)'
  ctx.fillText(`${shortDate(competition.start_date)} ← ${shortDate(competition.end_date)}  ·  ${arabicNumber(standings.length)} متسابق`, W / 2, H - 80)
  return canvas
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('تعذر إنشاء الصورة')), 'image/png'))
}

async function loadLeaderboardPhoto(photo: string | null | undefined): Promise<HTMLImageElement | null> {
  const src = mediaUrl(photo)
  if (!src) return null
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = src
  try {
    await image.decode()
    return image
  } catch {
    return null
  }
}

export async function renderWeeklyLeaderboard(title: string, week: CompetitionWeek, rows: CompetitionStanding[]): Promise<Blob> {
  const [font, photos] = await Promise.all([fontFamily(), Promise.all(rows.map(row => loadLeaderboardPhoto(row.photo)))])
  const canvas = document.createElement('canvas')
  const columnWidth = 400
  const rowHeight = 36
  const groupGap = 16
  const margin = 24
  const headerHeight = 114
  const columns = Math.max(1, Math.ceil(rows.length / 250))
  const rowsPerColumn = Math.ceil(rows.length / columns)
  let groupOffset = 0
  const positions = rows.map((row, index) => {
    const column = Math.floor(index / rowsPerColumn)
    const rowIndex = index % rowsPerColumn
    if (rowIndex === 0) groupOffset = 0
    else if (row.points !== rows[index - 1].points) groupOffset += groupGap
    return { row, column, top: headerHeight + rowIndex * rowHeight + groupOffset }
  })
  canvas.width = 2 * margin + columnWidth * columns
  canvas.height = Math.max(headerHeight, ...positions.map(position => position.top)) + rowHeight + margin

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('تعذر إنشاء الصورة')
  ctx.direction = 'rtl'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#f8fafc'
  ctx.font = `900 26px ${font}`
  ctx.fillText(weeklyResultsTitle(week), canvas.width / 2, 42, canvas.width - 2 * margin)
  ctx.font = `700 18px ${font}`
  ctx.fillStyle = '#67e8f9'
  ctx.fillText(title, canvas.width / 2, 80, canvas.width - 2 * margin)

  if (!rows.length) {
    ctx.fillText('لم تُسجّل نقاط لهذا الأسبوع.', canvas.width / 2, headerHeight + rowHeight / 2)
  }
  positions.forEach(({ row, column, top }, index) => {
    const left = canvas.width - margin - (column + 1) * columnWidth
    const middle = top + rowHeight / 2
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(left + 4, top + 2, columnWidth - 8, rowHeight - 4)
    const avatarCenter = left + columnWidth - 24
    const avatarRadius = 14
    ctx.beginPath()
    ctx.arc(avatarCenter, middle, avatarRadius, 0, 2 * Math.PI)
    const photo = photos[index]
    if (photo) {
      const size = Math.min(photo.naturalWidth, photo.naturalHeight)
      ctx.save()
      ctx.clip()
      ctx.drawImage(photo, (photo.naturalWidth - size) / 2, (photo.naturalHeight - size) / 2, size, size,
        avatarCenter - avatarRadius, middle - avatarRadius, avatarRadius * 2, avatarRadius * 2)
      ctx.restore()
    } else {
      ctx.fillStyle = '#334155'
      ctx.fill()
      ctx.textAlign = 'center'
      ctx.fillStyle = '#67e8f9'
      ctx.fillText(row.name.trim().charAt(0), avatarCenter, middle)
    }
    ctx.textAlign = 'right'
    ctx.fillStyle = '#f8fafc'
    ctx.fillText(row.name, left + columnWidth - 46, middle, columnWidth - 155)
    ctx.textAlign = 'left'
    ctx.fillText(`${arabicNumber(row.points)} نقطة`, left + 14, middle, 82)
  })
  return canvasToPng(canvas)
}
