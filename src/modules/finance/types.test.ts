import { describe, expect, it } from 'vitest'
import { guessAccount, guessPayer, type Account } from './types'

const account = (id: string, institution: string, type: Account['type'], closedAt?: string): Account => ({
  id,
  createdAt: '',
  updatedAt: '',
  deleted: false,
  institution,
  name: '',
  type,
  closedAt,
})

describe('guessAccount', () => {
  const accounts = [
    account('card', 'XP Investimentos', 'creditCard'),
    account('old', 'XP Investimentos', 'investment', '2026-01-10'),
    account('checking', 'XP Investimentos', 'checking'),
    account('broker', 'XP Investimentos', 'investment'),
    account('itau', 'Itaú', 'checking'),
  ]

  it('prefers an open brokerage account of the institution typed', () => {
    expect(guessAccount('XP Investimentos', accounts)?.id).toBe('broker')
  })

  it('ignores case, accents and spaces', () => {
    expect(guessAccount(' itau ', accounts)?.id).toBe('itau')
  })

  it('finds nothing for an institution without an open account', () => {
    expect(guessAccount('Nubank', accounts)).toBeUndefined()
    expect(guessAccount('XP Investimentos', [accounts[0], accounts[1]])).toBeUndefined()
  })
})

describe('guessPayer', () => {
  it('prefers an open checking account of the same bank, else any', () => {
    const card = account('card', 'Itaú', 'creditCard')
    const nubank = account('nubank', 'Nubank', 'checking')
    expect(guessPayer(card, [nubank, account('closed', 'Itaú', 'checking', '2026-01-10'), account('itau', 'Itau', 'checking')])?.id).toBe('itau')
    expect(guessPayer(card, [account('savings', 'Itaú', 'savings'), nubank])?.id).toBe('nubank')
    expect(guessPayer(card, [account('savings', 'Itaú', 'savings')])).toBeUndefined()
  })
})
