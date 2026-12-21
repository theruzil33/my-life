export default function RatingSelect({ value, onChange, ...props }) {
  return (
    <select
      {...props}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
    >
      <option value="">Без оценки</option>
      {Array.from({ length: 10 }, (_, index) => (
        <option key={index} value={index + 1}>{index + 1} / 10</option>
      ))}
    </select>
  )
}
