// Paint dark backgrounds before the application module arrives. This also
// works with the portable server's policy that blocks inline scripts.
{
  let choice = new URLSearchParams(location.search).get('theme')
  if (choice !== 'moonlight') {
    try {
      choice = localStorage.getItem('lumen-appearance')
    } catch {
      choice = null
    }
  }
  if (choice === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) choice = 'night'
  if (choice === 'night' || choice === 'moonlight') {
    const moon = choice === 'moonlight'
    document.documentElement.dataset.appearance = choice
    document.querySelector('meta[name=theme-color]').content = moon ? '#101c2d' : '#151d21'
    if (moon) document.querySelector('link[rel=icon]').href = '/moonlight.svg'
  }
}

// This small script loads independently of the module graph. A missing
// entry file or dependency must not leave the learner on a blank screen.
{
  document.documentElement.dataset.starting = ''
  function offerRecovery() {
    const panel = document.getElementById('startup')
    if (!panel) {
      if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', offerRecovery, { once: true })
      return
    }
    if (document.getElementById('root')?.firstChild || panel.hasAttribute('data-error')) return
    panel.setAttribute('data-error', '')
    panel.querySelector('a').addEventListener('click', (event) => {
      event.preventDefault()
      location.reload()
    })
  }
  function unavailable(event) {
    if (event.target instanceof HTMLScriptElement && event.target.type === 'module') offerRecovery()
  }
  window.addEventListener('error', unavailable, true)
  window.setTimeout(() => {
    window.removeEventListener('error', unavailable, true)
    offerRecovery()
  }, 12000)
  document.addEventListener('DOMContentLoaded', () => {
    const image = document.querySelector('#startup img')
    if (image && document.documentElement.dataset.appearance === 'moonlight')
      image.src = '/moonlight.svg'
  })
}
