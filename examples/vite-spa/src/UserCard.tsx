/**
 * The simplest useful component you can build with this lib: one GET, one
 * render. Note there's no loading state prop, no error prop, no useEffect —
 * Suspense + Error Boundary above us handle both.
 */
import { useGET } from '@laststance/use-get'

interface User {
  id: number
  name: string
  email: string
  company: { name: string }
}

export function UserCard({ id }: { id: number }) {
  const user = useGET<User>(`/users/${id}`)
  return (
    <div>
      <h3 style={{ margin: '0 0 4px 0' }}>{user.name}</h3>
      <p style={{ margin: '0 0 4px 0', color: '#555' }}>{user.email}</p>
      <p style={{ margin: 0, color: '#888', fontSize: 13 }}>{user.company.name}</p>
    </div>
  )
}
