import { Api } from '@ecclesia/queries'
import { useQuery } from '@tanstack/react-query'

const BASE_VERSION = 'RVR1960'

/** Lista de biblias con la Reina Valera 1960 siempre primera. */
export default function useBibleVersions() {
  const query = useQuery({
    ...Api.query.bible.getAvailableBibles(),
    select: (bibles) => [
      ...bibles.filter((bible) => bible.version === BASE_VERSION),
      ...bibles.filter((bible) => bible.version !== BASE_VERSION)
    ]
  })
  return query
}
