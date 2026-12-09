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
  'page.notFound': 'Esta página no existe.',
  'page.goHome': 'Ir al inicio',

  'settings.language': 'Idioma',
  'settings.theme': 'Tema',
  'theme.device': 'Como el dispositivo',
  'theme.light': 'Claro',
  'theme.dark': 'Oscuro',
  'language.es': 'Español',
  'language.en': 'English',

  'nav.unread.one': '1 mensaje sin leer',
  'nav.unread.other': '{count} mensajes sin leer',
  'nav.mentions.one': '1 mención',
  'nav.mentions.other': '{count} menciones',
  'nav.muted': 'Silenciado',
  'nav.mutedMentions': 'Tienes menciones aquí',
  'nav.private': 'Privado',

  'common.close': 'Cerrar',
  'common.dismiss': 'Descartar',
  'common.loading': 'Cargando…',
  'common.selectPlaceholder': 'Elige una opción',

  'update.ready': 'Hay una nueva versión',
  'update.reload': 'Recargar',
} as const satisfies Record<string, string>

export type Key = keyof typeof es
export type Dictionary = Record<Key, string>
