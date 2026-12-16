import { beforeEach, it, vi, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OperationsTab from '../../src/finances/OperationsTab'
import { financeApi } from '../../src/api/financeApi'

vi.mock('../../src/auth/AuthContext', () => ({ useAuth: () => ({ accessToken: 'token', email: 'test' }) }))
vi.mock('../../src/api/financeApi', () => ({ financeApi: { listCategories: vi.fn(), movements: vi.fn() } }))

const accounts = [{ id: 1, name: 'Карта', main: true }, { id: 2, name: 'Банк' }]
const props = { today: '2026-12-15', accounts, onOpen: vi.fn(), onDate: vi.fn() }
const categories = [
  { id: 3, name: 'Еда', group: 'Покупки', type: 'EXPENSE' },
  { id: 1, name: 'Одежда', group: 'Покупки', type: 'EXPENSE' },
]
const entries = [
  { id: 1, type: 'EXPENSE', categoryId: 3, amount: 500, accountId: 1, comment: 'Утро' },
  { id: 2, type: 'EXPENSE', categoryId: 3, amount: 1500, accountId: 1, comment: 'Вечер' },
  { id: 3, type: 'TRANSFER', amount: 750, sourceAccountId: 1, destinationAccountId: 2 },
]
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  financeApi.listCategories.mockResolvedValue(categories)
  financeApi.movements.mockResolvedValue(entries)
})

it('показывает две покупки, группу, сумму без перевода и сохраняет порядок категорий', async () => {
  render(<OperationsTab {...props} />)
  expect(await screen.findByText('Покупки')).toBeVisible()
  expect(screen.getByText('Расходы 2 000,00 ₽')).toBeVisible()
  expect(screen.getByText(/Утро/)).toBeVisible()
  expect(screen.getByText(/Вечер/)).toBeVisible()
  expect(screen.getAllByLabelText(/Добавить/)[0]).toHaveAccessibleName('Добавить Еда')
  expect(screen.getByText(/Карта → Банк/)).toBeVisible()
})

it('запоминает ленту пользователя и запрашивает выбранный день', async () => {
  const user = userEvent.setup()
  const page = render(<OperationsTab {...props} />)
  await user.click(await screen.findByText('По операциям'))
  page.unmount()
  render(<OperationsTab {...props} selected="2026-12-12" />)
  expect(await screen.findByText('− Расход')).toBeVisible()
  expect(financeApi.movements).toHaveBeenLastCalledWith('token', { date: '2026-12-12' })
  expect(screen.getAllByText(/Карта → Банк/)).toHaveLength(1)
})

it('показывает перевод без категорий и не скрывает ошибку API', async () => {
  financeApi.listCategories.mockResolvedValue([])
  financeApi.movements.mockResolvedValue([entries[2]])
  const page = render(<OperationsTab {...props} />)
  expect(await screen.findByText(/Карта → Банк/)).toBeVisible()
  financeApi.movements.mockRejectedValue(new Error('Ошибка чтения'))
  page.rerender(<OperationsTab {...props} refreshToken={1} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка чтения')
})
