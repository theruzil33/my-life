import { ACTIVITY_TYPE } from './habitOptions'
import ActivityListTab from './ActivityListTab'

export default function TasksTab({ refreshToken = 0, onChange }) {
  return (
    <ActivityListTab
      type={ACTIVITY_TYPE.TASK}
      idPrefix="tasks"
      addLabel="Добавить активность"
      emptyMessage="На выбранную дату активностей нет."
      modalTitle="Новая активность"
      entityLabel="активности"
      renameTitle="Переименовать активность"
      onChange={onChange}
      refreshToken={refreshToken}
    />
  )
}
