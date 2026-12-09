import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Toaster from './Toast.tsx'
import { showToast } from './toast-manager.ts'

describe('toasts', () => {
  it('a toast shown before the toaster has loaded still appears', async () => {
    showToast({ title: 'Mostrado antes de cargar' })
    render(<Toaster />)
    expect(await screen.findByText('Mostrado antes de cargar')).toBeInTheDocument()
  })

  it('a toast shown after it has loaded appears', async () => {
    render(<Toaster />)
    showToast({ title: 'Mostrado después', tone: 'danger' })
    expect(await screen.findByText('Mostrado después')).toBeInTheDocument()
  })
})
