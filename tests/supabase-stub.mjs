// Minimal Supabase-compatible stub (auth + rest for sync_rows/sync_members).
// Used only to test the sync engine end-to-end without an external project.
import http from 'http'

const PORT = Number(process.argv[2] || 7999)
const rows = new Map() // key `${cloud_key}|${entity}|${row_id}` -> row
const members = new Map() // `${cloud_key}|${user_id}` -> member
const users = new Map() // email -> {id, password}
let seq = 0

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'Access-Control-Expose-Headers': '*'
}

function json(res, code, body) {
  res.writeHead(code, { ...cors, 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve) => {
    let d = ''
    req.on('data', (c) => (d += c))
    req.on('end', () => resolve(d))
  })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors)
    return res.end()
  }
  const body = await readBody(req)

  if (url.pathname.startsWith('/auth/v1/')) {
    const payload = body ? JSON.parse(body) : {}
    const email = payload.email || 'tester@example.com'
    let u = users.get(email)
    if (!u) {
      u = { id: '11111111-1111-1111-1111-11111111111' + String(users.size + 1), password: payload.password || '' }
      users.set(email, u)
    }
    return json(res, 200, {
      access_token: 'tok-' + u.id,
      refresh_token: 'ref-' + u.id,
      expires_in: 3600,
      user: { id: u.id, email }
    })
  }

  if (url.pathname === '/rest/v1/sync_members') {
    if (req.method === 'POST') {
      const list = JSON.parse(body || '[]')
      for (const m of list) members.set(`${m.cloud_key}|${m.user_id}`, m)
      res.writeHead(201, { ...cors, 'Content-Type': 'application/json' })
      return res.end('')
    }
    return json(res, 200, [])
  }

  if (url.pathname === '/rest/v1/sync_rows') {
    if (req.method === 'POST') {
      const list = JSON.parse(body || '[]')
      for (const r of list) rows.set(`${r.cloud_key}|${r.entity}|${r.row_id}`, r)
      res.writeHead(201, { ...cors, 'Content-Type': 'application/json' })
      return res.end('')
    }
    // GET with simple filters
    const eq = url.searchParams.get('cloud_key') // eq.<key>
    const gt = url.searchParams.get('updated_at') // gt.<iso>
    const limit = Number(url.searchParams.get('limit') || 1000)
    const cloudKey = eq && eq.startsWith('eq.') ? eq.slice(3) : null
    const since = gt && gt.startsWith('gt.') ? gt.slice(3) : null
    let out = [...rows.values()]
    if (cloudKey) out = out.filter((r) => r.cloud_key === cloudKey)
    if (since) out = out.filter((r) => new Date(r.updated_at) > new Date(since))
    out.sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at))
    return json(res, 200, out.slice(0, limit))
  }

  if (url.pathname === '/__stats') {
    return json(res, 200, { rows: [...rows.values()].length, members: [...members.values()].length })
  }

  if (url.pathname === '/__rows') {
    return json(res, 200, [...rows.values()])
  }

  if (url.pathname === '/__reset') {
    rows.clear()
    members.clear()
    seq = 0
    return json(res, 200, { ok: true })
  }

  json(res, 404, { message: 'not found' })
})

server.listen(PORT, () => console.log('stub supabase on ' + PORT))
