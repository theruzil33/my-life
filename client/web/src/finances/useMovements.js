import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { financeApi } from '../api/financeApi'

export function useMovements(date, accountId, refreshToken) {
  const { accessToken } = useAuth()
  const [result, setResult] = useState(null)
  const key = [date, accountId, refreshToken].join('/')
  useEffect(() => {
    if (!date && !accountId) return
    let cancelled = false
    Promise.all([
      financeApi.listCategories(accessToken),
      financeApi.movements(accessToken, date ? { date } : { accountId }),
    ]).then(([categories, entries]) => {
      if (!cancelled) setResult({ key, categories, entries })
    }).catch(e => {
      if (!cancelled) setResult({ key, error: e.message })
    })
    return () => { cancelled = true }
  }, [accessToken, date, accountId, key])
  return result?.key === key ? result : null
}
