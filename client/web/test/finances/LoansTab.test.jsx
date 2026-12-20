import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LoansTab from '../../src/finances/LoansTab'
import LoanForecast from '../../src/finances/LoanForecast'
import { financeApi } from '../../src/api/financeApi'
import { parseRows, outstanding } from '../../src/finances/loanData'

vi.mock('../../src/auth/AuthContext', () => ({ useAuth: () => ({ accessToken: 'token' }) }))
vi.mock('../../src/api/financeApi', () => ({
  financeApi: { loans: vi.fn(), transfers: vi.fn(), listCategories: vi.fn() },
}))

const today = '2026-12-20'
const settings = { starts: today, runAt: '09:00', enabled: true, accountId: 1, categoryId: 2 }
const accounts = [{ id: 1, available: true, main: true, name: 'Основной', balance: 500 }]
const due = { id: 10, date: today, kind: 'PLAN', amount: 110, principal: 100, remaining: 0, receipts: [] }
const loan = { id: 3, name: 'Сбер 100', revision: 1, automatic: true, kind: 'LOAN', original: 100, debt: 100, rows: [due] }

beforeEach(() => {
  vi.resetAllMocks()
  financeApi.loans.mockResolvedValue({ loans: [loan], settings })
  financeApi.transfers.mockResolvedValue([])
  financeApi.listCategories.mockResolvedValue([{ id: 2, type: 'EXPENSE', name: 'Кредиты' }])
})

it('показывает календарь и отправляет платёж вместе с процентами и версией', async () => {
  const user = userEvent.setup()
  const done = vi.fn()
  render(<LoansTab today={today} accounts={accounts} onDone={done} />)
  await user.click(await screen.findByText('Календарь платежей'))
  await user.click(screen.getByText('Внести вручную'))
  await user.click(await screen.findByText('Внести платёж'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token', '/3/payments',
    expect.objectContaining({ dueId: 10, revision: 1, date: today, amount: 110, interest: 10, kind: 'PAY' }))
  expect(done).toHaveBeenCalledOnce()
})

it('разбирает вставку из таблицы и вычитает частичный перевод по выписке', () => {
  expect(parseRows('20.12.2026\t1 200,50\t0')).toEqual([{ date: today, amount: 1200.5, remaining: 0 }])
  expect(() => parseRows('дата;сто;0')).toThrow('строку 1')
  expect(outstanding({ ...due, kind: 'CARD', receipts: [{ amount: 40 }] })).toEqual(70)
})

it('проверяет пакет PDF и сохраняет только выбранное после подтверждения', async () => {
  const user = userEvent.setup()
  render(<LoansTab today={today} accounts={accounts} onDone={vi.fn()} />)
  await user.click(await screen.findByText(/Добавить или обновить/))
  const schedule = { original: 200, key: 'key', rows: [{ date: today, amount: 210, remaining: 0 }] }
  financeApi.loans.mockResolvedValueOnce({ schedule, matchId: null, revision: 0 }).mockRejectedValueOnce(new Error('Нет таблицы'))
  await user.upload(screen.getByLabelText(/Графики Сбера/), ['один.pdf','два.pdf'].map(n => new File(['pdf'], n, { type: 'application/pdf' })))
  expect(await screen.findByText(/Нет таблицы/)).toBeInTheDocument()
  expect(screen.getByDisplayValue('Сбер 200')).toBeInTheDocument()
  expect(financeApi.loans).toHaveBeenCalledTimes(3)
  await user.click(screen.getByText('Подтвердить выбранные'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token', '', expect.objectContaining({ schedule, id: null, revision: 0 }))
})

it('показывает неполный прогноз и позволяет сменить горизонт без создания дохода', async () => {
  const user = userEvent.setup()
  const onLoans = vi.fn()
  financeApi.loans.mockResolvedValue({ until: '2027-01-05', loans: 100, cards: 0, free: 400, incomplete: true })
  render(<LoanForecast today={today} version={1} onLoans={onLoans} />)
  await user.click(await screen.findByText(/Прогноз неполный/))
  expect(onLoans).toHaveBeenCalledOnce()
  await user.selectOptions(screen.getByLabelText('Горизонт прогноза'), 'month')
  await waitFor(() => expect(financeApi.loans).toHaveBeenLastCalledWith('token', '/forecast?other=0&until=2027-01-01'))
})
