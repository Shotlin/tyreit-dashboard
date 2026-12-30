/* The only place that chooses the data source: the backend when VITE_API_URL is set, sample data otherwise. */
import { useSyncExternalStore } from 'react'
import type { DashboardApi } from './api'
import { createMockApi } from './mock'
import { applyServerRoles } from './roles'
import { createServerApi } from './server'

const url = import.meta.env.VITE_API_URL
export const api: DashboardApi = url ? createServerApi(url.replace(/\/$/, '')) : createMockApi()
if (url) applyServerRoles()
export const useDb = () => useSyncExternalStore(api.subscribe, api.snapshot)
export const useMe = () => { useDb(); return api.me() }
