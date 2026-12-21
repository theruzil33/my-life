import { request } from './client'

function withQuery(path, params) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.append(key, value)
    }
  })
  const query = search.toString()
  return query ? `${path}?${query}` : path
}

export const mediaApi = {
  collections(token) {
    return request('/media/collections', { token, requiresAuth: true })
  },

  createCollection(token, name) {
    return request('/media/collections', { method: 'POST', body: { name }, token, requiresAuth: true })
  },

  renameCollection(token, id, name) {
    return request(`/media/collections/${id}`, { method: 'PUT', body: { name }, token, requiresAuth: true })
  },

  addCollectionItems(token, id, selections) {
    return request(`/media/collections/${id}/items`, {
      method: 'POST', body: selections, token, requiresAuth: true,
    })
  },

  removeCollectionItem(token, id, itemId) {
    return request(`/media/collections/${id}/items/${itemId}`, {
      method: 'DELETE', token, requiresAuth: true,
    })
  },

  reorderCollection(token, id, type, orderedIds) {
    return request(`/media/collections/${id}/items/${type}/order`, {
      method: 'PUT', body: orderedIds, token, requiresAuth: true,
    })
  },

  deleteCollection(token, id) {
    return request(`/media/collections/${id}`, { method: 'DELETE', token, requiresAuth: true })
  },

  list(token, type) {
    return request(withQuery('/media/items', { type }), { token, requiresAuth: true })
  },

  create(token, item) {
    return request('/media/items', {
      method: 'POST',
      body: {
        type: item.type,
        title: item.title,
        description: item.description ? item.description : null,
        status: item.status,
        cover: item.cover,
        rating: item.rating,
        seasons: item.seasons,
        collection: item.collection,
      },
      token,
      requiresAuth: true,
    })
  },

  update(token, id, item) {
    return request(`/media/items/${id}`, {
      method: 'PUT',
      body: {
        type: item.type,
        title: item.title,
        description: item.description ? item.description : null,
        status: item.status,
        cover: item.cover,
        rating: item.rating,
        seasons: item.seasons,
        collection: item.collection,
      },
      token,
      requiresAuth: true,
    })
  },

  remove(token, id) {
    return request(`/media/items/${id}`, {
      method: 'DELETE',
      token,
      requiresAuth: true,
    })
  },
}
