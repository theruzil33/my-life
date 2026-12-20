import { request } from './client'

export const financeApi = {
  loans(token, path = '', body) {
    return request('/finances/loans' + path, {
      method: body === undefined ? 'GET' : 'POST', token, requiresAuth: true, body,
    })
  },

  transfers(token) {
    return request('/finances/transfers', { token, requiresAuth: true })
  },

  getBalance(token) {
    return request('/finances/balance', { token, requiresAuth: true })
  },

  accounts(token, date) {
    return request('/finances/accounts' + (date ? '?date=' + date : ''), { token, requiresAuth: true })
  },

  movements(token, query) {
    return request('/finances/movements?' + new URLSearchParams(query), { token, requiresAuth: true })
  },

  saveAccount(token, data, id) {
    return save(token, 'accounts', data, id)
  },

  accountAction(token, id, action, body) {
    return request(`/finances/accounts/${id}/${action}`, { token, requiresAuth: true, method: 'POST', body })
  },

  orderAccounts(token, ids) {
    return save(token, 'accounts', ids, 'order')
  },

  removeAccount(token, id) {
    return request(`/finances/accounts/${id}`, { token, requiresAuth: true, method: 'DELETE' })
  },

  saveTransfer(token, data, id) {
    return save(token, 'transfers', data, id)
  },

  removeTransfer(token, id) {
    return request(`/finances/transfers/${id}`, { token, requiresAuth: true, method: 'DELETE' })
  },

  listCategories(token) {
    return request('/finances/categories', { token, requiresAuth: true })
  },

  createCategory(token, category) {
    return request('/finances/categories', {
      method: 'POST',
      body: {
        type: category.type,
        name: category.name,
        group: category.group ? category.group : null,
        plannedAmount: category.plannedAmount ?? null,
      },
      token,
      requiresAuth: true,
    })
  },

  updateCategory(token, id, category) {
    return request(`/finances/categories/${id}`, {
      method: 'PUT',
      body: {
        name: category.name,
        group: category.group ? category.group : null,
        plannedAmount: category.plannedAmount ?? null,
      },
      token,
      requiresAuth: true,
    })
  },

  removeCategory(token, id) {
    return request(`/finances/categories/${id}`, {
      method: 'DELETE',
      token,
      requiresAuth: true,
    })
  },

  reorderCategories(token, type, categoryIds) {
    return request('/finances/categories/order', {
      method: 'PUT',
      body: { type, categoryIds },
      token,
      requiresAuth: true,
    })
  },

  listOperationsByDate(token, date) {
    return request(`/finances/operations?date=${date}`, { token, requiresAuth: true })
  },

  listOperationsByRange(token, from, to, accountId) {
    const filter = accountId ? '&accountId=' + accountId : ''
    return request(`/finances/operations?from=${from}&to=${to}${filter}`, { token, requiresAuth: true })
  },

  saveOperation(token, data, id) {
    return save(token, 'operations', data, id)
  },

  removeOperation(token, id, transferId) {
    const linked = transferId ? '?transferId=' + transferId : ''
    return request(`/finances/operations/${id}${linked}`, { method: 'DELETE', token, requiresAuth: true })
  },

  importFile(token, { year, month, file, accountId }) {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('accountId', accountId)
    formData.append('year', year)
    formData.append('month', month)
    return request('/finances/imports', {
      method: 'POST',
      body: formData,
      token,
      requiresAuth: true,
    })
  },
}

function save(token, resource, body, id) {
  return request('/finances/' + resource + (id ? '/' + id : ''), {
    method: id ? 'PUT' : 'POST',
    token,
    requiresAuth: true,
    body,
  })
}
