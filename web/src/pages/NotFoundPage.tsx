import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-gray-950 text-gray-100">
      <div className="max-w-sm w-full rounded-2xl glass p-8 text-center space-y-4">
        <div className="text-4xl font-extrabold text-brand-400">404</div>
        <h1 className="text-lg font-semibold">Page Not Found</h1>
        <p className="text-sm text-gray-400">
          The menu or portal URL you requested does not exist.
        </p>
        <Link
          to="/"
          className="inline-block mt-2 py-2.5 px-5 rounded-xl bg-brand-600 hover:bg-brand-500 text-sm font-medium text-white transition"
        >
          Back to Home
        </Link>
      </div>
    </main>
  )
}
