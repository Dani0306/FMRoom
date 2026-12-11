import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Task } from '../api.ts'
import { TaskList } from './TaskList.tsx'
import { TaskForm } from './TaskForm.tsx'

const today = new Date()
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const yesterday = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))
const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, channel_id: 'c', title: `Tarea ${id}`, owner_id: 'beto', due_date: null, status: 'todo', source_message_id: null,
  created_by: 'ana', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', completed_at: null, ...over,
})
const props = {
  loading: false,
  ownerOf: () => ({ id: '22222222-2222-4222-8222-222222222222', name: 'Beto', avatarUrl: null, former: false }),
  readOnly: () => false,
  canDelete: () => true,
  onStatus: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
}
afterEach(() => vi.clearAllMocks())

describe('a task list', () => {
  it('groups by status with counts, says today and overdue in words', () => {
    render(<TaskList {...props} tasks={[task('a', { due_date: iso(today) }), task('b', { due_date: yesterday }), task('c', { status: 'done', completed_at: '2026-12-02T00:00:00Z' })]} />)
    expect(screen.getByRole('heading', { name: 'Por hacer (2)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hechas (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /En curso/ })).not.toBeInTheDocument()
    expect(screen.getByText('Hoy')).toBeInTheDocument()
    expect(screen.getByText(/Vencida/)).toBeInTheDocument()
  })
  it('moves a task from its status menu', async () => {
    render(<TaskList {...props} tasks={[task('a')]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Estado: Por hacer' }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Hecha' }))
    expect(props.onStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'done')
  })
  it('asks once before deleting', async () => {
    render(<TaskList {...props} tasks={[task('a')]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Acciones de la tarea' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Eliminar' }))
    expect(props.onDelete).not.toHaveBeenCalled()
    await userEvent.click(within(await screen.findByRole('dialog', { name: '¿Eliminar esta tarea?' })).getByRole('button', { name: 'Eliminar' }))
    expect(props.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
  })
  it('read only: no status menu and no actions', () => {
    render(<TaskList {...props} readOnly={() => true} tasks={[task('a')]} />)
    expect(screen.queryByRole('button', { name: /Estado/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Acciones de la tarea' })).not.toBeInTheDocument()
  })
  it('one line when there are none', () => {
    render(<TaskList {...props} tasks={[]} />)
    expect(screen.getByText('No hay tareas.')).toBeInTheDocument()
  })
})

describe('the task form', () => {
  it('refuses an empty title before sending, then sends the values', async () => {
    const onSubmit = vi.fn()
    render(<TaskForm initial={{ title: '', ownerId: 'ana', due: null }} people={[{ id: 'ana', name: 'Ana' }]} submitLabel="Crear tarea" busy={false} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: 'Crear tarea' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Escribe qué hay que hacer.')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Tarea'), '  Revisar la mezcla  ')
    await userEvent.click(screen.getByRole('button', { name: 'Crear tarea' }))
    expect(onSubmit).toHaveBeenCalledWith({ title: 'Revisar la mezcla', ownerId: 'ana', due: null })
  })
})
