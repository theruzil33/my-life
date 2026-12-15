export const money = value => Number(value).toLocaleString('ru-RU', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
}) + ' ₽'

export function parseAmount(raw, signed = false) {
  const value = String(raw).trim().replace(',', '.')
  if (!/^-?\d+(\.\d{1,2})?$/.test(value) || (!signed && Number(value) <= 0)
      || !Number.isSafeInteger(Math.round(Number(value) * 100))) return null
  return Number(value)
}

export function sum(rows) {
  return rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100
}
