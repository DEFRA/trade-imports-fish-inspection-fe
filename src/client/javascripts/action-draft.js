// Browsers don't restore form values on refresh because views are sent with
// Cache-Control: no-store, so keep the in-progress action form in this tab's
// sessionStorage. It is kept on submit and removed once the redirected page shows
// the success banner. Each draft records
// the signed-in user it belongs to, so another user never restores it.
const ACTION_DRAFT_KEY_PREFIX = 'inspection-action-draft:'
const DRAFT_SAVE_DELAY_MS = 250
const MS_PER_MINUTE = 60 * 1000
const DRAFT_MAX_AGE_MINUTES = 30
// Older drafts are discarded, so notes do not linger in sessionStorage.
const DRAFT_MAX_AGE_MS = DRAFT_MAX_AGE_MINUTES * MS_PER_MINUTE
const DRAFT_CONTROL_SELECTOR =
  'input[type="radio"], input[type="checkbox"], textarea'
// Sign-out clears drafts in every tab, because sessionStorage is per tab.
const SIGN_OUT_CHANNEL_NAME = 'inspection-action-drafts'
const SIGNED_OUT_MESSAGE = 'signed-out'
const SIGN_OUT_FORM_SELECTOR = 'form[data-sign-out-form]'

// The draft for the action form on this page, if there is one.
let activeDraft = null

const readDraft = (draftKey) => {
  try {
    return JSON.parse(window.sessionStorage.getItem(draftKey))
  } catch {
    return null
  }
}

const writeDraft = (draftKey, draft) => {
  try {
    window.sessionStorage.setItem(draftKey, JSON.stringify(draft))
  } catch {
    // Storage can be unavailable; the form then behaves as before.
  }
}

const collectDraftValues = (actionForm) => {
  const values = {}
  actionForm.querySelectorAll(DRAFT_CONTROL_SELECTOR).forEach((control) => {
    if (control.tagName === 'TEXTAREA' || control.checked) {
      values[control.name] = control.value
    }
  })
  return values
}

const applyDraftValues = (actionForm, values) => {
  actionForm.querySelectorAll(DRAFT_CONTROL_SELECTOR).forEach((control) => {
    if (control.tagName === 'TEXTAREA') {
      control.value = values[control.name] ?? ''
    } else {
      control.checked = values[control.name] === control.value
    }
  })
}

// Typing saves after a short pause rather than on every keystroke, because
// sessionStorage writes are synchronous.
const createDraftSaver = (saveDraft) => {
  let pendingSaveTimer = null
  const cancelPendingSave = () => {
    clearTimeout(pendingSaveTimer)
    pendingSaveTimer = null
  }
  const saveDraftSoon = () => {
    cancelPendingSave()
    pendingSaveTimer = setTimeout(() => {
      // Clear the handle so a save that has already run is not repeated on
      // pagehide, which would refresh the draft's savedAt and revive it.
      pendingSaveTimer = null
      saveDraft()
    }, DRAFT_SAVE_DELAY_MS)
  }
  const saveDraftNow = () => {
    cancelPendingSave()
    saveDraft()
  }
  const flushPendingSave = () => {
    if (pendingSaveTimer !== null) {
      saveDraftNow()
    }
  }
  return {
    cancelPendingSave,
    saveDraftSoon,
    saveDraftNow,
    flushPendingSave
  }
}

export const initializeActionDraft = (actionForm) => {
  const draftKey = `${ACTION_DRAFT_KEY_PREFIX}${window.location.pathname}`
  const draftOwner = actionForm.dataset.draftOwner
  // Set after sign-out, so listeners still attached to this page cannot
  // recreate a draft for the previous user.
  let savingStopped = false
  const saveDraft = () => {
    if (savingStopped) {
      return
    }
    writeDraft(draftKey, {
      owner: draftOwner,
      savedAt: Date.now(),
      values: collectDraftValues(actionForm)
    })
  }
  const restoreDraft = (actionSyncers) => {
    const draft = readDraft(draftKey)
    if (!draft) {
      return
    }
    // Drafts from another user, the old format (no savedAt, so NaN here) or
    // past their age are stale.
    const draftAge = Date.now() - draft.savedAt
    const isExpired = Number.isNaN(draftAge) || draftAge >= DRAFT_MAX_AGE_MS
    if (!draftOwner || draft.owner !== draftOwner || isExpired) {
      clearDraft()
      return
    }
    applyDraftValues(actionForm, draft.values ?? {})
    actionSyncers.forEach((sync) => sync())
  }

  const { cancelPendingSave, saveDraftSoon, saveDraftNow, flushPendingSave } =
    createDraftSaver(saveDraft)

  const clearDraft = () => {
    cancelPendingSave()
    try {
      window.sessionStorage.removeItem(draftKey)
    } catch {
      // Nothing was stored if storage is unavailable.
    }
  }
  const stopSaving = () => {
    savingStopped = true
    clearDraft()
  }

  activeDraft = {
    clearDraft,
    stopSaving,
    restoreDraft,
    saveDraftNow,
    saveDraftSoon,
    flushPendingSave
  }
  return activeDraft
}

const removeActionDrafts = () => {
  try {
    const keys = []
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index)
      if (key?.startsWith(ACTION_DRAFT_KEY_PREFIX)) {
        keys.push(key)
      }
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key))
  } catch {
    // Nothing was stored if storage is unavailable.
  }
}

const clearOnSignOut = () => {
  removeActionDrafts()
  activeDraft?.stopSaving()
}

// Drafts hold a signed-in user's notes, so remove them on sign-out rather than
// leaving them for the next user. The sign-out form is on a different page from
// the action form, so this runs on every page. Other tabs are told through a
// BroadcastChannel, and they also cancel any save that is still pending.
export const initializeSignOutDraftClearing = () => {
  const channel =
    typeof window.BroadcastChannel === 'function'
      ? new window.BroadcastChannel(SIGN_OUT_CHANNEL_NAME)
      : null
  channel?.addEventListener('message', clearOnSignOut)
  document.addEventListener('submit', (event) => {
    if (!event.target?.matches?.(SIGN_OUT_FORM_SELECTOR)) {
      return
    }
    clearOnSignOut()
    channel?.postMessage(SIGNED_OUT_MESSAGE)
  })
}
