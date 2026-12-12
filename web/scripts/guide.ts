// The team's quick guide (docs/guide/): screenshots of the real app on the local stack, then one
// A4 PDF printed by the installed Chrome. The people in the pictures carry FMR's real usernames (the
// owner's choice, 2026-12-12); their channels and messages are invented.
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
  const ana = await tokenFor('andrea.daza@users.fmroom.invalid')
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
  // The seeded people become FMR's: their sign-in address (kept in step with the profile by A1's
  // trigger), username, name and areas. Local only; `supabase db reset` puts the seed back.
  await sql(`
    update auth.users set email = 'andrea.daza@users.fmroom.invalid' where email = 'ana@users.fmroom.invalid';
    update auth.users set email = 'jose.chaverra@users.fmroom.invalid' where email = 'beto@users.fmroom.invalid';
    update auth.users set email = 'juan.maldonado@users.fmroom.invalid' where email = 'caro@users.fmroom.invalid';
    update public.profiles set username = 'andrea.daza', display_name = 'Andrea Daza' where username = 'ana';
    update public.profiles set username = 'jose.chaverra', display_name = 'José Chaverra' where username = 'beto';
    update public.profiles set username = 'juan.maldonado', display_name = 'Juan Maldonado' where username = 'caro';
    insert into public.profile_areas select p.id, a.id from public.profiles p, public.areas a
      where (p.username = 'andrea.daza' and a.name = 'Gerencia') or (p.username = 'jose.chaverra' and a.name = 'Producción')
         or (p.username = 'juan.maldonado' and a.name in ('Marketing', 'Diseño'))
    on conflict do nothing;`)
  // Luis is about to sign in for the first time; Leonardo and Nicolás are already in.
  await createPerson('luis.lentino', 'Luis Lentino')
  for (const [username, name] of [['leonardo.lugo', 'Leonardo Lugo'], ['nicolas.lozano', 'Nicolás Lozano']] as const) {
    await createPerson(username, name)
    await activate(username, 'guia-local-2026')
  }

  const ana = await tokenFor('andrea.daza@users.fmroom.invalid')
  const caro = await tokenFor('juan.maldonado@users.fmroom.invalid')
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
  const luis = await (await context()).newPage()
  await luis.goto('/login')
  await luis.getByLabel('Usuario').fill('luis.lentino')
  await luis.getByLabel('Contraseña').fill(DEFAULT_PASSWORD)
  await ring(luis.getByRole('button', { name: 'Entrar' }))
  await shot(luis, 'login')

  // 2. Choose a password of one's own.
  await luis.getByRole('button', { name: 'Entrar' }).click()
  await luis.getByRole('heading', { name: 'Elige tu contraseña' }).waitFor()
  await luis.getByLabel('Contraseña nueva').fill('una-clave-solo-mia')
  await ring(luis.getByRole('button', { name: 'Guardar y entrar' }))
  await shot(luis, 'password')

  // The rest as Beto, a member.
  const beto = await (await context()).newPage()
  await signIn(beto, 'jose.chaverra', 'fmroom-local', '/channels')
  await beto.getByRole('link', { name: /^general/ }).waitFor()

  // 3. Notifications, in Settings.
  await beto.goto('/settings')
  const push = beto.getByRole('switch', { name: 'Recibir notificaciones aquí' })
  await push.scrollIntoViewIfNeeded()
  await beto.getByRole('heading', { name: 'Notificaciones en este dispositivo' }).evaluate((heading) => heading.scrollIntoView({ block: 'start' }))
  await ring(push)
  await shot(beto, 'notifications')

  // 5. Create a channel: "+" beside Canales.
  await beto.goto('/channels')
  const create = beto.getByRole('button', { name: 'Crear canal' })
  await ring(create)
  await shot(beto, 'channels')
  await create.click()
  const dialog = beto.getByRole('dialog', { name: 'Crear un canal' })
  await dialog.getByLabel('Nombre').fill('FMR eventos')
  await dialog.getByLabel('Tema (opcional)').fill('Conciertos, fechas y logística')
  await ring(dialog.getByRole('button', { name: 'Crear canal' }))
  await shot(beto, 'create-channel')
  await beto.keyboard.press('Escape')

  await browser.close()
}

// ---------------------------------------------------------------- The page

const DOTS = '<svg class="glyph" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>'

/** A ring over a picture, in percent of the picture: what to press. */
type Ring = { x: number; y: number; w: number; h: number }
type Step = { n: number; text: string; screen: string; focus: string; size?: [number, number]; rings?: Ring[] }

// The default password goes only into the copy for the team, never into the repo (CLAUDE.md: it is a
// secret, and the repository is public): `FMROOM_GUIDE_PASSWORD=… node scripts/guide.ts pdf` writes
// FMRoom-guia-equipo.pdf, which .gitignore keeps out. Without it, the guide names no password.
const PASSWORD = process.env.FMROOM_GUIDE_PASSWORD ?? ''
const SUFFIX = PASSWORD ? '-equipo' : ''

// The owner's rule (2026-12-12): one line of text per step, at most two pages, in Spanish.
// Steps 2–4 are the owner's own iPhone screenshots (screens/ios-*.png); the rest are taken here.
// At least six words a step, one line each (the owner, 2026-12-12).
const IPHONE: Step[] = [
  { n: 2, text: 'Presiona la barra y toca «Compartir».', screen: 'ios-share', focus: '50% 50%', size: [700, 1514],
    rings: [{ x: 18, y: 88.4, w: 64, h: 5.8 }, { x: 22, y: 44.3, w: 55.5, h: 4.8 }] },
  { n: 3, text: 'Toca «Agregar a pantalla de inicio».', screen: 'ios-home-screen', focus: '50% 50%', size: [700, 1514],
    rings: [{ x: 6, y: 68.5, w: 88, h: 5 }] },
  { n: 4, text: 'Abre FMRoom desde su ícono en inicio.', screen: 'ios-icon', focus: '50% 50%', size: [669, 1415],
    rings: [{ x: 54, y: 31, w: 32, h: 19.5 }] },
]
const STEPS: Step[] = [
  {
    n: 5,
    text: PASSWORD ? `Entra con tu usuario y la clave <b>${PASSWORD}</b>` : 'Entra con tu usuario y la clave temporal.',
    screen: 'login',
    focus: '50% 10%',
  },
  { n: 6, text: 'Cambia la clave temporal por una propia.', screen: 'password', focus: '50% 6%' },
  { n: 7, text: 'En Ajustes, activa «Recibir notificaciones aquí».', screen: 'notifications', focus: '50% 34%' },
  { n: 8, text: 'Toca + junto a «Canales» para crear uno.', screen: 'create-channel', focus: '50% 62%' },
]

function card(step: Step) {
  // A picture shown whole carries its rings, placed over it in percent of its own size.
  const picture = step.size
    ? `<div class="shot" style="aspect-ratio:${step.size[0]}/${step.size[1]}"><img src="screens/${step.screen}.png" alt="">${(step.rings ?? [])
        .map((r) => `<span class="ring" style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%"></span>`)
        .join('')}</div>`
    : `<img src="screens/${step.screen}.png" style="object-position:${step.focus}" alt="">`
  return `<article class="card">
    <figure>${picture}</figure>
    <p><span class="n">${step.n}</span>${step.text}</p>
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
  .sheet { width: 210mm; height: 297mm; padding: 11mm 12mm; display: flex; flex-direction: column; gap: 5mm; page-break-after: always; overflow: hidden }
  .sheet:last-child { page-break-after: auto }
  header { background: #0b0b0d; color: #ece6da; border-radius: 4mm; padding: 5.5mm 7mm; display: flex; align-items: center; gap: 6mm }
  header img { width: 24mm; height: 24mm }
  .wordmark { height: 8.5mm; fill: #ece6da; display: block }
  header h1 { font-size: 14pt; font-weight: 600; margin-top: 2mm }
  header .why { color: #c9c4b9; font-size: 9.5pt; margin-top: 1mm; white-space: nowrap }
  .n { flex: none; width: 6mm; height: 6mm; border-radius: 50%; background: #0b0b0d; color: #ece6da; font-size: 8.8pt; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; margin-right: 2mm }
  .line { display: flex; align-items: center; font-size: 10pt; white-space: nowrap }
  .link { font-size: 12.5pt; font-weight: 700; color: #5a22c2; margin: 0 1.2mm }
  .glyph { width: 3.6mm; height: 3.6mm; vertical-align: -0.6mm; fill: none; stroke: #0b0b0d; stroke-width: 2 }
  .glyph circle { fill: #0b0b0d; stroke: none }
  .overview { display: flex; flex-direction: column; gap: 2mm }
  .overview figure { height: 88mm; border-radius: 3mm; overflow: hidden; border: 0.3mm solid #e3e0d9 }
  .overview img { width: 100%; height: 100%; object-fit: cover; object-position: 0 0; display: block }
  .caption { font-size: 9.5pt; color: #3a3d44; white-space: nowrap }
  .box { border: 0.3mm solid #e3e0d9; background: #f7f6f3; border-radius: 3mm; padding: 3.5mm 4.5mm; display: flex; flex-direction: column; gap: 2mm }
  .label { font-size: 10.5pt; font-weight: 700 }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm }
  .card { display: flex; flex-direction: column; gap: 2mm; min-width: 0 }
  .card figure { height: 72mm; border-radius: 3mm; overflow: hidden; border: 0.3mm solid #e3e0d9; background: #fff }
  .iphone .card figure { height: 96mm; background: #f7f6f3 }
  .iphone .card figure { display: flex; justify-content: center }
  .shot { position: relative; height: 100% }
  .shot img { width: 100%; height: 100%; object-fit: fill }
  .ring { position: absolute; border: 0.7mm solid #ff5a11; border-radius: 2.2mm; box-shadow: 0 0 0 0.4mm rgba(255, 255, 255, 0.85) }
  .card p b { color: #0b0b0d; margin-left: 1mm }
  .pair { grid-template-columns: repeat(2, 1fr); gap: 7mm }
  .pair .card figure { height: 112mm }
  .card img { width: 100%; height: 100%; object-fit: cover; display: block }
  .card p { display: flex; align-items: center; font-size: 8.8pt; color: #3a3d44; white-space: nowrap }
  .help { display: flex; align-items: center; gap: 4mm; background: #0b0b0d; color: #ece6da; border-radius: 3mm; padding: 3.5mm 5mm; font-size: 9.8pt; white-space: nowrap }
  .help img { width: 10mm; height: 10mm }
  footer { margin-top: auto; display: flex; justify-content: space-between; color: #656970; font-size: 8.5pt }
</style></head><body>
<section class="sheet">
  <header>
    <img src="../../web/scripts/brand/logo-512.webp" alt="Forest Media Récords">
    <div>${wordmark}<h1>Guía rápida para el equipo</h1>
      <p class="why">Comunicación, archivos y tareas en un solo lugar: más orden, menos tiempo perdido.</p></div>
  </header>
  <div class="overview">
    <figure><img src="screens/overview.png" alt="FMRoom con los canales de FMR"></figure>
    <p class="caption">Así se ve: un canal por tema o área, cada uno con sus mensajes, archivos y tareas.</p>
  </div>
  <div class="box">
    <p class="line"><span class="n">1</span>Abre<span class="link">room.forestmediarecords.com</span>en Safari (iPhone) o Chrome (Android).</p>
    <p class="line muted">En Android, para instalarla: Chrome → ${DOTS} → «Instalar app». En iPhone:</p>
  </div>
  <div class="grid iphone">${IPHONE.map(card).join('')}</div>
  <footer><span>FMRoom · Forest Media Récords</span><span>1 / 2</span></footer>
</section>
<section class="sheet">
  <div class="grid pair">${STEPS.slice(0, 2).map(card).join('')}</div>
  <div class="grid pair">${STEPS.slice(2).map(card).join('')}</div>
  <aside class="help"><img src="../../web/scripts/brand/logo-512.webp" alt="">¿No puedes entrar u olvidaste tu clave? Escríbele a un administrador de FMR.</aside>
  <footer><span>FMRoom · Forest Media Récords</span><span>2 / 2</span></footer>
</section>
</body></html>`
}

// ---------------------------------------------------------------- The PDF

async function pdf() {
  writeFileSync(new URL(`guide${SUFFIX}.html`, OUT), page())
  const browser = await chromium.launch({ channel: 'chrome' })
  const tab = await browser.newPage()
  await tab.goto(new URL(`guide${SUFFIX}.html`, OUT).href)
  await tab.waitForLoadState('networkidle')
  await tab.pdf({ path: new URL(`FMRoom-guia${SUFFIX}.pdf`, OUT).pathname, format: 'A4', printBackground: true, preferCSSPageSize: true })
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
  const pages = execFileSync('pdfinfo', [new URL(`FMRoom-guia${SUFFIX}.pdf`, OUT).pathname], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)?.[1]
  console.log(`docs/guide/FMRoom-guia${SUFFIX}.pdf: ${pages} page(s)`)
}
