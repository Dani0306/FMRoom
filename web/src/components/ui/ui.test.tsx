import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Search } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import { initials } from '@/lib/initials.ts'
import { Avatar } from './Avatar.tsx'
import { Badge } from './Badge.tsx'
import { Button } from './Button.tsx'
import { Dialog } from './Dialog.tsx'
import { EmptyState } from './EmptyState.tsx'
import { Field } from './Field.tsx'
import { IconButton } from './IconButton.tsx'
import { Input } from './Input.tsx'
import { Menu } from './Menu.tsx'

describe('Button', () => {
  it('presses', async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Enviar</Button>)
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('blocks presses while loading and says it is busy', async () => {
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Enviar
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Enviar' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('is a plain button, never a form submit by accident', () => {
    render(<Button>Enviar</Button>)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
  })
})

describe('IconButton', () => {
  it('is named by its label', () => {
    render(<IconButton icon={Search} label="Buscar" />)
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeInTheDocument()
  })
})

describe('Badge', () => {
  it('caps a count at 99+ and still says the real number', () => {
    render(<Badge kind="count" count={128} label="128 sin leer" />)
    expect(screen.getByText('99+')).toBeInTheDocument()
    expect(screen.getByText('128 sin leer')).toBeInTheDocument()
  })

  it('gives a dot a word, since color alone is not a signal', () => {
    render(<Badge kind="dot" label="Sin leer" />)
    expect(screen.getByText('Sin leer')).toBeInTheDocument()
  })
})

describe('Avatar', () => {
  it.each([
    ['Ana Restrepo', 'AR'],
    ['beto', 'BE'],
    ['  Caro   Gómez Ruiz ', 'CG'],
    ['', '?'],
    ['ñandú', 'ÑA'],
  ])('initials of %j are %s', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })

  it('says nothing when decorative, beside a printed name', () => {
    const { container } = render(<Avatar name="Ana Restrepo" decorative />)
    expect(container).not.toHaveTextContent('Ana Restrepo')
    const { container: withPicture } = render(<Avatar name="Ana Restrepo" src="https://example.test/a.webp" decorative />)
    expect(withPicture.querySelector('img')).toHaveAttribute('alt', '')
  })

  it('reads the name, not the letters', () => {
    render(<Avatar name="Ana Restrepo" />)
    expect(screen.getByText('Ana Restrepo')).toBeInTheDocument()
  })

  it('uses the picture with the name as its text', () => {
    render(<Avatar name="Ana Restrepo" src="/a.webp" />)
    expect(screen.getByRole('img', { name: 'Ana Restrepo' })).toHaveAttribute('src', '/a.webp')
  })
})

describe('Field', () => {
  it('labels its input and links the hint', () => {
    render(
      <Field label="Nombre del canal" hint="Hasta 50 caracteres.">
        <Input />
      </Field>,
    )
    const input = screen.getByLabelText('Nombre del canal')
    expect(input).toHaveAccessibleDescription('Hasta 50 caracteres.')
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('marks the input invalid and reads the error instead of the hint', () => {
    render(
      <Field label="Nombre de usuario" hint="Letras y números." error="Ese nombre ya está en uso.">
        <Input />
      </Field>,
    )
    const input = screen.getByLabelText('Nombre de usuario')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Ese nombre ya está en uso.')
    expect(screen.queryByText('Letras y números.')).not.toBeInTheDocument()
  })
})

describe('EmptyState', () => {
  it('is one line and at most one action', () => {
    render(<EmptyState message="No hay tareas." action={<Button>Nueva tarea</Button>} />)
    expect(screen.getByText('No hay tareas.')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})

describe('Dialog', () => {
  it('opens from its trigger, names itself, and closes with its close button', async () => {
    render(
      <Dialog trigger={<Button>Eliminar</Button>} title="¿Eliminar este mensaje?" description="No se puede deshacer." />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }))

    const dialog = await screen.findByRole('dialog', { name: '¿Eliminar este mensaje?' })
    expect(dialog).toHaveAccessibleDescription('No se puede deshacer.')

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('Menu with choices', () => {
  it('checks the current choice, names the group, and closes with the one chosen', async () => {
    const onChange = vi.fn()
    render(
      <Menu
        trigger={<IconButton icon={Search} label="Notificaciones" />}
        choices={{
          label: 'Notificarme de',
          value: 'mentions',
          options: [
            { value: 'all', label: 'Todos los mensajes' },
            { value: 'mentions', label: 'Solo menciones' },
            { value: 'none', label: 'Silenciado' },
          ],
          onChange,
        }}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Notificaciones' }))
    const group = await screen.findByRole('group', { name: 'Notificarme de' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Solo menciones' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: 'Silenciado' })).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Silenciado' }))
    expect(onChange).toHaveBeenCalledWith('none')
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
  })
})

describe('NavItem', () => {
  it('reads a mention count in words and marks the current channel', async () => {
    const { NavItem } = await import('./NavItem.tsx')
    const { Hash } = await import('lucide-react')
    render(<NavItem icon={Hash} label="produccion" href="/c/1" current unread={3} mentions={1} />)
    const link = screen.getByRole('link', { name: /produccion/ })
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(link).toHaveTextContent('1 mención')
    // A mention outranks the unread count: one count, the one that asks for you.
    expect(link).not.toHaveTextContent('3 mensajes sin leer')
  })

  it('can be led by a picture instead of an icon (a direct message)', async () => {
    const { NavItem } = await import('./NavItem.tsx')
    render(<NavItem leading={<Avatar name="Beto" size="xs" decorative />} label="Beto" href="/c/9" />)
    expect(screen.getByRole('link', { name: 'Beto' })).toHaveTextContent('BE')
  })

  it('shows unread as a neutral count with words', async () => {
    const { NavItem } = await import('./NavItem.tsx')
    const { Hash } = await import('lucide-react')
    render(<NavItem icon={Hash} label="eventos" href="/c/2" unread={4} />)
    expect(screen.getByRole('link', { name: /eventos/ })).toHaveTextContent('4 mensajes sin leer')
  })

  it('silences a muted channel but keeps a quiet word for its mentions', async () => {
    const { NavItem } = await import('./NavItem.tsx')
    const { Hash } = await import('lucide-react')
    render(<NavItem icon={Hash} label="diseno" href="/c/3" muted unread={9} mentions={2} />)
    const link = screen.getByRole('link', { name: /diseno/ })
    expect(link).not.toHaveTextContent('9')
    expect(link).toHaveTextContent('Tienes menciones aquí')
    expect(screen.getByRole('img', { name: 'Silenciado' })).toBeInTheDocument()
  })

  it('renders inside a given link element, such as a router Link', async () => {
    const { NavItem } = await import('./NavItem.tsx')
    const { Hash } = await import('lucide-react')
    // The link is empty here only because NavItem fills it with the row's content.
    // oxlint-disable-next-line jsx-a11y/control-has-associated-label
    render(<NavItem icon={Hash} label="general" link={<a href="/c/4" data-router="yes" />} />)
    expect(screen.getByRole('link', { name: /general/ })).toHaveAttribute('data-router', 'yes')
  })
})

describe('Mention', () => {
  it('reads as @username, and yours stands out', async () => {
    const { Mention } = await import('./Mention.tsx')
    render(
      <p>
        <Mention username="caro" /> <Mention username="beto" self />
      </p>,
    )
    expect(screen.getByText('@caro')).toHaveClass('text-action')
    expect(screen.getByText('@beto')).toHaveClass('bg-attention')
  })
})

describe('Vinyl', () => {
  it('is decorative and still by default', async () => {
    const { Vinyl } = await import('./Vinyl.tsx')
    const { container } = render(<Vinyl />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
    expect(container.querySelector('img[data-spinning]')).toBeNull()
  })

  it('turns and says it is loading', async () => {
    const { Vinyl } = await import('./Vinyl.tsx')
    const { container } = render(<Vinyl spinning label="Cargando…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
    expect(container.querySelector('img')).toHaveClass('animate-record')
  })
})

describe('Input with an icon', () => {
  it('keeps its label and draws the icon as decoration', async () => {
    const { UserRound } = await import('lucide-react')
    const { container } = render(
      <Field label="Correo">
        <Input icon={UserRound} />
      </Field>,
    )
    expect(screen.getByLabelText('Correo')).toHaveClass('pl-10')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('Wordmark', () => {
  it('is read as the name, and takes the text colour', async () => {
    const { Wordmark } = await import('./Wordmark.tsx')
    render(<Wordmark />)
    const mark = screen.getByRole('img', { name: 'FMRoom' })
    expect(mark).toHaveAttribute('fill', 'currentColor')
  })
})
