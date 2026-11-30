import { createClient, type User } from '@supabase/supabase-js'
import * as tus from 'tus-js-client'
import './style.css'

const BUCKET = 'private-files'
const PAGE_SIZE = 100
const app = document.querySelector<HTMLDivElement>('#app')!

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null

type StoredFile = {
  name: string
  metadata: unknown
  created_at?: string | null
}

const state: {
  user: User | null
  files: StoredFile[]
  authMode: 'signin' | 'signup'
  loading: boolean
  loadingMore: boolean
  offset: number
  hasMore: boolean
  search: string
  filter: 'all' | 'images' | 'documents' | 'other'
  busy: boolean
  message: string
  messageKind: 'error' | 'success' | ''
  uploadProgress: { name: string; percent: number } | null
} = {
  user: null,
  files: [],
  authMode: 'signin',
  loading: false,
  loadingMore: false,
  offset: 0,
  hasMore: false,
  search: '',
  filter: 'all',
  busy: false,
  message: '',
  messageKind: '',
  uploadProgress: null,
}

function client() {
  if (!supabase) {
    throw new Error('Add your Supabase URL and publishable/anon key to the .env file, then restart the app.')
  }
  return supabase
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[character]
  })
}

function displayName(file: StoredFile) {
  const separator = file.name.lastIndexOf('--')
  return separator === -1 ? file.name : file.name.slice(separator + 2)
}

function storagePath(file: StoredFile, userId: string) {
  return `${userId}/${file.name}`
}

function fileSize(file: StoredFile) {
  const metadata = file.metadata
  if (metadata && typeof metadata === 'object' && 'size' in metadata) {
    const size = Number(metadata.size)
    if (Number.isFinite(size) && size >= 0) return size
  }
  return 0
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB', 'PB']
  let size = bytes / 1024
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }
  return `${size.toFixed(size < 10 ? 1 : 0)} ${units[unitIndex]}`
}

function fileCategory(name: string): 'images' | 'documents' | 'other' {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic', 'avif'].includes(extension)) return 'images'
  if (['pdf', 'doc', 'docx', 'txt', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx', 'csv'].includes(extension)) {
    return 'documents'
  }
  return 'other'
}

function iconFor(category: 'images' | 'documents' | 'other') {
  if (category === 'images') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="m20.5 15-5-5L6 19.5"/></svg>'
  }
  if (category === 'documents') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.75h7l5 5v11.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"/><path d="M14 4v5h5M9 14h6m-6 3h6"/></svg>'
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.75h7l5 5v11.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"/><path d="M14 4v5h5"/></svg>'
}

function setMessage(message: string, kind: 'error' | 'success' = 'success') {
  state.message = message
  state.messageKind = kind
  render()
}

function render() {
  if (!supabase) {
    app.innerHTML = `
      <main class="setup-screen">
        <div class="brand-mark">f</div>
        <p class="eyebrow">YOUR FILES, EVERYWHERE</p>
        <h1>One home for<br>everything you keep.</h1>
        <p class="setup-copy">Connect a private Supabase project to start. Your files stay private to your account.</p>
        <div class="setup-notice"><strong>Setup needed</strong><span>Copy <code>.env.example</code> to <code>.env</code>, add your Supabase project URL and publishable key, then restart the app.</span></div>
        <p class="fine-print">Cloud storage has provider limits and may incur charges. It cannot be unlimited.</p>
      </main>`
    return
  }

  if (!state.user) {
    const isSignup = state.authMode === 'signup'
    app.innerHTML = `
      <main class="auth-screen">
        <section class="auth-intro">
          <div class="brand-lockup"><span class="brand-mark">f</span><span>filekeep</span></div>
          <div class="intro-content">
            <p class="eyebrow">YOUR FILES, EVERYWHERE</p>
            <h1>Everything you need.<br><span>Right where you left it.</span></h1>
            <p class="intro-copy">A calm, secure home for your files. Upload once, find them from any device.</p>
            <div class="intro-points">
              <span><i>✓</i> Private by default</span>
              <span><i>✓</i> Resumable large-file uploads</span>
              <span><i>✓</i> Yours from any device</span>
            </div>
          </div>
          <span class="intro-footer">Your personal cloud, without the clutter.</span>
        </section>
        <section class="auth-panel">
          <div class="auth-card">
            <div class="brand-lockup auth-mobile-brand"><span class="brand-mark">f</span><span>filekeep</span></div>
            <p class="eyebrow">${isSignup ? 'GET STARTED' : 'WELCOME BACK'}</p>
            <h2>${isSignup ? 'Create your account' : 'Sign in to your files'}</h2>
            <p class="auth-subtitle">${isSignup ? 'Your own private space, ready when you are.' : 'Your files are only a sign-in away.'}</p>
            ${state.message ? `<div class="notice ${state.messageKind}" role="status">${escapeHtml(state.message)}</div>` : ''}
            <form id="auth-form">
              <label for="email">Email address</label>
              <input id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
              <label for="password">Password</label>
              <input id="password" name="password" type="password" autocomplete="${isSignup ? 'new-password' : 'current-password'}" placeholder="${isSignup ? 'At least 8 characters' : 'Enter your password'}" minlength="${isSignup ? '8' : '1'}" required>
              <button class="button button-primary auth-submit" type="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}<span aria-hidden="true">→</span></button>
            </form>
            <p class="auth-switch">${isSignup ? 'Already have an account?' : 'New to filekeep?'} <button type="button" class="text-button" data-action="toggle-auth">${isSignup ? 'Sign in' : 'Create an account'}</button></p>
            <p class="auth-privacy">Files are private to your account. No public links are created.</p>
          </div>
        </section>
      </main>`
    return
  }

  const userId = state.user.id
  const visibleFiles = state.files.filter((file) => {
    const name = displayName(file)
    const matchesSearch = name.toLowerCase().includes(state.search.toLowerCase())
    return matchesSearch && (state.filter === 'all' || fileCategory(name) === state.filter)
  })
  const usedSpace = state.files.reduce((total, file) => total + fileSize(file), 0)
  const avatar = state.user.email?.slice(0, 1).toUpperCase() ?? 'U'
  const rows = visibleFiles.map((file) => {
    const name = displayName(file)
    const category = fileCategory(name)
    const date = file.created_at ? new Date(file.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
    return `
      <tr>
        <td><div class="file-name-cell"><span class="file-icon ${category}">${iconFor(category)}</span><span class="file-name-text"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong><small>${escapeHtml(category === 'other' ? 'File' : category.slice(0, -1))}</small></span></div></td>
        <td class="file-size">${formatBytes(fileSize(file))}</td>
        <td class="file-date">${date}</td>
        <td><div class="row-actions"><button class="icon-button" data-action="download" data-key="${escapeHtml(storagePath(file, userId))}" aria-label="Download ${escapeHtml(name)}" title="Download"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.75v11m0 0 4-4m-4 4-4-4M5 16v3.25h14V16"/></svg></button><button class="icon-button danger-hover" data-action="delete" data-key="${escapeHtml(storagePath(file, userId))}" data-name="${escapeHtml(name)}" aria-label="Delete ${escapeHtml(name)}" title="Delete"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.75 7h14.5m-9.5 0V4.75h4.5V7m-7.5 0 .75 12h9.5l.75-12M10 10.5v5m4-5v5"/></svg></button></div></td>
      </tr>`
  }).join('')

  app.innerHTML = `
    <div class="dashboard">
      <aside class="sidebar">
        <div class="brand-lockup"><span class="brand-mark">f</span><span>filekeep</span></div>
        <div class="sidebar-section-label">LIBRARY</div>
        <nav class="side-nav" aria-label="File filters">
          <button class="nav-item ${state.filter === 'all' ? 'active' : ''}" data-filter="all"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg><span>All files</span><span class="nav-count">${state.files.length}${state.hasMore ? '+' : ''}</span></button>
          <button class="nav-item ${state.filter === 'images' ? 'active' : ''}" data-filter="images"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="m20.5 15-5-5L6 19.5"/></svg><span>Images</span></button>
          <button class="nav-item ${state.filter === 'documents' ? 'active' : ''}" data-filter="documents"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.75h7l5 5v11.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z"/><path d="M14 4v5h5M9 14h6m-6 3h6"/></svg><span>Documents</span></button>
          <button class="nav-item ${state.filter === 'other' ? 'active' : ''}" data-filter="other"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg><span>Other files</span></button>
        </nav>
        <div class="storage-card"><span class="storage-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5A3.5 3.5 0 0 1 7.5 4h9A3.5 3.5 0 0 1 20 7.5v9a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5z"/><path d="M4 9h16"/></svg></span><strong>Private storage</strong><p>${formatBytes(usedSpace)} in loaded files</p><small>Cloud limits depend on your storage plan.</small></div>
        <div class="sidebar-bottom"><span class="secure-dot"></span><span>Your files are private</span></div>
      </aside>
      <main class="main-panel">
        <header class="topbar"><div class="breadcrumb"><span>My space</span><span class="breadcrumb-slash">/</span><strong>All files</strong></div><div class="account-menu"><span class="online-indicator"></span><span class="account-email">${escapeHtml(state.user.email ?? 'Account')}</span><span class="avatar">${escapeHtml(avatar)}</span><button class="signout-button" data-action="signout">Sign out</button></div></header>
        <section class="content">
          <div class="page-heading"><div><p class="eyebrow">YOUR PERSONAL LIBRARY</p><h1>Your files</h1><p class="page-subtitle">A little more room for what matters.</p></div><button class="button button-primary upload-button" data-action="pick-files" ${state.busy ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L8 8m4-4 4 4M5 15v4h14v-4"/></svg><span>Upload files</span></button></div>
          ${state.message ? `<div class="notice ${state.messageKind}" role="status">${escapeHtml(state.message)}</div>` : ''}
          ${state.uploadProgress ? `<div class="upload-progress"><div><span>Uploading ${escapeHtml(state.uploadProgress.name)}</span><strong>${state.uploadProgress.percent}%</strong></div><div class="progress-track"><span style="width:${state.uploadProgress.percent}%"></span></div><small>Large uploads can resume if your connection drops.</small></div>` : ''}
          <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Choose files to upload"><div class="dropzone-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L8 8m4-4 4 4M5 15v4h14v-4"/></svg></div><div><strong>Drop files to upload</strong><span>or <button type="button" class="text-button" data-action="pick-files">browse files</button></span></div><small>Resumable uploads · Private to your account</small></div>
          <div class="file-toolbar"><div><h2>All files</h2><p>${state.files.length}${state.hasMore ? '+' : ''} shown · newest first</p></div><label class="search-box"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/></svg><input id="search" type="search" placeholder="Search files" value="${escapeHtml(state.search)}" aria-label="Search files"></label></div>
          <div class="file-table-wrap"><table class="file-table"><thead><tr><th>Name</th><th>Size</th><th>Date added</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${state.loading ? '<tr><td colspan="4" class="table-message">Loading your files…</td></tr>' : rows || `<tr><td colspan="4" class="empty-state"><div class="empty-illustration"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 8h15l8 8v22H13a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3Z"/><path d="M28 9v8h8M17 25h14m-14 6h9"/></svg></div><strong>${state.search || state.filter !== 'all' ? 'No matching files' : 'Your library is ready'}</strong><span>${state.search || state.filter !== 'all' ? 'Try another search or filter.' : 'Upload your first file to see it here.'}</span></td></tr>`}</tbody></table></div>
          ${state.hasMore ? `<div class="load-more"><button class="button button-secondary" data-action="load-more" ${state.loadingMore ? 'disabled' : ''}>${state.loadingMore ? 'Loading…' : 'Load more files'}</button></div>` : ''}
          <p class="limits-note">Uploads use resumable transfers. Maximum file size and total capacity depend on your cloud storage provider and plan.</p>
        </section>
      </main>
      <input id="file-picker" type="file" multiple hidden>
    </div>`

  const search = document.querySelector<HTMLInputElement>('#search')
  search?.addEventListener('input', () => {
    const selectionStart = search.selectionStart
    state.search = search.value
    render()
    const updatedSearch = document.querySelector<HTMLInputElement>('#search')
    updatedSearch?.focus()
    if (selectionStart !== null) updatedSearch?.setSelectionRange(selectionStart, selectionStart)
  })
}

async function loadFiles(append = false) {
  if (!state.user) return
  state.loading = !append
  state.loadingMore = append
  if (!append) {
    state.files = []
    state.offset = 0
  }
  render()
  try {
    const { data, error } = await client().storage.from(BUCKET).list(state.user.id, {
      limit: PAGE_SIZE,
      offset: state.offset,
      sortBy: { column: 'created_at', order: 'desc' },
    })
    if (error) throw error
    state.files = append ? [...state.files, ...data] : data
    state.offset += data.length
    state.hasMore = data.length === PAGE_SIZE
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'Could not load your files.', 'error')
  } finally {
    state.loading = false
    state.loadingMore = false
    render()
  }
}

function uploadWithTus(file: File, objectName: string, accessToken: string) {
  return new Promise<void>((resolve, reject) => {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/upload/resumable`
    const upload = new tus.Upload(file, {
      endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        authorization: `Bearer ${accessToken}`,
        'x-upsert': 'false',
      },
      uploadSize: file.size,
      metadata: {
        bucketName: BUCKET,
        objectName,
        contentType: file.type || 'application/octet-stream',
        cacheControl: '3600',
      },
      onError: (error) => reject(error),
      onProgress: (bytesUploaded, bytesTotal) => {
        state.uploadProgress = {
          name: file.name,
          percent: bytesTotal === 0 ? 100 : Math.round((bytesUploaded / bytesTotal) * 100),
        }
        render()
      },
      onSuccess: () => resolve(),
    })
    void upload.findPreviousUploads().then((previousUploads) => {
      if (previousUploads.length > 0) upload.resumeFromPreviousUpload(previousUploads[0])
      upload.start()
    }).catch(reject)
  })
}

async function uploadFiles(files: FileList | File[]) {
  if (!state.user || files.length === 0 || state.busy) return
  const selectedFiles = Array.from(files)
  state.busy = true
  state.message = ''
  render()
  try {
    const { data, error } = await client().auth.getSession()
    if (error) throw error
    if (!data.session?.access_token) throw new Error('Your session expired. Sign in again to upload.')
    for (const file of selectedFiles) {
      const safeName = file.name.replace(/[\\/]/g, '_')
      const objectName = `${state.user.id}/${crypto.randomUUID()}--${safeName}`
      state.uploadProgress = { name: file.name, percent: 0 }
      render()
      await uploadWithTus(file, objectName, data.session.access_token)
    }
    state.uploadProgress = null
    state.message = `${selectedFiles.length === 1 ? 'File' : 'Files'} uploaded successfully.`
    state.messageKind = 'success'
    await loadFiles()
  } catch (error) {
    state.uploadProgress = null
    setMessage(error instanceof Error ? `Upload failed: ${error.message}` : 'Upload failed. Check your connection and storage settings.', 'error')
  } finally {
    state.busy = false
    state.uploadProgress = null
    render()
  }
}

async function downloadFile(key: string) {
  try {
    const userId = state.user?.id
    if (!userId) throw new Error('Sign in again to download this file.')
    const file = state.files.find((entry) => storagePath(entry, userId) === key)
    if (!file) throw new Error('This file is no longer in the list. Refresh and try again.')
    const { data, error } = await client().storage.from(BUCKET).createSignedUrl(key, 60, {
      download: displayName(file),
    })
    if (error) throw error
    window.location.assign(data.signedUrl)
  } catch (error) {
    setMessage(error instanceof Error ? `Download failed: ${error.message}` : 'Could not download this file.', 'error')
  }
}

async function deleteFile(key: string, name: string) {
  if (!window.confirm(`Permanently delete "${name}"? This cannot be undone.`)) return
  try {
    const { error } = await client().storage.from(BUCKET).remove([key])
    if (error) throw error
    state.files = state.files.filter((file) => file.name !== key)
    state.message = 'File deleted.'
    state.messageKind = 'success'
    render()
  } catch (error) {
    setMessage(error instanceof Error ? `Could not delete the file: ${error.message}` : 'Could not delete the file.', 'error')
  }
}

app.addEventListener('submit', async (event) => {
  const form = event.target
  if (!(form instanceof HTMLFormElement) || form.id !== 'auth-form') return
  event.preventDefault()
  const formData = new FormData(form)
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  state.busy = true
  state.message = ''
  render()
  try {
    if (state.authMode === 'signup') {
      const { data, error } = await client().auth.signUp({ email, password })
      if (error) throw error
      if (data.session) {
        state.user = data.user
        await loadFiles()
      } else {
        setMessage('Check your email to confirm your account, then sign in.', 'success')
      }
    } else {
      const { data, error } = await client().auth.signInWithPassword({ email, password })
      if (error) throw error
      state.user = data.user
      await loadFiles()
    }
  } catch (error) {
    setMessage(error instanceof Error ? error.message : 'Authentication failed. Please try again.', 'error')
  } finally {
    state.busy = false
    render()
  }
})

app.addEventListener('click', (event) => {
  const target = event.target
  if (!(target instanceof Element)) return
  const button = target.closest<HTMLElement>('[data-action], [data-filter]')
  if (!button) return

  const filter = button.dataset.filter
  if (filter === 'all' || filter === 'images' || filter === 'documents' || filter === 'other') {
    state.filter = filter
    render()
    return
  }

  switch (button.dataset.action) {
    case 'toggle-auth':
      state.authMode = state.authMode === 'signin' ? 'signup' : 'signin'
      state.message = ''
      render()
      break
    case 'signout':
      void client().auth.signOut().then(({ error }) => {
        if (error) throw error
        state.user = null
        state.files = []
        state.message = ''
        render()
      }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Could not sign out.', 'error'))
      break
    case 'pick-files':
      document.querySelector<HTMLInputElement>('#file-picker')?.click()
      break
    case 'download':
      if (button.dataset.key) void downloadFile(button.dataset.key)
      break
    case 'delete':
      if (button.dataset.key && button.dataset.name) void deleteFile(button.dataset.key, button.dataset.name)
      break
    case 'load-more':
      void loadFiles(true)
      break
  }
})

app.addEventListener('change', (event) => {
  const target = event.target
  if (target instanceof HTMLInputElement && target.id === 'file-picker' && target.files) {
    void uploadFiles(target.files)
    target.value = ''
  }
})

app.addEventListener('dragover', (event) => {
  if (event.target instanceof Element && event.target.closest('#dropzone')) {
    event.preventDefault()
    document.querySelector('#dropzone')?.classList.add('dragging')
  }
})

app.addEventListener('dragleave', (event) => {
  if (event.target instanceof Element && event.target.closest('#dropzone')) {
    document.querySelector('#dropzone')?.classList.remove('dragging')
  }
})

app.addEventListener('drop', (event) => {
  if (!(event.target instanceof Element) || !event.target.closest('#dropzone')) return
  event.preventDefault()
  document.querySelector('#dropzone')?.classList.remove('dragging')
  if (event.dataTransfer?.files) void uploadFiles(event.dataTransfer.files)
})

app.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target instanceof HTMLElement && event.target.id === 'dropzone') {
    event.preventDefault()
    document.querySelector<HTMLInputElement>('#file-picker')?.click()
  }
})

async function initialize() {
  if (!supabase) {
    render()
    return
  }
  const { data, error } = await supabase.auth.getSession()
  if (error) {
    setMessage(error.message, 'error')
    return
  }
  state.user = data.session?.user ?? null
  if (state.user) await loadFiles()
  else render()

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user && state.user?.id !== session.user.id) {
      state.user = session.user
      void loadFiles()
    } else if (!session) {
      state.user = null
      state.files = []
      render()
    }
  })
}

void initialize()
