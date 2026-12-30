// No account, model or network service needed. Run with node --test tests/codex.mjs.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test(
  'the loopback connector only dispatches bounded, authenticated study tasks',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'lumen-connector-test-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const cli = join(dir, 'test codex')
    const flag = join(dir, 'auth')
    const login = (state) => writeFile(flag, state)
    await login('ChatGPT')
    await writeFile(
      cli,
      `#!${process.execPath}
    const fs = require('node:fs'), assert = require('node:assert/strict')
    const args = process.argv.slice(2)
    const account = fs.readFileSync(__dirname + '/auth','utf8')
    if (args[0] === 'login') {
      assert.deepEqual(args, ['login','status'])
      console.error('Logged in using ' + account)
      process.exit()
    }
    assert.equal(account, 'ChatGPT')
    assert.equal(args[0], 'exec')
    assert.equal(args.at(-1), '-')
    assert.equal(process.env.OPENAI_API_KEY, undefined)
    assert.equal(process.env.CODEX_API_KEY, undefined)
    for (const v of ['read-only','--ephemeral','--ignore-user-config','--no-read-memories','--no-subagents','forced_login_method="chatgpt"', 'shell_tool', 'plugins', 'apps', 'hooks'])
      assert.ok(args.includes(v))
    const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema')+1]))
    const raw = fs.readFileSync(0,'utf8')
    assert.ok(!args.join(' ').includes('PRIVATE'))
    const data = JSON.parse(raw.trim().split('\\n').at(-1))
    const answer = value => console.log(JSON.stringify(value))
    if (data.text === 'fail') throw Error('PRIVATE')
    else if (data.text === 'bad') answer({question:'ok', answer:1, secret:'PRIVATE'})
    else if (data.text === 'slow') setTimeout(()=>answer({question:'Too late',answer:'No'}),15000)
    else if (data.text === 'duplicate') console.log('{"question":"one","question":"two","answer":"three"}')
    else if(data.task) {
      assert.equal(schema.additionalProperties,false)
      assert.equal(data.id,undefined)
      if(data.task==='split'){
        assert.deepEqual(data.parts.map(part=>part.slot),['s1','s2'])
        assert.deepEqual(schema.properties.slot.enum,['s2','none'])
        answer({slot:'s2',left:'One idea',right:'Another idea',reason:'Two claims.'})
      } else if(data.task==='title')answer({title:'Practice takes time',reason:'Names the claim.'})
      else if(data.task==='edit')answer({before:'A claim',after:'An idea',reason:'Clearer.'})
      else if(schema.properties.question) {
        assert.deepEqual(schema.required,['question'])
        assert.ok(raw.includes('guiding question'))
        assert.ok(!raw.includes('SECRET'))
        answer({question:'What supports this idea?'})
      } else {
        assert.deepEqual(schema.required,['feedback'])
        answer({feedback:'The next step explains the first.'})
      }
    }
    else if(data.side==='front'){
      assert.deepEqual(schema.required,['question'])
      assert.equal(data.question,undefined)
      answer({question:'How many?'})
    }
    else if(data.side==='back'){
      assert.deepEqual(schema.required,['answer'])
      assert.equal(data.answer,undefined)
      answer({answer:'Three.'})
    }
    else if (data.text) answer({ question:'How many?', answer:'Three.' })
    else if (data.candidates) {
      assert.equal(data.candidates[0].slot,'s1')
      if (schema.properties.slots) answer({slots:['s1']})
      else answer({slot:'s1',reason:'Both discuss solar power.'})
    } else {
      assert.ok(fs.existsSync(args[args.indexOf('--image')+1]))
      answer({text:'Two lines.'})
    }
  `,
      { mode: 0o700 },
    )
    // The fake executable is mandatory, so this test cannot use the real CLI.
    process.env.LUMEN_CODEX_BIN = cli
    process.env.OPENAI_API_KEY = process.env.CODEX_API_KEY = 'must-not-forward'
    const { handleCodex } = await import('../scripts/codex.mjs')
    const server = createServer(handleCodex).listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const origin = 'http://127.0.0.1:' + server.address().port
    const headers = { origin, 'X-Lumen-Codex': '1', 'Content-Type': 'application/json' }
    const post = (action, data, overrides = {}) =>
      fetch(origin + '/api/codex/' + action, {
        method: 'POST',
        headers,
        body: JSON.stringify(data),
        ...overrides,
      })
    const state = async () => (await fetch(origin + '/api/codex', { headers })).json()
    assert.deepEqual(await state(), { status: 'ready' })
    const card = { text: 'PRIVATE sample' }
    for (const change of [
      { origin: 'https://elsewhere.invalid' },
      { origin: '' },
      { 'X-Lumen-Codex': '' },
    ]) {
      assert.equal((await post('card', card, { headers: { ...headers, ...change } })).status, 403)
    }
    assert.equal((await post('arbitrary', card)).status, 404)
    assert.equal(
      (await post('card', card, { headers: { ...headers, 'Content-Type': 'text/plain' } })).status,
      415,
    )
    assert.equal((await post('card', { ...card, id: 'PRIVATE' })).status, 400)
    assert.equal((await post('card', { text: 'x'.repeat(1501) })).status, 400)
    assert.equal((await post('card', { text: 'x'.repeat(40000) })).status, 413)
    const from = { title: 'Energy', body: 'Solar power' }
    const options = { from, candidates: [from] }
    assert.equal((await post('link', { from, candidates: Array(7).fill(from) })).status, 400)
    assert.equal((await post('rank', { from, candidates: Array(13).fill(from) })).status, 400)
    assert.equal((await post('rank', { from, candidates: [{ ...from, id: 'hidden' }] })).status, 400)
    await login('an API key')
    assert.deepEqual(await state(), { status: 'login' })
    assert.equal((await post('card', card)).status, 503)
    await login('ChatGPT')
    const ok = await post('card', card)
    assert.equal(ok.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await ok.json(), { question: 'How many?', answer: 'Three.' })
    assert.deepEqual(await (await post('link', options)).json(), {
      slot: 's1',
      reason: 'Both discuss solar power.',
    })
    assert.deepEqual(await (await post('rank', options)).json(), { slots: ['s1'] })
    for (const data of [
      { ...card, side: 'both', question: 'Private draft' },
      { ...card, side: 'front', question: 'Private draft' },
      { ...card, side: 'back', answer: 'Private draft' },
      { ...card, side: 'flip' },
      { ...card, goal: 'arbitrary role' },
      { ...card, instruction: 'x'.repeat(241) },
      { ...card, side: 'front', answer: null },
      { ...card, side: 'both', id: 'x' },
    ])
      assert.equal((await post('card', data)).status, 400)
    assert.deepEqual(
      await (
        await post('card', {
          ...card,
          side: 'front',
          answer: 'Three',
          instruction: 'Ask for a number.',
          goal: 'fact',
        })
      ).json(),
      { question: 'How many?' },
    )
    assert.deepEqual(
      await (await post('card', { ...card, side: 'back', question: 'How many?' })).json(),
      { answer: 'Three.' },
    )
    assert.deepEqual(await (await post('card', { ...card, side: 'both' })).json(), {
      question: 'How many?',
      answer: 'Three.',
    })
    for (const data of [
      {},
      null,
      { task: 'unknown', text: 'A claim' },
      { task: 'constructor', text: 'A claim' },
      { task: 'main', text: 'A claim', reference: 'SECRET' },
      { task: 'main', text: 'A claim', instruction: { url: 'file://x' } },
      { task: 'main', text: 'A claim', instruction: 'x'.repeat(241) },
      { task: 'title', text: 'A claim', id: 'SECRET' },
      { task: 'recall', text: 'A claim' },
      { task: 'interpretation', text: 'A claim' },
      { task: 'split', parts: ['One'] },
      { task: 'split', parts: ['a'.repeat(2000), 'b'.repeat(2000)] },
      { task: 'split', parts: Array(25).fill('A') },
      { task: 'outline', text: 'A claim', steps: [{ ...from, id: 'SECRET' }] },
      { task: 'outline', text: 'A claim', steps: Array(9).fill(from) },
      { task: 'train', steps: [from, from], directions: ['maybe'] },
      { task: 'train', steps: [from, from], directions: [] },
      { task: 'train', steps: [from], directions: [] },
      { task: 'train', steps: [from, from], directions: ['forward'], text: 'SECRET' },
      { task: 'explain', text: '   ' },
      { task: 'explain', text: '💡'.repeat(3001) },
    ])
      assert.equal((await post('coach', data)).status, 400)
    const text = 'A claim'
    const reference = 'The source'
    const question = { question: 'What supports this idea?' }
    const feedback = { feedback: 'The next step explains the first.' }
    for (const task of ['main', 'reasoning', 'naming', 'placement', 'comment', 'fleeting']) {
      assert.deepEqual(
        await (await post('coach', { task, text, instruction: 'Focus on the main idea.' })).json(),
        question,
      )
    }
    for (const task of ['interpretation', 'evidence'])
      assert.deepEqual(await (await post('coach', { task, text, reference })).json(), question)
    for (const task of ['recall', 'practice'])
      assert.deepEqual(await (await post('coach', { task, text, reference })).json(), feedback)
    for (const task of ['explain', 'explore'])
      assert.deepEqual(await (await post('coach', { task, text })).json(), feedback)
    for (const task of ['outline', 'hub'])
      assert.deepEqual(await (await post('coach', { task, text, steps: [from] })).json(), question)
    assert.deepEqual(
      await (await post('coach', { task: 'split', parts: ['First.', 'Second.'] })).json(),
      { slot: 's2', left: 'One idea', right: 'Another idea', reason: 'Two claims.' },
    )
    assert.deepEqual(await (await post('coach', { task: 'title', text })).json(), {
      title: 'Practice takes time',
      reason: 'Names the claim.',
    })
    assert.deepEqual(await (await post('coach', { task: 'edit', text })).json(), {
      before: 'A claim',
      after: 'An idea',
      reason: 'Clearer.',
    })
    assert.deepEqual(
      await (
        await post('coach', { task: 'train', steps: [from, from], directions: ['forward'] })
      ).json(),
      feedback,
    )
    assert.deepEqual(await (await post('place', options)).json(), {
      slot: 's1',
      reason: 'Both discuss solar power.',
    })
    assert.equal((await post('place', { ...options, candidates: Array(7).fill(from) })).status, 400)
    assert.equal((await post('place', { ...options, relationship: 'Contrast' })).status, 400)
    assert.equal((await post('link', { ...options, relationship: 'Arbitrary prompt' })).status, 400)
    assert.equal((await post('rank', { ...options, instruction: 'x'.repeat(241) })).status, 400)
    assert.equal((await post('link', { ...options, relationship: 'Contrast' })).status, 200)
    const scan = (body) =>
      post('scan', {}, { headers: { ...headers, 'Content-Type': 'image/png' }, body })
    assert.equal((await scan('no image')).status, 400)
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    )
    assert.deepEqual(await (await scan(png)).json(), { text: 'Two lines.' })
    for (const text of ['bad', 'fail', 'duplicate']) {
      const result = await post('card', { text })
      assert.equal(result.status, 502)
      assert.doesNotMatch(await result.text(), /PRIVATE/)
    }
    const controller = new AbortController()
    const slow = post('card', { text: 'slow' }, { signal: controller.signal })
    await new Promise((resolve) => setTimeout(resolve, 250))
    assert.equal((await post('card', card)).status, 429)
    controller.abort()
    await assert.rejects(slow, { name: 'AbortError' })
    for (let i = 0; i < 50; i++) {
      await new Promise((resolve) => setTimeout(resolve, 30))
      if ((await post('card', card)).status === 200) break
      assert.ok(i < 49, 'cancellation should release the single request slot')
    }
    assert.deepEqual((await readdir(dir)).sort(), ['auth', 'test codex'])
  },
)
