'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Cloud } from 'lucide-react'
import { useNeon } from '@/components/neon/SyncProvider'

export default function SignInPage() {
  const { configState, authClient, user, refreshSession } = useNeon()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Already signed in → home.
  useEffect(() => {
    if (user) router.replace('/')
  }, [user, router])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!authClient || busy) return
    setBusy(true)
    setError(null)
    const form = e.currentTarget
    const fd = new FormData(form)
    const email = String(fd.get('email') ?? '').trim()
    const password = String(fd.get('password') ?? '')
    try {
      const { error: signInError } = await authClient.signIn.email({ email, password })
      if (signInError) {
        setError('Sign-in failed — check your email and password.')
        return
      }
      await refreshSession()
      router.replace('/')
    } catch (err) {
      // The @neon/auth wrapper throws AuthApiError on HTTP failures (wrong
      // password → 401, network error, …) whose message can be raw ("HTTP 401").
      console.error('[sign-in] failed:', err)
      setError('Sign-in failed — check your email and password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-4">
      <div className="w-full max-w-sm py-10">
        <div className="mb-8 flex items-center gap-2">
          <Cloud className="h-5 w-5 text-neutral-400" />
          <span className="text-sm font-semibold tracking-tight">DMMJ</span>
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-neutral-900">Sign in</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Sync your workspace across devices — or keep using it locally.
        </p>

        {configState === 'loading' && (
          <p className="mt-6 text-sm text-neutral-400">Loading…</p>
        )}

        {configState === 'unconfigured' && (
          <p className="mt-6 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-500">
            Sign-in isn’t available on this deployment.
          </p>
        )}

        {configState === 'ready' && (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="Email"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[16px] outline-none focus:border-neutral-400"
            />
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Password"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[16px] outline-none focus:border-neutral-400"
            />
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || !authClient}
              className="w-full rounded-lg bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}

        <p className="mt-6 text-xs text-neutral-500">
          No account yet?{' '}
          <Link
            href="/auth/sign-up"
            className="font-medium text-neutral-900 underline decoration-neutral-300 hover:text-neutral-700"
          >
            Create one
          </Link>
        </p>
        <p className="mt-2 text-xs">
          <Link
            href="/"
            className="text-neutral-400 underline decoration-neutral-200 hover:text-neutral-600"
          >
            Continue without signing in
          </Link>
        </p>
      </div>
    </main>
  )
}
