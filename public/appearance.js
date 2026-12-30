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
