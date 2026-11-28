'use client'

import { useEffect } from 'react'
import type { SealedLiveQuery } from '@neon/realtime/client'
import { useLiveQuery } from '@neon/realtime-react'
import type { LiveQueryState } from '@neon/realtime/client'
import type { WorkspaceRow } from '@/lib/server/realtime'

type Props = {
  sealedQuery: SealedLiveQuery<WorkspaceRow>
  refreshQuery: () => Promise<SealedLiveQuery<WorkspaceRow>>
  onSnapshot: (row: WorkspaceRow | null, status: LiveQueryState['status']) => void
}

/**
 * Headless live subscription to the workspace row. Lives in its own
 * component so `useLiveQuery` is only invoked once a sealed query exists,
 * and so a new sealed-query *object* for a different user remounts the
 * subscription.
 */
export function WorkspaceLive({ sealedQuery, refreshQuery, onSnapshot }: Props) {
  const { data, status } = useLiveQuery<WorkspaceRow>(sealedQuery, { refreshQuery })
  useEffect(() => {
    onSnapshot(data?.[0] ?? null, status)
  }, [data, status, onSnapshot])
  return null
}