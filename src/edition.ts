// The portable app never registers a replacement for storage or asset
// loading. Only the optional single-file trial sets these at startup.
export const trial = import.meta.env.LUMEN_TRIAL === '1'

declare global {
  var lumenTrialFile: (path: string) => string
}

export function assetUrl(path: string) {
  return trial && path.startsWith('/') ? globalThis.lumenTrialFile(path.slice(1)) : path
}
