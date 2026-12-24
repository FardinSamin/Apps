/** Makes an element. Strings become text, so nothing a person typed or a file contained can turn into HTML. */
export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else if (k in n && typeof v !== 'string') n[k] = v
    else n.setAttribute(k, v === true ? '' : v)
  }
  n.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== ''))
  return n
}
/** A line that opens and closes. Its state is kept by the caller. */
export const fold = ({ id, isOpen, onToggle, cells, inside }) => {
  const box = el('div', { class: 'more', id: `${id}-more`, hidden: !isOpen }, isOpen ? inside() : '')
  return [el('button', { type: 'button', class: 'row', id, 'data-focus': id, 'aria-expanded': String(isOpen), 'aria-controls': `${id}-more`, onclick: onToggle }, cells, el('span', { class: 'arrow' })), box]
}
export const mark = (kind, word) => el('span', { class: `mark ${kind}` }, word)
