/* Requests to Tyre It Backend (contract v1): bearer tokens, one-at-a-time refresh, idempotency keys, plain errors. */
export class HttpError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message) }
}
export type ServerUser = { id: string; phone: string; name: string; role: string; audience?: string }
export type Session = { accessToken: string; refreshToken: string; user: ServerUser }

const KEY = 'tyreit.dash.session'

/** Phone photos run to many megabytes; hosts refuse bodies that large, and a proof needs far less. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 900_000) return file
  try {
    const picture = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(picture.width * scale)
    canvas.height = Math.round(picture.height * scale)
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.82))
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file
  } catch { return file }
}

export function createHttp(base: string, onSignedOut: () => void) {
  let session: Session | null = null
  try { session = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') } catch { session = null }
  let refreshing: Promise<boolean> | null = null

  function save(next: Session | null) {
    session = next
    try { next ? sessionStorage.setItem(KEY, JSON.stringify(next)) : sessionStorage.removeItem(KEY) } catch { /* private mode: signed in until reload */ }
  }

  async function send(method: string, path: string, body?: unknown, file?: File, key?: string): Promise<Response> {
    const headers: Record<string, string> = {}
    if (session) headers.authorization = `Bearer ${session.accessToken}`
    if (file) headers['content-type'] = file.type || 'image/jpeg'
    else if (body !== undefined) headers['content-type'] = 'application/json'
    if (key) headers['idempotency-key'] = key
    try {
      return await fetch(base + path, { method, headers, body: file ?? (body === undefined ? undefined : JSON.stringify(body)) })
    } catch {
      throw new HttpError(`The server at ${base} is not answering.`, 'OFFLINE', 0)
    }
  }

  function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      if (!session) return false
      const r = await send('POST', '/v1/auth/refresh', { refreshToken: session.refreshToken }, undefined, crypto.randomUUID())
      if (!r.ok) return false
      const t = await r.json()
      save({ ...session, accessToken: t.accessToken, refreshToken: t.refreshToken })
      return true
    })().finally(() => { refreshing = null })
    return refreshing
  }

  async function request<T = any>(method: string, path: string, body?: unknown, file?: File): Promise<T> {
    // One key for the whole action: a repeat of the same request never pays or books twice.
    const key = method === 'POST' ? crypto.randomUUID() : undefined
    const go = () => send(method, path, body, file, key)
    let r = await go()
    if (r.status === 503) {
      // The server could not reach its database. It says how long to wait; try once more.
      await new Promise(done => setTimeout(done, Math.min(Number(r.headers.get('retry-after')) || 2, 5) * 1000))
      r = await go()
    }
    if (r.status === 401 && session && !path.startsWith('/v1/auth/')) {
      if (await refresh()) r = await go()
      if (r.status === 401) { save(null); onSignedOut() }
    }
    const data = await r.json().catch(() => null)
    if (!r.ok) throw new HttpError(data?.error?.message ?? `The server answered ${r.status}.`, data?.error?.code ?? 'ERROR', r.status)
    return data as T
  }

  return {
    get session() { return session },
    save,
    get: <T = any>(path: string) => request<T>('GET', path),
    post: <T = any>(path: string, body: unknown = {}) => request<T>('POST', path, body),
    put: <T = any>(path: string, body: unknown) => request<T>('PUT', path, body),
    patch: <T = any>(path: string, body: unknown) => request<T>('PATCH', path, body),
    del: <T = any>(path: string) => request<T>('DELETE', path),
    upload: async (file: File) => (await request<{ fileId: string }>('POST', '/v1/files?purpose=proof', undefined, await shrink(file))).fileId,
    /** Follows nextCursor, newest first, up to a ceiling so a large history cannot stall the screen. */
    async all<T = any>(path: string, max = 1000): Promise<T[]> {
      const out: T[] = []
      let cursor: string | null = null
      do {
        const r: { items: T[]; nextCursor?: string | null } = await request('GET', `${path}${path.includes('?') ? '&' : '?'}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
        out.push(...r.items)
        cursor = r.nextCursor ?? null
      } while (cursor && out.length < max)
      return out
    },
  }
}
