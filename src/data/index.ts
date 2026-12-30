/* The only place that chooses the data source. Swap createMockApi for the HTTP adapter here. */
import { useSyncExternalStore } from 'react'
import type { DashboardApi } from './api'
import { createMockApi } from './mock'

export const api: DashboardApi = createMockApi()
export const useDb = () => useSyncExternalStore(api.subscribe, api.snapshot)
export const useMe = () => { useDb(); return api.me() }
