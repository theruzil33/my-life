import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FinancesPage from '../../src/pages/FinancesPage'
import { ApiError } from '../../src/api/client'

vi.mock('../../src/auth/AuthContext', () => ({
  useAuth: () => ({ accessToken: 'token' }),
}))

vi.mock('../../src/api/financeApi', () => ({
  financeApi: {
    loans: vi.fn().mockResolvedValue(null),
    getBalance: vi.fn(),
    accounts: vi.fn(),
    movements: vi.fn(),
    saveAccount: vi.fn(),
    accountAction: vi.fn(),
    saveTransfer: vi.fn(),
    listCategories: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    removeCategory: vi.fn(),
    reorderCategories: vi.fn(),
    listOperationsByDate: vi.fn(),
    listOperationsByRange: vi.fn(),
    saveOperation: vi.fn(),
    removeOperation: vi.fn(),
    importFile: vi.fn(),
  },
}))

import { financeApi } from '../../src/api/financeApi'

const categories = [
  { id: 11, type: 'INCOME', name: 'Зарплата', group: 'Работа' },
  { id: 12, type: 'EXPENSE', name: 'Продукты', group: null },
]

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <FinancesPage />
    </MemoryRouter>,
  )
}

async function openCategories(user) {
  renderPage()
  await screen.findByText('4 300,00 ₽')
  await user.click(screen.getByRole('tab', { name: 'Категории' }))
  return screen.getByRole('tabpanel', { name: 'Категории' })
}

const card = { id: 1, main: true, available: true, icon: '💳', name: 'Карта', balance: 1300, startingBalance: 1000 }
const bank = { id: 2, main: false, available: false, name: 'Банк', balance: 3000, startingBalance: 3000 }
const balance = { availableBalance: 1300, totalBalance: 4300, asOfDate: '2026-12-15', accounts: [card, bank] }

beforeEach(() => {
  vi.resetAllMocks()
  financeApi.loans.mockResolvedValue(null)
  localStorage.clear()
  financeApi.accounts.mockResolvedValue(balance.accounts)
  financeApi.movements.mockResolvedValue([])

  financeApi.getBalance.mockResolvedValue(balance)
  financeApi.saveAccount.mockImplementation(() => financeApi.getBalance.mockResolvedValue({ ...balance, totalBalance: 5300 }))
  financeApi.listCategories.mockResolvedValue(categories)
  financeApi.createCategory.mockResolvedValue({ id: 13 })
  financeApi.updateCategory.mockResolvedValue({ id: 11 })
  financeApi.removeCategory.mockResolvedValue(null)
  financeApi.reorderCategories.mockResolvedValue(null)
  financeApi.listOperationsByDate.mockResolvedValue([])
  financeApi.listOperationsByRange.mockResolvedValue([])
  financeApi.saveOperation.mockResolvedValue({ id: 1 })
  financeApi.removeOperation.mockResolvedValue(null)
  financeApi.importFile.mockResolvedValue({ createdCategories: 1, savedOperations: 2 })
})

describe('FinancesPage', () => {
  it('показывает баланс в шапке', async () => {
    renderPage()

    expect(await screen.findByText('4 300,00 ₽')).toBeInTheDocument()
    expect(screen.getByText('Всего средств')).toBeInTheDocument()
  })

  it('показывает индикацию загрузки баланса до ответа', async () => {
    const pending = deferred()
    financeApi.getBalance.mockReturnValue(pending.promise)

    renderPage()

    expect(document.querySelector('.tracker-header')).toHaveTextContent('Загрузка…')
    pending.resolve(balance)
    expect(await screen.findByText('4 300,00 ₽')).toBeInTheDocument()
  })

  it('показывает сообщение об ошибке загрузки баланса', async () => {
    financeApi.getBalance.mockRejectedValue(new ApiError('Сервис временно недоступен. Попробуйте позже.', 500))

    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Сервис временно недоступен. Попробуйте позже.',
    )
  })

  it('показывает вкладки и открывает «Операции» по умолчанию', async () => {
    renderPage()

    await screen.findByText('4 300,00 ₽')
    expect(screen.queryByRole('tab', { name: 'Счета' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Операции' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Категории' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Статистика' })).toBeInTheDocument()
  })

  it('показывает баланс на всех вкладках', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')

    await user.click(screen.getByRole('tab', { name: 'Категории' }))
    expect(screen.getByText('4 300,00 ₽')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Статистика' }))
    expect(screen.getByText('4 300,00 ₽')).toBeInTheDocument()
  })

  it('изменяет начальный баланс через модальное окно', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('tab', { name: 'Счета' }))
    await user.click(screen.getAllByRole('button', { name: 'Настройки' })[0])

    const dialog = screen.getByRole('dialog')
    const input = within(dialog).getByLabelText('Начальный баланс')
    await user.clear(input)
    await user.type(input, '2000')
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      expect(financeApi.saveAccount).toHaveBeenCalledWith('token', expect.objectContaining({startingBalance: 2000}), 1)
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(await screen.findByText('5 300,00 ₽')).toBeInTheDocument()
  })

  it('позволяет задать отрицательный начальный баланс', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('tab', { name: 'Счета' }))
    await user.click(screen.getAllByRole('button', { name: 'Настройки' })[0])

    const dialog = screen.getByRole('dialog')
    const input = within(dialog).getByLabelText('Начальный баланс')
    await user.clear(input)
    await user.type(input, '-250')
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      expect(financeApi.saveAccount).toHaveBeenCalledWith('token', expect.objectContaining({startingBalance: -250}), 1)
    })
  })

  it('не отправляет пустой начальный баланс', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('tab', { name: 'Счета' }))
    await user.click(screen.getAllByRole('button', { name: 'Настройки' })[0])

    const dialog = screen.getByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Начальный баланс'))
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    expect(financeApi.saveAccount).not.toHaveBeenCalled()
    expect(within(dialog).getByText('Укажите сумму с точностью до копеек')).toBeInTheDocument()
  })

  it('обновляет баланс после сохранения операции', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    expect(financeApi.getBalance).toHaveBeenCalledTimes(1)

    await user.click(await screen.findByLabelText('Добавить Продукты'))
    await user.type(screen.getByLabelText('Сумма'), '200{Enter}')

    await waitFor(() => {
      expect(financeApi.saveOperation).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(financeApi.getBalance).toHaveBeenCalledTimes(2)
    })
  })

  it('перечитывает статистику и показывает добавленную категорию при возврате на вкладку', async () => {
    let allCategories = [...categories]
    financeApi.listCategories.mockImplementation(() => Promise.resolve(allCategories))

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('4 300,00 ₽')

    await user.click(screen.getByRole('tab', { name: 'Статистика' }))
    await within(screen.getByRole('tabpanel', { name: 'Статистика' })).findByText('Зарплата')
    expect(financeApi.listOperationsByRange).toHaveBeenCalledTimes(1)

    allCategories = [...categories, { id: 99, type: 'EXPENSE', name: 'Кафе', group: null }]
    await user.click(screen.getByRole('tab', { name: 'Категории' }))
    const catPanel = screen.getByRole('tabpanel', { name: 'Категории' })
    await within(catPanel).findByText('Зарплата')
    await user.click(within(catPanel).getByRole('button', { name: 'Добавить категорию' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Тип'), 'EXPENSE')
    await user.type(within(dialog).getByLabelText('Название'), 'Кафе')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))
    await waitFor(() => expect(financeApi.createCategory).toHaveBeenCalledWith('token', expect.objectContaining({ name: 'Кафе' })))

    await user.click(screen.getByRole('tab', { name: 'Статистика' }))
    expect(
      await within(screen.getByRole('tabpanel', { name: 'Статистика' })).findByText('Кафе'),
    ).toBeInTheDocument()
    expect(financeApi.listOperationsByRange).toHaveBeenCalledTimes(2)
  })

  it('показывает блок прихода перед блоком ухода с цветовыми классами', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    expect(await within(panel).findByText('Зарплата')).toBeInTheDocument()
    const blocks = panel.querySelectorAll('.category-group')
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).toHaveTextContent('Зарплата')
    expect(blocks[1]).toHaveTextContent('Продукты')
    expect(blocks[0]).toHaveClass('category-item-income')
    expect(blocks[1]).toHaveClass('category-item-expense')
  })

  it('объединяет категории одной группы в блок с заголовком', async () => {
    financeApi.listCategories.mockResolvedValue([
      { id: 11, type: 'INCOME', name: 'Зарплата', group: 'Работа' },
      { id: 13, type: 'INCOME', name: 'Премия', group: 'Работа' },
    ])
    const user = userEvent.setup()
    const panel = await openCategories(user)

    expect(await within(panel).findByText('Зарплата')).toBeInTheDocument()
    const blocks = panel.querySelectorAll('.category-group')
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toHaveClass('category-group')
    expect(blocks[0]).toHaveClass('category-group-framed')
    expect(within(panel).getByRole('heading', { name: 'Работа' })).toBeInTheDocument()
    expect(within(blocks[0]).getByText('Зарплата')).toBeInTheDocument()
    expect(within(blocks[0]).getByText('Премия')).toBeInTheDocument()
  })

  it('показывает категории без группы отдельными блоками', async () => {
    financeApi.listCategories.mockResolvedValue([
      { id: 11, type: 'INCOME', name: 'Зарплата', group: null },
      { id: 13, type: 'INCOME', name: 'Премия', group: null },
    ])
    const user = userEvent.setup()
    const panel = await openCategories(user)

    expect(await within(panel).findByText('Зарплата')).toBeInTheDocument()
    const blocks = panel.querySelectorAll('.category-group')
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).not.toHaveClass('category-group-framed')
    expect(blocks[1]).not.toHaveClass('category-group-framed')
    expect(within(panel).queryByRole('heading')).not.toBeInTheDocument()
  })

  it('показывает пустое состояние при отсутствии категорий', async () => {
    financeApi.listCategories.mockResolvedValue([])
    const user = userEvent.setup()
    const panel = await openCategories(user)

    expect(await within(panel).findByText('У вас пока нет категорий.')).toBeInTheDocument()
  })

  it('располагает кнопки действий последовательно и показывает план после них', async () => {
    financeApi.listCategories.mockResolvedValue([
      { id: 11, type: 'INCOME', name: 'Зарплата', group: null, plannedAmount: 500 },
      { id: 12, type: 'EXPENSE', name: 'Продукты', group: null, plannedAmount: null },
    ])
    const user = userEvent.setup()
    const panel = await openCategories(user)

    const salaryItem = (await within(panel).findByText('Зарплата')).closest('.category-item')
    const actions = salaryItem.querySelector('.category-actions')
    expect(actions.querySelectorAll('button')).toHaveLength(2)
    expect(Array.from(actions.querySelectorAll('button')).map((button) => button.textContent)).toEqual([
      'Редактировать',
      'Удалить',
    ])

    const plan = salaryItem.querySelector('.category-plan')
    expect(plan).toHaveTextContent('500.00')
    expect(actions.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const productsItem = within(panel).getByText('Продукты').closest('.category-item')
    expect(productsItem.querySelector('.category-plan')).toBeNull()
  })

  it('создаёт категорию с типом, названием и группой', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Добавить категорию' }))

    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Тип'), 'INCOME')
    await user.type(within(dialog).getByLabelText('Название'), 'Подарок')
    await user.type(within(dialog).getByLabelText('Группа'), 'Работа')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))

    await waitFor(() => {
      expect(financeApi.createCategory).toHaveBeenCalledWith('token', {
        type: 'INCOME',
        name: 'Подарок',
        group: 'Работа',
        plannedAmount: null,
      })
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('создаёт категорию с плановой суммой', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Добавить категорию' }))

    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Тип'), 'EXPENSE')
    await user.type(within(dialog).getByLabelText('Название'), 'Продукты')
    await user.type(within(dialog).getByLabelText('Группа'), 'Еда')
    await user.type(within(dialog).getByLabelText('Плановая сумма в месяц'), '1500.50')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))

    await waitFor(() => {
      expect(financeApi.createCategory).toHaveBeenCalledWith('token', {
        type: 'EXPENSE',
        name: 'Продукты',
        group: 'Еда',
        plannedAmount: 1500.5,
      })
    })
  })

  it('не создаёт категорию с недопустимой плановой суммой', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Добавить категорию' }))

    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Тип'), 'EXPENSE')
    await user.type(within(dialog).getByLabelText('Название'), 'Продукты')
    await user.type(within(dialog).getByLabelText('Плановая сумма в месяц'), '0')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))

    expect(financeApi.createCategory).not.toHaveBeenCalled()
    expect(
      within(dialog).getByText('Плановая сумма должна быть положительным числом'),
    ).toBeInTheDocument()
  })

  it('не создаёт категорию без типа и названия', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Добавить категорию' }))

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }))

    expect(financeApi.createCategory).not.toHaveBeenCalled()
    expect(within(dialog).getByText('Выберите тип категории')).toBeInTheDocument()
    expect(within(dialog).getByText('Укажите название категории')).toBeInTheDocument()
  })

  it('редактирует название и группу, не меняя тип', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Редактировать Зарплата' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Тип')).toBeDisabled()

    const nameInput = within(dialog).getByLabelText('Название')
    await user.clear(nameInput)
    await user.type(nameInput, 'Премия')

    const groupInput = within(dialog).getByLabelText('Группа')
    await user.clear(groupInput)
    await user.type(groupInput, 'Бонусы')

    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      expect(financeApi.updateCategory).toHaveBeenCalledWith('token', 11, {
        name: 'Премия',
        group: 'Бонусы',
        plannedAmount: null,
      })
    })
  })

  it('предзаполняет план при редактировании и убирает его пустым полем', async () => {
    financeApi.listCategories.mockResolvedValue([
      { id: 11, type: 'INCOME', name: 'Зарплата', group: 'Работа', plannedAmount: 800 },
    ])
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Редактировать Зарплата' }))

    const dialog = screen.getByRole('dialog')
    const planInput = within(dialog).getByLabelText('Плановая сумма в месяц')
    expect(planInput).toHaveValue('800.00')

    await user.clear(planInput)
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      expect(financeApi.updateCategory).toHaveBeenCalledWith('token', 11, {
        name: 'Зарплата',
        group: 'Работа',
        plannedAmount: null,
      })
    })
  })

  it('не редактирует категорию с пустым названием', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Редактировать Зарплата' }))

    const dialog = screen.getByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Название'))
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    expect(financeApi.updateCategory).not.toHaveBeenCalled()
    expect(within(dialog).getByText('Укажите название категории')).toBeInTheDocument()
  })

  it('удаляет категорию после подтверждения', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Удалить Зарплата' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Удалить «Зарплата»?')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }))

    await waitFor(() => {
      expect(financeApi.removeCategory).toHaveBeenCalledWith('token', 11)
    })
    await waitFor(() => {
      expect(within(panel).queryByText('Зарплата')).not.toBeInTheDocument()
    })
    expect(within(panel).getByText('Продукты')).toBeInTheDocument()
  })

  it('не удаляет категорию при отмене подтверждения', async () => {
    const user = userEvent.setup()
    const panel = await openCategories(user)

    await within(panel).findByText('Зарплата')
    await user.click(within(panel).getByRole('button', { name: 'Удалить Зарплата' }))

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))

    expect(financeApi.removeCategory).not.toHaveBeenCalled()
    expect(within(panel).getByText('Зарплата')).toBeInTheDocument()
  })

  it('изменение порядка на вкладке «Категории» отражается в перечитываемом списке', async () => {
    let stored = [
      { id: 11, type: 'INCOME', name: 'Зарплата', group: null },
      { id: 13, type: 'INCOME', name: 'Премия', group: null },
      { id: 12, type: 'EXPENSE', name: 'Продукты', group: null },
    ]
    financeApi.listCategories.mockImplementation(() => Promise.resolve(stored))
    financeApi.reorderCategories.mockImplementation((token, type, ids) => {
      const byId = new Map(stored.map((category) => [category.id, category]))
      const rest = stored.filter((category) => category.type !== type)
      stored = [...ids.map((id) => byId.get(id)), ...rest]
      return Promise.resolve(null)
    })

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('tab', { name: 'Категории' }))
    const panel = screen.getByRole('tabpanel', { name: 'Категории' })
    await within(panel).findByText('Зарплата')

    await user.click(within(panel).getByRole('button', { name: 'Переместить «Зарплата» ниже' }))
    await waitFor(() => {
      expect(financeApi.reorderCategories).toHaveBeenCalledWith('token', 'INCOME', [13, 11])
    })

    await user.click(screen.getByRole('tab', { name: 'Операции' }))
    const operationsPanel = screen.getByRole('tabpanel', { name: 'Операции' })
    await within(operationsPanel).findByLabelText('Добавить Премия')
    const rows = operationsPanel.querySelectorAll('.movement')
    expect(rows[0]).toHaveTextContent('Продукты')
    expect(rows[1]).toHaveTextContent('Премия')
    expect(rows[2]).toHaveTextContent('Зарплата')
  })

  it('показывает кнопку импорта рядом с переводом и открывает модальное окно', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    const header = document.querySelector('.wallet')
    const buttons = header.querySelectorAll('button')
    expect(buttons[0]).toHaveTextContent('Перевод')
    expect(buttons[1]).toHaveTextContent('Импорт')

    await user.click(screen.getByRole('button', { name: 'Импорт' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Месяц и год')).toHaveAttribute('type', 'month')
    expect(within(dialog).getByLabelText('Файл CSV')).toHaveAttribute('type', 'file')
  })

  it('импортирует файл, показывает сводку и перечитывает данные', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    expect(financeApi.getBalance).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Импорт' }))
    const dialog = screen.getByRole('dialog')
    await user.upload(within(dialog).getByLabelText('Файл CSV'), new File(['csv'], 'Деньги.csv', { type: 'text/csv' }))
    await user.click(within(dialog).getByRole('button', { name: 'Импортировать' }))

    expect(financeApi.importFile).toHaveBeenCalledWith('token', {
      accountId: 1,
      year: expect.any(Number),
      month: expect.any(Number),
      file: expect.any(File),
    })
    expect(await within(dialog).findByText('Создано категорий: 1. Записано операций: 2.')).toBeInTheDocument()
    await waitFor(() => expect(financeApi.getBalance).toHaveBeenCalledTimes(2))
  })

  it('не отправляет импорт без выбранного файла', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('button', { name: 'Импорт' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Импортировать' }))

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Выберите файл для импорта')
    expect(financeApi.importFile).not.toHaveBeenCalled()
  })

  it('показывает ошибку импорта', async () => {
    financeApi.importFile.mockRejectedValue(new Error('Файл не содержит статей'))
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('button', { name: 'Импорт' }))
    const dialog = screen.getByRole('dialog')
    await user.upload(within(dialog).getByLabelText('Файл CSV'), new File(['csv'], 'Деньги.csv', { type: 'text/csv' }))
    await user.click(within(dialog).getByRole('button', { name: 'Импортировать' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Файл не содержит статей')
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument()
  })

  it('блокирует повторный импорт во время запроса', async () => {
    const pending = deferred()
    financeApi.importFile.mockReturnValue(pending.promise)
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('button', { name: 'Импорт' }))
    const dialog = screen.getByRole('dialog')
    await user.upload(within(dialog).getByLabelText('Файл CSV'), new File(['csv'], 'Деньги.csv', { type: 'text/csv' }))
    const submit = within(dialog).getByRole('button', { name: 'Импортировать' })
    await user.click(submit)

    expect(financeApi.importFile).toHaveBeenCalledTimes(1)
    expect(submit).toBeDisabled()

    pending.resolve({ createdCategories: 0, savedOperations: 0 })
    await waitFor(() => expect(submit).not.toBeDisabled())
  })

  it('закрывает модальное окно импорта без отправки', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('4 300,00 ₽')
    await user.click(screen.getByRole('button', { name: 'Импорт' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(financeApi.importFile).not.toHaveBeenCalled()
  })
})

describe('Счета и движения', () => {
  it('предлагает недостающую сумму и разрешает пополнить с запасом', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByLabelText('Добавить Продукты'))
    const price = screen.getByLabelText('Сумма')
    expect(price).toHaveFocus()
    await user.type(price, '3000')
    const toggle = screen.getByLabelText('Пополнить перед покупкой')
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    const amount = screen.getByLabelText('Сумма перевода')
    expect(amount).toHaveValue('1700')
    await user.clear(amount)
    await user.type(amount, '5000{Enter}')
    expect(financeApi.saveOperation).toHaveBeenCalledWith('token', expect.objectContaining({
      amount: 3000, accountId: 1, categoryId: 12, topUp: { sourceAccountId: 2, amount: 5000 },
    }), undefined)
  })

  it('сохраняет расход с дефицитом без пополнения и отменяет ввод по Esc', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByLabelText('Добавить Продукты'))
    await user.keyboard('1301{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(financeApi.saveOperation).not.toHaveBeenCalled()
    await user.click(screen.getByLabelText('Добавить Продукты'))
    await user.keyboard('1301{Enter}')
    expect(financeApi.saveOperation.mock.calls[0][1]).not.toHaveProperty('topUp')
  })

  it('меняет направление перевода и сохраняет ввод при ошибке', async () => {
    const user = userEvent.setup()
    financeApi.saveTransfer.mockRejectedValueOnce(new Error('Ошибка перевода'))
    renderPage()
    await user.click(await screen.findByText('⇄ Перевод'))
    await user.type(screen.getByLabelText('Сумма'), '500')
    await user.click(screen.getByText('⇅ Поменять местами'))
    expect(screen.getByText('Банк · 2 500,00 ₽')).toBeVisible()
    await user.click(screen.getByText('Сохранить'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка перевода')
    expect(screen.getByLabelText('Сумма')).toHaveValue('500')
    expect(financeApi.saveTransfer).toHaveBeenCalledWith('token', expect.objectContaining({
      sourceAccountId: 2, destinationAccountId: 1, amount: 500,
    }), undefined)
  })

  it('редактирует перевод из истории и требует подтверждения удаления', async () => {
    const user = userEvent.setup()
    financeApi.movements.mockResolvedValue([{ type: 'TRANSFER', id: 8, date: balance.asOfDate, amount: 500,
      sourceAccountId: 2, destinationAccountId: 1 }])
    renderPage()
    await user.click(await screen.findByRole('tab', {name:'Счета'}))
    await user.click(await screen.findByLabelText('Изменить Банк → Карта'))
    await user.clear(screen.getByLabelText('Сумма'))
    await user.type(screen.getByLabelText('Сумма'), '300{Enter}')
    expect(financeApi.saveTransfer).toHaveBeenCalledWith('token', expect.objectContaining({amount:300}), 8)
    await user.click(await screen.findByLabelText('Удалить Банк → Карта'))
    expect(screen.getByText('Удалить запись?')).toBeVisible()
    await user.click(screen.getByText('Отмена'))
  })

  it.each([false, true])('удаляет перевод только при явном выборе %s', async pair => {
    const user = userEvent.setup()
    financeApi.movements.mockResolvedValue([
      { type: 'EXPENSE', categoryId: 12, id: 7, accountId: 1, transferId: 8, amount: 500, date: balance.asOfDate },
      { type: 'TRANSFER', id: 8, amount: 500, sourceAccountId: 2, destinationAccountId: 1, date: balance.asOfDate },
    ])
    renderPage()
    await user.click(await screen.findByLabelText('Удалить Продукты'))
    const checkbox = screen.getByLabelText('Также удалить связанный перевод')
    expect(checkbox).not.toBeChecked()
    if (pair) await user.click(checkbox)
    await user.click(screen.getByText('Удалить'))
    expect(financeApi.removeOperation).toHaveBeenCalledWith('token', 7, pair ? 8 : undefined)
  })

  it('показывает сумму архива и пересчитывает сверку при конфликте', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByText('Карта', { exact: false, selector: '.wallet-cards span' }))
    await user.click(screen.getAllByText('В архив')[0])
    expect(screen.getByText(/Перевести 1 300,00 ₽ на/)).toBeVisible()
    await user.click(screen.getByText('Отмена'))
    expect(financeApi.accountAction).not.toHaveBeenCalled()
    await user.click(screen.getAllByText('Сверить')[0])
    await user.type(screen.getByLabelText('Фактический баланс'), '1000')
    expect(screen.getByText('Корректировка -300,00 ₽')).toBeVisible()
    financeApi.accountAction.mockRejectedValueOnce(new ApiError('Остаток изменился', 409))
    financeApi.getBalance.mockResolvedValue({ ...balance, accounts: [{ ...card, balance: 1200 }, bank] })
    await user.click(screen.getByText('Подтвердить'))
    expect(await screen.findByText('Корректировка -200,00 ₽')).toBeVisible()
    await user.click(screen.getByText('Подтвердить'))
    expect(financeApi.accountAction).toHaveBeenLastCalledWith('token',1,'reconciliations',
      expect.objectContaining({ expectedBalance:1200, actualBalance:1000 }))
  })

  it('отменяет импорт при пересечении с прежними данными', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    financeApi.listOperationsByRange.mockResolvedValue([{ migrated: true }])
    renderPage()
    await user.click(await screen.findByText('Импорт'))
    await user.selectOptions(screen.getByLabelText('Счёт'), '2')
    await user.upload(screen.getByLabelText('Файл CSV'), new File(['csv'], 'test.csv', {type:'text/csv'}))
    await user.click(screen.getByText('Импортировать'))
    expect(confirm).toHaveBeenCalled()
    expect(financeApi.listOperationsByRange).toHaveBeenCalledWith('token','2026-12-01','2026-12-31',2)
    expect(financeApi.importFile).not.toHaveBeenCalled()
    confirm.mockRestore()
  })
})

it('перечитывает остатки после полуночи в часовом поясе сервиса', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-12-15T20:59:55Z'))
    financeApi.getBalance.mockResolvedValueOnce({ ...balance, timeZone: 'Europe/Moscow' })
      .mockResolvedValue({ ...balance, timeZone: 'Europe/Moscow', asOfDate: '2026-12-16' })
    await act(async () => { renderPage() })
    expect(screen.getByLabelText('Дата')).toHaveValue('2026-12-15')
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(screen.getByLabelText('Дата')).toHaveValue('2026-12-16')
    expect(financeApi.movements).toHaveBeenLastCalledWith('token', { date: '2026-12-16' })
  } finally {
    vi.useRealTimers()
  }
})
