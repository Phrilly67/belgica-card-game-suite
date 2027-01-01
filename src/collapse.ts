// Turns every "<h2> + the blocks under it" inside <main> into a collapsible section. The open/closed state is remembered per title.
export function makeCollapsible(root: ParentNode, store = 'bc.admin.fold2'): void {
  const main = root.querySelector('main'); if (!main) return;
  let saved: Record<string, boolean> = {};
  try { saved = JSON.parse(localStorage.getItem(store) ?? '{}'); } catch { /* ignore */ }
  const kids = [...main.children];
  let det: HTMLDetailsElement | null = null;
  for (const k of kids) {
    if (k.tagName === 'H2') {
      const title = k.textContent ?? '';
      det = document.createElement('details'); det.className = 'fold'; det.open = saved[title] === true;
      const sum = document.createElement('summary'); sum.append(k.cloneNode(true));
      det.append(sum); k.replaceWith(det);
      det.addEventListener('toggle', () => { saved[title] = (det as HTMLDetailsElement).open; try { localStorage.setItem(store, JSON.stringify(saved)); } catch { /* ignore */ } });
      const d = det; (d as HTMLElement).dataset.t = title;
    } else if (det) det.append(k);
  }
}
