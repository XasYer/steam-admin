// Only the DLC and the local Vite server use the HTTP transport.
export async function request(path, body, { csrf } = {}) {
  const options =
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf || '' },
          body: JSON.stringify(body)
        }
  try {
    return await fetch('/api/' + path, { ...options, credentials: 'same-origin', cache: 'no-store' })
  } catch {
    throw new Error('无法连接后台，请检查机器人和网页后台的运行状态')
  }
}
