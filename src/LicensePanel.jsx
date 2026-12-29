// The licence screens: the Licenses panel, the add-key form on package rows and the
// unlock prompt before launch. App only reaches them through their props.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  CheckIcon,
  ClipboardDocumentIcon,
  EyeIcon,
  EyeSlashIcon,
  KeyIcon,
  LockClosedIcon,
  LockOpenIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/16/solid'
import { pluginLabelFromFilename } from './lib/recipe'
import {
  addLicense,
  copyLicenseToClipboard,
  createLicenseVault,
  deleteLicense,
  getLicenseVaultStatus,
  listLicenseMetadata,
  resetLicenseVault,
  clearResetResult,
  getResetState,
  getResetError,
  subscribeReset,
  unlockLicenseVault,
} from './lib/license-vault'
import {
  getVaultSessionKey,
  isVaultSessionUnlocked,
  lockVaultSession,
  startVaultSession,
  saveIfCurrent,
  subscribeVaultSession,
  unlockVaultSessionIfCurrent,
} from './lib/vault-session'
import { fillResultRecordId, licenseFillLabel } from './lib/license-fill'
import { licenseRecordLabel } from './lib/license-list'
import { Select } from './Select'

export function LicenseManager({ packages, anchorRef, fillResults, onRecordsChange, onClose }) {
  const reset = useSyncExternalStore(subscribeReset, getResetState)
  const resetting = reset === 'pending' || reset === 'blocked'
  const [resetResult, setResetResult] = useState(null)
  useEffect(() => {
    if (reset === 'success' || reset === 'error') {
      setResetResult({ state: reset, reason: getResetError() })
      setInitialized(null)
      clearResetResult()
    }
  }, [reset])
  const sessionRef = useRef(new AbortController())
  const closeTimerRef = useRef(null)
  const copyTimerRef = useRef(null)
  const panelRef = useRef(null)
  const [initialized, setInitialized] = useState(null)
  const unlocked = useSyncExternalStore(subscribeVaultSession, isVaultSessionUnlocked)
  const [records, setRecords] = useState([])
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [adding, setAdding] = useState(false)
  const [licenseName, setLicenseName] = useState('')
  const [packageId, setPackageId] = useState('')
  const [licenseKey, setLicenseKey] = useState('')
  const [showLicenseKey, setShowLicenseKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copiedId, setCopiedId] = useState('')
  const [confirmingDeleteId, setConfirmingDeleteId] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [closing, setClosing] = useState(false)
  const [anchorPosition, setAnchorPosition] = useState({ top: 40, right: 8 })

  useLayoutEffect(() => {
    function updateAnchorPosition() {
      const rect = anchorRef.current?.getBoundingClientRect()
      if (!rect || !rect.width || !rect.height) { setAnchorPosition({ top: 40, right: 8 }); return }
      setAnchorPosition({
        top: Math.max(8, Math.min(Math.round(rect.bottom + 6), window.innerHeight * 0.4)),
        right: Math.max(8, Math.min(Math.round(document.documentElement.clientWidth - rect.right), Math.max(8, document.documentElement.clientWidth - (panelRef.current?.offsetWidth || 0) - 8))),
      })
    }

    updateAnchorPosition()
    panelRef.current?.querySelector('button, input')?.focus()
    window.addEventListener('resize', updateAnchorPosition)
    window.addEventListener('scroll', updateAnchorPosition, true)
    return () => { window.removeEventListener('resize', updateAnchorPosition); window.removeEventListener('scroll', updateAnchorPosition, true) }
  }, [anchorRef])

  useLayoutEffect(() => {
    // Unlock removes the password field and the button that submitted it.
    if (unlocked && document.activeElement === document.body) {
      panelRef.current?.querySelector('button[aria-label="Close license manager"]')?.focus()
    }
  }, [unlocked])

  useEffect(() => {
    sessionRef.current = new AbortController()
    return () => {
      sessionRef.current.abort()
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (reset !== 'idle') return
    let active = true
    getLicenseVaultStatus()
      .then(({ initialized: vaultInitialized }) => {
        if (active) setInitialized(vaultInitialized)
      })
      .catch(() => {
        if (active) setMessage('The encrypted vault could not be opened in this browser.')
      })
    return () => { active = false }
  }, [reset])

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === 'Escape') closeManager()
    }

    function handleOutsidePointer(event) {
      if (panelRef.current?.contains(event.target) || anchorRef.current?.contains(event.target)) return
      closeManager(false)
    }

    window.addEventListener('keydown', handleEscape)
    document.addEventListener('pointerdown', handleOutsidePointer)
    return () => {
      window.removeEventListener('keydown', handleEscape)
      document.removeEventListener('pointerdown', handleOutsidePointer)
    }
  })

  useEffect(() => {
    if (!unlocked) return
    const { signal } = sessionRef.current
    listLicenseMetadata()
      .then((metadata) => {
        if (!signal.aborted) setRecords(metadata)
      })
      .catch(() => {
        if (!signal.aborted) setMessage('The encrypted vault could not be opened in this browser.')
      })
  }, [unlocked])

  function showsFillResult(record) {
    return fillResultRecordId(fillResults.get(record.pluginId), record.pluginId, records) === record.id
  }

  async function refreshRecords(signal) {
    const metadata = await listLicenseMetadata()
    onRecordsChange()
    if (!signal.aborted) setRecords(metadata)
  }

  async function handleCreateVault(event) {
    event.preventDefault()
    setResetResult(null)
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setMessage('')
    if (password !== passwordConfirmation) {
      setMessage('The master passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const key = await createLicenseVault(password)
      if (signal.aborted) return
      startVaultSession(key)
      setInitialized(true)
      setPassword('')
      setPasswordConfirmation('')
      await refreshRecords(signal)
      if (signal.aborted) return
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The encrypted vault could not be created.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function handleUnlock(event) {
    event.preventDefault()
    setResetResult(null)
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setBusy(true)
    setMessage('')
    try {
      const key = await unlockLicenseVault(password)
      if (signal.aborted) return
      startVaultSession(key)
      setPassword('')
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The encrypted vault could not be unlocked.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  function lockVault() {
    sessionRef.current.abort()
    sessionRef.current = new AbortController()
    lockVaultSession()
    setBusy(false)
    setPassword('')
    setPasswordConfirmation('')
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = null
    setRecords([])
    setAdding(false)
    setLicenseKey('')
    setCopiedId('')
    setConfirmingDeleteId('')
    setDeletingId('')
    setMessage('Vault locked.')
  }

  function closeManager(restoreFocus = true) {
    sessionRef.current.abort()
    setPassword('')
    setPasswordConfirmation('')
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = null
    setCopiedId('')
    setConfirmingDeleteId('')
    setLicenseKey('')
    if (closing) return
    setClosing(true)
    closeTimerRef.current = window.setTimeout(() => onClose(restoreFocus), 170)
  }

  function beginAdding() {
    const firstPackage = packages[0]
    setPackageId(firstPackage?.vaultId || '')
    setLicenseName(firstPackage ? pluginLabelFromFilename(firstPackage.filename) : '')
    setLicenseKey('')
    setShowLicenseKey(false)
    setAdding(true)
    setMessage('')
  }

  function chooseLicensePackage(nextPackageId) {
    const packageEntry = packages.find((candidate) => candidate.vaultId === nextPackageId)
    setPackageId(nextPackageId)
    setLicenseName(packageEntry ? pluginLabelFromFilename(packageEntry.filename) : '')
  }

  async function handleAddLicense(event) {
    event.preventDefault()
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setBusy(true)
    setMessage('')
    try {
      await addLicense(getVaultSessionKey(), { name: licenseName, pluginId: packageId, licenseKey })
      // The key is saved even if the manager closed meanwhile, so Key saved must update.
      onRecordsChange()
      if (signal.aborted) return
      setLicenseKey('')
      setShowLicenseKey(false)
      setAdding(false)
      await refreshRecords(signal)
      if (signal.aborted) return
      setMessage('License encrypted and saved locally.')
    } catch (caught) {
      if (signal.aborted) return
      if (caught?.name === 'VaultChangedError') {
        lockVault()
        setMessage(caught.message)
        return
      }
      setMessage(caught instanceof Error ? caught.message : 'The license could not be saved.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function handleCopyLicense(id) {
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setMessage('')
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    try {
      await copyLicenseToClipboard(getVaultSessionKey(), id, signal)
      if (signal.aborted) return
      setCopiedId(id)
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId((currentId) => currentId === id ? '' : currentId)
        copyTimerRef.current = null
      }, 1600)
    } catch (caught) {
      if (signal.aborted) return
      setCopiedId('')
      setMessage(caught instanceof Error ? caught.message : 'The license could not be copied.')
    }
  }

  async function handleDeleteLicense(record) {
    const { signal } = sessionRef.current
    if (signal.aborted) return
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = null
    setDeletingId(record.id)
    setMessage('')
    try {
      await deleteLicense(record.id)
      onRecordsChange()
      if (signal.aborted) return
      await refreshRecords(signal)
      if (signal.aborted) return
      setCopiedId('')
      setConfirmingDeleteId('')
      setMessage(`${licenseRecordLabel(record, records)} removed from the vault.`)
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The license could not be deleted.')
    } finally {
      if (!signal.aborted) setDeletingId('')
    }
  }

  async function handleResetVault() {
    if (sessionRef.current.signal.aborted) return
    if (!window.confirm('Reset the encrypted vault? Every saved license will be permanently deleted.')) return
    lockVault()
    setMessage('')
    setResetResult(null)
    setInitialized(null)
    try {
      await resetLicenseVault()
    } catch { // The panel reads the result even if it reopened while waiting.
      return
    }
    onRecordsChange()
  }

  return (
    <div className="contents">
      <section
        ref={panelRef}
        role="dialog"
        aria-labelledby="license-manager-title"
        style={{
          '--license-popover-top': `${anchorPosition.top}px`,
          '--license-popover-right': `${anchorPosition.right}px`,
        }}
        className={`fixed z-60 [inset-block-start:var(--license-popover-top)] [inset-inline-end:var(--license-popover-right)] grid [max-height:calc(100dvh-var(--license-popover-top)-0.5rem)] w-[min(26rem,calc(100%-1rem))] grid-rows-[auto_1fr] overflow-hidden rounded-[min(2vw,var(--radius-xl))] bg-white shadow-2xl ring-1 ring-neutral-950/10 ${closing ? 'license-popover-exit' : 'license-popover-enter'}`}
      >
        <div className="flex min-w-0 items-center gap-2 border-b border-white/10 bg-[#1d2327] px-3 py-2 text-white">
          <KeyIcon className="size-4 shrink-0 fill-teal-300" />
          <h2 id="license-manager-title" className="min-w-0 flex-1 truncate text-base/7 font-semibold text-balance text-white sm:text-sm/6">Encrypted license vault</h2>
          {unlocked && (
            <button type="button" onClick={lockVault} className="relative inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white/5 py-1.5 pr-2.5 pl-1.5 text-sm/5 font-medium text-white ring-1 ring-white/15 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white">
              <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
              <LockClosedIcon className="size-4 shrink-0 fill-neutral-300" />
              Lock
            </button>
          )}
          <button type="button" aria-label="Close license manager" onClick={() => closeManager()} className="relative shrink-0 rounded-md p-1.5 text-neutral-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white">
            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
            <XMarkIcon className="size-4 shrink-0 fill-current" />
          </button>
        </div>

        <div className="grid gap-4 overflow-y-auto p-4">
          {resetResult?.state === 'success' && <p role="status" className="text-base/7 text-teal-800 sm:text-sm/6">Vault reset complete.</p>}
          {resetResult?.state === 'error' && <p role="alert" className="text-base/7 text-red-700 sm:text-sm/6">The vault could not be reset.{resetResult.reason && ` ${resetResult.reason}`}</p>}
          {resetting ? (
            <p role="status" className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">
              {reset === 'blocked' ? 'The reset will finish when you close the other Playground tabs.' : 'Resetting the vault…'}
            </p>
          ) : initialized === null ? (
            <p className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Opening the encrypted vault.</p>
          ) : !initialized ? (
            <form className="grid gap-5" onSubmit={handleCreateVault}>
              <div className="grid gap-1">
                <h3 className="text-lg font-semibold text-balance">Create a master password</h3>
                <p className="max-w-[58ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">It encrypts every license with AES-GCM and is never stored. There is no password recovery, so keep it in your password manager.</p>
              </div>
              <label htmlFor="new-vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                Master password
                <input id="new-vault-password" name="new-vault-password" type="password" autoComplete="new-password" minLength="12" required value={password} onChange={(event) => setPassword(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              <label htmlFor="confirm-vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                Confirm master password
                <input id="confirm-vault-password" name="confirm-vault-password" type="password" autoComplete="new-password" minLength="12" required value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
              <button type="submit" disabled={busy} className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                <LockOpenIcon className="size-4 shrink-0 fill-white" />
                {busy ? 'Creating…' : 'Create encrypted vault'}
              </button>
            </form>
          ) : !unlocked ? (
            <form className="grid gap-5" onSubmit={handleUnlock}>
              <div className="grid gap-1">
                <h3 className="text-lg font-semibold text-balance">Unlock your licenses</h3>
                <p className="max-w-[58ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Freemius plugins receive your saved keys automatically. The password is never stored; Lock or close the tab to forget it.</p>
              </div>
              <label htmlFor="vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                Master password
                <input id="vault-password" name="vault-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                  <LockOpenIcon className="size-4 shrink-0 fill-white" />
                  {busy ? 'Unlocking…' : 'Unlock vault'}
                </button>
                <button type="button" disabled={busy} onClick={handleResetVault} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  Reset vault
                </button>
              </div>
            </form>
          ) : adding ? (
            <form className="grid gap-5" onSubmit={handleAddLicense}>
              <div className="grid gap-1">
                <h3 className="text-lg font-semibold text-balance">Add a license</h3>
                <p className="max-w-[58ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">The plaintext field is cleared immediately after encryption.</p>
              </div>
              <Select id="license-package" label="Package" value={packageId} onChange={(event) => chooseLicensePackage(event.target.value)}>
                {packages.map((packageEntry) => <option key={packageEntry.vaultId} value={packageEntry.vaultId}>{pluginLabelFromFilename(packageEntry.filename)} — {packageEntry.kind}</option>)}
              </Select>
              <label htmlFor="license-name" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                License name
                <input id="license-name" name="license-name" type="text" required value={licenseName} onChange={(event) => setLicenseName(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              <label htmlFor="license-key" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                License key
                <span className="relative">
                  <input id="license-key" name="license-key" type={showLicenseKey ? 'text' : 'password'} autoComplete="off" spellCheck="false" required value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} className="w-full rounded-lg bg-white py-2.5 pr-10 pl-3 font-mono text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
                  <button type="button" aria-label={showLicenseKey ? 'Hide license key' : 'Show license key'} onClick={() => setShowLicenseKey((current) => !current)} className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
                    <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                    {showLicenseKey ? <EyeSlashIcon className="size-4 shrink-0 fill-current" /> : <EyeIcon className="size-4 shrink-0 fill-current" />}
                  </button>
                </span>
              </label>
              {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy || !packages.length} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                  <LockClosedIcon className="size-4 shrink-0 fill-white" />
                  {busy ? 'Encrypting…' : 'Encrypt and save'}
                </button>
                <button type="button" onClick={() => { setAdding(false); setLicenseKey(''); setMessage('') }} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="grid gap-5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 max-w-[52ch] flex-1 text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Names are visible after unlocking; keys stay encrypted until you press Copy or a launch fills them in.</p>
                <button type="button" disabled={!packages.length} onClick={beginAdding} className="relative inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  <KeyPlusIcon />
                  Add license
                </button>
              </div>
              {message && <p aria-live="polite" className="text-pretty text-base/7 text-teal-800 sm:text-sm/6">{message}</p>}
              {records.length ? (
                <ul role="list" className="divide-y divide-neutral-950/8">
                  {records.map((record) => (
                    <li key={record.id} className="group relative min-w-0 py-1">
                      {confirmingDeleteId === record.id ? (
                        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-red-50 py-1.5 pr-1.5 pl-2">
                          <p className="min-w-0 basis-full text-pretty [overflow-wrap:anywhere] text-base/7 font-medium text-neutral-900 sm:text-sm/6">Delete {licenseRecordLabel(record, records)} ({record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'})?</p>
                          <button type="button" disabled={deletingId === record.id} onClick={() => handleDeleteLicense(record)} className="relative shrink-0 rounded-md px-2 py-1 text-base/7 font-medium text-red-700 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-wait disabled:opacity-60 sm:text-sm/6">
                            {deletingId === record.id ? 'Deleting…' : 'Delete'}
                          </button>
                          <button type="button" disabled={deletingId === record.id} onClick={() => setConfirmingDeleteId('')} className="relative shrink-0 rounded-md px-2 py-1 text-base/7 font-medium text-neutral-600 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-60 sm:text-sm/6">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label={copiedId === record.id ? `${licenseRecordLabel(record, records)} (${record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'}) license copied` : `Copy ${licenseRecordLabel(record, records)} (${record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'}) license key`}
                            aria-describedby={showsFillResult(record) ? `license-fill-${record.id}` : undefined}
                            onClick={() => handleCopyLicense(record.id)}
                            className={`w-full min-w-0 rounded-lg py-2 pr-20 pl-2 text-left text-base/7 font-medium hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 sm:text-sm/6 ${copiedId === record.id ? 'text-teal-700' : 'text-neutral-900'}`}
                          >
                            {copiedId === record.id ? (
                              <span className="flex min-w-0 items-center gap-1.5">
                                <CheckIcon className="size-4 shrink-0 fill-teal-700" />
                                <span className="truncate">Copied</span>
                              </span>
                            ) : (
                              <>
                                <span className="block [overflow-wrap:anywhere]">{licenseRecordLabel(record, records)}{record.pluginId?.startsWith('theme:') ? ' (Theme)' : ''}</span>
                                <ClipboardDocumentIcon className="pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:opacity-0 absolute top-4.5 right-9 size-4 shrink-0 fill-neutral-500 sm:top-4" />
                              </>
                            )}
                          </button>
                          <button type="button" aria-label={`Delete ${licenseRecordLabel(record, records)} (${record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'}) license`} onClick={() => { setConfirmingDeleteId(record.id); setMessage('') }} className="absolute top-3 right-1 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-red-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100 sm:top-2.5">
                            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                            <TrashIcon className="size-4 shrink-0 fill-current" />
                          </button>
                          {showsFillResult(record) && <LicenseFillLine id={`license-fill-${record.id}`} result={fillResults.get(record.pluginId)} />}
                        </>
                      )}
                      <span className="sr-only" aria-live="polite">{copiedId === record.id ? `${licenseRecordLabel(record, records)} copied.` : ''}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg bg-neutral-100 p-4">
                  <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">No licenses saved.</p>
                  <p className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">A key leaves this browser only when a launch fills it into a Freemius plugin, which sends it to Freemius.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function LicenseFillLine({ id, result }) {
  const { tone, text } = licenseFillLabel(result)
  return <span id={id} className={`block px-2 pb-1 text-base/7 font-normal [overflow-wrap:anywhere] sm:text-sm/6 ${tone === 'ok' ? 'text-teal-700' : tone === 'warn' ? 'text-amber-700' : 'text-neutral-500'}`}>{text}</span>
}

// Stays at 16 px on every screen: iOS Safari zooms the page into a smaller field on focus.
const inputClassName = 'w-full rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2'

// Lives inside the launch form, so it is a group of fields with its own Save button
// instead of a nested <form>; Enter in a field saves instead of launching. No HTML
// validation attributes either: they would block the launch form (createLicenseVault
// checks the 12-character minimum on Save).
export function AddKeyForm({ plugin, kind = 'plugin', keyRecords, onSaved, onSavedElsewhere, onCancel }) {
  const reset = useSyncExternalStore(subscribeReset, getResetState)
  const sessionKey = useSyncExternalStore(subscribeVaultSession, getVaultSessionKey)
  const sessionUnlocked = Boolean(sessionKey)
  const [verifiedKey, setVerifiedKey] = useState(null)
  const [vaultState, setVaultState] = useState(() => (isVaultSessionUnlocked() ? 'unlocked' : 'checking'))
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [licenseKey, setLicenseKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const firstFieldRef = useRef(null)
  const cancelResetRef = useRef(null)
  const openRef = useRef(true)
  const [openingRecords] = useState(() => keyRecords)
  const [replacementId, setReplacementId] = useState(() => keyRecords?.length === 1 ? keyRecords[0].id : '')
  const [saveFailure, setSaveFailure] = useState('')
  const fieldId = `add-key-${kind}-${plugin.id}`
  useEffect(() => {
    // Set again on every mount: React's StrictMode runs this cleanup once before the real mount.
    openRef.current = true
    return () => {
      openRef.current = false
    }
  }, [])

  useEffect(() => subscribeVaultSession(() => {
    // Invalidate immediately, before any pending operation can update this form.
    if (!getVaultSessionKey()) {
      setPassword('')
      setConfirmation('')
      setLicenseKey('')
      setVerifiedKey(null)
      if (openingRecords?.length) {
        openRef.current = false
        onCancel()
      } else setVaultState('checking')
    }
  }), [openingRecords, onCancel])

  useEffect(() => {
    if (!sessionKey) return
    setMessage('')
    setPassword('')
    setConfirmation('')
  }, [sessionKey])

  useEffect(() => {
    // An inline unlock starts a write. Let that write report any conflict first.
    if (!sessionKey || saveFailure || busy) return undefined
    let active = true
    setVaultState('unlocked')
    listLicenseMetadata().then(records => {
      if (!active || !openRef.current || getVaultSessionKey() !== sessionKey) return
      const current = records.filter(record => record.pluginId === `${kind}:${plugin.id}`)
      const matches = current.length === (openingRecords?.length || 0) && current.every(record =>
        openingRecords?.some(old => old.id === record.id && old.name === record.name && old.createdAt === record.createdAt))
      if (!matches) {
        openRef.current = false
        onSavedElsewhere()
        onCancel()
        return
      }
      setVerifiedKey(sessionKey)
    }).catch(() => {
      if (!active || !openRef.current) return
      openRef.current = false
      onSavedElsewhere()
      onCancel()
    })
    return () => { active = false }
  }, [sessionKey, saveFailure, busy, openingRecords, kind, plugin.id, onCancel, onSavedElsewhere])

  useEffect(() => {
    if (vaultState !== 'checking' || reset === 'blocked' || reset === 'pending') return undefined
    let active = true
    getLicenseVaultStatus()
      .then(({ initialized }) => {
        if (active) setVaultState(getVaultSessionKey() ? 'unlocked' : initialized ? 'locked' : 'none')
      })
      .catch(() => {
        if (!active) return
        setVaultState('locked')
        setMessage('The encrypted vault could not be opened in this browser.')
      })
    return () => {
      active = false
    }
  }, [vaultState, reset])

  useEffect(() => {
    if (document.getElementById('license-manager-title')) return
    if (vaultState !== 'checking' && (!sessionKey || verifiedKey === sessionKey)) firstFieldRef.current?.focus()
  }, [vaultState, sessionKey, verifiedKey])

  useEffect(() => {
    if (document.getElementById('license-manager-title')) return
    if (reset === 'blocked' || reset === 'pending') cancelResetRef.current?.focus()
  }, [reset])

  async function unlockForChoice() {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (await unlockVaultSessionIfCurrent(() => unlockLicenseVault(password), () => openRef.current)) {
        setPassword('')
        setVaultState('unlocked')
      } else if (openRef.current) setMessage('The vault was locked or reset meanwhile. Try again.')
    } catch (caught) {
      if (openRef.current) setMessage(caught instanceof Error ? caught.message : 'The vault could not be unlocked.')
    } finally { if (openRef.current) setBusy(false) }
  }

  async function save() {
    if (busy || vaultState === 'checking' || !openRef.current) return
    if (sessionUnlocked && verifiedKey !== sessionKey) return
    if (openingRecords?.length > 1 && !sessionUnlocked) { await unlockForChoice(); return }
    if (vaultState === 'unlocked' && !isVaultSessionUnlocked()) {
      setMessage('The vault was locked. Enter your master password to save the key.')
      setVaultState('checking')
      return
    }
    setMessage('')
    if (vaultState === 'none' && password !== confirmation) {
      setMessage('The master passwords do not match.')
      return
    }
    if (!licenseKey.trim()) {
      setMessage('Enter a license key.')
      return
    }
    if (openingRecords?.length && !replacementId) {
      setMessage('Choose which saved key to replace.')
      return
    }
    let writing = false
    setBusy(true)
    try {
      const replaceRecord = openingRecords?.find((record) => record.id === replacementId)
      if (!getVaultSessionKey()) {
        const unlock = () => (vaultState === 'none' ? createLicenseVault(password) : unlockLicenseVault(password))
        if (!await unlockVaultSessionIfCurrent(unlock, () => openRef.current)) {
          if (!openRef.current) return
          setMessage('The vault was locked or reset meanwhile. Try again.')
          setVaultState('checking')
          setBusy(false)
          return
        }
      }
      writing = true
      const stillOpen = await saveIfCurrent(
        () => addLicense(getVaultSessionKey(), { name: replaceRecord?.name || plugin.label, pluginId: `${kind}:${plugin.id}`, licenseKey, replaceRecord, expectedPackageRecordIds: openingRecords?.map((record) => record.id) }),
        () => openRef.current,
      )
      if (!stillOpen) {
        onSavedElsewhere()
        return
      }
      setLicenseKey('')
      setPassword('')
      setConfirmation('')
      onSaved()
    } catch (caught) {
      if (!openRef.current) return
      if (writing && caught?.name !== 'VaultChangedError') {
        const conflict = caught?.name === 'LicenseChangedError'
        setSaveFailure(conflict
          ? 'Saved keys changed. Your key was not saved. Close this form and try again.'
          : 'Your key was not saved. Check browser storage, then close this form and try again.')
        setLicenseKey('')
        setBusy(false)
        if (conflict) onSavedElsewhere()
        return
      }
      setMessage(caught instanceof Error ? caught.message : 'The license could not be saved.')
      if (caught?.name === 'VaultChangedError') {
        lockVaultSession()
        setVaultState('checking')
      }
      setBusy(false)
    }
  }

  function saveOnEnter(event) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    save()
  }

  function cancelOnEscape(event) {
    if (event.key !== 'Escape' || busy) return
    event.preventDefault()
    onCancel()
  }

  if (!openRef.current) return null
  if (reset === 'blocked' || reset === 'pending') return (
    <div role="group" aria-label={`Add a license key for ${plugin.label}`} onKeyDown={cancelOnEscape}>
      <p role="status" className="text-base/7 text-neutral-600 sm:text-sm/6">
        {reset === 'blocked' ? 'The reset will finish when you close the other Playground tabs.' : 'Resetting the vault…'}
      </p>
      <button ref={cancelResetRef} type="button" onClick={onCancel} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">Cancel</button>
    </div>
  )
  if (saveFailure) return (
    <div role="group" aria-label={`Save failed for ${plugin.label}`} onKeyDown={cancelOnEscape}>
      <p role="alert" className="text-base/7 text-red-700 sm:text-sm/6">{saveFailure}</p>
      <button type="button" className="min-h-11 rounded-lg px-3 text-neutral-800" onClick={onCancel}>Cancel</button>
    </div>
  )
  if (vaultState === 'checking' || (sessionUnlocked && verifiedKey !== sessionKey)) return <p className="text-base/7 text-neutral-600 sm:text-sm/6">Opening the encrypted vault.</p>
  const locked = !sessionUnlocked
  return (
    <div role="group" aria-label={`Add a license key for ${plugin.label}`} onKeyDown={cancelOnEscape} className="grid gap-3 rounded-lg bg-white p-3 ring-1 ring-neutral-950/10">
      {!locked && openingRecords?.length > 1 && <Select id={`${fieldId}-replacement`} label="Key to replace" value={replacementId} onChange={(event) => setReplacementId(event.target.value)}>
        <option value="">Choose a saved key</option>
        {openingRecords.map((record) => <option key={record.id} value={record.id}>{licenseRecordLabel(record, openingRecords)}</option>)}
      </Select>}
      <div className="grid gap-3 sm:grid-cols-2">
        {locked && (
          <label htmlFor={`${fieldId}-password`} className="grid gap-1.5 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
            {vaultState === 'none' ? 'New master password' : 'Master password'}
            <input ref={firstFieldRef} id={`${fieldId}-password`} type="password" autoComplete={vaultState === 'none' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={saveOnEnter} className={inputClassName} />
          </label>
        )}
        {vaultState === 'none' && (
          <label htmlFor={`${fieldId}-confirm`} className="grid gap-1.5 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
            Confirm master password
            <input id={`${fieldId}-confirm`} type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} onKeyDown={saveOnEnter} className={inputClassName} />
          </label>
        )}
        {!(locked && openingRecords?.length > 1) && <label htmlFor={`${fieldId}-key`} className="grid gap-1.5 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
          License key
          <input ref={locked ? undefined : firstFieldRef} id={`${fieldId}-key`} type="password" autoComplete="off" spellCheck="false" value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} onKeyDown={saveOnEnter} className={`${inputClassName} font-mono`} />
        </label>}
      </div>
      {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={save} className="relative inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-teal-700 py-2 pr-3 pl-2 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
          <LockClosedIcon className="size-4 shrink-0 fill-white" />
          {busy ? 'Saving…' : locked && openingRecords?.length > 1 ? 'Unlock vault' : 'Save key'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">
          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
          Cancel
        </button>
      </div>
    </div>
  )
}

export function KeyPlusIcon() {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5 text-neutral-500">
      <KeyIcon className="size-4 fill-current" />
      <PlusIcon className="size-3 fill-current" />
    </span>
  )
}

export function VaultUnlockPrompt({ onUnlocked, onSkip, onCancel }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const openRef = useRef(true)
  useEffect(() => {
    // Set again on every mount: React's StrictMode runs this cleanup once before the real mount.
    openRef.current = true
    return () => {
      openRef.current = false
    }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (!await unlockVaultSessionIfCurrent(() => unlockLicenseVault(password), () => openRef.current)) {
        if (!openRef.current) return
        setMessage('The vault was locked or reset meanwhile. Unlock again, or start without keys.')
        setBusy(false)
        return
      }
      setPassword('')
      onUnlocked()
    } catch (caught) {
      if (!openRef.current) return
      setMessage(caught instanceof Error ? caught.message : 'The encrypted vault could not be unlocked.')
      setBusy(false)
    }
  }

  return (
    <div className="absolute inset-0 z-10 grid justify-items-center overflow-y-auto bg-neutral-950/40 p-4">
      <form role="dialog" aria-labelledby="vault-unlock-title" aria-describedby="vault-unlock-description" onSubmit={handleSubmit} onKeyDown={(event) => { if (event.key === 'Escape') onCancel() }} className="my-auto grid w-full max-w-md gap-4 rounded-[min(2vw,var(--radius-xl))] bg-white p-5 shadow-2xl ring-1 ring-neutral-950/10">
        <div className="grid gap-1">
          <h2 id="vault-unlock-title" className="text-lg font-semibold text-balance">Unlock your license vault</h2>
          <p id="vault-unlock-description" className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Freemius plugins receive your saved keys automatically.</p>
        </div>
        <label htmlFor="launch-vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
          Master password
          <input id="launch-vault-password" name="launch-vault-password" type="password" autoComplete="current-password" required autoFocus value={password} onChange={(event) => setPassword(event.target.value)} className={inputClassName} />
        </label>
        {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
        <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
          <LockOpenIcon className="size-4 shrink-0 fill-white" />
          {busy ? 'Unlocking…' : 'Unlock and start'}
        </button>
        <button type="button" disabled={busy} onClick={onSkip} className="relative w-fit rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">
          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
          Start without keys
        </button>
        </div>
      </form>
    </div>
  )
}
