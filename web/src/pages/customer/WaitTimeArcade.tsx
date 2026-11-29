import { useEffect, useState } from 'react'

export type ArcadeDish = {
  ItemID: number
  Name: string
  Price: number
  IsJain: number
  IsBestseller: number
  IsAvailable: boolean
}

type Props = {
  accentColor: string
  currencySymbol: string
  items: ArcadeDish[]
  onPickDish: (itemId: number) => void
  googleReviewUrl: string | null
  instagramUrl: string | null
  instagramHandle: string | null
}

type GameKey = 'chokadi' | 'memory' | 'gola' | 'picker'

// ── 1. Chokadi Mindu (Tic-Tac-Toe vs Smart Bot) ───────────────────────────────
function ChokadiMinduGame({ accentColor }: { accentColor: string }) {
  const [board, setBoard] = useState<(null | 'X' | 'O')[]>(Array(9).fill(null))
  const [score, setScore] = useState({ you: 0, bot: 0 })

  const winLines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ]

  const getWinner = (b: (null | 'X' | 'O')[]) => {
    for (const [a, c, d] of winLines) {
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a]
    }
    return b.every(Boolean) ? 'DRAW' : null
  }

  const winner = getWinner(board)

  const handleCell = (idx: number) => {
    if (board[idx] || winner) return
    const next = [...board]
    next[idx] = 'X'

    const w1 = getWinner(next)
    if (w1 === 'X') {
      setBoard(next)
      setScore((s) => ({ ...s, you: s.you + 1 }))
      return
    }
    if (w1 === 'DRAW') {
      setBoard(next)
      return
    }

    // Smart bot: win if possible, block X, take center, else random
    const empty = next.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0)
    let botIdx = -1
    for (const candidate of empty) {
      const copy = [...next]
      copy[candidate] = 'O'
      if (getWinner(copy) === 'O') {
        botIdx = candidate
        break
      }
    }
    if (botIdx < 0) {
      for (const candidate of empty) {
        const copy = [...next]
        copy[candidate] = 'X'
        if (getWinner(copy) === 'X') {
          botIdx = candidate
          break
        }
      }
    }
    if (botIdx < 0 && next[4] === null) botIdx = 4
    if (botIdx < 0) botIdx = empty[Math.floor(Math.random() * empty.length)]

    next[botIdx] = 'O'
    const w2 = getWinner(next)
    if (w2 === 'O') setScore((s) => ({ ...s, bot: s.bot + 1 }))
    setBoard(next)
  }

  return (
    <div className="space-y-3 text-center">
      <div className="flex items-center justify-between text-xs text-slate-600 px-1">
        <span>You (❌): <strong>{score.you}</strong></span>
        <span>Bot (⭕): <strong>{score.bot}</strong></span>
      </div>
      <div className="grid grid-cols-3 gap-2 max-w-[220px] mx-auto">
        {board.map((cell, i) => (
          <button
            key={i}
            type="button"
            onClick={() => handleCell(i)}
            className="h-16 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-2xl font-bold flex items-center justify-center transition active:scale-95"
          >
            {cell === 'X' ? '❌' : cell === 'O' ? '⭕' : ''}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-3">
        <span className="text-xs font-semibold text-slate-700">
          {winner === 'X'
            ? '🎉 You won!'
            : winner === 'O'
              ? '🤖 Bot won!'
              : winner === 'DRAW'
                ? '🤝 Draw!'
                : 'Your turn (tap a box)'}
        </span>
        <button
          type="button"
          onClick={() => setBoard(Array(9).fill(null))}
          className="px-3 py-1 rounded-lg text-xs font-semibold text-white"
          style={{ backgroundColor: accentColor }}
        >
          Reset
        </button>
      </div>
    </div>
  )
}

// ── 2. Snack Match (Memory Flip) ─────────────────────────────────────────────
const SNACK_EMOJIS = ['🍧', '🍲', '🥤', '🧈', '🍋', '🌶️']

function SnackMatchGame({ accentColor }: { accentColor: string }) {
  const buildDeck = () =>
    [...SNACK_EMOJIS, ...SNACK_EMOJIS]
      .sort(() => Math.random() - 0.5)
      .map((emoji, idx) => ({ id: idx, emoji, matched: false }))

  const [cards, setCards] = useState(buildDeck)
  const [flipped, setFlipped] = useState<number[]>([])
  const [moves, setMoves] = useState(0)

  const handleFlip = (idx: number) => {
    if (flipped.length === 2 || flipped.includes(idx) || cards[idx].matched) return
    const nextFlipped = [...flipped, idx]
    setFlipped(nextFlipped)

    if (nextFlipped.length === 2) {
      setMoves((m) => m + 1)
      const [a, b] = nextFlipped
      if (cards[a].emoji === cards[b].emoji) {
        setCards((prev) =>
          prev.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c))
        )
        setFlipped([])
      } else {
        window.setTimeout(() => setFlipped([]), 650)
      }
    }
  }

  const allMatched = cards.every((c) => c.matched)

  return (
    <div className="space-y-3 text-center">
      <div className="flex items-center justify-between text-xs text-slate-600 px-1">
        <span>Moves: <strong>{moves}</strong></span>
        <button
          type="button"
          onClick={() => {
            setCards(buildDeck())
            setFlipped([])
            setMoves(0)
          }}
          className="text-xs font-semibold underline"
          style={{ color: accentColor }}
        >
          New Shuffle
        </button>
      </div>
      <div className="grid grid-cols-4 gap-2 max-w-[260px] mx-auto">
        {cards.map((card, i) => {
          const shown = card.matched || flipped.includes(i)
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleFlip(i)}
              className={`h-14 rounded-xl text-xl flex items-center justify-center border transition ${
                shown
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {shown ? card.emoji : '?'}
            </button>
          )
        })}
      </div>
      {allMatched && (
        <p className="text-xs font-bold text-emerald-700">
          🎉 Matched all snacks in {moves} moves!
        </p>
      )}
    </div>
  )
}

// ── 3. Tap the Gola (15s Reflex Rush) ────────────────────────────────────────
function TapTheGolaGame({ accentColor }: { accentColor: string }) {
  const [running, setRunning] = useState(false)
  const [timeLeft, setTimeLeft] = useState(15)
  const [taps, setTaps] = useState(0)
  const [best, setBest] = useState(0)

  useEffect(() => {
    if (!running) return
    if (timeLeft <= 0) {
      setRunning(false)
      setBest((b) => Math.max(b, taps))
      return
    }
    const id = window.setTimeout(() => setTimeLeft((t) => t - 1), 1000)
    return () => window.clearTimeout(id)
  }, [running, timeLeft, taps])

  const start = () => {
    setTaps(0)
    setTimeLeft(15)
    setRunning(true)
  }

  return (
    <div className="space-y-3 text-center py-2">
      <div className="flex items-center justify-between text-xs text-slate-600 px-2">
        <span>Time: <strong>{timeLeft}s</strong></span>
        <span>Score: <strong>{taps}</strong></span>
        <span>Best: <strong>{best}</strong></span>
      </div>
      {running ? (
        <button
          type="button"
          onClick={() => setTaps((t) => t + 1)}
          className="w-28 h-28 mx-auto rounded-full text-5xl shadow-lg flex items-center justify-center active:scale-90 transition select-none border-4 border-amber-200 bg-amber-50"
        >
          🍧
        </button>
      ) : (
        <div className="space-y-2 py-2">
          <p className="text-sm font-semibold text-slate-700">
            {taps > 0 ? `Awesome! You tapped ${taps} Golas in 15s!` : 'Tap the Gola as fast as you can in 15 seconds!'}
          </p>
          <button
            type="button"
            onClick={start}
            className="px-5 py-2.5 rounded-xl text-white text-sm font-bold shadow"
            style={{ backgroundColor: accentColor }}
          >
            {taps > 0 ? 'Play Again' : 'Start 15s Rush'}
          </button>
        </div>
      )}
    </div>
  )
}

// ── 4. Confused? Pick For Me! (Menu Roulette) ────────────────────────────────
function DishRouletteGame({
  items,
  currencySymbol,
  accentColor,
  onPickDish,
}: {
  items: ArcadeDish[]
  currencySymbol: string
  accentColor: string
  onPickDish: (id: number) => void
}) {
  const [jainOnly, setJainOnly] = useState(false)
  const [picked, setPicked] = useState<ArcadeDish | null>(null)

  const pool = items.filter((i) => i.IsAvailable && (!jainOnly || i.IsJain === 1))

  const spin = () => {
    if (pool.length === 0) return
    const choice = pool[Math.floor(Math.random() * pool.length)]
    setPicked(choice)
  }

  return (
    <div className="space-y-3 text-center">
      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-100 px-3 py-1.5 rounded-full cursor-pointer">
        <input
          type="checkbox"
          checked={jainOnly}
          onChange={(e) => setJainOnly(e.target.checked)}
          className="rounded text-emerald-600"
        />
        Jain-Friendly Dishes Only
      </label>

      {picked ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
          <div className="text-xs uppercase font-bold text-amber-700">Chef Suggests</div>
          <div className="text-base font-bold text-slate-900">{picked.Name}</div>
          <div className="text-sm font-semibold text-slate-700">
            {currencySymbol}{picked.Price}
          </div>
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onPickDish(picked.ItemID)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
              style={{ backgroundColor: accentColor }}
            >
              View / Order This
            </button>
            <button
              type="button"
              onClick={spin}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700"
            >
              Spin Again
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Can&apos;t decide? Let our smart wheel pick a tasty dish for you ({pool.length} options).
        </p>
      )}

      {!picked && (
        <button
          type="button"
          disabled={pool.length === 0}
          onClick={spin}
          className="px-5 py-2.5 rounded-xl text-white text-sm font-bold shadow disabled:opacity-40"
          style={{ backgroundColor: accentColor }}
        >
          🎲 Pick For Me!
        </button>
      )}
    </div>
  )
}

export default function WaitTimeArcade({
  accentColor,
  currencySymbol,
  items,
  onPickDish,
  googleReviewUrl,
  instagramUrl,
  instagramHandle,
}: Props) {
  const [activeGame, setActiveGame] = useState<GameKey>('chokadi')

  const tabs: { key: GameKey; label: string; emoji: string }[] = [
    { key: 'chokadi', label: 'Chokadi Mindu', emoji: '❌' },
    { key: 'memory', label: 'Snack Match', emoji: '🃏' },
    { key: 'gola', label: 'Tap Gola', emoji: '🍧' },
    { key: 'picker', label: 'Pick For Me', emoji: '🎲' },
  ]

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Wait-Time Arcade</h2>
          <p className="text-xs text-slate-500">Play a quick mini-game while your order is freshly prepared!</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveGame(t.key)}
              className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition ${
                activeGame === t.key
                  ? 'text-white border-transparent shadow-sm'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
              style={activeGame === t.key ? { backgroundColor: accentColor } : undefined}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>

        <div className="pt-2">
          {activeGame === 'chokadi' && <ChokadiMinduGame accentColor={accentColor} />}
          {activeGame === 'memory' && <SnackMatchGame accentColor={accentColor} />}
          {activeGame === 'gola' && <TapTheGolaGame accentColor={accentColor} />}
          {activeGame === 'picker' && (
            <DishRouletteGame
              items={items}
              currencySymbol={currencySymbol}
              accentColor={accentColor}
              onPickDish={onPickDish}
            />
          )}
        </div>
      </div>

      {(googleReviewUrl || instagramUrl) && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">Love our food?</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {googleReviewUrl && (
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold hover:bg-amber-100"
              >
                ⭐ Rate Us 5★ on Google
              </a>
            )}
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold hover:bg-rose-100"
              >
                📸 Follow {instagramHandle || 'on Instagram'}
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
