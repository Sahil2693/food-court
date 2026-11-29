import { Link } from 'react-router-dom'

export default function HomePage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-gray-950 text-gray-100">
      <div className="max-w-lg w-full rounded-3xl glass p-8 text-center space-y-6">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-brand-600/20 border border-brand-500/40 flex items-center justify-center text-2xl font-bold text-brand-400">
          QR
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">
            Stall &amp; Hotel QR Menu OS
          </h1>
          <p className="text-sm text-gray-400">
            Multi-client QR ordering, Wait-Time Arcade, 1–5★ CSAT recovery, live kitchen queue, recipe auto-deduction, and enterprise RBAC.
          </p>
        </div>

        <div className="grid gap-3 pt-2 text-sm font-semibold">
          <Link
            to="/s/twister-potato"
            className="w-full py-3.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white transition"
          >
            Customer QR Menu — Twister Potato (/s/twister-potato)
          </Link>
          <Link
            to="/s/twister-potato?ctx=Table%204"
            className="w-full py-3 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition"
          >
            Table / Room QR Context Demo (?ctx=Table 4)
          </Link>
          <Link
            to="/owner/login"
            className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition"
          >
            Shop Owner &amp; Staff Portal (/owner/login)
          </Link>
          <Link
            to="/super-admin/clients"
            className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition"
          >
            SuperAdmin Console — Clients &amp; RBAC (/super-admin)
          </Link>
        </div>

        <div className="text-xs text-gray-400 pt-2 border-t border-white/10">
          Logins available via 1-click fill on the Sign In page (Twister Owner, Staff, SuperAdmin).
        </div>
      </div>
    </main>
  )
}
