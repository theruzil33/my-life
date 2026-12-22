import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MediaTab from '../../src/media/MediaTab'
import { ApiError } from '../../src/api/client'

vi.mock('../../src/auth/AuthContext', () => ({
  useAuth: () => ({ accessToken: 'token' }),
}))

vi.mock('../../src/api/mediaApi', () => ({
  mediaApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

import { mediaApi } from '../../src/api/mediaApi'

const TAB = {
  type: 'FILM',
  addLabel: 'Добавить фильм',
  emptyMessage: 'Здесь пока нет фильмов.',
  modalTitle: 'Новый фильм',
  editTitle: 'Редактировать фильм',
}

const films = [
  {
    id: 1,
    type: 'FILM',
    title: 'Дюна',
    description: 'Экранизация романа',
    status: 'IN_PROGRESS',
  },
  { id: 2, type: 'FILM', title: 'Прибытие', description: null, status: 'NOT_STARTED' },
]

function renderTab() {
  return render(<MediaTab {...TAB} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  mediaApi.list.mockResolvedValue(films)
  mediaApi.create.mockResolvedValue({
    id: 3,
    type: 'FILM',
    title: 'Новый',
    description: null,
    status: 'NOT_STARTED',
  })
  mediaApi.update.mockImplementation((token, id, values) => Promise.resolve({ id, type: 'FILM', ...values }))
  mediaApi.remove.mockResolvedValue(null)
})

describe('MediaTab', () => {
  it('совмещает поиск по части названия и фильтр статуса без повторной загрузки', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')
    const search = screen.getByRole('searchbox')
    await user.type(search, '  Юн  ')
    expect(screen.getByText('Дюна')).toBeVisible()
    expect(screen.queryByText('Прибытие')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Фильтр по статусу'), 'NOT_STARTED')
    expect(screen.getByText('Ничего не найдено')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Сбросить поиск и фильтр' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    await user.selectOptions(screen.getByLabelText('Фильтр по статусу'), 'IN_PROGRESS')
    expect(screen.getByText('Дюна')).toBeVisible()
    expect(screen.queryByText('Прибытие')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Статус Дюна'), 'COMPLETED')
    expect(screen.getByText('Ничего не найдено')).toBeVisible()
    expect(mediaApi.list).toHaveBeenCalledTimes(1)
  })

  it('сортирует числовые оценки в обе стороны, оставляя записи без оценки в конце', async () => {
    const user = userEvent.setup()
    mediaApi.list.mockResolvedValue([
      films[0],
      { ...films[1], rating: 2 },
      { ...films[0], id: 3, title: 'Контакт', rating: 10 },
    ])
    renderTab()
    await screen.findByText('Дюна')
    const order = screen.getByLabelText('Сортировка по оценке')
    const titles = () => screen.getAllByRole('listitem').map((card) =>
      within(card).getByText(/^(Дюна|Прибытие|Контакт)$/).textContent,
    )
    await user.selectOptions(order, 'desc')
    expect(titles()).toEqual(['Контакт', 'Прибытие', 'Дюна'])
    await user.selectOptions(order, 'asc')
    expect(titles()).toEqual(['Прибытие', 'Контакт', 'Дюна'])
    await user.selectOptions(screen.getByLabelText('Оценка Дюна'), '6')
    expect(titles()).toEqual(['Прибытие', 'Дюна', 'Контакт'])
    await user.selectOptions(order, '')
    expect(titles()).toEqual(['Дюна', 'Прибытие', 'Контакт'])
  })

  it('уменьшает изображение и отправляет обложку при создании', async () => {
    const user = userEvent.setup()
    const cover = 'data:image/jpeg;base64,AABB'
    const bitmap = { width: 1200, height: 1500, close: vi.fn() }
    const drawImage = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage })
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(cover)
    try {
      renderTab()
      await screen.findByText('Дюна')
      await user.click(screen.getByRole('button', { name: 'Добавить фильм' }))
      await user.type(screen.getByLabelText('Название'), 'Новый')
      await user.upload(screen.getByLabelText('Обложка'), new File(['image'], 'cover.png', { type: 'image/png' }))
      expect(await screen.findByAltText('Предпросмотр обложки')).toHaveAttribute('src', cover)
      expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 360, 450)
      await user.click(screen.getByRole('button', { name: 'Добавить' }))
      expect(mediaApi.create).toHaveBeenCalledWith('token', expect.objectContaining({ cover }))
    } finally {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    }
  })

  it('показывает обложку и удаляет её при сохранении', async () => {
    const user = userEvent.setup()
    const cover = 'data:image/jpeg;base64,AABB'
    mediaApi.list.mockResolvedValue([{ ...films[0], cover }])
    renderTab()
    expect(await screen.findByAltText('Обложка «Дюна»')).toHaveAttribute('src', cover)
    await user.click(screen.getByRole('button', { name: 'Редактировать Дюна' }))
    expect(screen.getByAltText('Предпросмотр обложки')).toHaveAttribute('src', cover)
    await user.click(screen.getByRole('button', { name: 'Удалить обложку' }))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.update).toHaveBeenCalledWith('token', 1, expect.objectContaining({ cover: '' }))
    expect(screen.queryByAltText('Обложка «Дюна»')).toBeNull()
  })

  it('загружает и показывает записи своего вида', async () => {
    renderTab()

    expect(await screen.findByText('Дюна')).toBeInTheDocument()
    expect(screen.getByText('Экранизация романа')).toBeInTheDocument()
    expect(screen.getByLabelText('Статус Дюна')).toHaveValue('IN_PROGRESS')
    expect(mediaApi.list).toHaveBeenCalledWith('token', 'FILM')
  })

  it('не показывает блок описания у записи без описания', async () => {
    renderTab()

    expect(await screen.findByText('Прибытие')).toBeInTheDocument()
    expect(screen.queryByText('Экранизация романа')).toBeInTheDocument()
    expect(document.querySelectorAll('.media-description')).toHaveLength(1)
  })

  it('показывает сообщение об отсутствии записей', async () => {
    mediaApi.list.mockResolvedValue([])

    renderTab()

    expect(await screen.findByText('Здесь пока нет фильмов.')).toBeInTheDocument()
  })

  it('показывает ошибку загрузки и повторяет запрос', async () => {
    const user = userEvent.setup()
    mediaApi.list.mockRejectedValueOnce(new ApiError('Ошибка загрузки', 500))

    renderTab()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Ошибка загрузки')

    await user.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(await screen.findByText('Дюна')).toBeInTheDocument()
    expect(mediaApi.list).toHaveBeenCalledTimes(2)
  })

  it('создаёт запись через форму и добавляет её в список', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Добавить фильм' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Название'), 'Интерстеллар')
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }))

    await waitFor(() => {
      expect(mediaApi.create).toHaveBeenCalledWith('token', {
        type: 'FILM',
        title: 'Интерстеллар',
        description: '',
        status: 'NOT_STARTED',
      })
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByText('Новый')).toBeInTheDocument()
  })

  it('не отправляет форму создания с пустым названием', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Добавить фильм' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }))

    expect(within(dialog).getByText('Укажите название.')).toBeInTheDocument()
    expect(mediaApi.create).not.toHaveBeenCalled()
  })

  it('показывает ошибку сервера в форме создания без потери введённых значений', async () => {
    const user = userEvent.setup()
    mediaApi.create.mockRejectedValue(new ApiError('Такое название уже есть', 400))
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Добавить фильм' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Название'), 'Дюна')
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Такое название уже есть')
    expect(within(dialog).getByLabelText('Название')).toHaveValue('Дюна')
  })

  it('ставит, меняет и снимает оценку прямо на карточке', async () => {
    const user = userEvent.setup()
    renderTab()
    const select = await screen.findByLabelText('Оценка Дюна')
    expect(select).toHaveValue('')
    for (const rating of [10, 7, null]) {
      const value = rating === null ? '' : String(rating)
      await user.selectOptions(select, value)
      expect(mediaApi.update).toHaveBeenLastCalledWith('token', 1, expect.objectContaining({ rating }))
      expect(select).toHaveValue(value)
    }
  })

  it('восстанавливает оценку после ошибки сохранения', async () => {
    const user = userEvent.setup()
    mediaApi.list.mockResolvedValue([{ ...films[0], rating: 9 }])
    mediaApi.update.mockRejectedValue(new Error('Ошибка сохранения'))
    renderTab()
    const select = await screen.findByLabelText('Оценка Дюна')
    await user.selectOptions(select, '3')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка сохранения')
    expect(select).toHaveValue('9')
  })

  it('передаёт оценку при создании', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')
    await user.click(screen.getByRole('button', { name: 'Добавить фильм' }))
    await user.type(screen.getByLabelText('Название'), 'Новый')
    await user.selectOptions(screen.getByLabelText('Оценка'), '8')
    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(mediaApi.create).toHaveBeenCalledWith('token', expect.objectContaining({ rating: 8 }))
  })

  it('меняет статус записи прямо в списке', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')

    await user.selectOptions(screen.getByLabelText('Статус Дюна'), 'COMPLETED')

    await waitFor(() => {
      expect(mediaApi.update).toHaveBeenCalledWith('token', 1, {
        title: 'Дюна',
        description: 'Экранизация романа',
        status: 'COMPLETED',
      })
    })
    expect(await screen.findByLabelText('Статус Дюна')).toHaveValue('COMPLETED')
  })

  it('возвращает прежний статус и показывает ошибку, если смена не удалась', async () => {
    const user = userEvent.setup()
    mediaApi.update.mockRejectedValue(new ApiError('Не удалось сохранить', 500))
    renderTab()
    await screen.findByText('Дюна')

    await user.selectOptions(screen.getByLabelText('Статус Дюна'), 'COMPLETED')

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось сохранить')
    expect(screen.getByLabelText('Статус Дюна')).toHaveValue('IN_PROGRESS')
    expect(screen.getByText('Дюна')).toBeInTheDocument()
  })

  it('редактирует название, описание и статус записи', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Редактировать Дюна' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Название')).toHaveValue('Дюна')
    expect(within(dialog).getByLabelText('Описание')).toHaveValue('Экранизация романа')

    const titleInput = within(dialog).getByLabelText('Название')
    await user.clear(titleInput)
    await user.type(titleInput, 'Дюна: часть вторая')
    await user.selectOptions(within(dialog).getByLabelText('Статус'), 'COMPLETED')
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => {
      expect(mediaApi.update).toHaveBeenCalledWith('token', 1, {
        title: 'Дюна: часть вторая',
        description: 'Экранизация романа',
        status: 'COMPLETED',
      })
    })
    expect(await screen.findByText('Дюна: часть вторая')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('удаляет запись после подтверждения', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Удалить Дюна' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }))

    await waitFor(() => expect(mediaApi.remove).toHaveBeenCalledWith('token', 1))
    await waitFor(() => expect(screen.queryByText('Дюна')).not.toBeInTheDocument())
    expect(screen.getByText('Прибытие')).toBeInTheDocument()
  })

  it('не удаляет запись при отказе от подтверждения', async () => {
    const user = userEvent.setup()
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Удалить Дюна' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))

    expect(mediaApi.remove).not.toHaveBeenCalled()
    expect(screen.getByText('Дюна')).toBeInTheDocument()
  })

  it('оставляет запись в списке и показывает ошибку, если удаление не удалось', async () => {
    const user = userEvent.setup()
    mediaApi.remove.mockRejectedValue(new ApiError('Не удалось удалить', 500))
    renderTab()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('button', { name: 'Удалить Дюна' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось удалить')
    expect(screen.getByText('Дюна')).toBeInTheDocument()
  })
})

describe('Серии', () => {
  const series = { id: 8, type: 'SERIES', title: 'Тьма', status: 'IN_PROGRESS', seasons: ['101', '00'] }

  function renderSeries() {
    mediaApi.list.mockResolvedValue([series])
    mediaApi.update.mockImplementation((token, id, values) => Promise.resolve({ ...series, ...values }))
    render(<MediaTab {...TAB} type="SERIES" addLabel="Добавить сериал" modalTitle="Новый сериал" />)
  }

  it('позволяет задать разное количество серий и проверяет пустые сезоны', async () => {
    const user = userEvent.setup()
    renderSeries()
    await user.click(screen.getByRole('button', { name: 'Добавить сериал' }))
    await user.type(screen.getByLabelText('Название'), 'Медведь')
    await user.type(screen.getByLabelText('Количество сезонов'), '2')
    await user.type(screen.getByLabelText('Сезон 1 · серий'), '6')
    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(mediaApi.create).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Сезон 2 · серий'), '8')
    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(mediaApi.create).toHaveBeenCalledWith('token', expect.objectContaining({
      type: 'SERIES', seasons: ['000000', '00000000'],
    }))
  })

  it('находит пропущенную серию, отмечает просмотр и позволяет снять отметку', async () => {
    const user = userEvent.setup()
    renderSeries()
    await user.click(await screen.findByText('Далее: сезон 1, серия 2'))
    await user.click(await screen.findByLabelText('Сезон 1, серия 2'))
    expect(mediaApi.update).toHaveBeenCalledWith('token', 8, expect.objectContaining({ seasons: ['111', '00'] }))
    expect(screen.getByText('Далее: сезон 2, серия 1')).toBeVisible()
    await user.click(screen.getByLabelText('Сезон 2, серия 1'))
    await user.click(screen.getByLabelText('Сезон 2, серия 2'))
    expect(screen.getByText('Все серии просмотрены')).toBeVisible()
    await user.click(screen.getByLabelText('Сезон 2, серия 1'))
    expect(screen.getByText('Далее: сезон 2, серия 1')).toBeVisible()
  })

  it('отмечает только выбранный сезон и сворачивает серии без потери прогресса', async () => {
    const user = userEvent.setup()
    renderSeries()
    expect(await screen.findByLabelText('Сезон 1, серия 2')).toHaveAttribute('aria-current', 'step')
    await user.click(screen.getByRole('button', { name: 'Отметить сезон 1 просмотренным' }))
    expect(mediaApi.update).toHaveBeenCalledWith('token', 8, expect.objectContaining({ seasons: ['111', '00'] }))
    expect(screen.getByText('3 из 5 · 60%')).toBeVisible()
    expect(screen.getByLabelText('Сезон 2, серия 1')).toHaveAttribute('aria-current', 'step')
    await user.click(screen.getByRole('button', { name: 'Сезон 1' }))
    expect(screen.queryByLabelText('Сезон 1, серия 2')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Свернуть сезоны' }))
    expect(screen.queryByLabelText('Сезон 2, серия 1')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Показать сезоны' }))
    expect(screen.getByLabelText('Сезон 1, серия 2')).toHaveAttribute('aria-pressed', 'true')
  })

  it('возвращает отметки при ошибке сохранения сезона', async () => {
    const user = userEvent.setup()
    renderSeries()
    mediaApi.update.mockRejectedValue(new Error('Не удалось сохранить сезон'))
    await user.click(await screen.findByRole('button', { name: 'Отметить сезон 1 просмотренным' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось сохранить сезон')
    expect(screen.getByLabelText('Сезон 1, серия 2')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('2 из 5 · 40%')).toBeVisible()
  })

  it('открывает завершённый сериал в компактном виде', async () => {
    const user = userEvent.setup()
    mediaApi.list.mockResolvedValue([{ ...series, seasons: ['111', '11'] }])
    render(<MediaTab {...TAB} type="SERIES" />)
    expect(await screen.findByText('5 из 5 · 100%')).toBeVisible()
    expect(screen.queryByLabelText('Сезон 1, серия 1')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Показать сезоны' }))
    expect(screen.getByLabelText('Сезон 1, серия 1')).toHaveAttribute('aria-pressed', 'true')
  })

  it('раскрывает все сезоны даже у сериалов длиннее 120 серий', async () => {
    const user = userEvent.setup()
    mediaApi.list.mockResolvedValue([{ ...series, seasons: Array(7).fill('1'.repeat(20)) }])
    render(<MediaTab {...TAB} type="SERIES" />)
    await user.click(await screen.findByRole('button', { name: 'Показать сезоны' }))
    expect(screen.getByLabelText('Сезон 1, серия 1')).toBeVisible()
    expect(screen.getByLabelText('Сезон 7, серия 20')).toBeVisible()
  })

  it('на узком экране скрывает весь прогресс до раскрытия и сохраняет отметки', async () => {
    const user = userEvent.setup()
    const width = new EventTarget()
    width.matches = true
    vi.stubGlobal('matchMedia', () => width)
    try {
      renderSeries()
      const toggle = await screen.findByRole('button', { name: 'Показать серии' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('progressbar')).toBeNull()
      expect(screen.queryByText(/Далее:/)).toBeNull()
      expect(screen.queryByLabelText('Сезон 1, серия 2')).toBeNull()
      await user.click(toggle)
      await user.click(screen.getByLabelText('Сезон 1, серия 2'))
      expect(screen.getByText('3 из 5 · 60%')).toBeVisible()
      const collapse = screen.getAllByRole('button', { name: 'Скрыть серии' })
      expect(collapse).toHaveLength(2)
      await user.click(collapse[1])
      expect(toggle).toHaveFocus()
      expect(screen.queryByRole('button', { name: 'Скрыть серии' })).toBeNull()
      expect(screen.queryByRole('progressbar')).toBeNull()
      await user.click(toggle)
      expect(screen.getByLabelText('Сезон 1, серия 2')).toHaveAttribute('aria-pressed', 'true')
      width.matches = false
      act(() => width.dispatchEvent(new Event('change')))
      expect(screen.getByRole('button', { name: 'Свернуть сезоны' })).toBeVisible()
      width.matches = true
      act(() => width.dispatchEvent(new Event('change')))
      expect(screen.getByRole('button', { name: 'Показать серии' })).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('progressbar')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('требует подтвердить потерю отметок при сокращении сезона', async () => {
    const user = userEvent.setup()
    renderSeries()
    await user.click(await screen.findByRole('button', { name: 'Редактировать Тьма' }))
    const count = screen.getByLabelText('Сезон 1 · серий')
    await user.clear(count)
    await user.type(count, '2')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.update).not.toHaveBeenCalled()
    await user.click(screen.getByLabelText(/Удалить отметки о просмотре/))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.update).toHaveBeenCalledWith('token', 8, expect.objectContaining({ seasons: ['10', '00'] }))
  })
})
