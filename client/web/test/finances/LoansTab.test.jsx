import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LoansTab from '../../src/finances/LoansTab'
import LoanForecast from '../../src/finances/LoanForecast'
import { financeApi } from '../../src/api/financeApi'
import { parseRows, outstanding, title } from '../../src/finances/loanData'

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

it('закрывает кредит через сверку с нулевым остатком только после подтверждения', async () => {
  const user = userEvent.setup()
  const done = vi.fn()
  render(<LoansTab today={today} accounts={accounts} onDone={done} />)
  await user.click(await screen.findByText('Сбер 100 №3'))
  await user.click(screen.getByText('Закрыть кредит без списания'))
  expect(financeApi.loans).toHaveBeenCalledTimes(1)
  await user.click(screen.getByText('Подтвердить закрытие'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token', '/3/payments',
    { kind: 'ADJUST', amount: 0, interest: 0, revision: 1, date: today })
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
  expect(screen.getByDisplayValue('Сбер 200 (декабрь 2026)')).toBeInTheDocument()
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

it('различает одинаковые суммы и месяцы, сохраняет пользовательские названия', () => {
  const schedule = { original: 100000, rows: [{ date: '2026-09-06' }, { date: '2027-01-06' }] }
  const base = 'Сбер 100\u00a0000 (сентябрь 2026)'
  const used = new Set([base, base + ' · 2'])
  expect(title(schedule, null, used)).toBe(base + ' · 3')
  expect(title(schedule, { name: 'Сбер 100 000' }, new Set())).toBe(base)
  expect(title(schedule, { name: 'Ремонт' }, used)).toBe('Ремонт')
  expect(title(schedule, { name: base + ' · 2' }, used)).toBe(base + ' · 2')
})

it('предлагает оценку только для пустой ставки и сохраняет ручную правку', async () => {
  const user = userEvent.setup()
  financeApi.loans.mockResolvedValueOnce({ loans: [{ ...loan, rate: 0 }], settings })
  render(<LoansTab today={today} accounts={accounts} onDone={vi.fn()} />)
  await user.click(await screen.findByText(/Добавить или обновить/))
  const schedule = { original: 100, key: 'key', rows: [{ date: today, amount: 110, remaining: 0 }] }
  const estimate = { rate: 16.9, periods: [{ firstPayment: '2025-01-01', rate: 21.9 }, { firstPayment: today, rate: 16.9 }] }
  financeApi.loans.mockResolvedValueOnce({ schedule, matchId: 3, revision: 1, estimate })
    .mockResolvedValueOnce({ schedule, matchId: null, revision: 0, estimate })
    .mockResolvedValueOnce({ schedule, matchId: null, revision: 0, estimate: { rate: null, periods: [] } })
  await user.upload(screen.getByLabelText(/Графики Сбера/), ['a','b','c'].map(n => new File(['pdf'], n+'.pdf', { type: 'application/pdf' })))
  expect(await screen.findByText(/Не удалось надёжно/)).toBeInTheDocument()
  const inputs = screen.getAllByLabelText('Ставка, %')
  expect(inputs.map(i => i.value)).toEqual(['0','16.9',''])
  expect(screen.getAllByText(/21,9%/)).toHaveLength(2)
  await user.clear(inputs[1])
  await user.type(inputs[1], '18')
  await user.click(screen.getByText('Подтвердить выбранные'))
  await waitFor(() => expect(financeApi.loans.mock.calls.slice(-3).map(c => c[2]?.rate)).toEqual([0,18,null]))
})

it('переносит начало учёта вперёд без подтверждения', async () => {
  const user = userEvent.setup()
  render(<LoansTab today={today} accounts={accounts} onDone={vi.fn()} />)
  await user.click(await screen.findByText(/Настройки кредитов/))
  fireEvent.change(screen.getByLabelText('Начало учёта'), { target: { value: '2027-01-06' } })
  await user.click(screen.getByText('Сохранить настройки'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token', '/settings?previousStart=2026-12-20',
    { ...settings, starts: '2027-01-06' })
})

it('требует подтвердить перенос назад заново после изменения даты', async () => {
  const user = userEvent.setup()
  financeApi.loans.mockResolvedValueOnce({ settings, loans: [{ ...loan, rows: [
    { ...due, date: '2026-12-06', historical: true }, { ...due, id: 11 },
  ] }] })
  render(<LoansTab today={today} accounts={accounts} onDone={vi.fn()} />)
  await user.click(await screen.findByText(/Настройки кредитов/))
  const date = screen.getByLabelText('Начало учёта')
  fireEvent.change(date, { target: { value: '2026-12-06' } })
  expect(screen.getByText(/Автозапись может повторно/)).toHaveTextContent('— 1')
  await user.click(screen.getByText('Сохранить настройки'))
  expect(financeApi.loans).toHaveBeenCalledTimes(1)
  await user.click(screen.getByLabelText(/Подтверждаю перенос/))
  fireEvent.change(date, { target: { value: '2026-12-01' } })
  expect(screen.getByLabelText(/Подтверждаю перенос/)).not.toBeChecked()
  await user.click(screen.getByLabelText(/Подтверждаю перенос/))
  await user.click(screen.getByText('Сохранить настройки'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token', '/settings?previousStart=2026-12-20&confirmBackward=true',
    { ...settings, starts: '2026-12-01' })
})

it('блокирует только дату после платежа и позволяет сменить время', async () => {
  const user = userEvent.setup()
  financeApi.loans.mockResolvedValueOnce({ settings: { ...settings, startLocked: true }, loans: [loan] })
  render(<LoansTab today={today} accounts={accounts} onDone={vi.fn()} />)
  await user.click(await screen.findByText(/Настройки кредитов/))
  expect(screen.getByLabelText('Начало учёта')).toBeDisabled()
  expect(screen.getByText(/После платежа или сверки/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Время списания'), { target: { value: '10:00' } })
  await user.click(screen.getByText('Сохранить настройки'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token', '/settings?previousStart=2026-12-20',
    { ...settings, runAt: '10:00' })
})
