type Child = Node | string | null | undefined | false;

/** Makes an element: `h('button', { type: 'button', onclick }, 'Play')`. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { class?: string; data?: Record<string, string> } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  const { class: className, data, ...rest } = props;
  Object.assign(element, rest);
  if (className) element.className = className;
  if (data) Object.assign(element.dataset, data);
  element.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false));
  return element;
}

export function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** 0 to 3 stars, readable by screen readers. */
export function stars(count: number): HTMLElement {
  const element = h('span', { class: 'stars' }, '★'.repeat(count), h('span', { class: 'unlit' }, '★'.repeat(3 - count)));
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', `${count} of 3 stars`);
  return element;
}
