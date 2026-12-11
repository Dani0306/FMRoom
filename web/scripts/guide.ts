// The team's quick guide (docs/guide/): screenshots of the real app on the local stack, then one
// A4 PDF printed by the installed Chrome. Everything in the pictures is invented.
//
//   supabase db reset          # a clean local database: no test leftovers in the pictures
//   npm run dev                # the app at http://localhost:5173
//   node scripts/guide.ts      # from web/: screens, then docs/guide/FMRoom-guia.pdf
//   node scripts/guide.ts pdf  # the PDF again from the screens already taken (guide.html)
//
// Local only: it renames the seeded people and adds invented channels and messages. Run
// `supabase db reset` afterwards to put the seed back.
import { chromium, type Locator, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { API_URL, DEFAULT_PASSWORD, PUBLISHABLE_KEY, sql, tokenFor } from '../e2e/local-stack.ts'

const APP = 'http://localhost:5173'
const OUT = new URL('../../docs/guide/', import.meta.url)
const SCREENS = new URL('screens/', OUT)
const PHONE = { width: 390, height: 844 }

// ---------------------------------------------------------------- Invented data

async function api(path: string, token: string, body: unknown) {
  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`)
  return response.headers.get('content-type')?.includes('json') ? response.json() : null
}

async function createPerson(username: string, displayName: string) {
  const ana = await tokenFor('ana@users.fmroom.invalid')
  const response = await fetch(`${API_URL}/functions/v1/create-member`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ana}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, display_name: displayName, role: 'member' }),
  })
  if (!response.ok) throw new Error(`create-member: ${response.status}`)
  return ((await response.json()) as { id: string }).id
}

/** Signs in with the default password, chooses one, and finishes setting up. */
async function activate(username: string, password: string) {
  const token = await tokenFor(`${username}@users.fmroom.invalid`, DEFAULT_PASSWORD)
  const headers = { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  await fetch(`${API_URL}/auth/v1/user`, { method: 'PUT', headers, body: JSON.stringify({ password }) })
  await fetch(`${API_URL}/rest/v1/rpc/finish_setup`, { method: 'POST', headers, body: '{}' })
}

async function send(token: string, channelId: string, body: string) {
  await api('/rest/v1/rpc/send_message', token, { p_id: crypto.randomUUID(), p_channel_id: channelId, p_body: body })
}

async function setUp() {
  // Fuller names for the seeded people, and their areas.
  await sql(`
    update public.profiles set display_name = 'Ana Restrepo' where username = 'ana';
    update public.profiles set display_name = 'Beto Marín' where username = 'beto';
    update public.profiles set display_name = 'Carolina Gómez' where username = 'caro';
    insert into public.profile_areas select p.id, a.id from public.profiles p, public.areas a
      where (p.username = 'ana' and a.name = 'Gerencia') or (p.username = 'beto' and a.name = 'Producción')
         or (p.username = 'caro' and a.name in ('Marketing', 'Diseño'))
    on conflict do nothing;`)
  // Laura is about to sign in for the first time; Valentina and Mateo are already in.
  await createPerson('laura.gomez', 'Laura Gómez')
  for (const [username, name] of [['valentina.cruz', 'Valentina Cruz'], ['mateo.salazar', 'Mateo Salazar']] as const) {
    await createPerson(username, name)
    await activate(username, 'guia-local-2026')
  }

  const ana = await tokenFor('ana@users.fmroom.invalid')
  const caro = await tokenFor('caro@users.fmroom.invalid')
  const general = (await sql(`select id from public.channels where name = 'general'`)).trim()
  await send(caro, general, 'Mañana grabamos el video de «Luna Nueva» a las 3 pm en el estudio.')
  await send(ana, general, 'Perfecto. ¿Alguien confirma la locación para el sábado?')

  // Two public channels Beto is not in yet, for Explorar canales.
  for (const [name, topic] of [
    ['lanzamientos', 'Fechas y planes de cada lanzamiento'],
    ['marketing', 'Campañas, redes y prensa'],
  ]) {
    const id = crypto.randomUUID()
    await fetch(`${API_URL}/rest/v1/channels`, {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${caro}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, kind: 'public', name, topic }),
    })
    await send(caro, id, 'Aquí va todo lo de este tema.')
  }
}

// ---------------------------------------------------------------- Screens

/** An ember ring around what to tap, drawn into the page only for the picture. */
async function ring(target: Locator) {
  await target.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const mark = document.createElement('div')
    mark.dataset.guideRing = ''
    Object.assign(mark.style, {
      position: 'fixed',
      left: `${box.left - 5}px`,
      top: `${box.top - 5}px`,
      width: `${box.width + 10}px`,
      height: `${box.height + 10}px`,
      border: '3px solid #ff5a11',
      borderRadius: '10px',
      zIndex: '2147483647',
      pointerEvents: 'none',
    })
    document.body.append(mark)
  })
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(500)
  await page.screenshot({ path: new URL(`${name}.png`, SCREENS).pathname })
  await page.evaluate(() => document.querySelectorAll('[data-guide-ring]').forEach((mark) => mark.remove()))
}

async function signIn(page: Page, username: string, password: string, next = '/') {
  await page.goto(`/login?redirect=${encodeURIComponent(next)}`)
  await page.getByLabel('Usuario').fill(username)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

async function screens() {
  mkdirSync(SCREENS, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome' })
  const context = () =>
    browser.newContext({ baseURL: APP, viewport: PHONE, deviceScaleFactor: 2, locale: 'es-CO', timezoneId: 'America/Bogota', colorScheme: 'light' })

  // 1. Sign in: username and the temporary password.
  const laura = await (await context()).newPage()
  await laura.goto('/login')
  await laura.getByLabel('Usuario').fill('laura.gomez')
  await laura.getByLabel('Contraseña').fill(DEFAULT_PASSWORD)
  await ring(laura.getByRole('button', { name: 'Entrar' }))
  await shot(laura, 'login')

  // 2. Choose a password of one's own.
  await laura.getByRole('button', { name: 'Entrar' }).click()
  await laura.getByRole('heading', { name: 'Elige tu contraseña' }).waitFor()
  await laura.getByLabel('Contraseña nueva').fill('una-clave-solo-mia')
  await ring(laura.getByRole('button', { name: 'Guardar y entrar' }))
  await shot(laura, 'password')

  // The rest as Beto, a member.
  const beto = await (await context()).newPage()
  await signIn(beto, 'beto', 'fmroom-local', '/channels')
  await beto.getByRole('link', { name: /^general/ }).waitFor()

  // 3. Notifications, in Settings.
  await beto.goto('/settings')
  const push = beto.getByRole('switch', { name: 'Recibir notificaciones aquí' })
  await push.scrollIntoViewIfNeeded()
  await beto.getByRole('heading', { name: 'Notificaciones en este dispositivo' }).evaluate((heading) => heading.scrollIntoView({ block: 'start' }))
  await ring(push)
  await shot(beto, 'notifications')

  // 4. Join a channel from Explorar canales.
  await beto.goto('/browse')
  const join = beto.getByRole('listitem').filter({ hasText: 'lanzamientos' }).getByRole('button', { name: 'Unirse' })
  await join.waitFor()
  await ring(join)
  await shot(beto, 'browse')

  // 5. Create a channel: "+" beside Canales.
  await beto.goto('/channels')
  const create = beto.getByRole('button', { name: 'Crear canal' })
  await ring(create)
  await shot(beto, 'channels')
  await create.click()
  const dialog = beto.getByRole('dialog', { name: 'Crear un canal' })
  await dialog.getByLabel('Nombre').fill('eventos')
  await dialog.getByLabel('Tema (opcional)').fill('Conciertos, fechas y logística')
  await ring(dialog.getByRole('button', { name: 'Crear canal' }))
  await shot(beto, 'create-channel')
  await beto.keyboard.press('Escape')

  // 6. A direct message: "+" beside Mensajes directos.
  await beto.getByRole('button', { name: 'Nuevo mensaje directo' }).click()
  const dm = beto.getByRole('dialog', { name: 'Nuevo mensaje directo' })
  await dm.getByLabel('Buscar personas').fill('Vale')
  const valentina = dm.getByRole('button', { name: /Valentina Cruz/ })
  await valentina.waitFor()
  await ring(valentina)
  await shot(beto, 'dm')
  await beto.keyboard.press('Escape')

  // 7. Photos, files and voice notes: the paperclip's menu and the microphone.
  await beto.goto('/c/' + (await sql(`select id from public.channels where name = 'general'`)).trim())
  const field = beto.getByRole('textbox', { name: 'Escribe un mensaje' })
  await field.waitFor()
  await beto.getByRole('button', { name: 'Adjuntar archivos' }).click()
  await beto.getByRole('menu').waitFor()
  await ring(beto.getByRole('menu'))
  await ring(beto.getByRole('button', { name: 'Grabar nota de voz' }))
  await shot(beto, 'attach')
  await beto.keyboard.press('Escape')

  // 8. A task from a message: its "…", then Crear tarea.
  const message = beto.getByRole('listitem').filter({ hasText: 'Mañana grabamos el video' })
  await message.hover()
  await message.getByRole('button', { name: 'Acciones del mensaje' }).click()
  const task = beto.getByRole('menuitem', { name: 'Crear tarea' })
  await task.waitFor()
  await ring(task)
  await shot(beto, 'task-menu')
  await task.click()
  await beto.getByRole('button', { name: 'Crear tarea' }).last().waitFor()
  await ring(beto.getByRole('button', { name: 'Crear tarea' }).last())
  await shot(beto, 'task-form')

  await browser.close()
}

// ---------------------------------------------------------------- The page

const SHARE = '<svg class="glyph" viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>'
const DOTS = '<svg class="glyph" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>'

type Step = { n: number; title: string; text: string; screen: string; focus: string }

// Each step: a title and at most two short lines (the owner's rule): about 80 characters.
const STEPS: Step[] = [
  { n: 3, title: 'Entra', text: 'Usa tu usuario y la contraseña temporal que te dio un administrador.', screen: 'login', focus: '50% 10%' },
  { n: 4, title: 'Elige tu contraseña', text: 'La primera vez, cambia la temporal por una solo tuya y toca «Guardar y entrar».', screen: 'password', focus: '50% 6%' },
  { n: 5, title: 'Activa las notificaciones', text: 'Ajustes → «Recibir notificaciones aquí». En iPhone, desde el ícono.', screen: 'notifications', focus: '50% 34%' },
  { n: 6, title: 'Únete a un canal', text: 'Toca «Explorar canales» y luego «Unirse» en el canal que te interese.', screen: 'browse', focus: '50% 4%' },
  { n: 7, title: 'Crea un canal', text: 'Toca + junto a «Canales», ponle nombre y elige si es público o privado.', screen: 'create-channel', focus: '50% 40%' },
  { n: 8, title: 'Escríbele a alguien', text: 'Toca + junto a «Mensajes directos» y busca a la persona por su nombre.', screen: 'dm', focus: '50% 42%' },
  { n: 9, title: 'Fotos, archivos y voz', text: 'El clip envía fotos, videos o archivos; el micrófono graba una nota de voz.', screen: 'attach', focus: '50% 96%' },
  { n: 10, title: 'Crea una tarea', text: 'En un mensaje toca ⋯ → «Crear tarea»; elige quién la hace y para cuándo.', screen: 'task-menu', focus: '50% 62%' },
]

function card(step: Step) {
  return `<article class="card">
    <h3><span class="n">${step.n}</span>${step.title}</h3>
    <p>${step.text}</p>
    <figure><img src="screens/${step.screen}.png" style="object-position:${step.focus}" alt=""></figure>
  </article>`
}

function page() {
  const source = readFileSync(new URL('../src/components/ui/wordmark-path.ts', import.meta.url), 'utf8')
  const viewBox = /WORDMARK_VIEW_BOX = '([^']+)'/.exec(source)![1]
  const path = /WORDMARK_PATH =\s*'([^']+)'/.exec(source)![1]
  const wordmark = `<svg class="wordmark" viewBox="${viewBox}" role="img" aria-label="FMRoom"><path d="${path}"/></svg>`
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>FMRoom · Guía rápida</title>
<style>
  @page { size: A4; margin: 0 }
  * { box-sizing: border-box; margin: 0; padding: 0 }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact }
  body { font: 10pt/1.35 -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #0b0b0d }
  .sheet { width: 210mm; height: 297mm; padding: 11mm 12mm; display: flex; flex-direction: column; gap: 6mm; page-break-after: always; overflow: hidden }
  .sheet:last-child { page-break-after: auto }
  header { background: #0b0b0d; color: #ece6da; border-radius: 4mm; padding: 6mm 7mm; display: flex; align-items: center; gap: 6mm }
  header img { width: 27mm; height: 27mm }
  .wordmark { height: 9mm; fill: #ece6da; display: block }
  header h1 { font-size: 15pt; font-weight: 600; margin-top: 2.5mm }
  header .sub { color: #9a9ea5; font-size: 9.5pt; margin-top: 1mm }
  .band { display: grid; grid-template-columns: 1fr 1.35fr; gap: 5mm }
  .box p + p { margin-top: 1mm }
  .box { border: 0.3mm solid #e3e0d9; background: #f7f6f3; border-radius: 3mm; padding: 4.5mm 5mm }
  .box h3, .card h3 { font-size: 11pt; font-weight: 700; display: flex; align-items: center; gap: 2.2mm; margin-bottom: 1.5mm }
  .n { flex: none; width: 6.2mm; height: 6.2mm; border-radius: 50%; background: #0b0b0d; color: #ece6da; font-size: 9pt; display: inline-flex; align-items: center; justify-content: center }
  .link { font-size: 13.5pt; font-weight: 700; color: #5a22c2; letter-spacing: 0.1pt; display: block; margin: 1mm 0 1.2mm }
  .muted { color: #656970 }
  .glyph { width: 3.6mm; height: 3.6mm; vertical-align: -0.6mm; fill: none; stroke: #0b0b0d; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
  .glyph circle { fill: #0b0b0d; stroke: none }
  .os { font-weight: 700 }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm 5mm }
  .card { display: flex; flex-direction: column; gap: 1.5mm }
  figure { height: 96mm; border-radius: 3.5mm; overflow: hidden; border: 0.3mm solid #e3e0d9; background: #fff; margin-bottom: 1mm }
  figure img { width: 100%; height: 100%; object-fit: cover; display: block }
  .card p { font-size: 9.3pt; color: #3a3d44; min-height: 2.7em }
  .first figure { height: 112mm }
  .help { display: flex; align-items: center; gap: 5mm; background: #0b0b0d; color: #ece6da; border-radius: 3.5mm; padding: 4.5mm 6mm }
  .help img { width: 16mm; height: 16mm }
  .help h3 { font-size: 11.5pt; margin-bottom: 1mm }
  .help p { color: #ece6da; font-size: 9.5pt }
  .pair { grid-template-columns: repeat(2, calc((100% - 10mm) / 3)); justify-content: center }
  footer { margin-top: auto; display: flex; justify-content: space-between; color: #656970; font-size: 8.5pt }
</style></head><body>
<section class="sheet">
  <header>
    <img src="../../web/scripts/brand/logo-512.webp" alt="Forest Media Récords">
    <div>${wordmark}<h1>Guía rápida para el equipo</h1><p class="sub">El chat privado de Forest Media Récords: canales, mensajes, archivos y tareas.</p></div>
  </header>
  <div class="band">
    <div class="box"><h3><span class="n">1</span>Abre FMRoom</h3>
      <span class="link">room.forestmediarecords.com</span>
      <p class="muted">En Safari (iPhone) o en Chrome (Android).</p></div>
    <div class="box"><h3><span class="n">2</span>Agrégala a tu pantalla de inicio</h3>
      <p><span class="os">iPhone:</span> Safari → ${SHARE} Compartir → «Agregar a inicio».</p>
      <p><span class="os">Android:</span> Chrome → ${DOTS} → «Instalar app».</p></div>
  </div>
  <div class="grid first">${STEPS.slice(0, 3).map(card).join('')}</div>
  <aside class="help">
    <img src="../../web/scripts/brand/logo-512.webp" alt="">
    <div><h3>¿Algo no funciona?</h3><p>Si olvidaste tu contraseña o no puedes entrar, escríbele a un administrador de FMR.</p></div>
  </aside>
  <footer><span>FMRoom · Forest Media Récords</span><span>1 / 2</span></footer>
</section>
<section class="sheet">
  <div class="grid">${STEPS.slice(3, 6).map(card).join('')}</div>
  <div class="grid pair">${STEPS.slice(6).map(card).join('')}</div>
  <footer><span>FMRoom · Forest Media Récords</span><span>2 / 2</span></footer>
</section>
</body></html>`
}

// ---------------------------------------------------------------- The PDF

async function pdf() {
  writeFileSync(new URL('guide.html', OUT), page())
  const browser = await chromium.launch({ channel: 'chrome' })
  const tab = await browser.newPage()
  await tab.goto(new URL('guide.html', OUT).href)
  await tab.waitForLoadState('networkidle')
  await tab.pdf({ path: new URL('FMRoom-guia.pdf', OUT).pathname, format: 'A4', printBackground: true, preferCSSPageSize: true })
  await browser.close()
}

// No argument: invented data, screens, PDF. `screens`: the first two. `pdf`: the PDF alone.
const step = process.argv[2]
if (step !== 'pdf') {
  await setUp()
  await screens()
}
if (step !== 'screens') {
  await pdf()
  const pages = execFileSync('pdfinfo', [new URL('FMRoom-guia.pdf', OUT).pathname], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)?.[1]
  console.log(`docs/guide/FMRoom-guia.pdf: ${pages} page(s)`)
}
