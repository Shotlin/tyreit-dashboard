const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const inr = (paise: number) => (paise < 0 ? '−₹' : '₹') + (paise % 100 ? exact : whole).format(Math.abs(paise) / 100)
export const inrShort = (paise: number) => {
  const r = Math.abs(paise) / 100, s = paise < 0 ? '−' : ''
  if (r >= 1e7) return `${s}₹${(r / 1e7).toFixed(2)} Cr`
  if (r >= 1e5) return `${s}₹${(r / 1e5).toFixed(2)} L`
  if (r >= 1e4) return `${s}₹${(r / 1e3).toFixed(1)}k`
  return inr(paise)
}
export const date = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
export const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
export const dateTime = (t: number) => `${date(t)}, ${time(t)}`
export const isToday = (t: number) => new Date(t).toDateString() === new Date().toDateString()
export const when = (t: number) => (isToday(t) ? `Today, ${time(t)}` : dateTime(t))
export const span = (ms: number) => {
  const m = Math.floor(Math.abs(ms) / 60000)
  if (m < 60) return `${m} min`
  if (m < 2880) return `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} m` : ''}`.trim()
  return `${Math.floor(m / 1440)} days`
}
export const ago = (t: number) => (Date.now() - t < 60000 ? 'just now' : `${span(Date.now() - t)} ago`)
export const cap = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replaceAll('_', ' ')
export const dayInput = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const dayStart = (s: string) => new Date(s + 'T00:00:00').getTime()

export type Cell = string | number
/** Quotes every cell and defuses spreadsheet formulas. */
export function toCsv(head: string[], rows: Cell[][]) {
  const cell = (v: Cell) => {
    let s = String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s
    return `"${s.replaceAll('"', '""')}"`
  }
  return [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')
}
export function download(name: string, body: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(body)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export const exportCsv = (name: string, head: string[], rows: Cell[][]) => download(`${name}.csv`, new Blob(['\ufeff' + toCsv(head, rows)], { type: 'text/csv;charset=utf-8' }))
export async function exportPdf(name: string, title: string, note: string, head: string[], rows: Cell[][]) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  // The built-in PDF fonts have no rupee sign.
  const safe = (v: Cell) => String(v).replaceAll('₹', 'Rs ').replaceAll('−', '-').replaceAll('›', '>')
  const doc = new jsPDF({ orientation: head.length > 5 ? 'landscape' : 'portrait' })
  doc.setFontSize(15); doc.setTextColor(75, 13, 22); doc.text(`Tyre It · ${title}`, 14, 16)
  doc.setFontSize(9); doc.setTextColor(120); doc.text(safe(note), 14, 22)
  autoTable(doc, { startY: 27, head: [head.map(safe)], body: rows.map(r => r.map(safe)), styles: { fontSize: 8 }, headStyles: { fillColor: [75, 13, 22] } })
  doc.save(`${name}.pdf`)
}
