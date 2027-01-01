'use client'

import { beforeEach, describe, expect, it } from 'vitest'

import { fireEvent, render, screen } from '@/lib/test-utils'
import { AddToViewButton } from '@/components/eta/add-to-view-button'
import type { ViewEntry } from '@/lib/eta/views'
import { useAppStore } from '@/lib/store'

const ENTRY: ViewEntry = {
  id: 'S1:__all__',
  stopIds: ['S1'],
  title: 'Kai Yip Estate',
}

describe('AddToViewButton', () => {
  beforeEach(() => {
    useAppStore.setState({ views: [], activeViewId: null })
  })

  it('creates a view and adds the current route-stop combo to it', () => {
    render(<AddToViewButton lang="en" entry={ENTRY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add to view' }))
    fireEvent.change(screen.getByPlaceholderText('New view name'), { target: { value: 'Work' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create view' }))

    const state = useAppStore.getState()
    expect(state.views).toHaveLength(1)
    expect(state.views[0]).toMatchObject({ name: 'Work', entries: [ENTRY] })
    expect(state.activeViewId).toBe(state.views[0].id)
  })

  it('adds to an existing view and marks duplicates', () => {
    const viewId = useAppStore.getState().createView('Home')!
    render(<AddToViewButton lang="en" entry={ENTRY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add to view' }))
    fireEvent.click(screen.getByRole('button', { name: /Home/ }))
    expect(useAppStore.getState().views.find((v) => v.id === viewId)?.entries).toEqual([ENTRY])

    fireEvent.click(screen.getByRole('button', { name: 'Add to view' }))
    const homeButton = screen.getByRole('button', { name: /Home/ })
    expect(homeButton.className).toContain('bg-primary-container')
    fireEvent.click(homeButton)
    expect(useAppStore.getState().views.find((v) => v.id === viewId)?.entries).toHaveLength(1)
  })

  it('disables adding for contains queries without a fixed stop combo', () => {
    render(<AddToViewButton lang="en" entry={null} />)
    expect(screen.getByRole('button', { name: 'Add to view' }).hasAttribute('disabled')).toBe(true)
  })
})
