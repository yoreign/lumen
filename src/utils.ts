export function uid(){
 return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
}
export const editable = (target:EventTarget|null)=> target instanceof HTMLElement && !!target.closest('input,select,textarea,[contenteditable="true"]')
