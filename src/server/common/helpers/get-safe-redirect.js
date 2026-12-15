import { isSafeRedirect } from './is-safe-redirect.js'

export const getSafeRedirect = (redirect) =>
  isSafeRedirect(redirect) ? redirect : '/'
