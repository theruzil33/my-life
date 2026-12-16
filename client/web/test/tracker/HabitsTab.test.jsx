import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import HabitsTab from '../../src/tracker/HabitsTab'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../../src/api/client'

vi.mock('../../src/auth/AuthContext', () => ({
  useAuth: () => ({ accessToken: 'token' }),
}))

vi.mock('../../src/api/trackerApi', () => ({
  trackerApi: {
    listOnDate: vi.fn(),
    catalog: vi.fn(),
    changeState: vi.fn(),
    describe: vi.fn(),
    history: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    markCompleted: vi.fn(),
    unmarkCompleted: vi.fn(),
  },
}))

vi.mock('../../src/tracker/dates', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    todayIso: () => '2026-09-17',
    isFuture: (iso) => iso > '2026-09-17',
  }
})

import { trackerApi } from '../../src/api/trackerApi'

const TODAY = '2026-09-17'

const dailyHabits = [
  {
    id: 1,
    name: 'Зарядка',
    startDate: '2026-09-01',
    frequency: 'DAILY',
    weekdays: [],
    date: TODAY,
    completed: false,
  },
  {
    id: 2,
    name: 'Чтение',
    startDate: '2026-09-01',
    frequency: 'DAILY',
    weekdays: [],
    date: TODAY,
    completed: true,
  },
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

async function openModal(user) {
  await user.click(screen.getByRole('button', { name: 'Добавить привычку' }))
  return screen.getByRole('dialog')
}

async function openRename(user, name) {
  await user.click(screen.getByRole('button', { name: `Переименовать ${name}` }))
  return screen.getByRole('dialog')
}

beforeEach(() => {
  vi.resetAllMocks()
  trackerApi.listOnDate.mockResolvedValue(dailyHabits)
  trackerApi.create.mockResolvedValue({ id: 99 })
})

describe('HabitsTab', () => {
  it('загружает привычки на сегодняшнюю дату', async () => {
    render(<HabitsTab />)

    expect(await screen.findByText('Зарядка')).toBeInTheDocument()
    expect(screen.getByText('Чтение')).toBeInTheDocument()
    expect(trackerApi.listOnDate).toHaveBeenCalledWith('token', TODAY, 'HABIT')
  })

  it('показывает пустое состояние', async () => {
    trackerApi.listOnDate.mockResolvedValue([])
    render(<HabitsTab />)

    expect(await screen.findByText('На выбранную дату привычек нет.')).toBeInTheDocument()
  })

  it('показывает ошибку загрузки без списка', async () => {
    trackerApi.listOnDate.mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0))
    render(<HabitsTab />)

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.queryByText('Зарядка')).not.toBeInTheDocument()
  })

  it('загружает привычки на выбранную прошлую дату', async () => {
    trackerApi.listOnDate.mockImplementation((token, date) =>
      Promise.resolve(
        date === '2026-09-10' ? [{ ...dailyHabits[0], completed: true, date }] : dailyHabits,
      ),
    )
    render(<HabitsTab />)

    await screen.findByText('Зарядка')
    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2026-09-10' } })

    await waitFor(() =>
      expect(trackerApi.listOnDate).toHaveBeenCalledWith('token', '2026-09-10', 'HABIT'),
    )
    expect(await screen.findByRole('checkbox', { name: 'Зарядка' })).toBeChecked()
  })

  it('не позволяет выбрать будущую дату', async () => {
    render(<HabitsTab />)

    const dateInput = await screen.findByLabelText('Дата')
    expect(dateInput).toHaveAttribute('max', TODAY)

    fireEvent.change(dateInput, { target: { value: '2026-09-18' } })

    expect(dateInput.value).toBe(TODAY)
    expect(trackerApi.listOnDate).not.toHaveBeenCalledWith('token', '2026-09-18', 'HABIT')
  })

  it('отмечает выполнение привычки', async () => {
    const user = userEvent.setup()
    trackerApi.markCompleted.mockResolvedValue({ ...dailyHabits[0], completed: true })
    render(<HabitsTab />)

    const checkbox = await screen.findByRole('checkbox', { name: 'Зарядка' })
    expect(checkbox).not.toBeChecked()

    await user.click(checkbox)

    await waitFor(() => expect(checkbox).toBeChecked())
    expect(trackerApi.markCompleted).toHaveBeenCalledWith('token', 1, TODAY)
  })

  it('снимает отметку выполнения', async () => {
    const user = userEvent.setup()
    trackerApi.unmarkCompleted.mockResolvedValue({ ...dailyHabits[1], completed: false })
    render(<HabitsTab />)

    const checkbox = await screen.findByRole('checkbox', { name: 'Чтение' })
    expect(checkbox).toBeChecked()

    await user.click(checkbox)

    await waitFor(() => expect(checkbox).not.toBeChecked())
    expect(trackerApi.unmarkCompleted).toHaveBeenCalledWith('token', 2, TODAY)
  })

  it('возвращает чекбокс в исходное состояние при ошибке отметки', async () => {
    const user = userEvent.setup()
    trackerApi.markCompleted.mockRejectedValue(
      new ApiError('Habit is not scheduled on the given date', 400),
    )
    render(<HabitsTab />)

    const checkbox = await screen.findByRole('checkbox', { name: 'Зарядка' })
    await user.click(checkbox)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Habit is not scheduled on the given date',
    )
    expect(checkbox).not.toBeChecked()
  })

  it('блокирует чекбокс во время запроса', async () => {
    const user = userEvent.setup()
    const { promise, resolve } = deferred()
    trackerApi.markCompleted.mockReturnValue(promise)
    render(<HabitsTab />)

    const checkbox = await screen.findByRole('checkbox', { name: 'Зарядка' })
    await user.click(checkbox)

    expect(checkbox).toBeDisabled()

    resolve({ ...dailyHabits[0], completed: true })

    await waitFor(() => expect(checkbox).not.toBeDisabled())
    expect(checkbox).toBeChecked()
  })

  it('открывает модальное окно создания', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    const dialog = await openModal(user)

    expect(dialog).toBeInTheDocument()
    expect(screen.getByLabelText('Название')).toHaveFocus()
    expect(screen.getByLabelText('Дата начала')).toHaveValue(TODAY)
    expect(screen.getByRole('radio', { name: 'Ежедневно' })).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: 'Понедельник' })).not.toBeInTheDocument()
  })

  it('показывает отдельные чекбоксы для частей дня', async () => {
    trackerApi.listOnDate.mockResolvedValue([
      {
        id: 7,
        name: 'Чистил зубы',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        date: TODAY,
        completed: false,
        timeOfDay: ['MORNING', 'EVENING'],
        completions: [
          { timeOfDay: 'MORNING', completed: true },
          { timeOfDay: 'EVENING', completed: false },
        ],
      },
    ])
    render(<HabitsTab />)

    expect(await screen.findByRole('checkbox', { name: 'Чистил зубы — Утро' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Чистил зубы — Вечер' })).not.toBeChecked()
    expect(screen.getByText('Чистил зубы')).toBeInTheDocument()
  })

  it('отмечает отдельную часть дня', async () => {
    const user = userEvent.setup()
    const activity = {
      id: 7,
      name: 'Чистил зубы',
      startDate: '2026-09-01',
      frequency: 'DAILY',
      weekdays: [],
      type: 'HABIT',
      date: TODAY,
      completed: false,
      timeOfDay: ['MORNING', 'EVENING'],
      completions: [
        { timeOfDay: 'MORNING', completed: true },
        { timeOfDay: 'EVENING', completed: false },
      ],
    }
    trackerApi.listOnDate.mockResolvedValue([activity])
    trackerApi.markCompleted.mockResolvedValue({
      ...activity,
      completed: true,
      completions: [
        { timeOfDay: 'MORNING', completed: true },
        { timeOfDay: 'EVENING', completed: true },
      ],
    })
    render(<HabitsTab />)

    const evening = await screen.findByRole('checkbox', { name: 'Чистил зубы — Вечер' })
    await user.click(evening)

    await waitFor(() => expect(evening).toBeChecked())
    expect(trackerApi.markCompleted).toHaveBeenCalledWith('token', 7, TODAY, 'EVENING')
    expect(screen.getByRole('checkbox', { name: 'Чистил зубы — Утро' })).toBeChecked()
  })

  it('создаёт активность с частями дня', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Чистил зубы')
    await user.click(screen.getByRole('checkbox', { name: 'Утро' }))
    await user.click(screen.getByRole('checkbox', { name: 'Вечер' }))
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    await waitFor(() =>
      expect(trackerApi.create).toHaveBeenCalledWith('token', {
        name: 'Чистил зубы',
        startDate: TODAY,
        frequency: 'DAILY',
        weekdays: [],
        timeOfDay: ['MORNING', 'EVENING'],
        type: 'HABIT',
      }),
    )
  })

  it('изменяет части дня у существующей активности', async () => {
    const user = userEvent.setup()
    trackerApi.listOnDate.mockResolvedValue([
      {
        id: 7,
        name: 'Чистил зубы',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        date: TODAY,
        completed: true,
        timeOfDay: ['MORNING', 'EVENING'],
        completions: [
          { timeOfDay: 'MORNING', completed: true },
          { timeOfDay: 'EVENING', completed: true },
        ],
      },
    ])
    trackerApi.update.mockResolvedValue({ id: 7 })
    render(<HabitsTab />)
    await screen.findByText('Чистил зубы')

    await user.click(screen.getByRole('button', { name: 'Время суток Чистил зубы' }))
    const dialog = screen.getByRole('dialog')
    expect(screen.getByRole('checkbox', { name: 'Утро' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Вечер' })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Вечер' }))
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() =>
      expect(trackerApi.update).toHaveBeenCalledWith('token', 7, {
        name: 'Чистил зубы',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        timeOfDay: ['MORNING'],
        type: 'HABIT',
      }),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('checkbox', { name: 'Чистил зубы — Вечер' }),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('checkbox', { name: 'Чистил зубы — Утро' })).toBeChecked()
  })

  it('очищает набор частей дня', async () => {
    const user = userEvent.setup()
    trackerApi.listOnDate.mockResolvedValue([
      {
        id: 7,
        name: 'Чистил зубы',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        date: TODAY,
        completed: true,
        timeOfDay: ['MORNING'],
        completions: [{ timeOfDay: 'MORNING', completed: true }],
      },
    ])
    trackerApi.update.mockResolvedValue({ id: 7 })
    render(<HabitsTab />)
    await screen.findByText('Чистил зубы')

    await user.click(screen.getByRole('button', { name: 'Время суток Чистил зубы' }))
    const dialog = screen.getByRole('dialog')
    await user.click(screen.getByRole('checkbox', { name: 'Утро' }))
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() =>
      expect(trackerApi.update).toHaveBeenCalledWith(
        'token',
        7,
        expect.objectContaining({ timeOfDay: [] }),
      ),
    )
    expect(await screen.findByRole('checkbox', { name: 'Чистил зубы' })).not.toBeChecked()
  })

  it('отменяет изменение частей дня', async () => {
    const user = userEvent.setup()
    trackerApi.listOnDate.mockResolvedValue([
      {
        id: 7,
        name: 'Чистил зубы',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        date: TODAY,
        completed: false,
        timeOfDay: ['MORNING'],
        completions: [{ timeOfDay: 'MORNING', completed: false }],
      },
    ])
    render(<HabitsTab />)
    await screen.findByText('Чистил зубы')

    await user.click(screen.getByRole('button', { name: 'Время суток Чистил зубы' }))
    const dialog = screen.getByRole('dialog')
    await user.click(screen.getByRole('checkbox', { name: 'Вечер' }))
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trackerApi.update).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox', { name: 'Чистил зубы — Утро' })).toBeInTheDocument()
  })

  it('переименование сохраняет части дня', async () => {
    const user = userEvent.setup()
    trackerApi.listOnDate.mockResolvedValue([
      {
        id: 7,
        name: 'Чистил зубы',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        date: TODAY,
        completed: false,
        timeOfDay: ['MORNING', 'EVENING'],
        completions: [
          { timeOfDay: 'MORNING', completed: false },
          { timeOfDay: 'EVENING', completed: false },
        ],
      },
    ])
    trackerApi.update.mockResolvedValue({ id: 7, name: 'Чистка зубов' })
    render(<HabitsTab />)
    await screen.findByText('Чистил зубы')

    await openRename(user, 'Чистил зубы')
    await user.clear(screen.getByLabelText('Название'))
    await user.type(screen.getByLabelText('Название'), 'Чистка зубов')
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))

    await waitFor(() =>
      expect(trackerApi.update).toHaveBeenCalledWith('token', 7, {
        name: 'Чистка зубов',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        timeOfDay: ['MORNING', 'EVENING'],
        type: 'HABIT',
      }),
    )
  })

  it('отклоняет создание без названия', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    expect(await screen.findByText('Укажите название привычки')).toBeInTheDocument()
    expect(trackerApi.create).not.toHaveBeenCalled()
  })

  it('отклоняет создание с датой начала в будущем', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Новая')
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: '2026-09-18' } })
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    expect(
      await screen.findByText('Дата начала не может быть позже сегодняшней'),
    ).toBeInTheDocument()
    expect(trackerApi.create).not.toHaveBeenCalled()
  })

  it('показывает дни недели только для периодичности по дням', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.click(screen.getByRole('radio', { name: 'По дням недели' }))

    expect(screen.getByRole('checkbox', { name: 'Понедельник' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Создать' }))
    expect(await screen.findByText('Выберите хотя бы один день недели')).toBeInTheDocument()
    expect(trackerApi.create).not.toHaveBeenCalled()
  })

  it('создаёт ежедневную привычку и обновляет список', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Медитация')
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    await waitFor(() =>
      expect(trackerApi.create).toHaveBeenCalledWith('token', {
        name: 'Медитация',
        startDate: TODAY,
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        timeOfDay: [],
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(trackerApi.listOnDate).toHaveBeenCalledTimes(2)
  })

  it('создаёт привычку по конкретным дням недели', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Бассейн')
    await user.click(screen.getByRole('radio', { name: 'По дням недели' }))
    await user.click(screen.getByRole('checkbox', { name: 'Понедельник' }))
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    await waitFor(() =>
      expect(trackerApi.create).toHaveBeenCalledWith('token', {
        name: 'Бассейн',
        startDate: TODAY,
        frequency: 'SPECIFIC_WEEKDAYS',
        weekdays: ['MONDAY'],
        type: 'HABIT',
        timeOfDay: [],
      }),
    )
  })

  it('создаёт привычку с прошлой датой начала', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Йога')
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: '2026-09-10' } })
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    await waitFor(() =>
      expect(trackerApi.create).toHaveBeenCalledWith('token', {
        name: 'Йога',
        startDate: '2026-09-10',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        timeOfDay: [],
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('отправляет признак отметки прошлого при установленном чекбоксе', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Йога')
    fireEvent.change(screen.getByLabelText('Дата начала'), { target: { value: '2026-09-10' } })

    const pastCheckbox = screen.getByRole('checkbox', { name: 'Отметить прошлое выполненным' })
    expect(pastCheckbox).not.toBeChecked()
    await user.click(pastCheckbox)
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    await waitFor(() =>
      expect(trackerApi.create).toHaveBeenCalledWith('token', {
        name: 'Йога',
        startDate: '2026-09-10',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        timeOfDay: [],
        markPastCompleted: true,
      }),
    )
  })

  it('закрывает модальное окно без создания', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.click(screen.getByRole('button', { name: 'Отмена' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trackerApi.create).not.toHaveBeenCalled()
  })

  it('показывает ошибку трекера при создании и сохраняет введённые значения', async () => {
    const user = userEvent.setup()
    trackerApi.create.mockRejectedValue(new ApiError('Habit name must not be blank', 400))
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openModal(user)
    await user.type(screen.getByLabelText('Название'), 'Медитация')
    await user.click(screen.getByRole('button', { name: 'Создать' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Habit name must not be blank')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Название')).toHaveValue('Медитация')
  })

  it('открывает переименование с текущим названием', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openRename(user, 'Зарядка')

    expect(screen.getByLabelText('Название')).toHaveValue('Зарядка')
  })

  it('переименовывает привычку и обновляет название в списке', async () => {
    const user = userEvent.setup()
    trackerApi.update.mockResolvedValue({ id: 1, name: 'Утренняя зарядка' })
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openRename(user, 'Зарядка')
    await user.clear(screen.getByLabelText('Название'))
    await user.type(screen.getByLabelText('Название'), 'Утренняя зарядка')
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))

    await waitFor(() =>
      expect(trackerApi.update).toHaveBeenCalledWith('token', 1, {
        name: 'Утренняя зарядка',
        startDate: '2026-09-01',
        frequency: 'DAILY',
        weekdays: [],
        type: 'HABIT',
        timeOfDay: [],
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText('Утренняя зарядка')).toBeInTheDocument()
    expect(screen.queryByText('Зарядка')).not.toBeInTheDocument()
  })

  it('передаёт неизменное расписание при переименовании', async () => {
    const user = userEvent.setup()
    trackerApi.listOnDate.mockResolvedValue([
      {
        id: 3,
        name: 'Бассейн',
        startDate: '2026-08-01',
        frequency: 'SPECIFIC_WEEKDAYS',
        weekdays: ['MONDAY', 'WEDNESDAY'],
        date: TODAY,
        completed: false,
        type: 'HABIT',
        timeOfDay: [],
      },
    ])
    trackerApi.update.mockResolvedValue({ id: 3, name: 'Плавание' })
    render(<HabitsTab />)
    await screen.findByText('Бассейн')

    await openRename(user, 'Бассейн')
    await user.clear(screen.getByLabelText('Название'))
    await user.type(screen.getByLabelText('Название'), 'Плавание')
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))

    await waitFor(() =>
      expect(trackerApi.update).toHaveBeenCalledWith('token', 3, {
        name: 'Плавание',
        startDate: '2026-08-01',
        frequency: 'SPECIFIC_WEEKDAYS',
        weekdays: ['MONDAY', 'WEDNESDAY'],
        type: 'HABIT',
        timeOfDay: [],
      }),
    )
  })

  it('отклоняет переименование без названия', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openRename(user, 'Зарядка')
    await user.clear(screen.getByLabelText('Название'))
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))

    expect(await screen.findByText('Укажите название привычки')).toBeInTheDocument()
    expect(trackerApi.update).not.toHaveBeenCalled()
  })

  it('сохраняет прежнее название при ошибке переименования', async () => {
    const user = userEvent.setup()
    trackerApi.update.mockRejectedValue(new ApiError('Habit name must not be blank', 400))
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await openRename(user, 'Зарядка')
    await user.clear(screen.getByLabelText('Название'))
    await user.type(screen.getByLabelText('Название'), 'Новое')
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Habit name must not be blank')
    expect(screen.getByText('Зарядка')).toBeInTheDocument()
  })

  it('удаляет привычку после подтверждения', async () => {
    const user = userEvent.setup()
    trackerApi.remove.mockResolvedValue(null)
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await user.click(screen.getByRole('button', { name: 'Удалить Зарядка' }))
    await user.click(screen.getByRole('button', { name: 'Удалить' }))

    await waitFor(() => expect(trackerApi.remove).toHaveBeenCalledWith('token', 1))
    await waitFor(() => expect(screen.queryByText('Зарядка')).not.toBeInTheDocument())
    expect(screen.getByText('Чтение')).toBeInTheDocument()
  })

  it('отмена удаления сохраняет привычку', async () => {
    const user = userEvent.setup()
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await user.click(screen.getByRole('button', { name: 'Удалить Зарядка' }))
    await user.click(screen.getByRole('button', { name: 'Отмена' }))

    expect(trackerApi.remove).not.toHaveBeenCalled()
    expect(screen.getByText('Зарядка')).toBeInTheDocument()
  })

  it('сохраняет привычку при ошибке удаления', async () => {
    const user = userEvent.setup()
    trackerApi.remove.mockRejectedValue(new ApiError('Habit not found', 404))
    render(<HabitsTab />)
    await screen.findByText('Зарядка')

    await user.click(screen.getByRole('button', { name: 'Удалить Зарядка' }))
    await user.click(screen.getByRole('button', { name: 'Удалить' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Habit not found')
    expect(screen.getByText('Зарядка')).toBeInTheDocument()
  })
})

it('создаёт цель по количеству дней без заполнения прошлого', async () => {
  const user = userEvent.setup()
  render(<HabitsTab />)
  await openModal(user)
  await user.type(screen.getByLabelText('Название'), 'Спорт')
  await user.click(screen.getByText('Несколько дней в неделю'))
  expect(screen.queryByText('Отметить прошлое выполненным')).not.toBeInTheDocument()
  await user.selectOptions(screen.getByRole('combobox'), '4')
  await user.click(screen.getByText('Создать'))
  expect(trackerApi.create).toHaveBeenCalledWith(
    'token',
    expect.objectContaining({ frequency: 'WEEKLY', weeklyGoal: 4 }),
  )
})

it('находит привычку вне плана и возвращает её с паузы', async () => {
  const user = userEvent.setup()
  const item = { ...dailyHabits[0], type: 'HABIT', state: 'PAUSED' }
  trackerApi.catalog.mockResolvedValueOnce([item]).mockResolvedValue([{ ...item, state: 'ACTIVE' }])
  trackerApi.changeState.mockResolvedValue({ ...item, state: 'ACTIVE' })
  render(<HabitsTab />)
  await user.click(screen.getByText('Управление и архив'))
  await user.click(await screen.findByText('На паузе · 1'))
  await user.click(screen.getByText('Возобновить'))
  expect(trackerApi.changeState).toHaveBeenCalledWith('token', 1, 'ACTIVE')
  await user.click(await screen.findByText('Активно · 1'))
  expect(screen.getByText('Зарядка')).toBeInTheDocument()
})

it('сохраняет количество и комментарий в выбранный день', async () => {
  const user = userEvent.setup()
  trackerApi.describe.mockResolvedValue({ ...dailyHabits[0], completed: true })
  render(<HabitsTab />)
  await user.click(await screen.findByLabelText('Подробности Зарядка'))
  await user.clear(screen.getByLabelText('Количество'))
  await user.type(screen.getByLabelText('Количество'), '3')
  await user.type(screen.getByLabelText('Комментарий'), 'Подходы')
  await user.click(screen.getByText('Сохранить'))
  expect(trackerApi.describe).toHaveBeenCalledWith('token', 1, TODAY, null, {
    quantity: 3,
    note: 'Подходы',
  })
  expect(screen.getByLabelText('Зарядка')).toBeChecked()
})
