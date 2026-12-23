import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RepaymentPlan from '../../src/finances/RepaymentPlan'
import { repayment } from '../../src/finances/repayment'
import { financeApi } from '../../src/api/financeApi'

vi.mock('../../src/api/financeApi', () => ({ financeApi: { loans: vi.fn() } }))
const today = '2027-01-02'
const plan = { monthly: 35, lastLoan: 1, bonuses: [{ date: '2027-01-01', amount: 150 }] }
function loan(id, rate) {
  return { id, rate, name: 'Банк', debt: 100, rows: [
    { date: '2027-01-06', amount: 10, principal: 10, remaining: 90, receipts: [], kind: 'PLAN' },
    { date: '2027-02-06', amount: 90, principal: 90, remaining: 0, receipts: [], kind: 'PLAN' },
  ] }
}

it('распределяет премию по ставке, оставляет выбранный договор последним и ограничивает взносы долгом', () => {
  const { months } = repayment([loan(1,35), loan(2,10), loan(3,20)], today, plan)
  expect(months[0].payments.map(p => [p.loan.id,p.amount,p.bonus])).toEqual([[3,500,false],[3,8500,true],[2,6500,true]])
  expect(months[0].balance).toBe(11500)
  expect(months[1]).toMatchObject({ regular:11500, shortfall:8000, extra:0, balance:0 })
  const single = repayment([loan(1,10)],today,plan).months
  expect(single).toHaveLength(1)
  expect(single[0].unused).toBe(8500)
})

it('учитывает уже оплаченный договор и не дублирует взнос', () => {
  const closed = { debt:0, rows:[{ receipts:[{ date:today, amount:20 }] }] }
  const { months } = repayment([loan(1,10), closed],today,{ monthly:35, bonuses:[] })
  expect(months[0]).toMatchObject({ paid:2000, regular:1000, extra:500 })
})

it('учитывает дни до поздней премии и пропускает прошедшие премии', () => {
  const { months } = repayment([loan(1,10)],today,{ monthly:10, bonuses:[
    { date:'2026-12-28', amount:200 }, { date:'2027-01-28', amount:100 },
  ] })
  expect(months[0]).toMatchObject({ extra:9054, balance:0, unused:946 })
})

it('открывает первый месяц и сохраняет новый бюджет без проведения платежей', async () => {
  financeApi.loans.mockResolvedValueOnce(plan).mockResolvedValueOnce({ ...plan, monthly:50 })
  const user = userEvent.setup()
  render(<RepaymentPlan loans={[loan(1,10)]} today={today} token="token" />)
  expect(await screen.findByText(/Из премии/)).toBeVisible()
  await user.click(screen.getByText('Настроить план'))
  const input = screen.getByLabelText(/Всего на кредиты/)
  await user.clear(input)
  await user.type(input,'50')
  await user.click(screen.getByText('Сохранить план'))
  expect(financeApi.loans).toHaveBeenLastCalledWith('token','/repayment',{ ...plan,monthly:50 })
  expect(financeApi.loans).toHaveBeenCalledTimes(2)
})
