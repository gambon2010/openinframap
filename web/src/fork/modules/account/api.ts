// Fork: asking the backend about accounts (web-backend/src/fork/auth/): its answer, or an
// error in its words.
export async function call(url: string, method: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  })
  if (!response.ok) throw new Error((await response.text()) || response.statusText)
  return response.json()
}
