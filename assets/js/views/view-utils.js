import { GAME_DISCLAIMER } from '../../data/project.js';
import { element } from '../utils.js';

export function pageHeader(kicker, title, lead) {
  const header = element('header', 'page-header');
  header.append(
    element('p', 'section-kicker', kicker),
    element('h1', '', title),
    element('p', 'page-lead', lead)
  );
  return header;
}

export function gameNotice() {
  const notice = element('aside', 'game-notice');
  notice.setAttribute('aria-label', 'Статус игрового проекта');
  notice.append(
    element('strong', '', 'Игровой проект'),
    element('p', '', GAME_DISCLAIMER)
  );
  return notice;
}

export function contentPanel(title, className = '') {
  const panel = element('section', `panel content-panel ${className}`.trim());
  if (title) panel.append(element('h2', '', title));
  return panel;
}

export function paragraph(text, className = '') {
  return element('p', className, text);
}

export function list(items, ordered = false, className = '') {
  const node = element(ordered ? 'ol' : 'ul', className);
  for (const item of items) {
    const li = element('li');
    if (item instanceof Node) li.append(item);
    else li.textContent = item;
    node.append(li);
  }
  return node;
}

export function table(caption, headers, rows) {
  const scroll = element('div', 'table-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', caption);
  const tableNode = element('table', 'data-table');
  const captionNode = element('caption', 'visually-hidden', caption);
  const thead = element('thead');
  const headRow = element('tr');
  for (const header of headers) headRow.append(element('th', '', header));
  thead.append(headRow);
  const tbody = element('tbody');
  for (const row of rows) {
    const tr = element('tr');
    row.forEach((cell, index) => {
      const node = element(index === 0 ? 'th' : 'td');
      if (index === 0) node.scope = 'row';
      if (cell instanceof Node) node.append(cell);
      else node.textContent = String(cell);
      tr.append(node);
    });
    tbody.append(tr);
  }
  tableNode.append(captionNode, thead, tbody);
  scroll.append(tableNode);
  return scroll;
}

export function externalLink(href, label) {
  const link = element('a', 'text-link', label);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

export function internalLink(hash, label, className = 'text-link') {
  const link = element('a', className, label);
  link.href = hash;
  return link;
}
