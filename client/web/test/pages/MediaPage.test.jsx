import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import MediaPage from '../../src/pages/MediaPage'
import { AuthProvider } from '../../src/auth/AuthProvider'
import { RequireAuth } from '../../src/auth/RequireAuth'
import { ApiError } from '../../src/api/client'

vi.mock('../../src/api/authApi', () => ({
  authApi: { login: vi.fn(), register: vi.fn(), refresh: vi.fn(), logout: vi.fn() },
}))

vi.mock('../../src/api/mediaApi', () => ({
  mediaApi: {
    collections: vi.fn(),
    createCollection: vi.fn(),
    addCollectionItems: vi.fn(),
    reorderCollection: vi.fn(),
    removeCollectionItem: vi.fn(),
    renameCollection: vi.fn(),
    deleteCollection: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

import { authApi } from '../../src/api/authApi'
import { mediaApi } from '../../src/api/mediaApi'

const ITEMS = {
  FILM: [{ id: 1, type: 'FILM', title: 'Дюна', description: null, status: 'IN_PROGRESS' }],
  BOOK: [{ id: 2, type: 'BOOK', title: 'Солярис', description: null, status: 'NOT_STARTED' }],
  GAME: [],
}

function renderMedia(initialEntries = ['/media']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<p>Форма входа</p>} />
          <Route path="/" element={<p>Главная страница</p>} />
          <Route
            path="/media"
            element={
              <RequireAuth>
                <MediaPage />
              </RequireAuth>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  authApi.refresh.mockResolvedValue({ accessToken: 'jwt-token', email: 'user@example.com' })
  mediaApi.collections.mockResolvedValue([])
  mediaApi.list.mockImplementation((token, type) => Promise.resolve(ITEMS[type] ?? []))
})

describe('MediaPage', () => {
  it('убирает запись только из коллекции, позволяет отменить и повторить после ошибки', async () => {
    const user = userEvent.setup()
    mediaApi.collections.mockResolvedValue([{ id: 7, name: 'Сага' }])
    mediaApi.list.mockResolvedValue([{ ...ITEMS.FILM[0], collectionId: 7, collectionPosition: 3 }])
    mediaApi.removeCollectionItem.mockRejectedValueOnce(new Error('Ошибка сохранения')).mockResolvedValue(null)
    renderMedia()
    await screen.findByText('Сага · № 3')
    await user.click(screen.getByRole('tab', { name: 'Коллекции' }))
    const panel = within(screen.getByRole('tabpanel'))
    await user.click(await panel.findByText('Сага'))
    const detach = panel.getByRole('button', { name: 'Убрать из коллекции «Дюна»' })
    await user.click(detach)
    await user.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(mediaApi.removeCollectionItem).not.toHaveBeenCalled()
    await user.click(detach)
    await user.click(screen.getByRole('button', { name: 'Убрать' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ошибка сохранения')
    expect(panel.getByText('№ 3 · Дюна')).toBeVisible()
    mediaApi.list.mockResolvedValueOnce(ITEMS.FILM)
    await user.click(screen.getByRole('button', { name: 'Убрать' }))
    expect(mediaApi.removeCollectionItem).toHaveBeenCalledWith('jwt-token', 7, 1)
    expect(mediaApi.remove).not.toHaveBeenCalled()
    expect(panel.getByText(/Пустая коллекция/)).toBeVisible()
    await user.click(panel.getByRole('button', { name: 'Добавить записи' }))
    expect(within(screen.getByRole('dialog')).getByText('Дюна')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Отмена' }))
    await user.click(screen.getByRole('tab', { name: 'Фильмы' }))
    expect(screen.getByText('Дюна')).toBeVisible()
    expect(screen.queryByText('Сага · № 3')).toBeNull()
  })

  it('перетаскивает карточку в пределах раздела и пересчитывает номера', async () => {
    const user = userEvent.setup()
    const books = ['Первая', 'Вторая', 'Третья'].map((title, index) => ({
      ...ITEMS.BOOK[0], title, id: index + 10, collectionId: 7,
    }))
    mediaApi.collections.mockResolvedValue([{ id: 7, name: 'Сага' }])
    mediaApi.list.mockImplementation((token, type) => Promise.resolve(type ? ITEMS[type] : [
      ...books, { ...ITEMS.FILM[0], collectionId: 7, collectionPosition: 4 },
    ]))
    mediaApi.reorderCollection.mockResolvedValue(null)
    renderMedia()
    await user.click(await screen.findByRole('tab', { name: 'Коллекции' }))
    const panel = within(screen.getByRole('tabpanel'))
    await user.click(await panel.findByText('Сага'))
    const cards = within(panel.getAllByRole('list')[1])
    const [first, , last] = cards.getAllByRole('listitem')
    const dataTransfer = { setData: vi.fn() }
    fireEvent.dragStart(last, { dataTransfer })
    fireEvent.dragOver(first, { dataTransfer })
    fireEvent.drop(first, { dataTransfer })
    await waitFor(() => expect(cards.getAllByRole('listitem')[0]).toHaveTextContent('№ 1 · Третья'))
    expect(cards.getAllByRole('listitem')[1]).toHaveTextContent('№ 2 · Первая')
    expect(cards.getAllByRole('listitem')[2]).toHaveTextContent('№ 3 · Вторая')
    expect(panel.getByText('№ 4 · Дюна')).toBeVisible()
    expect(mediaApi.reorderCollection).toHaveBeenCalledWith('jwt-token', 7, 'BOOK', [12, 10, 11])
    mediaApi.reorderCollection.mockRejectedValueOnce(new Error('Не удалось изменить порядок'))
    await user.click(cards.getByRole('button', { name: 'Переместить позже: Третья' }))
    expect(await panel.findByRole('alert')).toHaveTextContent('Не удалось изменить порядок')
    expect(cards.getAllByRole('listitem')[0]).toHaveTextContent('№ 1 · Третья')
  })

  it('добавляет за один раз записи разных видов и обновляет открытую вкладку', async () => {
    const user = userEvent.setup()
    const book = { ...ITEMS.BOOK[0], collectionId: 2, collectionPosition: 7 }
    const existing = { id: 8, type: 'GAME', title: 'Hades', collectionId: 1 }
    mediaApi.collections.mockResolvedValue([{ id: 1, name: 'Фантастика' }, { id: 2, name: 'Классика' }])
    mediaApi.list.mockImplementation((token, type) => Promise.resolve(type ? ITEMS[type] : [...ITEMS.FILM, book, existing]))
    mediaApi.addCollectionItems.mockResolvedValue(null)
    renderMedia()
    await screen.findByText('Дюна')
    await user.click(screen.getByRole('tab', { name: 'Коллекции' }))
    const panel = within(screen.getByRole('tabpanel'))
    await user.click(await panel.findByText('Фантастика'))
    await user.click(panel.getAllByRole('button', { name: 'Добавить записи' })[0])
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.queryByText('Hades')).toBeNull()
    await user.type(dialog.getByRole('searchbox'), 'дюн')
    await user.click(dialog.getByRole('checkbox', { name: /Выбрать все найденные/ }))
    await user.clear(dialog.getByRole('searchbox'))
    await user.selectOptions(dialog.getByLabelText('Вид записи'), 'BOOK')
    await user.click(dialog.getByText('Солярис'))
    expect(dialog.getByText('Перенос из «Классика»')).toBeVisible()
    expect(dialog.getByRole('status')).toHaveTextContent('прежние номера сбросятся')
    mediaApi.list.mockResolvedValueOnce([{ ...ITEMS.FILM[0], collectionId: 1 }])
    await user.click(dialog.getByRole('button', { name: 'Добавить (2)' }))
    expect(mediaApi.addCollectionItems).toHaveBeenCalledWith('jwt-token', 1, [
      { id: 1, sourceCollectionId: null }, { id: 2, sourceCollectionId: 2 },
    ])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(panel.getByText('Солярис')).toBeVisible()
    expect(panel.getByText('Пустая коллекция · 0 из 0 · 0%')).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Фильмы' }))
    expect(within(screen.getByRole('listitem')).getByText('Фантастика')).toBeVisible()
  })

  it('сохраняет выбор при ошибке и позволяет отменить добавление', async () => {
    const user = userEvent.setup()
    mediaApi.collections.mockResolvedValue([{ id: 1, name: 'Сага' }])
    mediaApi.list.mockResolvedValue(ITEMS.FILM)
    mediaApi.addCollectionItems.mockRejectedValue(new Error('Ошибка сохранения'))
    renderMedia()
    await user.click(await screen.findByRole('tab', { name: 'Коллекции' }))
    await user.click(await within(screen.getByRole('tabpanel')).findByText('Сага'))
    await user.click(screen.getByRole('button', { name: 'Добавить записи' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('button', { name: 'Добавить (0)' })).toBeDisabled()
    await user.click(dialog.getByText('Дюна'))
    await user.click(dialog.getByRole('button', { name: 'Добавить (1)' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('Ошибка сохранения')
    expect(dialog.getByRole('checkbox', { name: /Дюна/ })).toBeChecked()
    await user.click(dialog.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mediaApi.addCollectionItems).toHaveBeenCalledTimes(1)
  })

  it('создаёт пустую коллекцию и позволяет выбрать её при добавлении игры', async () => {
    const user = userEvent.setup()
    mediaApi.createCollection.mockResolvedValue({ id: 8, name: 'Resident Evil' })
    renderMedia()
    await user.click(await screen.findByRole('tab', { name: 'Коллекции' }))
    await user.click(await screen.findByRole('button', { name: 'Создать коллекцию' }))
    await user.type(screen.getByLabelText('Название коллекции'), 'Resident Evil')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.createCollection).toHaveBeenCalledWith('jwt-token', 'Resident Evil')
    await user.click(screen.getByRole('tab', { name: 'Игры' }))
    await user.click(screen.getByRole('button', { name: 'Добавить игру' }))
    await user.selectOptions(screen.getByLabelText('Коллекция'), '8')
    await user.type(screen.getByLabelText('Название'), 'Resident Evil 2')
    await user.type(screen.getByLabelText('Номер в коллекции'), '2')
    mediaApi.create.mockResolvedValue({ id: 4, title: 'Resident Evil 2', type: 'GAME', collectionId: 8 })
    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(mediaApi.create).toHaveBeenCalledWith('jwt-token', expect.objectContaining({
      type: 'GAME', collection: { id: 8, position: 2 },
    }))
  })

  it('показывает все виды и статистику, синхронизирует переименование и удаление', async () => {
    const user = userEvent.setup()
    const film = { ...ITEMS.FILM[0], collectionId: 7, collectionPosition: 1, rating: 9 }
    const book = { ...ITEMS.BOOK[0], title: 'Дюна', collectionId: 7, collectionPosition: 1, status: 'COMPLETED' }
    mediaApi.collections.mockResolvedValue([{ id: 7, name: 'Dune' }])
    mediaApi.list.mockImplementation((token, type) => Promise.resolve(type ? [film] : [film, book]))
    mediaApi.renameCollection.mockResolvedValue({ id: 7, name: 'Арракис' })
    mediaApi.deleteCollection.mockResolvedValue(null)
    renderMedia()
    await screen.findByText('Dune · № 1')
    await user.click(screen.getByRole('tab', { name: 'Коллекции' }))
    const panel = within(screen.getByRole('tabpanel'))
    await user.click(await panel.findByText('Dune'))
    expect(panel.getByText('В процессе · 1 из 2 · 50%')).toBeVisible()
    expect(panel.getByText('★ 9 / 10')).toBeVisible()
    expect(panel.getByText('Фильмы · 0 из 1')).toBeVisible()
    expect(panel.getByText('Книги · 1 из 1')).toBeVisible()
    await user.click(panel.getByRole('button', { name: 'Переименовать' }))
    await user.clear(screen.getByLabelText('Название коллекции'))
    await user.type(screen.getByLabelText('Название коллекции'), 'Арракис')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.renameCollection).toHaveBeenCalledWith('jwt-token', 7, 'Арракис')
    expect(panel.getByText('Арракис')).toBeVisible()
    await user.click(panel.getByRole('button', { name: 'Удалить коллекцию' }))
    await user.click(screen.getByRole('button', { name: 'Удалить' }))
    expect(mediaApi.deleteCollection).toHaveBeenCalledWith('jwt-token', 7)
    await user.click(screen.getByRole('tab', { name: 'Фильмы' }))
    expect(screen.getByText('Дюна')).toBeVisible()
    expect(screen.queryByText(/№ 1/)).toBeNull()
  })

  it('создаёт коллекцию прямо в форме и предлагает её в другом разделе', async () => {
    const user = userEvent.setup()
    mediaApi.update.mockResolvedValue({ ...ITEMS.FILM[0], collectionId: 5, collectionPosition: 2 })
    renderMedia()
    await user.click(await screen.findByRole('button', { name: 'Редактировать Дюна' }))
    await user.selectOptions(screen.getByLabelText('Коллекция'), 'new')
    await user.type(screen.getByLabelText('Название коллекции'), 'Dune')
    await user.type(screen.getByLabelText('Номер в коллекции'), '2')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.update).toHaveBeenCalledWith('jwt-token', 1, expect.objectContaining({
      collection: { name: 'Dune', position: 2 },
    }))
    expect(screen.getByText('Dune · № 2')).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Книги' }))
    await user.click(screen.getByRole('button', { name: 'Добавить книгу' }))
    expect(within(screen.getByLabelText('Коллекция')).getByText('Dune')).toHaveValue('5')
  })

  it('группирует по номеру, сворачивает и фильтрует коллекции', async () => {
    const user = userEvent.setup()
    mediaApi.collections.mockResolvedValue([{ id: 7, name: 'Dune' }])
    mediaApi.list.mockResolvedValue([
      { ...ITEMS.FILM[0], collectionId: 7, collectionPosition: 2 },
      { ...ITEMS.FILM[0], id: 2, title: 'Начало', collectionId: 7, collectionPosition: 1 },
      { ...ITEMS.FILM[0], id: 3, title: 'Контакт' },
    ])
    renderMedia()
    await user.click(await screen.findByRole('button', { name: 'По коллекциям' }))
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Начало')
    await user.click(screen.getByRole('button', { name: /Dune.*Завершено/ }))
    expect(screen.queryByText('Начало')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Фильтр по коллекции'), 'none')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('Контакт')).toBeVisible()
    await user.selectOptions(screen.getByLabelText('Фильтр по коллекции'), '7')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('открывает по умолчанию подвкладку «Фильмы» и показывает вкладки по порядку', async () => {
    renderMedia()

    expect(await screen.findByRole('heading', { name: 'Медиатека' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Фильмы',
      'Сериалы',
      'Книги',
      'Игры',
      'Коллекции',
    ])
    expect(screen.getByRole('tab', { name: 'Фильмы' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await screen.findByText('Дюна')).toBeInTheDocument()
    expect(mediaApi.list).toHaveBeenCalledWith('jwt-token', 'FILM')
  })

  it('обновляет уже открытую вкладку сериалов после переноса фильма', async () => {
    const user = userEvent.setup()
    renderMedia()
    await screen.findByText('Дюна')
    await user.click(screen.getByRole('tab', { name: 'Сериалы' }))
    await screen.findByText('Здесь пока нет сериалов.')
    await user.click(screen.getByRole('tab', { name: 'Фильмы' }))
    await user.click(screen.getByRole('button', { name: 'Редактировать Дюна' }))
    await user.selectOptions(screen.getByLabelText('Раздел'), 'SERIES')
    const moved = { ...ITEMS.FILM[0], type: 'SERIES' }
    mediaApi.update.mockResolvedValue(moved)
    mediaApi.list.mockResolvedValueOnce([moved])
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(mediaApi.update).toHaveBeenCalledWith('jwt-token', 1, expect.objectContaining({ type: 'SERIES' }))
    await screen.findByText('Здесь пока нет фильмов.')
    await user.click(screen.getByRole('tab', { name: 'Сериалы' }))
    expect(await screen.findByText('Дюна')).toBeVisible()
    expect(mediaApi.list).toHaveBeenLastCalledWith('jwt-token', 'SERIES')
  })

  it('загружает записи выбранной подвкладки', async () => {
    const user = userEvent.setup()
    renderMedia()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('tab', { name: 'Книги' }))

    expect(await screen.findByText('Солярис')).toBeInTheDocument()
    expect(mediaApi.list).toHaveBeenCalledWith('jwt-token', 'BOOK')
  })

  it('показывает пустое состояние для подвкладки без записей', async () => {
    const user = userEvent.setup()
    renderMedia()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('tab', { name: 'Игры' }))

    expect(await screen.findByText('Здесь пока нет игр.')).toBeInTheDocument()
  })

  it('сохраняет поиск, статус и сортировку отдельно для каждой вкладки', async () => {
    const user = userEvent.setup()
    renderMedia()
    await screen.findByText('Дюна')
    const panel = () => within(screen.getByRole('tabpanel'))
    await user.type(panel().getByRole('searchbox'), 'дюн')
    await user.selectOptions(panel().getByLabelText('Фильтр по статусу'), 'IN_PROGRESS')
    await user.selectOptions(panel().getByLabelText('Сортировка по оценке'), 'asc')
    await user.click(screen.getByRole('tab', { name: 'Книги' }))
    expect(await panel().findByText('Солярис')).toBeVisible()
    expect(panel().getByRole('searchbox')).toHaveValue('')
    expect(panel().getByLabelText('Фильтр по статусу')).toHaveValue('')
    expect(panel().getByLabelText('Сортировка по оценке')).toHaveValue('')
    await user.click(screen.getByRole('tab', { name: 'Фильмы' }))
    expect(panel().getByRole('searchbox')).toHaveValue('дюн')
    expect(panel().getByLabelText('Фильтр по статусу')).toHaveValue('IN_PROGRESS')
    expect(panel().getByLabelText('Сортировка по оценке')).toHaveValue('asc')
  })

  it('сохраняет данные подвкладки при переключении и не перезапрашивает их', async () => {
    const user = userEvent.setup()
    renderMedia()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('tab', { name: 'Книги' }))
    await screen.findByText('Солярис')
    await user.click(screen.getByRole('tab', { name: 'Фильмы' }))

    expect(await screen.findByText('Дюна')).toBeVisible()
    const filmCalls = mediaApi.list.mock.calls.filter((call) => call[1] === 'FILM')
    expect(filmCalls).toHaveLength(1)
  })

  it('возвращает на главную страницу по ссылке', async () => {
    const user = userEvent.setup()
    renderMedia()
    await screen.findByText('Дюна')

    await user.click(screen.getByRole('link', { name: /На главную/ }))

    expect(await screen.findByText('Главная страница')).toBeInTheDocument()
  })

  it('перенаправляет неаутентифицированного пользователя на вход', async () => {
    authApi.refresh.mockRejectedValue(new ApiError('no session', 401))

    renderMedia()

    expect(await screen.findByText('Форма входа')).toBeInTheDocument()
    expect(mediaApi.list).not.toHaveBeenCalled()
  })

  it('показывает ошибку загрузки внутри подвкладки', async () => {
    mediaApi.list.mockRejectedValue(new ApiError('Сервис недоступен', 500))

    renderMedia()

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервис недоступен')
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
  })
})
