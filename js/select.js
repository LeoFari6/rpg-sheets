// Menu a scelta fissa (<select>): restano elementi normali, con il loro valore e il loro "change", ma si aprono
// con l'elenco dell'app (lo stesso di "Scegli o scrivi") invece che con quello del sistema.
// Con un lettore di schermo che li attiva senza tocco né tastiera si apre ancora quello del sistema.
import { h } from './ui.js';

const MAX_H = 400;
let current = null; // { sel, close }

function openList(sel) {
  current?.close();
  const doc = sel.ownerDocument;
  const win = doc.defaultView;
  const items = [...sel.options].filter((o) => !o.hidden).map((o) => h('button', {
    type: 'button', class: `combo-item${o.selected ? ' on' : ''}`, role: 'option', tabindex: '-1', 'aria-selected': String(o.selected), disabled: o.disabled,
    onclick: () => {
      const changed = sel.value !== o.value;
      close();
      back();
      if (!changed) return;
      sel.value = o.value;
      for (const type of ['input', 'change']) sel.dispatchEvent(new Event(type, { bubbles: true }));
    },
  }, o.textContent));
  const box = h('div', { class: 'suggest pick-list', role: 'listbox', popover: 'manual', 'aria-label': sel.getAttribute('aria-label') || sel.labels?.[0]?.textContent?.trim() || null }, items);
  // con la tastiera il fuoco torna al campo
  const back = () => { if (doc.documentElement.hasAttribute('data-keys') && sel.isConnected) sel.focus({ preventScroll: true }); };
  const place = () => {
    if (!sel.isConnected) { close(); return; }
    const r = sel.getBoundingClientRect();
    const vh = win.visualViewport?.height || win.innerHeight;
    const width = Math.min(Math.max(r.width, box.scrollWidth), win.innerWidth - 16);
    const room = Math.max(vh - r.bottom, r.top) - 12;
    const height = Math.min(box.scrollHeight + 2, MAX_H, room);
    const above = vh - r.bottom < height + 12 && r.top > vh - r.bottom;
    Object.assign(box.style, { minWidth: `${Math.min(r.width, width)}px`, maxWidth: `${win.innerWidth - 16}px`, maxHeight: `${height}px`, left: `${Math.max(8, Math.min(r.left, win.innerWidth - width - 8))}px`, top: `${above ? r.top - height - 4 : r.bottom + 4}px` });
  };
  const onDown = (e) => { if (!box.contains(e.target)) close(e.target === sel); };
  const onScroll = (e) => { if (!box.contains(e.target)) place(); };
  const close = (again = false) => {
    if (current?.box !== box) return;
    current = null;
    box.remove();
    doc.removeEventListener('pointerdown', onDown, true);
    win.removeEventListener('scroll', onScroll, true);
    win.removeEventListener('resize', place);
    if (again) { skip = sel; setTimeout(() => { skip = null; }, 600); } // toccato di nuovo lo stesso campo: si chiude e basta
  };
  let typed = ''; let typedAt = 0;
  box.addEventListener('keydown', (e) => {
    const on = items.filter((b) => !b.disabled);
    const i = on.indexOf(doc.activeElement);
    const go = (n) => on[Math.max(0, Math.min(on.length - 1, n))]?.focus();
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i < 0 ? 0 : i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(on.length - 1);
    else if (e.key === 'Escape' || e.key === 'Tab') { close(); sel.focus({ preventScroll: true }); if (e.key === 'Tab') return; } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { // le prime lettere portano alla voce
      typed = e.timeStamp - typedAt < 700 ? typed + e.key.toLowerCase() : e.key.toLowerCase();
      typedAt = e.timeStamp;
      on.find((b) => b.textContent.trim().toLowerCase().startsWith(typed))?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  // dentro la finestra aperta, o resterebbe sotto di lei e non si potrebbe toccare
  (sel.closest('dialog') || doc.body).append(box);
  current = { sel, box, close };
  box.showPopover?.(); // sopra a tutto: niente la taglia
  place();
  const now = items[[...sel.options].filter((o) => !o.hidden).findIndex((o) => o.selected)];
  if (now) box.scrollTop = now.offsetTop - (box.clientHeight - now.offsetHeight) / 2;
  (now || items[0])?.focus({ preventScroll: true });
  doc.addEventListener('pointerdown', onDown, true);
  win.addEventListener('scroll', onScroll, true);
  win.addEventListener('resize', place);
}

let skip = null;
/** Da collegare a ogni finestra (pagina e finestra mobile). */
export function pickersOn(doc) {
  const own = (e) => { const s = e.target.closest?.('select'); return s && !s.disabled && !s.multiple ? s : null; };
  const open = (sel) => {
    if (skip === sel) { skip = null; return; }
    // un campo in cui si stava scrivendo si salva quando perde il fuoco
    if (doc.activeElement !== sel) doc.activeElement?.blur?.();
    if (sel.isConnected) openList(sel);
  };
  doc.addEventListener('mousedown', (e) => { const sel = own(e); if (!sel || e.button) return; e.preventDefault(); open(sel); });
  // col dito: al rilascio, se non si stava scorrendo
  let start = null;
  doc.addEventListener('touchstart', (e) => { const p = e.touches[0]; start = e.touches.length === 1 && own(e) ? { x: p.clientX, y: p.clientY } : null; }, { passive: true });
  doc.addEventListener('touchend', (e) => {
    const sel = start && own(e);
    const p = e.changedTouches[0];
    const still = sel && Math.hypot(p.clientX - start.x, p.clientY - start.y) < 10;
    start = null;
    if (!still || !e.cancelable) return;
    e.preventDefault(); // niente clic dopo: aprirebbe quello del sistema
    open(sel);
  }, { passive: false });
  doc.addEventListener('keydown', (e) => {
    const sel = own(e);
    if (!sel || e.ctrlKey || e.metaKey || ![' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    openList(sel);
  });
}
