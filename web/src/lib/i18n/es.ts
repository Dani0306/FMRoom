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

  'auth.email': 'Correo',
  'auth.password': 'Contraseña',
  'auth.submit': 'Entrar',
  'auth.forgot': '¿Olvidaste tu contraseña?',
  'auth.emailMissing': 'Escribe tu correo.',
  'auth.passwordMissing': 'Escribe tu contraseña.',
  'auth.error.invalid': 'El correo o la contraseña no son correctos.',
  'auth.error.network': 'No hay conexión. Revisa tu internet e inténtalo de nuevo.',
  'auth.error.rateLimit': 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.',
  'auth.error.removed': 'Tu acceso a FMRoom fue retirado.',
  'auth.error.unknown': 'No se pudo iniciar sesión. Inténtalo de nuevo.',

  'settings.account': 'Cuenta',
  'settings.signedInAs': 'Sesión iniciada como {email}',
  'settings.signOut': 'Cerrar sesión',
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
