/** Lowercase without accents. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Splits one CSV line, honoring double quotes ("a, b" stays one field; "" is a quote). */
export function splitCsvLine(line: string, separator: string): string[] {
  const fields: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else if (char === '"') quoted = false
      else current += char
    } else if (char === '"') quoted = true
    else if (char === separator) {
      fields.push(current)
      current = ''
    } else current += char
  }
  fields.push(current)
  return fields.map((f) => f.trim())
}

/** ";" when the line has semicolons and no commas, else ",". */
export function csvSeparator(line: string): string {
  return line.includes(';') && !line.includes(',') ? ';' : ','
}

/** "2026-12-02", "02/12/2026" or "02/12/26" → "2026-12-02"; null when unreadable or not a real day. */
export function parseCsvDate(value: string): string | null {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  const br = value.match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/)
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3].length === 2 ? `20${br[3]}` : br[3], br[2], br[1]] : []
  if (!year) return null
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  return date.getMonth() === Number(month) - 1 && date.getDate() === Number(day) ? `${year}-${month}-${day}` : null
}

/** The first column whose name is one of `names` (lowercase, no accents), or -1. */
export function findColumn(header: string[], names: string[]): number {
  for (const name of names) {
    const index = header.findIndex((h) => normalize(h) === name)
    if (index >= 0) return index
  }
  return -1
}

/** A file's text: UTF-8, or Windows-1252 when it isn't valid UTF-8 (older bank exports). */
export function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
