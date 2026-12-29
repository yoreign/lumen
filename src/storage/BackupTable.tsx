import { ArrowDownRight } from 'lucide-react'
import type { Inventory } from './inventory'
import './storage.css'

export function BackupTable({
  local,
  file,
  replacing = false,
}: {
  local: Inventory
  file: Inventory
  replacing?: boolean
}) {
  return (
    <table aria-label="Library and backup contents" className="backup-table">
      <thead>
        <tr>
          <th scope="col">Records</th>
          <th scope="col">This tab</th>
          <th scope="col">Backup</th>
        </tr>
      </thead>
      <tbody>
        {(Object.keys(local) as (keyof Inventory)[]).map((label) => {
          const lower = replacing && file[label] < local[label]
          return (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{local[label]}</td>
              <td className={lower ? 'fewer' : undefined}>
                {lower && <ArrowDownRight size={14} aria-hidden="true" />}
                {file[label]}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
