'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Cloud } from 'lucide-react'
import { useNeon } from '@/components/neon/SyncProvider'

export default function SignUpPage() {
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
    const confirm = String(fd.get('confirm') ?? '')
    const name = String(fd.get('name') ?? '').trim()
    if (password !== confirm) {
      setError('Passwords don’t match.')
      setBusy(false)
      return
    }
    try {
      const { error: signUpError } = await authClient.signUp.email({ email, password, name })
      if (signUpError) {
        setError(String(signUpError.message ?? 'Sign-up failed — that email may already be in use.'))
        return
      }
      await refreshSession()
      router.replace('/')
    } catch (err) {
      // The @neon/auth wrapper throws AuthApiError on HTTP failures (a taken
      // email, weak password, network error, …) whose message can be raw.
      console.error('[sign-up] failed:', err)
      setError('Sign-up failed — that email may already be in use, or the password is too weak.')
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

        <h1 className="text-xl font-semibold tracking-tight text-neutral-900">Create an account</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Your workspace syncs to your account, live across devices.
        </p>

        {configState === 'loading' && (
          <p className="mt-6 text-sm text-neutral-400">Loading…</p>
        )}

        {configState === 'unconfigured' && (
          <p className="mt-6 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-500">
            Sign-up isn’t available on this deployment.
          </p>
        )}

        {configState === 'ready' && (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <input
              name="name"
              required
              autoComplete="name"
              placeholder="Name"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[16px] outline-none focus:border-neutral-400"
            />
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
              minLength={8}
              autoComplete="new-password"
              placeholder="Password (min 8 characters)"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[16px] outline-none focus:border-neutral-400"
            />
            <input
              name="confirm"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Confirm password"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[16px] outline-none focus:border-neutral-400"
            />
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || !authClient}
              className="w-full rounded-lg bg-neutral-900 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
            >
              {busy ? 'Creating account…' : 'Create account'}
            </button>
          </form>
        )}

        <p className="mt-6 text-xs text-neutral-500">
          Already have an account?{' '}
          <Link
            href="/auth/sign-in"
            className="font-medium text-neutral-900 underline decoration-neutral-300 hover:text-neutral-700"
          >
            Sign in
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
