import { describe, expect, it } from 'vitest'
import { canMoveStage } from './workflow'

describe('canMoveStage', () => {
  it('requires an offer before hiring and an interview before an offer', () => {
    expect(canMoveStage('interview', 'hired').ok).toBe(false)
    expect(canMoveStage('offer', 'hired').ok).toBe(true)
    expect(canMoveStage('shortlisted', 'offer').ok).toBe(false)
    expect(canMoveStage('interview', 'offer').ok).toBe(true)
  })

  it('never moves a hired candidate', () => {
    expect(canMoveStage('hired', 'rejected').ok).toBe(false)
  })
})
