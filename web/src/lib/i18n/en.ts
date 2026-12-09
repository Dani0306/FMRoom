import type { Dictionary } from './es.ts'

// Loaded only when English is chosen: its own chunk, never in the entry bundle.
export const en: Dictionary = {
  'app.name': 'FMRoom',

  'page.login': 'Sign in',
  'page.acceptInvite': 'Accept invitation',
  'page.forgotPassword': 'Recover password',
  'page.resetPassword': 'New password',
  'page.channel': 'Channel',
  'page.browse': 'Browse channels',
  'page.tasks': 'Tasks',
  'page.search': 'Search',
  'page.settings': 'Settings',
  'page.admin': 'Administration',

  'settings.language': 'Language',
  'language.es': 'Español',
  'language.en': 'English',

  'update.ready': 'A new version is ready',
  'update.reload': 'Reload',
}
