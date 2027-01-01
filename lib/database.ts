import postgres from "postgres"

const shared = globalThis as { db?: postgres.Sql }

/** The site's Postgres database, or null on a computer without one. On the live site it has to be there, so there it's an error. Server only. */
export function database() {
  const url = process.env.DATABASE_URL
  if (!url && process.env.VERCEL) throw new Error("DATABASE_URL isn't set")
  // Without prepared statements, it also works through a connection pooler.
  return url ? (shared.db ??= postgres(url, { max: 2, idle_timeout: 20, connect_timeout: 3, prepare: false })) : null
}

/** Gives up on a database that takes longer than 5 seconds to answer. */
export function soon<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The database took too long")), 5000)
  })
  return Promise.race([answer, late]).finally(() => clearTimeout(timer))
}
