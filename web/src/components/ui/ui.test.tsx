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
