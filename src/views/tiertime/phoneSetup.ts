import Vue from 'vue'

interface PhoneBrowser {
  isMobileUserAgent: boolean
  isMobileViewport: boolean
  $vuetify: { breakpoint: { width: number; height: number } }
}

export function isPhone(browser: PhoneBrowser) {
  if (browser.isMobileUserAgent || browser.isMobileViewport) return true
  const { width, height } = browser.$vuetify.breakpoint
  return (
    navigator.maxTouchPoints > 0 &&
    Math.min(width, height) <= 760 &&
    Math.max(width, height) <= 1200
  )
}

// A browser owns its first-run preference. Do not change the local panel's
// setup step or propagate this flag through Moonraker to other clients.
const flag = 'tiertime.mobile.connectionWizardDone'
const visit = Vue.observable({ done: false })

export function needsPhoneSetup() {
  if (visit.done) return false
  try {
    return localStorage.getItem(flag) !== '1'
  } catch {
    return true
  }
}

export function finishPhoneSetup() {
  visit.done = true
  try {
    localStorage.setItem(flag, '1')
  } catch {
    // The in-memory flag still works when browser storage is disabled.
  }
}
