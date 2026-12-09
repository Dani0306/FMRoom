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
  'page.notFound': 'This page does not exist.',
  'page.goHome': 'Go to start',

  'settings.language': 'Language',
  'settings.theme': 'Theme',
  'theme.device': 'Same as device',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'language.es': 'Español',
  'language.en': 'English',

  'nav.unread.one': '1 unread message',
  'nav.unread.other': '{count} unread messages',
  'nav.mentions.one': '1 mention',
  'nav.mentions.other': '{count} mentions',
  'nav.muted': 'Muted',
  'nav.mutedMentions': 'You have mentions here',
  'nav.private': 'Private',

  'common.close': 'Close',
  'common.dismiss': 'Dismiss',
  'common.loading': 'Loading…',
  'common.selectPlaceholder': 'Choose one',

  'update.ready': 'A new version is ready',
  'update.reload': 'Reload',
}
