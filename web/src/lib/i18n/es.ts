// The source dictionary: Spanish is the default language and the source of every key.
// `en.ts` must have exactly these keys, or the type check fails.
export const es = {
  'app.name': 'FMRoom',

  'page.login': 'Iniciar sesión',
  'page.acceptInvite': 'Aceptar invitación',
  'page.forgotPassword': 'Recuperar contraseña',
  'page.resetPassword': 'Nueva contraseña',
  'page.channel': 'Canal',
  'page.browse': 'Explorar canales',
  'page.tasks': 'Tareas',
  'page.search': 'Buscar',
  'page.settings': 'Ajustes',
  'page.admin': 'Administración',

  'settings.language': 'Idioma',
  'language.es': 'Español',
  'language.en': 'English',

  'update.ready': 'Hay una nueva versión',
  'update.reload': 'Recargar',
} as const satisfies Record<string, string>

export type Key = keyof typeof es
export type Dictionary = Record<Key, string>
