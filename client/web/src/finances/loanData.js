import { parseAmount } from './money'

export function parseRows(text) {
  return text.trim().split(/\r?\n/).map((line, i) => {
    const [day, price, left, ...extra] = line.trim().split(/[;\t]/).map(s => s.trim().replaceAll(/\s/g, ''))
    const date = day.includes('.') ? day.split('.').reverse().join('-') : day
    const amount = parseAmount(price)
    const remaining = parseAmount(left, true)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !amount || remaining == null || remaining < 0 || extra.length)
      throw new Error('Проверьте строку ' + (i + 1) + '. Нужны дата, платёж и остаток через точку с запятой или табуляцию')
    return { date, amount, remaining }
  })
}

export const paid = d => d.historical ? d.amount :
  d.receipts.reduce((v, r) => v + Math.round(r.amount * 100), 0) / 100

export function outstanding(d) {
  if (d.historical || d.kind === 'ADJUST') return 0
  if (d.kind === 'CARD') return Math.max(0, Math.round((d.amount - paid(d)) * 100) / 100)
  return d.receipts.length ? 0 : d.amount
}

const months = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']

export function title(schedule, loan, used) {
  const legacy = 'Сбер ' + Number(schedule.original).toLocaleString('ru-RU')
  if (loan && loan.name.replaceAll('\u00a0', ' ') !== legacy.replaceAll('\u00a0', ' ')) return loan.name
  const [year, month] = schedule.rows[0].date.split('-')
  const base = `${legacy} (${months[Number(month) - 1]} ${year})`
  let name = base
  for (let i = 2; used.has(name); i++) name = `${base} · ${i}`
  return name
}

export const number = value => value === '' || value == null ? null : Number(value)
export const types = { LOAN: 'Потребительский', MORTGAGE: 'Ипотека', CARD: 'Кредитная карта' }
