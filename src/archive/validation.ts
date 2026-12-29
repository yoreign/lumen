import { z } from 'zod'

// Every edition forbids dynamic code evaluation. Skip the validator's
// feature probe as well as the optional code-generation path.
z.config({ jitless: true })
export { z }
