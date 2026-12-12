// The design system, shown for review. Development only: the route imports this file only
// when import.meta.env.DEV is true, so it never reaches a production chunk. Its labels are
// for the developer and the owner reviewing it, not for the people of FMR, so they are not
// in the dictionaries.
import {
  AtSign,
  Bell,
  BellOff,
  Check,
  Copy,
  DoorOpen,
  Ellipsis,
  ListChecks,
  UserPlus,
  SmilePlus,
  Hash,
  ListTodo,
  Lock,
  LockKeyhole,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  Trash2,
  TriangleAlert,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Avatar } from '@/components/ui/Avatar.tsx'
import { Badge } from '@/components/ui/Badge.tsx'
import { Button } from '@/components/ui/Button.tsx'
import { Checkbox } from '@/components/ui/Checkbox.tsx'
import { Dialog } from '@/components/ui/Dialog.tsx'
import { EmptyState } from '@/components/ui/EmptyState.tsx'
import { Field } from '@/components/ui/Field.tsx'
import { Icon } from '@/components/ui/Icon.tsx'
import { IconButton } from '@/components/ui/IconButton.tsx'
import { Input } from '@/components/ui/Input.tsx'
import { InlineAlert } from '@/components/ui/InlineAlert.tsx'
import { Mark } from '@/components/ui/Mark.tsx'
import { Mention } from '@/components/ui/Mention.tsx'
import { Lightbox } from '@/components/ui/Lightbox.tsx'
import { Highlight } from '@/components/ui/Highlight.tsx'
import { Menu } from '@/components/ui/Menu.tsx'
import { NavItem } from '@/components/ui/NavItem.tsx'
import { Popover } from '@/components/ui/Popover.tsx'
import { RadioGroup } from '@/components/ui/RadioGroup.tsx'
import { Select } from '@/components/ui/Select.tsx'
import { Sheet } from '@/components/ui/Sheet.tsx'
import { Skeleton } from '@/components/ui/Skeleton.tsx'
import { Switch } from '@/components/ui/Switch.tsx'
import { Tabs } from '@/components/ui/Tabs.tsx'
import { Textarea } from '@/components/ui/Textarea.tsx'
import { showToast } from '@/components/ui/toast-manager.ts'
import { Tooltip } from '@/components/ui/Tooltip.tsx'
import { Vinyl } from '@/components/ui/Vinyl.tsx'
import { Wordmark } from '@/components/ui/Wordmark.tsx'
import { contrast } from '@/lib/contrast.ts'
import { Notice } from '@/features/messages/components/Notice.tsx'
import { Reactions } from '@/features/messages/components/Reactions.tsx'

export default function Showcase() {
  return (
    <div className="min-h-dvh bg-surface-soft">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-divider bg-surface px-4 py-3 md:px-6">
        <Mark />
        <p className="text-small text-muted">Design system · development only · both themes side by side</p>
      </header>
      <div className="grid md:grid-cols-2">
        <ThemePanel theme="light" />
        <ThemePanel theme="dark" />
      </div>
    </div>
  )
}

function ThemePanel({ theme }: { theme: 'light' | 'dark' }) {
  return (
    <div data-theme={theme} className="min-w-0 border-divider bg-surface text-text md:border-r md:last:border-r-0">
      <div className="flex flex-col gap-10 px-4 py-8 md:px-6">
        <h1 className="text-heading font-semibold">{theme === 'light' ? 'Light' : 'Dark'}</h1>
        <Colors />
        <Type />
        <Shape />
        <Buttons />
        <Forms />
        <Brand />
        <Display />
        <SidebarRows />
        <Overlays />
        <Sample />
      </div>
    </div>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 border-b border-divider pb-2">
        <h2 className="text-title font-semibold">{title}</h2>
        {note ? <p className="text-small text-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  )
}

// --- Colors ---------------------------------------------------------------

type Swatch = { role: string; use: string; on: string; min: number }

const SWATCHES: Swatch[] = [
  { role: 'surface', use: 'Ground', on: 'text', min: 4.5 },
  { role: 'surface-soft', use: 'Soft ground, panels', on: 'text-muted', min: 4.5 },
  { role: 'surface-raised', use: 'Menus, dialogs, sheets', on: 'text', min: 4.5 },
  { role: 'surface-hover', use: 'Hovered row', on: 'text-muted', min: 4.5 },
  { role: 'surface-selected', use: 'Selected row', on: 'action', min: 4.5 },
  { role: 'action', use: 'Buttons, links, focus', on: 'on-action', min: 4.5 },
  { role: 'attention', use: 'Mentions, live, due today', on: 'on-attention', min: 4.5 },
  { role: 'danger', use: 'Errors, overdue, delete', on: 'on-danger', min: 4.5 },
  { role: 'border', use: 'Control borders', on: 'surface', min: 3 },
  { role: 'shell', use: 'Sidebar, in the page\'s theme', on: 'text', min: 4.5 },
]

/** Reads the panel's own resolved tokens, so the numbers are the CSS, not a copy of it. */
function useTokens(names: string[]) {
  const ref = useRef<HTMLDivElement>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const key = names.join()
  useLayoutEffect(() => {
    if (!ref.current) return
    const style = getComputedStyle(ref.current)
    setValues(Object.fromEntries(key.split(',').map((name) => [name, style.getPropertyValue(`--${name}`).trim()])))
  }, [key])
  return [ref, values] as const
}

function Colors() {
  const names = [...new Set(SWATCHES.flatMap((s) => [s.role, s.on]).concat('text-muted', 'surface'))]
  const [ref, tokens] = useTokens(names)
  return (
    <Section title="Color" note="Purple acts, ember asks for attention, cherry warns. Each pair's contrast is measured live.">
      <div ref={ref} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {SWATCHES.map((swatch) => {
          const bg = tokens[swatch.role]
          const fg = tokens[swatch.on]
          const ratio = bg && fg ? contrast(bg, fg) : null
          return (
            <div key={swatch.role} className="flex overflow-hidden rounded-control border border-divider">
              <div
                className="flex w-16 shrink-0 items-center justify-center text-small font-semibold"
                style={{ backgroundColor: `var(--${swatch.role})`, color: `var(--${swatch.on})` }}
              >
                Aa
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
                <span className="text-small font-semibold">{swatch.use}</span>
                <span className="truncate text-caption text-muted">
                  --{swatch.role} {bg}
                </span>
                <span className="text-caption tabular-nums">
                  {ratio ? (
                    <>
                      {swatch.on} {ratio.toFixed(2)}:1 <Icon icon={ratio >= swatch.min ? Check : X} size="sm" className="inline" label={ratio >= swatch.min ? 'passes' : 'fails'} />
                    </>
                  ) : null}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </Section>
  )
}

// --- Type, shape, motion --------------------------------------------------

function Type() {
  const steps = [
    ['text-heading font-semibold', 'Heading 22/28', 'Producción · semana 49'],
    ['text-title font-semibold', 'Title 18/24', '# masters-final'],
    ['text-body', 'Body 16/24', 'Master listo, revisa el minuto 2 antes de subirlo.'],
    ['text-small text-muted', 'Small 14/20', 'Ana · editado'],
    ['text-caption text-muted tabular-nums', 'Caption 12/16', '9:41 · 03 dic'],
  ] as const
  return (
    <Section title="Type" note="The device's own typeface. Inputs never under 16 px. Times and counts in tabular figures.">
      <div className="flex flex-col gap-3">
        {steps.map(([cls, name, sample]) => (
          <div key={name} className="flex flex-col gap-0.5">
            <span className="text-caption text-muted">{name}</span>
            <span className={cls}>{sample}</span>
          </div>
        ))}
      </div>
    </Section>
  )
}

function Shape() {
  return (
    <Section title="Shape, depth, motion" note="3 px corners on controls, 6 px on floating surfaces. One shadow, only for what floats.">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col items-center gap-1">
          <div className="size-16 rounded-control border border-border bg-surface-soft" />
          <span className="text-caption text-muted">control 3 px</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="size-16 rounded-overlay border border-divider bg-surface-raised shadow-overlay" />
          <span className="text-caption text-muted">overlay 6 px + shadow</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="size-16 rounded-full bg-surface-pressed" />
          <span className="text-caption text-muted">round: avatars, counts</span>
        </div>
      </div>
    </Section>
  )
}

// --- Components -----------------------------------------------------------

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-caption text-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

function Buttons() {
  return (
    <Section title="Buttons" note="One primary action per screen. Every target is at least 44 px, even when drawn at 36.">
      <Row label="Variants">
        <Button>Enviar</Button>
        <Button variant="secondary">Cancelar</Button>
        <Button variant="ghost">Más tarde</Button>
        <Button variant="danger" icon={Trash2}>
          Eliminar
        </Button>
      </Row>
      <Row label="Small, loading, disabled">
        <Button size="sm" icon={Plus}>
          Nuevo canal
        </Button>
        <Button loading>Enviando</Button>
        <Button disabled>No disponible</Button>
        <Button variant="secondary" disabled>
          No disponible
        </Button>
      </Row>
      <Row label="Icon buttons (each with a label for screen readers; tooltip on hover)">
        <Tooltip label="Buscar">
          <IconButton icon={Search} label="Buscar" />
        </Tooltip>
        <Tooltip label="Miembros">
          <IconButton icon={Users} label="Miembros" variant="secondary" />
        </Tooltip>
        <IconButton icon={Send} label="Enviar" variant="primary" />
        <IconButton icon={Ellipsis} label="Más acciones" size="sm" />
        <IconButton icon={Trash2} label="Eliminar" variant="danger" size="sm" />
      </Row>
    </Section>
  )
}

function Forms() {
  const [channelKind, setChannelKind] = useState('public')
  return (
    <Section title="Form controls" note="Label above, hint or error below. A message about the whole form is an InlineAlert. The error names the problem and the way out.">
      <div className="flex flex-col gap-4">
        <Field label="Correo">
          <Input type="email" icon={UserRound} placeholder="beto@fmroom.test" />
        </Field>
        <Field label="Contraseña">
          <Input type="password" icon={LockKeyhole} defaultValue="fmroom-local" />
        </Field>
        <Field label="Nombre del canal" hint="Hasta 50 caracteres.">
          <Input placeholder="masters-final" />
        </Field>
        <Field label="Nombre de usuario" error="Ese nombre ya está en uso. Prueba con otro.">
          <Input defaultValue="ana" />
        </Field>
        <Field label="Tema del canal">
          <Textarea placeholder="De qué se habla aquí" />
        </Field>
        <Field label="Notificaciones">
          <Select
            defaultValue="mentions"
            options={[
              { value: 'all', label: 'Todos los mensajes' },
              { value: 'mentions', label: 'Solo menciones' },
              { value: 'none', label: 'Silenciado' },
            ]}
          />
        </Field>
        <RadioGroup
          label="Tipo de canal"
          orientation="horizontal"
          value={channelKind}
          onValueChange={setChannelKind}
          options={[
            { value: 'public', label: 'Público' },
            { value: 'private', label: 'Privado' },
          ]}
        />
        <Checkbox label="Crear también una tarea" defaultChecked />
        <Checkbox label="No disponible" disabled />
        <Switch label="Notificaciones en este dispositivo" defaultChecked />
        <InlineAlert>El correo o la contraseña no son correctos.</InlineAlert>
        <InlineAlert tone="neutral">Te enviamos un enlace si el correo está registrado.</InlineAlert>
      </div>
    </Section>
  )
}

function Display() {
  return (
    <Section title="Badges, avatars, placeholders" note="A dot or a count always carries a word for screen readers: color is never the only signal.">
      <Row label="Badges">
        <Badge kind="count" count={3} label="3 mensajes sin leer" />
        <Badge kind="count" count={128} label="128 mensajes sin leer" />
        <Badge kind="count" tone="attention" count={1} label="1 mención" />
        <Badge kind="dot" tone="neutral" label="Menciones en un canal silenciado" />
        <Badge tone="danger">Vencida</Badge>
        <Badge>Editado</Badge>
      </Row>
      <Row label="Mentions: anyone's is a quiet tint; yours is ember, because it asks for you">
        <p className="text-body">
          <Mention username="caro" /> y <Mention username="beto" self /> revisen el minuto 2.
        </p>
      </Row>
      <Row label="Highlight: what a search matched, a tint and a heavier weight (O5)">
        <p className="text-body">
          <Highlight
            parts={[
              { text: 'La ', match: false },
              { text: 'canc', match: true },
              { text: 'ión nueva está lista para el ', match: false },
              { text: 'master', match: true },
            ]}
          />
        </p>
      </Row>
      <Row label="Notices: the database's quiet lines when someone changes a task (O7) or the members (C6); no actions">
        <ul className="w-full">
          <Notice icon={ListChecks} text="Beto marcó «Master final» como hecha" time="9:44" />
          <Notice icon={UserPlus} text="Ana agregó a Caro al canal" time="9:45" />
          <Notice icon={DoorOpen} text="Caro salió del canal" time="9:46" />
        </ul>
      </Row>
      <Row label="Reactions: a chip per emoji with its count, mine pressed with a stronger border (M9)">
        <Reactions
          reactions={[
            { emoji: 'thumbs_up', users: ['me', 'beto'] },
            { emoji: 'fire', users: ['caro'] },
            { emoji: 'check', users: ['beto', 'caro', 'dani'] },
          ]}
          myId="me"
          peopleOf={(ids) => ids.join(', ')}
          onToggle={() => undefined}
        />
      </Row>
      <Row label="Avatars: picture or initials, space reserved">
        <Avatar name="Ana Restrepo" size="xs" />
        <Avatar name="Beto" size="sm" />
        <Avatar name="Caro Gómez" size="md" />
        <Avatar name="Caro Gómez" size="lg" />
      </Row>
      <Row label="A color per person, from their id: the same everywhere">
        {['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fer', 'Gabi', 'Hugo', 'Isa', 'Juli', 'Kike', 'Lu'].map((name, index) => (
          <span key={name} data-avatar={index + 1} className="inline-flex size-(--avatar-md) items-center justify-center rounded-full bg-(--avatar-bg) text-small font-semibold text-(--avatar-ink)">
            {name.slice(0, 1)}
          </span>
        ))}
      </Row>
      <Row label="First load only: skeletons shaped like the content">
        <div className="flex w-full items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
      </Row>
      <div className="rounded-control border border-divider">
        <EmptyState message="Aún no hay mensajes. Escribe algo." />
      </div>
    </Section>
  )
}

function Overlays() {
  return (
    <Section title="Overlays" note="They open in the page's theme. A sheet comes from the right on a wide screen and from the bottom on a phone.">
      <Row label="Open each one">
        <Dialog
          trigger={<Button variant="secondary">Diálogo</Button>}
          title="¿Eliminar este mensaje?"
          description="Se borra para todos en el canal. No se puede deshacer."
          footer={
            <>
              <Button variant="secondary">Cancelar</Button>
              <Button variant="danger">Eliminar</Button>
            </>
          }
        />
        <Sheet trigger={<Button variant="secondary">Panel</Button>} title="Miembros" description="12 personas">
          <div className="flex flex-col">
            {['Ana Restrepo', 'Beto', 'Caro Gómez'].map((name) => (
              <div key={name} className="flex min-h-11 items-center gap-3">
                <Avatar name={name} size="sm" />
                <span className="text-body">{name}</span>
              </div>
            ))}
          </div>
        </Sheet>
        <Menu
          trigger={<IconButton icon={Ellipsis} label="Acciones del mensaje" variant="secondary" />}
          items={[
            { label: 'Responder', icon: Reply, onSelect: () => {} },
            { label: 'Editar', icon: Pencil, onSelect: () => {} },
            { label: 'Crear tarea', icon: ListTodo, onSelect: () => {} },
            'separator',
            { label: 'Eliminar', icon: Trash2, onSelect: () => {}, tone: 'danger' },
          ]}
        />
        <MenuFromCode />
        <MenuChoicesDemo />
        <MenuQuickDemo />
        <LightboxDemo />
        <Popover trigger={<Button variant="secondary">Popover</Button>} title="Notificaciones">
          <p className="text-small text-muted">Solo menciones en este canal.</p>
        </Popover>
        <Button variant="secondary" onClick={() => showToast({ title: 'Mensaje enviado' })}>
          Aviso
        </Button>
        <Button
          variant="secondary"
          onClick={() => showToast({ title: 'No se pudo enviar', description: 'Revisa tu conexión.', tone: 'danger' })}
        >
          Aviso de error
        </Button>
      </Row>
      <Tabs
        label="Resultados de búsqueda"
        items={[
          { value: 'messages', label: 'Mensajes', content: <p className="text-small text-muted">24 mensajes</p> },
          { value: 'files', label: 'Archivos', content: <p className="text-small text-muted">3 archivos</p> },
        ]}
      />
    </Section>
  )
}

// --- FMR's record: the sign-in logo and the loading sign -----------------

function Brand() {
  return (
    <Section
      title="FMR's record and wordmark"
      note="The sign-in page's logo, and the loading sign: it turns at 33⅓ rpm while something loads. Never under 32 px, where it vanishes on black; the monogram tile is the small mark."
    >
      <div className="flex flex-wrap items-end gap-6">
        <div className="flex flex-col items-center gap-1">
          <Vinyl size="lg" />
          <span className="text-caption text-muted">lg 96 px, still</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <Vinyl size="md" spinning label="Cargando…" />
          <span className="text-caption text-muted">md 48 px, loading</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <Mark size="sm" />
          <span className="text-caption text-muted">small mark: the monogram</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Wordmark />
          <span className="text-caption text-muted">wordmark: Saira Stencil, as outlines</span>
        </div>
      </div>
    </Section>
  )
}

// --- Sidebar rows, on the shell in the page's theme -----------------------

function SidebarRows() {
  return (
    <Section
      title="Sidebar rows"
      note="On the shell, in the page's theme (a soft panel in light, forge black in dark). Purple marks where you are, an ember count asks for you, a neutral count is news. 44 px rows."
    >
      <div className="flex flex-col rounded-overlay border border-divider bg-shell p-2 text-text">
        <NavItem icon={Hash} label="general" href="#rows" />
        <NavItem icon={Hash} label="eventos" href="#rows" unread={4} />
        <NavItem icon={Hash} label="produccion" href="#rows" unread={3} mentions={1} />
        <NavItem icon={Lock} label="masters-final" href="#rows" current description="Privado" />
        <NavItem icon={Hash} label="diseno" href="#rows" muted unread={9} mentions={2} />
        <NavItem icon={Hash} label="archivo" href="#rows" muted />
        <NavItem leading={<Avatar name="Beto Gómez" size="xs" decorative />} label="Beto Gómez" href="#rows" unread={2} />
      </div>
      <p className="text-small text-muted">
        Read · unread (neutral count) · mention (ember count) · current and private · muted with mentions (quiet dot) · muted · a direct message, led by the person's picture.
      </p>
    </Section>
  )
}

// --- In context: the sidebar and a conversation ---------------------------

const CHANNELS = [
  { name: 'general', unread: 0, mentions: 0, private: false, current: false },
  { name: 'produccion', unread: 3, mentions: 1, private: false, current: true },
  { name: 'masters-final', unread: 12, mentions: 0, private: true, current: false },
  { name: 'eventos', unread: 0, mentions: 0, private: false, current: false },
]

function Sample() {
  return (
    <Section title="In context" note="One theme everywhere: purple marks where you are, ember marks what needs you. Names bold, message text a step softer.">
      <div className="flex min-h-96 flex-col overflow-hidden rounded-overlay border border-divider sm:flex-row">
        <nav aria-label="Canales" className="flex shrink-0 flex-col gap-1 border-divider bg-shell p-2 text-text max-sm:border-b sm:w-52 sm:border-r">
          <Mark size="sm" className="px-2 py-2" />
          <ul className="flex flex-col">
            {CHANNELS.map((channel) => (
              <li key={channel.name}>
                <NavItem
                  icon={channel.private ? Lock : Hash}
                  label={channel.name}
                  href="#sample"
                  current={channel.current}
                  unread={channel.unread}
                  mentions={channel.mentions}
                  description={channel.private ? 'Privado' : undefined}
                />
              </li>
            ))}
          </ul>
          <div className="mt-auto flex gap-1 border-t border-divider pt-2">
            <IconButton icon={Search} label="Buscar" size="sm" />
            <IconButton icon={ListTodo} label="Tareas" size="sm" />
            <IconButton icon={Settings} label="Ajustes" size="sm" />
          </div>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col bg-surface">
          <div className="flex items-center gap-2 border-b border-divider px-3 py-2">
            <Icon icon={Hash} size="sm" className="text-muted" />
            <span className="min-w-0 flex-1 truncate text-body font-semibold">produccion</span>
            <IconButton icon={Bell} label="Notificaciones" size="sm" />
          </div>
          <div className="flex flex-1 flex-col gap-4 px-3 py-3">
            <div className="flex gap-2">
              <Avatar name="Ana Restrepo" size="sm" />
              <div className="min-w-0">
                <p className="text-small">
                  <span className="font-bold">Ana</span> <span className="text-caption text-muted tabular-nums">9:41</span>
                </p>
                <p className="text-body text-message">
                  Master listo,{' '}
                  <Mention username="beto" self />{' '}
                  revisa el minuto 2.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Avatar name="Beto" size="sm" />
              <div className="min-w-0">
                <p className="text-small">
                  <span className="font-bold">Beto</span>{' '}
                  <span className="inline-flex items-center gap-1 text-caption font-medium text-danger">
                    <Icon icon={TriangleAlert} size="sm" />
                    No enviado
                  </span>
                </p>
                <p className="text-body text-muted">Ya lo reviso, dame 10 min.</p>
                <div className="mt-1 flex gap-1">
                  <Button size="sm" variant="secondary" icon={RotateCcw}>
                    Reintentar
                  </Button>
                  <Button size="sm" variant="ghost">
                    Descartar
                  </Button>
                </div>
              </div>
            </div>
          </div>
          <div className="flex items-end gap-1 border-t border-divider p-2">
            <IconButton icon={Paperclip} label="Adjuntar" size="sm" />
            <Input aria-label="Mensaje" placeholder="Escribe un mensaje" className="min-w-0 flex-1" />
            <IconButton icon={Mic} label="Nota de voz" size="sm" />
            <IconButton icon={Send} label="Enviar" variant="primary" size="sm" />
          </div>
        </div>
      </div>
    </Section>
  )
}

/** The same menu opened from code, placed against any element (a long-pressed message, M4). */
function MenuFromCode() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button variant="secondary" onClick={(event) => setAnchor(event.currentTarget)}>
        Menú desde código
      </Button>
      <Menu
        open={anchor !== null}
        onOpenChange={(open) => (open ? undefined : setAnchor(null))}
        anchor={anchor}
        items={[
          { label: 'Copiar texto', icon: Copy, onSelect: () => {} },
          { label: 'Editar', icon: Pencil, onSelect: () => {} },
          'separator',
          { label: 'Eliminar', icon: Trash2, onSelect: () => {}, tone: 'danger' },
        ]}
      />
    </>
  )
}

/** A row of quick toggles above the actions (M9: the eight reactions), mine checked. */
function MenuQuickDemo() {
  const [mine, setMine] = useState<string[]>(['thumbs_up'])
  const glyphs: Record<string, string> = { thumbs_up: '👍', heart: '❤️', laugh: '😂', wow: '😮', sad: '😢', pray: '🙏', fire: '🔥', check: '✅' }
  return (
    <Menu
      trigger={<IconButton icon={SmilePlus} label="Reacciones y acciones" variant="secondary" />}
      quick={{
        label: 'Reaccionar',
        options: Object.entries(glyphs).map(([value, glyph]) => ({ value, glyph, label: value, checked: mine.includes(value) })),
        onToggle: (value) => setMine((list) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])),
      }}
      items={[
        { label: 'Responder', icon: Reply, onSelect: () => {} },
        { label: 'Copiar texto', icon: Copy, onSelect: () => {} },
      ]}
    />
  )
}

/** One choice among a few, the current one checked (a conversation's notification level, O3). */
function MenuChoicesDemo() {
  const [level, setLevel] = useState('mentions')
  const icons: Record<string, typeof Bell> = { all: Bell, mentions: AtSign, none: BellOff }
  return (
    <Menu
      trigger={<IconButton icon={icons[level] ?? Bell} label="Notificaciones" variant="secondary" />}
      choices={{
        label: 'Notificarme de',
        value: level,
        options: [
          { value: 'all', label: 'Todos los mensajes', icon: Bell },
          { value: 'mentions', label: 'Solo menciones', icon: AtSign },
          { value: 'none', label: 'Silenciado', icon: BellOff },
        ],
        onChange: setLevel,
      }}
    />
  )
}

/** A picture at full size (M6), here a drawn one: no request leaves the page. */
function LightboxDemo() {
  const [open, setOpen] = useState(false)
  const picture =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#6A2FD6"/><circle cx="800" cy="500" r="320" fill="#FF5A11"/></svg>')
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Imagen grande
      </Button>
      <Lightbox open={open} onOpenChange={setOpen} src={picture} alt="Portada de ejemplo" width={1600} height={1000} />
    </>
  )
}
