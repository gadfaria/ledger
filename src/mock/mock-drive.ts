import { DriveError, type DriveApi, type DriveFile } from '@/storage/drive'
import { seedCollections } from './seed'

/**
 * Demo mode: an in-memory Drive kept in localStorage, so edits survive a reload.
 * Only the queries the Store makes are understood (role tags and "in parents").
 */
// Bumped when the data model changes, so old demo data starts over from the seed
const STORAGE_KEY = 'ledger.mock.drive.v3'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

interface MockFile extends DriveFile {
  parents: string[]
  trashed: boolean
  /** JSON content; binary uploads live in `blobs` and are lost on reload */
  content?: unknown
}

const blobs = new Map<string, Blob>()

function load(): MockFile[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) return JSON.parse(stored) as MockFile[]
  } catch {
    // Unreadable copy: start over from the seed.
  }
  // Stored right away, so ids in links (#/cards/<id>) survive a reload
  const files = seed()
  localStorage.setItem(STORAGE_KEY, JSON.stringify(files))
  return files
}

/** The Drive layout the Store would create, with every collection already filled in. */
function seed(): MockFile[] {
  const now = new Date().toISOString()
  const file = (id: string, name: string, parent: string | null, role: string, extra: Partial<MockFile> = {}): MockFile => ({
    id,
    name,
    mimeType: FOLDER_MIME,
    parents: parent ? [parent] : [],
    appProperties: { ledger: role },
    createdTime: now,
    modifiedTime: now,
    trashed: false,
    ...extra,
  })
  return [
    file('root', 'db-ledger', null, 'root'),
    file('data', 'data', 'root', 'data'),
    file('attachments', 'attachments', 'root', 'attachments'),
    ...Object.entries(seedCollections()).map(([key, content]) =>
      file(`collection-${key}`, `${key}.json`, 'data', 'collection', {
        mimeType: 'application/json',
        appProperties: { ledger: 'collection', collection: key },
        content,
      }),
    ),
  ]
}

/** Drops the demo data; the next load starts from the seed again. */
export function resetMockDrive(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export class MockDrive implements DriveApi {
  private files = load()

  private persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.files))
  }

  private find(fileId: string): MockFile {
    const file = this.files.find((f) => f.id === fileId && !f.trashed)
    if (!file) throw new DriveError(404, `Arquivo ${fileId} não encontrado (modo demonstração).`)
    return file
  }

  private add(name: string, mimeType: string, parentId: string | undefined, appProperties?: Record<string, string>, content?: unknown): DriveFile {
    const now = new Date().toISOString()
    const file: MockFile = {
      id: crypto.randomUUID(),
      name,
      mimeType,
      parents: parentId ? [parentId] : [],
      appProperties,
      createdTime: now,
      modifiedTime: now,
      trashed: false,
      content,
    }
    this.files.push(file)
    this.persist()
    return { id: file.id, name, mimeType, appProperties, createdTime: now, modifiedTime: now }
  }

  async list(q: string, orderBy = 'createdTime'): Promise<DriveFile[]> {
    const roles = new Set([...q.matchAll(/value='([^']+)'/g)].map((m) => m[1]))
    const parent = q.match(/'([^']+)' in parents/)?.[1]
    const found = this.files.filter(
      (f) => !f.trashed && roles.has(f.appProperties?.ledger ?? '') && (!parent || f.parents.includes(parent)),
    )
    found.sort((a, b) => (a.createdTime ?? '').localeCompare(b.createdTime ?? ''))
    if (orderBy.endsWith('desc')) found.reverse()
    return found.map(({ id, name, mimeType, appProperties, createdTime, modifiedTime }) => ({
      id,
      name,
      mimeType,
      appProperties,
      createdTime,
      modifiedTime,
    }))
  }

  async createFolder(name: string, parentId?: string, appProperties?: Record<string, string>): Promise<DriveFile> {
    return this.add(name, FOLDER_MIME, parentId, appProperties)
  }

  async createJson(name: string, parentId: string, data: unknown, appProperties?: Record<string, string>): Promise<DriveFile> {
    return this.add(name, 'application/json', parentId, appProperties, structuredClone(data))
  }

  async readJson<T>(fileId: string): Promise<T> {
    return structuredClone(this.find(fileId).content) as T
  }

  async updateJson(fileId: string, data: unknown): Promise<void> {
    const file = this.find(fileId)
    file.content = structuredClone(data)
    file.modifiedTime = new Date().toISOString()
    this.persist()
  }

  async uploadFile(file: File, parentId: string, appProperties?: Record<string, string>): Promise<DriveFile & { size?: string }> {
    const created = this.add(file.name, file.type || 'application/octet-stream', parentId, appProperties)
    blobs.set(created.id, file)
    return { ...created, size: String(file.size) }
  }

  async copy(fileId: string, name: string, parentId: string, appProperties?: Record<string, string>): Promise<DriveFile> {
    const source = this.find(fileId)
    return this.add(name, source.mimeType, parentId, appProperties ?? source.appProperties, structuredClone(source.content))
  }

  async downloadBlob(fileId: string): Promise<Blob> {
    this.find(fileId)
    const blob = blobs.get(fileId)
    if (!blob) throw new DriveError(404, 'Anexos do modo demonstração não ficam salvos depois de recarregar.')
    return blob
  }

  async trash(fileId: string): Promise<void> {
    this.find(fileId).trashed = true
    this.persist()
  }
}
