// The host page sits under the web views. It draws the login banner, the column title bars, the
// toolbar, the Columns window and the scroll bar of the columns, and tells the main process where
// the web views go. While a column is dragged, it also animates where every column is.
// A plain script (no imports or exports), so it loads without a module loader.

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

function buttonById(id: string): HTMLButtonElement {
  const element = byId(id);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`#${id} is not a button`);
  return element;
}

function inputById(id: string): HTMLInputElement {
  const element = byId(id);
  if (!(element instanceof HTMLInputElement)) throw new Error(`#${id} is not an input`);
  return element;
}

function selectById(id: string): HTMLSelectElement {
  const element = byId(id);
  if (!(element instanceof HTMLSelectElement)) throw new Error(`#${id} is not a select`);
  return element;
}

// MARK: Icons (24×24, drawn with the text color)

const STROKE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICONS: Readonly<Record<string, string>> = {
  forYou: `<path fill="currentColor" d="M12 2.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>`,
  following: `<path ${STROKE} d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>`,
  notifications: `<path ${STROKE} d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21a2 2 0 0 0 4 0"/>`,
  profile: `<g ${STROKE}><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></g>`,
  search: `<g ${STROKE}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></g>`,
  searchQuery: `<g ${STROKE}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></g>`,
  custom: `<path ${STROKE} d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`,
  grip: `<path ${STROKE} d="M4 7h16M4 12h16M4 17h16"/>`,
  columns: `<g ${STROKE}><rect x="3" y="5" width="13" height="14" rx="2"/><path d="M9.5 5v14M20 9v6M17 12h6"/></g>`,
  replies: `<path ${STROKE} d="M20 15a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2zM8 9h8M8 13h5"/>`,
  minus: `<path ${STROKE} d="M5 12h14"/>`,
  plus: `<path ${STROKE} d="M12 5v14M5 12h14"/>`,
  refresh: `<path ${STROKE} d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>`,
  fit: `<g ${STROKE}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 12 2-2m-2 2 2 2m-2-2h10m0 0-2-2m2 2-2 2"/></g>`,
  settings: `<g ${STROKE}><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></g>`,
  remove: `<g ${STROKE}><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></g>`,
  up: `<path ${STROKE} d="m6 15 6-6 6 6"/>`,
  back: `<path ${STROKE} d="M15 5 8 12l7 7"/>`,
  down: `<path ${STROKE} d="m6 9 6 6 6-6"/>`,
  addAccount: `<g ${STROKE}><circle cx="10" cy="8" r="4"/><path d="M2 21a8 8 0 0 1 13-6.2M19 15v6M16 18h6"/></g>`,
  close: `<path ${STROKE} d="M6 6l12 12M18 6 6 18"/>`,
  download: `<path ${STROKE} d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14"/>`,
  check: `<g ${STROKE}><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></g>`,
  palette: `<g ${STROKE}><path d="M12 3a9 9 0 0 0 0 18c1 0 1.7-.8 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.5-.7-.5-1.1 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4z"/><circle cx="7.5" cy="11.5" r=".6"/><circle cx="10" cy="7.5" r=".6"/><circle cx="14.5" cy="7.5" r=".6"/><circle cx="17" cy="11.5" r=".6"/></g>`,
  help: `<g ${STROKE}><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.3M12 17h.01"/></g>`,
  warning: `<g ${STROKE}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></g>`,
};

function iconElement(name: string, className: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = className;
  span.dataset.icon = name;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name] ?? ''}</svg>`;
  return span;
}

function fillStaticIcons(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = element.dataset.icon ?? '';
    if (element.childElementCount === 0) element.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name] ?? ''}</svg>`;
  }
}

// MARK: Elements and state

const sections = {
  login: byId('login'),
  deck: byId('deck'),
  dialog: byId('columns-dialog'),
  shortcuts: byId('shortcuts-dialog'),
  skins: byId('skins-dialog'),
  replies: byId('replies-dialog'),
  rename: byId('rename-dialog'),
  search: byId('search-dialog'),
  error: byId('error'),
};
const loginArea = byId('login-area');
const splash = byId('splash');
const columnsArea = byId('columns');
const content = byId('content');
const titles = byId('titles');
const viewsArea = byId('views-area');
const dividers = byId('dividers');
const darkModeSwitch = buttonById('dark-mode');
const hideAdsSwitch = buttonById('hide-ads');
const versionSlot = byId('version');
const zoomReset = buttonById('zoom-reset');

let currentMode: XDeckIpc.HostState['mode'] = 'loading';
let deckState: Extract<XDeckIpc.HostState, { mode: 'deck' }> | null = null;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function titleHeight(): number {
  return titles.getBoundingClientRect().height;
}

function activeArea(): HTMLElement | null {
  if (currentMode === 'login') return loginArea;
  if (currentMode === 'deck') return columnsArea;
  return null;
}

let reportScheduled = false;
function reportLayout(): void {
  if (reportScheduled) return;
  reportScheduled = true;
  requestAnimationFrame(() => {
    reportScheduled = false;
    const area = activeArea();
    if (area === null) return;
    const rect = area.getBoundingClientRect();
    // The web views go under the column title bars.
    const top = area === columnsArea ? titleHeight() : 0;
    window.xdeckHost.reportLayout({
      // clientWidth/clientHeight leave out the scroll bar, so it stays visible under the views.
      area: { x: rect.left, y: rect.top + top, width: area.clientWidth, height: area.clientHeight - top },
      scrollLeft: area === columnsArea ? columnsArea.scrollLeft : 0,
    });
  });
}

function setSwitch(button: HTMLButtonElement, isOn: boolean): void {
  button.setAttribute('aria-checked', String(isOn));
}

function renderVersion(version: XDeckIpc.VersionInfo): void {
  versionSlot.replaceChildren();
  versionSlot.classList.remove('group');
  if (version.latest !== null) {
    const text = document.createElement('span');
    text.textContent = `v${version.current} (v${version.latest} is available)`;
    const update = document.createElement('button');
    update.type = 'button';
    update.className = 'bordered';
    update.textContent = 'Update';
    // Opens the release page of that version, with what's new in it.
    update.title = `XDeck Multi ${version.latest} is available — see what's new`;
    text.title = update.title;
    update.addEventListener('click', () => {
      window.xdeckHost.send({ type: 'open-link', link: 'update' });
    });
    versionSlot.classList.add('group');
    versionSlot.append(text, update);
  } else {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'link';
    link.textContent = `v${version.current}${version.isDev ? ' (dev)' : ''}`;
    link.addEventListener('click', () => {
      window.xdeckHost.send({ type: 'open-link', link: 'release' });
    });
    versionSlot.append(link);
  }
}

// MARK: Title bars

const titleBars = new Map<number, HTMLElement>();
/** What each title bar shows, so a state update that changes nothing there leaves its children (and focus) alone. */
const titleSignatures = new Map<number, string>();

/** The skin's title-bar decorations, as last drawn (renderLook clears the signatures when it changes). */
let titleLook = '';
let currentLook: XDeckIpc.HostLook | null = null;

/** "01" (Slab's numeral) or "A1" (Béton's coordinate) for the column at `position`. */
function columnIndexText(kind: 'numeral' | 'coordinate', position: number): string {
  if (kind === 'numeral') return String(position + 1).padStart(2, '0');
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return `${letters[position % 26] ?? 'A'}${Math.floor(position / 26) + 1}`;
}

const TITLE_BAR_TOOLTIP = 'Click to scroll to top. Drag to move. Right-click for more.';

function titleSignature(info: XDeckIpc.ColumnInfo, position: number): string {
  const decorated = (currentLook?.index ?? null) !== null || currentLook?.metrics === true;
  return JSON.stringify([
    decorated ? position : 0,
    currentLook?.metrics === true ? [Math.round(info.x), Math.round(columnWidthWithoutGutter(info.width))] : 0,
    info.title,
    info.handle,
    info.icon,
    info.canGoBack,
    info.isLoading,
    info.loadError,
    info.isActive,
    info.isSignedOut,
    info.accountColor,
    info.unread,
    info.autoRefresh,
  ]);
}

function titleBarFor(info: XDeckIpc.ColumnInfo): HTMLElement {
  let bar = titleBars.get(info.id);
  if (bar === undefined) {
    bar = document.createElement('div');
    bar.className = 'title-bar';
    bar.tabIndex = 0;
    bar.setAttribute('role', 'listitem');
    bar.dataset.id = String(info.id);
    attachDrag(bar, info.id);
    titleBars.set(info.id, bar);
    titles.append(bar);
  }
  return bar;
}

function renderTitleBars(columns: readonly XDeckIpc.ColumnInfo[]): void {
  const ids = new Set(columns.map((column) => column.id));
  for (const [id, bar] of titleBars) {
    if (!ids.has(id)) {
      bar.remove();
      titleBars.delete(id);
      titleSignatures.delete(id);
    }
  }
  for (const [position, info] of columns.entries()) {
    const bar = titleBarFor(info);
    placeTitleBar(bar, info);
    // Candy Block's title bars cycle three colors by position (skins.css).
    bar.dataset.cycle = String((position % 3) + 1);
    const signature = titleSignature(info, position);
    if (titleSignatures.get(info.id) === signature) continue;
    titleSignatures.set(info.id, signature);
    const children: HTMLElement[] = [];
    if (info.canGoBack) children.push(backButton(info));
    children.push(iconElement('grip', 'grip'));
    // A skin's decorative column number, before the icon; hidden from accessibility.
    const index = currentLook?.index ?? null;
    if (index !== null) {
      const number = textSpan(`title-index ${index}`, columnIndexText(index, position));
      number.setAttribute('aria-hidden', 'true');
      children.push(number);
    }
    children.push(iconElement(info.icon, 'type-icon'));
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = info.title;
    children.push(title);
    // The account's unread count, right after the name (host.css).
    if (info.unread !== null) {
      const pill = document.createElement('span');
      pill.className = 'unread-pill';
      pill.textContent = info.unread;
      pill.setAttribute('aria-hidden', 'true');
      children.push(pill);
    }
    // Béton: the column's offset and width, on columns 300 px wide or more.
    const width = columnWidthWithoutGutter(info.width);
    if (currentLook?.metrics === true && width >= 300) {
      const metrics = textSpan('title-metrics', `X${String(Math.round(info.x)).padStart(3, '0')} W${Math.round(width)}`);
      metrics.setAttribute('aria-hidden', 'true');
      children.push(metrics);
    }
    // At the end of the bar: the Sign In chip, the account's dot, then the handle.
    const account = document.createElement('span');
    account.className = 'title-account';
    if (info.isSignedOut) account.append(signInChip(info));
    if (info.accountColor !== null) {
      const dot = document.createElement('span');
      dot.className = 'account-dot';
      dot.style.background = info.accountColor;
      dot.setAttribute('aria-hidden', 'true');
      account.append(dot);
    }
    if (info.handle !== null) {
      const handle = document.createElement('span');
      handle.className = 'handle';
      handle.textContent = info.handle;
      account.append(handle);
    }
    if (account.childElementCount > 0) children.push(account);
    if (info.isLoading) {
      const loading = document.createElement('span');
      loading.className = 'title-loading';
      loading.setAttribute('aria-hidden', 'true');
      children.push(loading);
    }
    bar.replaceChildren(...children);
    bar.title = `${TITLE_BAR_TOOLTIP}${info.autoRefresh === null ? '' : ` ${info.autoRefresh}`}`;
    // The active column: a line along the top of its title bar and an accent icon (host.css).
    bar.classList.toggle('active', info.isActive);
    if (info.isActive) bar.setAttribute('aria-current', 'true');
    else bar.removeAttribute('aria-current');
    bar.setAttribute('aria-busy', String(info.isLoading));
    bar.setAttribute(
      'aria-label',
      `${info.title}${info.handle === null ? '' : `, ${info.handle}`}${info.unread === null ? '' : `, ${info.unread} unread`}${info.isSignedOut ? ', not signed in' : ''}. Alt+Left or Alt+Right to move.`,
    );
  }
}

function placeTitleBar(bar: HTMLElement, info: XDeckIpc.ColumnInfo): void {
  bar.hidden = info.width <= 0;
  // While a column is dragged, the drag animation places the title bars.
  if (drag === null) {
    bar.style.left = `${info.x}px`;
    bar.style.width = `${columnWidthWithoutGutter(info.width)}px`;
  }
}

/** The gap on the right of each column, where its divider is (none with a single column). */
function gutter(): number {
  return deckState?.gutter ?? 0;
}

/** A column's title bar and card leave its gutter free, like its web view. */
function columnWidthWithoutGutter(width: number): number {
  return Math.max(0, width - gutter());
}

// MARK: Column cards

/**
 * The web views sit above this page, so a column that failed to load hides its view and an error
 * card shows in its slot. A profile column whose account isn't signed in has no view; a Sign In
 * card fills its slot.
 */
const errorCards = new Map<number, HTMLElement>();

type CardKind = 'error' | 'sign-in';

function cardKind(info: XDeckIpc.ColumnInfo): CardKind | null {
  if (info.needsSignIn) return 'sign-in';
  return info.loadError === null ? null : 'error';
}

function renderErrorCards(columns: readonly XDeckIpc.ColumnInfo[]): void {
  const kinds = new Map(columns.flatMap((info) => {
    const kind = cardKind(info);
    return kind === null ? [] : [[info.id, kind] as const];
  }));
  for (const [id, card] of errorCards) {
    if (kinds.get(id) !== card.dataset.kind) {
      card.remove();
      errorCards.delete(id);
    }
  }
  for (const info of columns) {
    const kind = kinds.get(info.id);
    if (kind === undefined) continue;
    let card = errorCards.get(info.id);
    if (card === undefined) {
      card = kind === 'error' ? errorCard(info) : signInCard(info);
      card.dataset.kind = kind;
      card.addEventListener('pointerdown', () => {
        window.xdeckHost.send({ type: 'column-activate', id: info.id });
      });
      errorCards.set(info.id, card);
      viewsArea.append(card);
    }
    if (kind === 'error' && info.loadError !== null) updateErrorCard(card, info, info.loadError);
    card.hidden = info.width <= 0;
    if (drag === null) {
      card.style.left = `${info.x}px`;
      card.style.width = `${columnWidthWithoutGutter(info.width)}px`;
    }
  }
}

/**
 * A column whose page couldn't load ("Try Again"), whose page process died or that doesn't respond
 * ("Reload"). Both buttons load the column's own page again.
 */
function errorCard(info: XDeckIpc.ColumnInfo): HTMLElement {
  const card = document.createElement('div');
  card.className = 'load-error';
  card.setAttribute('role', 'alert');
  const title = document.createElement('h2');
  title.className = 'load-error-title';
  const detail = document.createElement('p');
  detail.className = 'load-error-detail';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'bordered';
  retry.addEventListener('click', () => {
    window.xdeckHost.send({ type: 'column-retry', id: info.id });
  });
  card.append(iconElement('warning', 'load-error-icon'), title, detail, retry);
  return card;
}

/** The same card can go from one reason to another (a reload that then fails), so its text follows the state. */
function updateErrorCard(card: HTMLElement, info: XDeckIpc.ColumnInfo, error: XDeckIpc.ColumnError): void {
  const setText = (element: Element | null, text: string): void => {
    if (element !== null && element.textContent !== text) element.textContent = text;
  };
  setText(card.querySelector('.load-error-title'), error.title);
  setText(card.querySelector('.load-error-detail'), error.detail);
  const retry = card.querySelector('button');
  if (retry === null) return;
  setText(retry, error.action);
  retry.setAttribute('aria-label', `${error.action}, in ${info.title}`);
  retry.disabled = info.isLoading;
}

/** A profile column of an account that isn't signed in: the Sign In button opens that account's login. */
function signInCard(info: XDeckIpc.ColumnInfo): HTMLElement {
  const card = document.createElement('div');
  card.className = 'load-error sign-in';
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', `${info.title}: Sign in to see this profile`);
  const title = document.createElement('h2');
  title.textContent = 'Sign in to see this profile';
  const detail = document.createElement('p');
  detail.textContent = "This account isn't signed in yet.";
  const signIn = document.createElement('button');
  signIn.type = 'button';
  signIn.className = 'bordered';
  signIn.textContent = 'Sign In';
  signIn.setAttribute('aria-label', `Sign In, in ${info.title}${info.handle === null ? '' : ` (${info.handle})`}`);
  signIn.addEventListener('click', () => {
    window.xdeckHost.send({ type: 'column-sign-in', id: info.id });
  });
  card.append(iconElement('profile', 'load-error-icon sign-in-icon'), title, detail, signIn);
  return card;
}

/**
 * The title bar of a column whose account isn't signed in: the same login as the profile card's
 * Sign In button. A press on it isn't a drag, and a click doesn't scroll the column to the top.
 */
function signInChip(info: XDeckIpc.ColumnInfo): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sign-in-chip';
  button.textContent = 'Sign In';
  button.title = "This account isn't signed in. Click to sign in.";
  button.setAttribute('aria-label', `Sign in to ${info.handle ?? '𝕏'}`);
  button.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
  });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    window.xdeckHost.send({ type: 'column-sign-in', id: info.id });
  });
  return button;
}

/** Takes the column back a page, like a browser's Back button: out of a search, a post or a profile. */
function backButton(info: XDeckIpc.ColumnInfo): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'title-back';
  button.title = 'Back';
  button.setAttribute('aria-label', `Back, in ${info.title}`);
  button.append(iconElement('back', 'back-icon'));
  // A press on the button isn't the start of a drag.
  button.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
  });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    window.xdeckHost.send({ type: 'column-back', id: info.id });
  });
  return button;
}

// MARK: Dragging a column

interface Drag {
  id: number;
  pointerId: number;
  startX: number;
  /** Has moved far enough to count as a drag. */
  started: boolean;
  order: number[];
  widths: Map<number, number>;
  /** Width of the slots the column has passed, subtracted from the pointer's travel. */
  shift: number;
  offset: number;
  /** Where each title bar is drawn right now (content coordinates). */
  shown: Map<number, number>;
  dropping: boolean;
  slot: HTMLElement;
}

let drag: Drag | null = null;
let animationFrame = 0;

/** Where each column's slot starts with the drag's current order. */
function slotPositions(current: Drag): Map<number, number> {
  const positions = new Map<number, number>();
  let x = 0;
  for (const id of current.order) {
    positions.set(id, x);
    x += current.widths.get(id) ?? 0;
  }
  return positions;
}

function swapWhilePastMiddle(current: Drag, translation: number): void {
  current.offset = translation - current.shift;
  for (;;) {
    const index = current.order.indexOf(current.id);
    const neighborIndex = current.offset > 0 ? index + 1 : index - 1;
    const neighborId = current.order[neighborIndex];
    if (neighborId === undefined) break;
    const neighborWidth = current.widths.get(neighborId) ?? 0;
    if (Math.abs(current.offset) <= neighborWidth / 2) break;
    current.order[index] = neighborId;
    current.order[neighborIndex] = current.id;
    current.shift += current.offset > 0 ? neighborWidth : -neighborWidth;
    current.offset = translation - current.shift;
  }
}

/** Moves every title bar a step toward its place, then tells the main process. */
function animateDrag(): void {
  animationFrame = 0;
  const current = drag;
  if (current === null) return;
  const slots = slotPositions(current);
  const ease = reduceMotion.matches ? 1 : 0.3;
  let settled = true;
  for (const [id, slotX] of slots) {
    const target = id === current.id && !current.dropping ? slotX + current.offset : slotX;
    // The dragged column follows the pointer exactly; the others glide to their new place.
    const follow = id === current.id && !current.dropping ? 1 : ease;
    const previous = current.shown.get(id) ?? target;
    let next = previous + (target - previous) * follow;
    if (Math.abs(target - next) < 0.5) next = target;
    else settled = false;
    current.shown.set(id, next);
    for (const element of [titleBars.get(id), errorCards.get(id)]) {
      if (element === undefined) continue;
      element.style.left = `${next}px`;
      element.style.width = `${columnWidthWithoutGutter(current.widths.get(id) ?? 0)}px`;
    }
  }
  const dropX = slots.get(current.id) ?? 0;
  current.slot.style.left = `${dropX + 6}px`;
  current.slot.style.width = `${Math.max(0, (current.widths.get(current.id) ?? 0) - 12)}px`;
  window.xdeckHost.reportDragFrame({
    draggedId: current.id,
    positions: [...current.shown].map(([id, x]) => ({ id, x })),
  });

  if (current.dropping && settled) {
    finishDrop(current);
    return;
  }
  if (!settled || current.dropping) scheduleAnimation();
}

function scheduleAnimation(): void {
  if (animationFrame === 0) animationFrame = requestAnimationFrame(animateDrag);
}

function finishDrop(current: Drag): void {
  titleBars.get(current.id)?.classList.remove('dragging');
  content.classList.remove('moving');
  current.slot.remove();
  drag = null;
  const original = deckState?.columns.map((column) => column.id) ?? [];
  const changed = current.order.some((id, index) => id !== original[index]);
  if (changed) {
    // The main process saves the order and sends the new positions, which match where the
    // title bars already are, so nothing is redrawn from the old order meanwhile.
    window.xdeckHost.send({ type: 'reorder-columns', order: current.order });
  } else {
    window.xdeckHost.reportDragFrame(null);
    if (deckState !== null) {
      renderTitleBars(deckState.columns);
      renderErrorCards(deckState.columns);
      renderDividers(deckState.columns);
    }
  }
}

function attachDrag(bar: HTMLElement, id: number): void {
  // A press that doesn't travel is a click, even when the column can't be dragged (a single column).
  let pressX: number | null = null;
  let moved = false;
  bar.addEventListener('click', () => {
    if (moved) return;
    window.xdeckHost.send({ type: 'column-scroll-top', id });
  });
  bar.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // Clicking or dragging a title bar makes its column the active one.
    window.xdeckHost.send({ type: 'column-activate', id });
    pressX = event.clientX;
    moved = false;
    if (drag !== null || resize !== null || deckState === null) return;
    const visible = deckState.columns.filter((column) => column.width > 0);
    if (visible.length < 2 || deckState.columns.some((column) => column.width <= 0)) return;
    bar.setPointerCapture(event.pointerId);
    const slot = document.createElement('div');
    slot.className = 'drop-slot';
    drag = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      started: false,
      order: deckState.columns.map((column) => column.id),
      widths: new Map(deckState.columns.map((column) => [column.id, column.width])),
      shift: 0,
      offset: 0,
      shown: new Map(deckState.columns.map((column) => [column.id, column.x])),
      dropping: false,
      slot,
    };
  });
  bar.addEventListener('pointermove', (event) => {
    if (pressX !== null && Math.abs(event.clientX - pressX) >= 4) moved = true;
    const current = drag;
    if (current === null || current.id !== id || current.pointerId !== event.pointerId || current.dropping) return;
    const translation = event.clientX - current.startX;
    if (!current.started) {
      if (Math.abs(translation) < 4) return;
      current.started = true;
      bar.classList.add('dragging');
      // The dividers hide while a column moves; they can't be dragged meanwhile.
      content.classList.add('moving');
      titles.prepend(current.slot);
    }
    swapWhilePastMiddle(current, translation);
    scheduleAnimation();
  });
  const endDrag = (event: PointerEvent): void => {
    pressX = null;
    const current = drag;
    if (current === null || current.id !== id || current.pointerId !== event.pointerId) return;
    if (!current.started) {
      drag = null;
      return;
    }
    current.dropping = true;
    scheduleAnimation();
  };
  bar.addEventListener('pointerup', endDrag);
  bar.addEventListener('pointercancel', endDrag);
  bar.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    window.xdeckHost.send({ type: 'column-menu', id });
  });
  bar.addEventListener('keydown', (event) => {
    if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    window.xdeckHost.send({ type: 'move-column', id, delta: event.key === 'ArrowLeft' ? -1 : 1 });
  });
}

// MARK: Resizing a column

/** The narrowest and widest a column can be, in points at 100% zoom (config.ts has the same). */
const MIN_COLUMN_WIDTH = 240;
const MAX_COLUMN_WIDTH = 900;
/** ←/→ on a divider. */
const COLUMN_WIDTH_STEP = 40;
/** How close to the default width (in pixels on screen) a dragged divider snaps to it. */
const SNAP_DISTANCE = 8;

interface Resize {
  id: number;
  pointerId: number;
  startX: number;
  startPoints: number;
  defaultPoints: number;
  zoom: number;
  /** The width shown so far, in points at 100% zoom; null before the pointer moves. */
  points: number | null;
  /** Close enough to the default width: dropping removes `width`. */
  isDefault: boolean;
  handle: HTMLElement;
  label: HTMLElement;
}

let resize: Resize | null = null;
const dividerHandles = new Map<number, HTMLElement>();

function clampColumnWidth(points: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, points));
}

/**
 * A handle on the right edge of every column on screen: 8 px wide, centered on the gutter between
 * its web view and the next column's, the full height of the column.
 */
function renderDividers(columns: readonly XDeckIpc.ColumnInfo[]): void {
  const shown = gutter() > 0 ? columns.filter((info) => info.width > 0) : [];
  const ids = new Set(shown.map((info) => info.id));
  for (const [id, handle] of dividerHandles) {
    if (!ids.has(id)) {
      handle.remove();
      dividerHandles.delete(id);
    }
  }
  for (const info of shown) {
    let handle = dividerHandles.get(info.id);
    if (handle === undefined) {
      handle = dividerHandle(info.id);
      dividerHandles.set(info.id, handle);
      dividers.append(handle);
    }
    handle.style.left = `${info.x + info.width - gutter() / 2 - 4}px`;
    handle.setAttribute('aria-valuenow', String(info.points));
    handle.setAttribute('aria-label', `Resize ${info.title}`);
  }
}

function dividerHandle(id: number): HTMLElement {
  const handle = document.createElement('div');
  handle.className = 'column-divider';
  handle.tabIndex = 0;
  handle.title = 'Drag to resize. Double-click to reset.';
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-valuemin', String(MIN_COLUMN_WIDTH));
  handle.setAttribute('aria-valuemax', String(MAX_COLUMN_WIDTH));
  const label = document.createElement('span');
  label.className = 'column-divider-label';
  label.setAttribute('aria-hidden', 'true');
  handle.append(label);

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag !== null || resize !== null) return;
    const info = deckState?.columns.find((column) => column.id === id);
    if (info === undefined || deckState === null) return;
    handle.setPointerCapture(event.pointerId);
    resize = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startPoints: info.points,
      defaultPoints: info.defaultPoints,
      zoom: deckState.zoomPercent / 100,
      points: null,
      isDefault: false,
      handle,
      label,
    };
  });
  handle.addEventListener('dblclick', () => {
    window.xdeckHost.send({ type: 'column-set-width', id, width: null });
  });
  handle.addEventListener('keydown', (event) => {
    if (resize !== null) {
      if (event.key === 'Escape' && resize.handle === handle) {
        event.preventDefault();
        finishResize(resize, true);
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const info = deckState?.columns.find((column) => column.id === id);
    if (info === undefined) return;
    let width: number | null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const step = event.key === 'ArrowLeft' ? -COLUMN_WIDTH_STEP : COLUMN_WIDTH_STEP;
      width = clampColumnWidth(info.points + step);
    } else if (event.key === 'Home') {
      width = MIN_COLUMN_WIDTH;
    } else if (event.key === 'End') {
      width = MAX_COLUMN_WIDTH;
    } else if (event.key === 'Enter' || event.key === 'Delete') {
      width = null;
    } else {
      return;
    }
    event.preventDefault();
    window.xdeckHost.send({ type: 'column-set-width', id, width });
  });
  return handle;
}

/**
 * The pointer is followed on the whole page, not only on the handle (it has the pointer captured,
 * but the drag doesn't depend on it).
 */
window.addEventListener('pointermove', (event) => {
  const current = resize;
  if (current === null || current.pointerId !== event.pointerId) return;
  const travel = event.clientX - current.startX;
  if (current.points === null && travel === 0) return;
  let points = Math.round(clampColumnWidth(current.startPoints + travel / current.zoom));
  // Near the default width, it snaps to it: dropping there removes the column's own width.
  current.isDefault = Math.abs(points - current.defaultPoints) * current.zoom <= SNAP_DISTANCE;
  if (current.isDefault) points = current.defaultPoints;
  if (points === current.points) return;
  if (current.points === null) {
    current.handle.classList.add('resizing');
    document.documentElement.classList.add('col-resizing');
  }
  current.points = points;
  current.label.textContent = current.isDefault ? 'Default' : String(points);
  window.xdeckHost.send({ type: 'column-resize', id: current.id, width: points });
});

function endResize(event: PointerEvent, isCancelled: boolean): void {
  const current = resize;
  if (current === null || current.pointerId !== event.pointerId) return;
  finishResize(current, isCancelled);
}
window.addEventListener('pointerup', (event) => {
  endResize(event, false);
});
window.addEventListener('pointercancel', (event) => {
  endResize(event, true);
});

/** The drop saves the width (or removes it at the default width); a cancel goes back to the saved one. */
function finishResize(current: Resize, isCancelled: boolean): void {
  resize = null;
  current.handle.classList.remove('resizing');
  document.documentElement.classList.remove('col-resizing');
  if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId);
  if (current.points === null) return;
  if (isCancelled) window.xdeckHost.send({ type: 'column-resize-cancel' });
  else window.xdeckHost.send({ type: 'column-set-width', id: current.id, width: current.isDefault ? null : current.points });
}

/**
 * Ctrl+1…9, Ctrl+Tab: scrolls the column into view and flashes its title bar. At launch, the
 * column that was active last time just scrolls into view, without the flash or the focus.
 */
function focusColumn(id: number, flash: boolean): void {
  const info = deckState?.columns.find((column) => column.id === id);
  const bar = titleBars.get(id);
  if (info === undefined || bar === undefined || info.width <= 0) return;
  const { scrollLeft, clientWidth } = columnsArea;
  let left = scrollLeft;
  if (info.x < scrollLeft || info.width > clientWidth) left = info.x;
  else if (info.x + info.width > scrollLeft + clientWidth) left = info.x + info.width - clientWidth;
  if (left !== scrollLeft) {
    columnsArea.scrollTo({ left, behavior: reduceMotion.matches || !flash ? 'auto' : 'smooth' });
  }
  if (!flash) return;
  bar.classList.remove('flash');
  bar.getBoundingClientRect(); // a reflow restarts the animation when pressed again
  bar.classList.add('flash');
  clearTimeout(flashTimers.get(id));
  flashTimers.set(
    id,
    setTimeout(() => {
      bar.classList.remove('flash');
    }, 600),
  );
  // The page of a failed column is hidden, and a signed-out profile has none; the keyboard goes
  // to the button of its card (Try Again, Sign In).
  if (cardKind(info) !== null) errorCards.get(id)?.querySelector('button')?.focus();
}
const flashTimers = new Map<number, ReturnType<typeof setTimeout>>();

// MARK: Columns window

const newType = selectById('new-type');
const newAccount = selectById('new-account');
const NEW_ACCOUNT = '\u0000new';
const DEFAULT_ACCOUNT = '\u0000default';
let dialogWasOpen = false;
let shortcutsWereOpen = false;
/** The row control to focus once the list is redrawn, so moving or removing a row keeps the keyboard there. */
let pendingRowFocus: { kind: RowControl; index: number } | null = null;

type RowControl = 'up' | 'down' | 'remove';
/** Where focus goes when the same control is disabled on the row it lands on. */
const ROW_FOCUS_FALLBACK: Readonly<Record<RowControl, RowControl[]>> = {
  up: ['up', 'down', 'remove'],
  down: ['down', 'up', 'remove'],
  remove: ['remove', 'down', 'up'],
};

function restoreRowFocus(rows: HTMLElement, count: number): void {
  const pending = pendingRowFocus;
  pendingRowFocus = null;
  if (pending === null) return;
  if (count === 0) {
    newType.focus();
    return;
  }
  const row = rows.children[Math.min(Math.max(pending.index, 0), count - 1)];
  for (const kind of ROW_FOCUS_FALLBACK[pending.kind]) {
    const button = row?.querySelector<HTMLButtonElement>(`button[data-control="${kind}"]`);
    if (button && !button.disabled) {
      button.focus();
      return;
    }
  }
}

function updateAddForm(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-for-type]')) {
    element.hidden = element.dataset.forType !== newType.value;
  }
  for (const element of document.querySelectorAll<HTMLElement>('[data-for-account]')) {
    element.hidden = newAccount.value !== NEW_ACCOUNT;
  }
}

function renderDialog(dialog: XDeckIpc.ColumnsDialog): void {
  const rows = byId('dialog-rows');
  rows.replaceChildren(
    ...dialog.rows.map((row, index) => {
      const item = document.createElement('li');
      item.className = 'dialog-row';
      const text = document.createElement('div');
      text.className = 'text';
      const title = document.createElement('div');
      title.textContent = row.title;
      text.append(title);
      if (row.subtitle !== null) {
        const subtitle = document.createElement('div');
        subtitle.className = 'subtitle';
        subtitle.textContent = row.subtitle;
        text.append(subtitle);
      }
      item.append(iconElement(row.icon, 'type-icon'), text);
      // The account's dot (with two or more accounts) goes before its name; the default account has no name.
      if (row.accountColor !== null) {
        const dot = document.createElement('span');
        dot.className = 'account-dot';
        dot.style.background = row.accountColor;
        dot.setAttribute('aria-hidden', 'true');
        item.append(dot);
      }
      if (row.account !== null) {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.textContent = row.account;
        item.append(chip);
      }
      const button = (
        icon: RowControl,
        label: string,
        disabled: boolean,
        action: XDeckIpc.HostAction,
        focusIndex: number,
      ): HTMLButtonElement => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'icon-button';
        element.dataset.control = icon;
        element.title = label;
        element.setAttribute('aria-label', `${label}: ${row.title}`);
        element.disabled = disabled;
        element.append(iconElement(icon, ''));
        element.addEventListener('click', () => {
          pendingRowFocus = { kind: icon, index: focusIndex };
          window.xdeckHost.send(action);
        });
        return element;
      };
      item.append(
        button('up', 'Move up', index === 0, { type: 'columns-move', index, delta: -1 }, index - 1),
        button('down', 'Move down', index === dialog.rows.length - 1, { type: 'columns-move', index, delta: 1 }, index + 1),
        button('remove', 'Remove column', false, { type: 'columns-remove', index }, index),
      );
      return item;
    }),
  );

  // Account choices: the default session, the accounts already used, and a new one.
  const previous = newAccount.value;
  const options = [
    new Option('Default', DEFAULT_ACCOUNT),
    ...dialog.accounts.map((name) => new Option(name, name)),
    new Option('New account…', NEW_ACCOUNT),
  ];
  newAccount.replaceChildren(...options);
  newAccount.value = options.some((option) => option.value === previous) ? previous : DEFAULT_ACCOUNT;
  updateAddForm();

  const error = byId('dialog-error');
  error.hidden = dialog.error === null;
  error.textContent = dialog.error ?? '';
  buttonById('dialog-save').disabled = dialog.rows.length === 0;
  if (!dialogWasOpen) newType.focus();
  else restoreRowFocus(rows, dialog.rows.length);
}

const newAccountName = inputById('new-account-name');
const newAccountError = byId('new-account-error');

function showAccountNameError(message: string | null): void {
  newAccountError.hidden = message === null;
  newAccountError.textContent = message ?? '';
  if (message === null) newAccountName.removeAttribute('aria-invalid');
  else newAccountName.setAttribute('aria-invalid', 'true');
}

byId('add-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const columnType = newType.value as XDeckIpc.NewColumnType;
  const text =
    columnType === 'search' ? inputById('new-search').value : columnType === 'custom' ? inputById('new-url').value : '';
  let account: string | null = null;
  if (newAccount.value === NEW_ACCOUNT) {
    account = newAccountName.value.trim();
    if (account === '') {
      showAccountNameError('Enter a name for the new account.');
      newAccountName.focus();
      return;
    }
  } else if (newAccount.value !== DEFAULT_ACCOUNT) {
    account = newAccount.value;
  }
  window.xdeckHost.send({ type: 'columns-add', columnType, text, account });
  inputById('new-search').value = '';
  inputById('new-url').value = '';
  showAccountNameError(null);
  if (account !== null && newAccount.value === NEW_ACCOUNT) {
    newAccountName.value = '';
    // The new account shows up in the list; keep it selected for the next column.
    setTimeout(() => {
      if ([...newAccount.options].some((option) => option.value === account)) newAccount.value = account;
      updateAddForm();
    }, 50);
  }
});
newType.addEventListener('change', updateAddForm);
newAccount.addEventListener('change', () => {
  showAccountNameError(null);
  updateAddForm();
});
newAccountName.addEventListener('input', () => {
  if (newAccountName.value.trim() !== '') showAccountNameError(null);
});
// Escape closes the open sheet wherever the focus is, even outside it.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || deckState === null) return;
  // Escape closes the account list first, and never a reply being written.
  if (accountMenu.matches(':popover-open') || deckState.replies?.composer != null) return;
  if (deckState.isShortcutsOpen) window.xdeckHost.send({ type: 'shortcuts-close' });
  else if (deckState.skins !== null) window.xdeckHost.send({ type: 'skins-close' });
  else if (deckState.replies !== null) closeReplies();
  else if (deckState.rename !== null) window.xdeckHost.send({ type: 'rename-cancel' });
  else if (deckState.quickSearch !== null) cancelQuickSearch();
  else if (deckState.dialog !== null) window.xdeckHost.send({ type: 'columns-cancel' });
  else return;
  event.preventDefault();
});

/** Tab and Shift+Tab go around the open sheet instead of leaving it. */
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  const sheet = [sections.dialog, sections.shortcuts, sections.skins, sections.replies, sections.rename, sections.search].find(
    (section) => !section.hidden,
  );
  if (sheet === undefined) return;
  const focusable = [...sheet.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]')].filter(
    (element) => !(element as HTMLButtonElement).disabled && element.tabIndex >= 0 && element.checkVisibility(),
  );
  const first = focusable[0];
  const last = focusable.at(-1);
  if (first === undefined || last === undefined) return;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !sheet.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !sheet.contains(active))) {
    event.preventDefault();
    first.focus();
  }
});

// MARK: Skins

const skinGrid = byId('skin-grid');
const variantControl = byId('variant-control');
const extrasList = byId('extras-list');
const customizeToggle = buttonById('customize-toggle');
const customizeSection = byId('customize');
const themeGrid = byId('theme-grid');
const accentSwatches = byId('accent-swatches');
const typographyGrid = byId('typography-grid');
const postFontList = byId('post-font-list');
let skinsWereOpen = false;
/** Customize is open for 𝕏 Default and closed for the others, until it's toggled (per session and skin). */
const customizeOpen = new Map<string, boolean>();

/**
 * A radio button of the Skins sheet. Like a radio group, only the selected one is in the Tab
 * order and the arrow keys move the selection (which applies right away).
 */
function radioButton(className: string, label: string, onSelect: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onSelect);
  return button;
}

function moveRadioSelection(group: HTMLElement, event: KeyboardEvent): void {
  const radios = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')].filter((radio) => !radio.disabled);
  const index = radios.indexOf(event.target as HTMLButtonElement);
  if (index === -1) return;
  const step: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  let next: number;
  if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = radios.length - 1;
  else if (step[event.key] !== undefined) next = (index + (step[event.key] ?? 0) + radios.length) % radios.length;
  else return;
  event.preventDefault();
  const target = radios[next];
  target?.focus();
  target?.click();
}
for (const group of [skinGrid, variantControl, themeGrid, accentSwatches, typographyGrid, postFontList]) {
  group.addEventListener('keydown', (event) => {
    moveRadioSelection(group, event);
  });
}

/** The span of a card or a row, with its class and text. */
function textSpan(className: string, text: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

function setRadioChecked(button: HTMLButtonElement, isChecked: boolean): void {
  button.setAttribute('aria-checked', String(isChecked));
  button.tabIndex = isChecked ? 0 : -1;
}

/** Custom properties on an element; the ones it had before and doesn't get now are removed. */
function setVars(element: HTMLElement, vars: Readonly<Record<string, string>>, previous: Set<string>): Set<string> {
  for (const name of previous) {
    if (!(name in vars)) element.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(vars)) element.style.setProperty(name, value);
  return new Set(Object.keys(vars));
}

/** Rebuilds a group's children only when its ids changed, so the keyboard stays where it is. */
function syncChildren(group: HTMLElement, key: string, build: () => HTMLElement[]): void {
  if (group.dataset.key === key) return;
  group.dataset.key = key;
  group.replaceChildren(...build());
}

function skinCard(card: XDeckIpc.SkinCard): HTMLButtonElement {
  const button = radioButton('skin-card', card.name, () => {
    window.xdeckHost.send({ type: 'set-skin', skin: card.id });
  });
  button.dataset.skin = card.id;
  button.title = card.description;
  // A miniature drawn with the skin's own colors and fonts: a title bar with its active marker, an
  // unread pill, two lines in its post font and a primary button.
  const preview = document.createElement('span');
  preview.className = 'skin-preview';
  preview.setAttribute('aria-hidden', 'true');
  const bar = document.createElement('span');
  bar.className = 'pv-bar';
  bar.append(textSpan('pv-marker', ''), textSpan('pv-title', 'Home'), textSpan('pv-pill', '3'));
  const body = document.createElement('span');
  body.className = 'pv-body';
  body.append(textSpan('pv-line', 'Liftoff at dawn.'), textSpan('pv-line short', 'Tuesday, 6:02'), textSpan('pv-button', 'Post'));
  preview.append(bar, body);
  const name = document.createElement('span');
  name.className = 'skin-name';
  name.append(textSpan('skin-name-text', card.name), textSpan('customized-dot', ''));
  button.append(preview, name);
  return button;
}

const previewVars = new Map<string, Set<string>>();

function renderSkins(sheet: XDeckIpc.SkinsSheet | null): void {
  if (sheet === null) return;
  syncChildren(skinGrid, sheet.cards.map((card) => card.id).join(' '), () => sheet.cards.map(skinCard));
  for (const button of skinGrid.querySelectorAll<HTMLButtonElement>('.skin-card')) {
    const card = sheet.cards.find((item) => item.id === button.dataset.skin);
    if (card === undefined) continue;
    const preview = button.querySelector<HTMLElement>('.skin-preview');
    if (preview !== null) {
      previewVars.set(card.id, setVars(preview, card.preview, previewVars.get(card.id) ?? new Set()));
      preview.dataset.marker = card.preview['--pv-marker-type'] ?? 'line';
    }
    button.classList.toggle('customized', card.isCustomized);
    button.setAttribute('aria-label', card.isCustomized ? `${card.name}, customized` : card.name);
    setRadioChecked(button, card.id === sheet.skin);
  }
  byId('skin-description').textContent = sheet.cards.find((card) => card.id === sheet.skin)?.description ?? '';

  // Variant: a locked skin stores it; Day/Night follow Appearance.
  byId('variant-row').hidden = sheet.variants.length < 2;
  syncChildren(variantControl, `${sheet.skin}:${sheet.variants.map((variant) => variant.id).join(' ')}`, () =>
    sheet.variants.map((variant) => {
      const button = radioButton('segment', variant.name, () => {
        window.xdeckHost.send({ type: 'set-variant', variant: variant.id });
      });
      button.dataset.variant = variant.id;
      button.textContent = variant.name;
      return button;
    }),
  );
  for (const button of variantControl.querySelectorAll<HTMLButtonElement>('.segment')) {
    button.disabled = sheet.variantsDisabled;
    setRadioChecked(button, button.dataset.variant === sheet.variant);
  }
  const variantHint = byId('variant-hint');
  variantHint.hidden = !sheet.variantsFollowAppearance;
  variantHint.textContent = sheet.variantsDisabled
    ? 'Set by the theme chosen in Customize.'
    : 'Follows Appearance (the switch in the toolbar).';

  // Effects: a real switch per extra.
  byId('extras-row').hidden = sheet.extras.length === 0;
  syncChildren(extrasList, `${sheet.skin}:${sheet.extras.map((extra) => extra.id).join(' ')}`, () =>
    sheet.extras.map((extra) => {
      const row = document.createElement('div');
      row.className = 'extra-row';
      const text = document.createElement('div');
      text.className = 'extra-text';
      const label = textSpan('extra-name', extra.name);
      label.id = `extra-${extra.id}`;
      const hint = textSpan('hint extra-hint', extra.hint);
      hint.id = `extra-${extra.id}-hint`;
      text.append(label, hint);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'switch small';
      toggle.setAttribute('role', 'switch');
      toggle.dataset.extra = extra.id;
      toggle.setAttribute('aria-labelledby', label.id);
      toggle.setAttribute('aria-describedby', hint.id);
      toggle.append(textSpan('knob', ''));
      toggle.addEventListener('click', () => {
        window.xdeckHost.send({ type: 'set-extra', extra: extra.id, isOn: toggle.getAttribute('aria-checked') !== 'true' });
      });
      row.append(text, toggle);
      return row;
    }),
  );
  for (const toggle of extrasList.querySelectorAll<HTMLButtonElement>('.switch')) {
    setSwitch(toggle, sheet.extras.find((extra) => extra.id === toggle.dataset.extra)?.isOn === true);
  }

  // Customize <skin>: open for 𝕏 Default, closed for the others, until it's toggled.
  const isOpen = customizeOpen.get(sheet.skin) ?? sheet.skin === 'none';
  customizeToggle.setAttribute('aria-expanded', String(isOpen));
  byId('customize-label').textContent = `Customize ${sheet.skinName}`;
  customizeSection.hidden = !isOpen;
  buttonById('reset-skin').hidden = !sheet.canReset;

  syncChildren(themeGrid, sheet.themes.map((card) => card.id).join(' '), () =>
    sheet.themes.map((card) => {
      const button = radioButton('theme-card', card.name, () => {
        window.xdeckHost.send({ type: 'set-theme', theme: card.id });
      });
      button.dataset.theme = card.id;
      const preview = document.createElement('span');
      preview.className = 'theme-preview';
      preview.setAttribute('aria-hidden', 'true');
      for (const name of ['theme-line', 'theme-line short', 'theme-pill']) preview.append(textSpan(name, ''));
      button.append(preview, textSpan('theme-name', card.name));
      return button;
    }),
  );
  for (const button of themeGrid.querySelectorAll<HTMLButtonElement>('.theme-card')) {
    const card = sheet.themes.find((item) => item.id === button.dataset.theme);
    if (card === undefined) continue;
    button.style.setProperty('--theme-bg', card.bg);
    button.style.setProperty('--theme-fg', card.fg);
    button.style.setProperty('--theme-brand', card.brand);
    setRadioChecked(button, card.id === sheet.theme);
  }

  const swatches: { name: string; color: string | null }[] = [{ name: 'Skin Default', color: null }, ...sheet.accents];
  syncChildren(accentSwatches, swatches.map((swatch) => swatch.color ?? '').join(' '), () =>
    swatches.map((swatch) => {
      const button = radioButton(swatch.color === null ? 'swatch theme-default' : 'swatch', swatch.name, () => {
        window.xdeckHost.send({ type: 'set-accent', accent: swatch.color });
      });
      button.title = swatch.name;
      button.dataset.color = swatch.color ?? '';
      if (swatch.color !== null) button.style.setProperty('--swatch', swatch.color);
      return button;
    }),
  );
  for (const button of accentSwatches.querySelectorAll<HTMLButtonElement>('.swatch')) {
    const color = button.dataset.color === '' ? null : (button.dataset.color ?? null);
    // Skin Default: half the skin's own accent, half neutral.
    if (color === null) button.style.setProperty('--swatch', sheet.skinBrand);
    setRadioChecked(button, color === sheet.accent);
  }

  // Each card gets its piece's font variables, so host.css draws it in those fonts.
  const pieces = [
    ...(sheet.defaultTypography === null ? [] : [{ id: '', name: sheet.defaultTypography.name, vars: sheet.defaultTypography.vars }]),
    ...sheet.typographies,
  ];
  syncChildren(typographyGrid, pieces.map((piece) => piece.id).join(' '), () =>
    pieces.map((piece) => {
      const button = radioButton('typography-card', piece.name, () => {
        window.xdeckHost.send({ type: 'set-typography', typography: piece.id === '' ? null : piece.id });
      });
      button.dataset.typography = piece.id;
      const sample = textSpan('typography-sample', 'Aa');
      sample.setAttribute('aria-hidden', 'true');
      const line = textSpan('typography-line', 'The quick brown fox');
      line.setAttribute('aria-hidden', 'true');
      button.append(sample, textSpan('typography-name', piece.name), line);
      return button;
    }),
  );
  for (const button of typographyGrid.querySelectorAll<HTMLButtonElement>('.typography-card')) {
    const piece = pieces.find((item) => item.id === button.dataset.typography);
    if (piece === undefined) continue;
    for (const [name, value] of Object.entries(piece.vars)) button.style.setProperty(name, value);
    setRadioChecked(button, piece.id === (sheet.typography ?? ''));
  }

  syncChildren(postFontList, sheet.postFonts.map((font) => font.id).join(' '), () =>
    sheet.postFonts.map((font) => {
      const button = radioButton('post-font-row', font.name, () => {
        window.xdeckHost.send({ type: 'set-post-font', postFont: font.id });
      });
      button.dataset.postFont = font.id;
      button.style.setProperty('--post-family', font.family);
      button.style.setProperty('--post-weight', font.weight);
      button.append(textSpan('post-font-name', font.name));
      return button;
    }),
  );
  for (const button of postFontList.querySelectorAll<HTMLButtonElement>('.post-font-row')) {
    setRadioChecked(button, button.dataset.postFont === sheet.postFont);
  }
}

customizeToggle.addEventListener('click', () => {
  const skin = deckState?.skins?.skin;
  if (skin === undefined) return;
  customizeOpen.set(skin, customizeToggle.getAttribute('aria-expanded') !== 'true');
  renderSkins(deckState?.skins ?? null);
});

// MARK: Replies

const replyCards = byId('reply-cards');
const replyAccount = byId('reply-account');
const accountMenu = byId('account-menu');
const composerPane = byId('composer');
const composerPage = byId('composer-page');
const repliesKey = inputById('replies-key');
const ownPosts = byId('own-posts');
const repliesClientId = inputById('replies-client-id');
const repliesAge = inputById('replies-age');
const repliesMin = inputById('replies-min');
const repliesCap = inputById('replies-cap');
let repliesWereOpen = false;

function textAreaById(id: string): HTMLTextAreaElement {
  const element = byId(id);
  if (!(element instanceof HTMLTextAreaElement)) throw new Error(`#${id} is not a text area.`);
  return element;
}
const repliesSearches = textAreaById('replies-searches');
const repliesCriteria = textAreaById('replies-criteria');

/** A field being typed in keeps what's in it when a new state arrives. */
function setField(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  if (document.activeElement !== field && field.value !== value) field.value = value;
}

/** Fields are sent when they lose the focus, so this lets go of the one being typed in first. */
function closeReplies(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  window.xdeckHost.send({ type: 'replies-close' });
}

function replyButton(className: string, label: string, title: string, action: XDeckIpc.HostAction): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.title = title;
  button.addEventListener('click', () => {
    window.xdeckHost.send(action);
  });
  return button;
}

/** "124 of 280", in red when it's too long for an account without Premium. */
function setLength(item: Element | null, length: number): void {
  const label = item?.querySelector('.reply-length');
  if (!label) return;
  label.textContent = `${length} of 280`;
  label.classList.toggle('error', length > 280);
}

/** The pictures and videos of a card, with the button that adds them. */
function filesRow(card: Pick<XDeckIpc.PostCard, 'id' | 'files' | 'clip'>, maxFiles: number): HTMLElement {
  const { id, files } = card;
  const row = document.createElement('div');
  row.className = 'replies-row reply-files';
  if (files.length === 0 && card.clip !== '') {
    const suggestion = document.createElement('p');
    suggestion.className = 'hint';
    suggestion.textContent = `Suggested file: ${card.clip}`;
    row.append(suggestion);
  }
  for (const file of files) {
    const tile = document.createElement('div');
    tile.className = file.isVideo ? 'reply-file video' : 'reply-file';
    tile.title = file.title;
    if (file.thumbnail === null) {
      tile.append(textSpan('reply-file-name', file.title));
    } else {
      const image = document.createElement('img');
      image.src = file.thumbnail;
      image.alt = file.title;
      tile.append(image);
    }
    const remove = replyButton('reply-file-remove', '×', `Remove ${file.title}`, { type: 'reply-remove-file', id, name: file.name });
    remove.setAttribute('aria-label', `Remove ${file.title}`);
    tile.append(remove);
    row.append(tile);
  }
  if (files.length < maxFiles) {
    row.append(
      replyButton('bordered', files.length === 0 ? 'Add Image or Video…' : 'Add…', `Or drop them on this card. Up to ${maxFiles}.`, {
        type: 'reply-add-files',
        id,
      }),
    );
  }
  return row;
}

/** Pictures and videos dropped anywhere on the card, its text field included, go with it. */
function takeDrops(item: HTMLElement, id: string): void {
  const isFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') === true;
  item.addEventListener('dragover', (event) => {
    if (!isFiles(event)) return;
    event.preventDefault();
    item.classList.add('dropping');
  });
  item.addEventListener('dragleave', (event) => {
    if (!(event.relatedTarget instanceof Node && item.contains(event.relatedTarget))) item.classList.remove('dropping');
  });
  item.addEventListener('drop', (event) => {
    if (!isFiles(event)) return;
    event.preventDefault();
    // A thread's post takes it, not the card around it.
    event.stopPropagation();
    for (const box of [item, item.closest('.reply-card')]) box?.classList.remove('dropping');
    window.xdeckHost.dropFiles(id, [...(event.dataTransfer?.files ?? [])]);
  });
}

type Accounts = Pick<XDeckIpc.RepliesSheet, 'accounts' | 'mainAccount'>;

/** The account's photo, or its initial until there's one. Its name is always next to it. */
function accountPhoto({ name, photo }: XDeckIpc.ReplyAccount, size = ''): HTMLElement {
  const circle = textSpan(`account-photo ${size}`, '');
  circle.setAttribute('aria-hidden', 'true');
  if (photo === null) {
    circle.textContent = name.replace('@', '').slice(0, 1).toUpperCase();
  } else {
    const image = document.createElement('img');
    image.src = photo;
    image.alt = '';
    circle.append(image);
  }
  return circle;
}

/** One row per account. `id` is the draft it's for, or null for the main account. */
function accountRows({ accounts, mainAccount }: Accounts, selected: string | null, id: string | null): HTMLElement[] {
  return accounts.map((account) => {
    const isMain = account.key === mainAccount;
    const row = replyButton('account-row', '', '', { type: 'replies-account', account: account.key, id });
    row.setAttribute('aria-pressed', String(account.key === selected));
    row.append(accountPhoto(account), textSpan('account-name', account.name));
    if (isMain) row.append(textSpan('account-tag', 'Main'));
    row.append(textSpan('check', account.key === selected ? '✓' : ''));
    row.addEventListener('click', () => {
      accountMenu.hidePopover();
    });
    return row;
  });
}

function opensAccounts(button: HTMLButtonElement, sheet: Accounts, selected: string | null, id: string | null): void {
  button.setAttribute('aria-haspopup', 'true');
  button.addEventListener('click', () => {
    accountMenu.replaceChildren(...accountRows(sheet, selected, id));
    accountMenu.showPopover();
    const place = button.getBoundingClientRect();
    const menu = accountMenu.getBoundingClientRect();
    accountMenu.style.left = `${Math.max(8, place.right - menu.width)}px`;
    accountMenu.style.top = `${Math.max(8, Math.min(place.bottom + 4, window.innerHeight - menu.height - 8))}px`;
    accountMenu.querySelector('button')?.focus();
  });
}

/** Who a draft goes out as, next to its button. Change is only for that draft. */
function draftAccountRow(sheet: Accounts, key: string | null, id: string, verb: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'draft-account';
  const account = sheet.accounts.find((item) => item.key === key);
  if (account === undefined) row.append(textSpan('reply-label', 'Choose the account first'));
  else {
    row.append(...accountLabel(account, verb));
    if (key !== sheet.mainAccount && sheet.mainAccount !== null) row.append(textSpan('account-tag', 'Not your main account'));
  }
  row.append(textSpan('spacer', ''));
  if (sheet.accounts.length > 1) {
    const change = document.createElement('button');
    change.type = 'button';
    change.className = 'bordered';
    change.textContent = account === undefined ? 'Choose…' : 'Change';
    change.title = 'Only for this one';
    opensAccounts(change, sheet, key, id);
    row.append(change);
  }
  return row;
}

function accountLabel(account: XDeckIpc.ReplyAccount, verb: string): HTMLElement[] {
  const text = document.createElement('div');
  text.className = 'draft-account-text';
  text.append(textSpan('hint', verb), textSpan('account-name', account.name));
  return [accountPhoto(account), text];
}

/** Opens 𝕏's page in the sheet. It says and shows who the draft goes out as. */
function continueButton(account: XDeckIpc.ReplyAccount, title: string, action: XDeckIpc.HostAction): HTMLButtonElement {
  const button = replyButton('primary continue', '', title, action);
  button.append(accountPhoto(account, 'small'), textSpan('', `Continue as ${account.name}`));
  return button;
}

const REMOVE_TITLE = 'Moves it to Finished. Nothing changes on 𝕏.';

function replyCard(card: XDeckIpc.ReplyCard, sheet: XDeckIpc.RepliesSheet): HTMLLIElement {
  const { id } = card;
  const { maxFiles } = sheet;
  const account = sheet.accounts.find(({ key }) => key === card.account);
  const item = document.createElement('li');
  item.className = 'reply-card';
  item.dataset.id = id;
  const head = document.createElement('div');
  head.className = 'reply-head';
  const author = textSpan('reply-author', card.name === '' ? (card.handle ?? 'Thread') : card.name);
  head.append(author);
  if (card.name !== '' && card.handle !== null) head.append(textSpan('reply-handle', card.handle));
  head.append(textSpan('reply-detail', card.detail));
  const why = document.createElement('p');
  why.className = 'hint';
  why.textContent = `Why this one: ${card.why}`;
  why.hidden = card.why === '';
  const quote = document.createElement('blockquote');
  quote.textContent = card.text;
  quote.hidden = card.text === '';
  const field = document.createElement('textarea');
  field.rows = 6;
  const label = textSpan('reply-label', 'Your reply');
  field.setAttribute('aria-label', `Your reply to ${author.textContent}`);
  field.addEventListener('change', () => {
    window.xdeckHost.send({ type: 'reply-edit', id, text: field.value });
  });
  const profile = document.createElement('div');
  profile.className = 'replies-row';
  profile.append(
    textSpan('hint', 'Not checked for 𝕏’s “Automated” label: see the profile first.'),
    replyButton('bordered', 'Hide This Account', 'It’s an automated account: hide it for good', {
      type: 'reply-done',
      id,
      result: 'automated',
    }),
  );
  profile.hidden = card.isProfileChecked;
  const buttons = document.createElement('div');
  buttons.className = 'replies-row reply-actions';
  const open: XDeckIpc.HostAction = { type: 'reply-open', id, page: 'reply' };
  // "Did you post it?" only comes up once it has been opened in 𝕏.
  if (card.isOpened) {
    buttons.append(
      textSpan('reply-label', 'Did you post it on 𝕏?'),
      replyButton('primary', 'Yes, I Posted It', 'Moves it to Finished', { type: 'reply-done', id, result: 'posted' }),
      replyButton('bordered', 'No, Open Again', '𝕏’s own reply, here, with this text and its files', open),
    );
  } else if (account !== undefined) {
    buttons.append(
      continueButton(account, '𝕏’s own reply, here, with this text and its files. You check it and press Reply.', open),
      replyButton('bordered', 'See the Post', 'The thread on 𝕏', { type: 'reply-open', id, page: 'thread' }),
    );
  }
  buttons.append(textSpan('spacer', ''), replyButton('bordered', 'Remove', REMOVE_TITLE, { type: 'reply-done', id, result: 'skipped' }));
  item.append(head, quote, why, label, field, textSpan('reply-length', ''), filesRow(card, maxFiles), profile, draftAccountRow(sheet, card.account, id, 'Replying as'), buttons);
  takeDrops(item, id);
  return item;
}

/** How long Publish waits for its second press. */
const CONFIRM_MS = 6000;

/** Another post of a thread, with its own files. */
function partSection(part: XDeckIpc.PartCard, title: string, maxFiles: number, isDisabled: boolean): HTMLElement {
  const { id } = part;
  const section = document.createElement('div');
  section.className = 'thread-part';
  section.dataset.part = id;
  const head = document.createElement('div');
  head.className = 'replies-row';
  const remove = replyButton('bordered', '×', 'Takes this post out of the thread', { type: 'post-remove-part', id });
  remove.setAttribute('aria-label', `Remove ${title}`);
  remove.disabled = isDisabled;
  head.append(textSpan('reply-label', title), textSpan('spacer', ''), remove);
  const field = document.createElement('textarea');
  field.rows = 6;
  field.setAttribute('aria-label', title);
  field.disabled = isDisabled;
  field.addEventListener('change', () => {
    window.xdeckHost.send({ type: 'post-edit-part', id, text: field.value });
  });
  section.append(head, field, textSpan('reply-length', ''), filesRow({ id, files: part.files, clip: '' }, maxFiles));
  if (!isDisabled) takeDrops(section, id);
  return section;
}

function ownPostCard(card: XDeckIpc.PostCard, sheet: XDeckIpc.RepliesSheet): HTMLLIElement {
  const { id } = card;
  const { maxFiles } = sheet;
  const account = sheet.accounts.find(({ key }) => key === card.account);
  const item = document.createElement('li');
  item.className = 'reply-card';
  item.dataset.id = id;
  const why = document.createElement('p');
  why.className = 'reply-why';
  why.textContent = card.why;
  why.hidden = card.why === '';
  const field = document.createElement('textarea');
  field.rows = 6;
  field.setAttribute('aria-label', 'Post');
  field.disabled = card.isUnknown || card.isPublishing;
  field.addEventListener('change', () => {
    window.xdeckHost.send({ type: 'post-edit', id, text: field.value });
  });
  const note = document.createElement('p');
  note.className = 'error';
  note.textContent = card.isUnknown ? 'It may be up already. Look at your profile, then choose Yes, I Posted It or Remove.' : '';
  note.hidden = note.textContent === '';
  const buttons = document.createElement('div');
  buttons.className = 'replies-row';
  if (!card.isUnknown && account !== undefined) {
    const { price } = card;
    if (price !== null) {
      // Two presses: the first one shows the account and the price.
      const publish = document.createElement('button');
      publish.type = 'button';
      publish.className = 'primary';
      publish.disabled = card.isPublishing;
      publish.textContent = card.isPublishing ? 'Publishing…' : `Publish · ${price}`;
      let isConfirming = false;
      publish.addEventListener('click', () => {
        if (isConfirming) {
          publish.disabled = true;
          window.xdeckHost.send({ type: 'post-publish', id, text: field.value, price });
          return;
        }
        isConfirming = true;
        publish.textContent = `Publish as ${account.name} for ${price}?`;
        setTimeout(() => {
          isConfirming = false;
          if (!publish.disabled) publish.textContent = `Publish · ${price}`;
        }, CONFIRM_MS);
      });
      buttons.append(publish);
    }
    const open = continueButton(account, '𝕏’s own page, here, with everything in place. You press Post, for free.', {
      type: 'post-open',
      id,
    });
    open.disabled = card.isPublishing;
    buttons.append(open);
  }
  buttons.append(textSpan('spacer', ''));
  if (card.isUnknown || card.isOpened) {
    buttons.append(replyButton('bordered', 'Yes, I Posted It', 'Moves it to Finished', { type: 'post-done', id, result: 'posted' }));
  }
  buttons.append(replyButton('bordered', 'Remove', REMOVE_TITLE, { type: 'post-done', id, result: 'skipped' }));
  const count = card.parts.length + 1;
  item.append(why);
  if (count > 1) item.append(textSpan('reply-label', `Post 1 of ${count}`));
  item.append(field, textSpan('reply-length', ''));
  if (!card.isUnknown) {
    item.append(filesRow(card, maxFiles));
    item.append(
      ...card.parts.map((part, index) => partSection(part, `Post ${index + 2} of ${count}`, maxFiles, card.isPublishing)),
    );
    if (card.canAddPart) {
      const add = replyButton('bordered', '+ Add Another Post', 'Makes it a thread. 𝕏 posts them all together.', {
        type: 'post-add-part',
        id,
      });
      add.disabled = card.isPublishing;
      const row = document.createElement('div');
      row.className = 'replies-row';
      row.append(add);
      item.append(row);
    }
    if (!card.isPublishing) takeDrops(item, id);
    item.append(draftAccountRow(sheet, card.account, id, 'Posting as'));
  }
  item.append(note, buttons);
  return item;
}

function finishedRow(card: XDeckIpc.FinishedCard): HTMLLIElement {
  const item = document.createElement('li');
  const back = replyButton('bordered', 'Put Back', 'Back to the list', { type: 'reply-put-back', id: card.id });
  back.setAttribute('aria-label', `Put back ${card.title}`);
  item.append(textSpan('reply-author', card.title), textSpan('finished-text', card.text));
  if (card.postedAs !== null) item.append(textSpan('account-tag', `Posted as ${card.postedAs}`));
  item.append(back);
  return item;
}

function renderFinished(sheet: XDeckIpc.RepliesSheet): void {
  const toggle = buttonById('replies-finished-toggle');
  const list = byId('replies-finished');
  toggle.hidden = sheet.finished.length === 0;
  if (toggle.hidden) setFolded(toggle, list, false);
  byId('replies-finished-title').textContent = `Finished (${sheet.finished.length})`;
  syncChildren(list, JSON.stringify(sheet.finished), () => sheet.finished.map(finishedRow));
  const undo = buttonById('replies-undo');
  undo.hidden = sheet.undoId === null;
  undo.dataset.id = sheet.undoId ?? '';
}
buttonById('replies-undo').addEventListener('click', (event) => {
  const { id } = (event.currentTarget as HTMLButtonElement).dataset;
  if (id !== undefined && id !== '') window.xdeckHost.send({ type: 'reply-put-back', id });
});

function renderOwnPosts(sheet: XDeckIpc.RepliesSheet): void {
  // The text isn't in the key: it changes while it's edited, and the price says when that matters.
  const key = JSON.stringify([
    sheet.accounts,
    sheet.mainAccount,
    // A message means Publish answered, so its button starts over.
    sheet.message?.text,
    ...sheet.posts.map((card) => [card.id, card.why, card.clip, card.files, card.parts.map(({ id, files }) => [id, files]), card.canAddPart, card.account, card.isOpened, card.price, card.isUnknown, card.isPublishing]),
  ]);
  syncChildren(ownPosts, key, () => sheet.posts.map((card) => ownPostCard(card, sheet)));
  for (const card of sheet.posts) {
    const item = ownPosts.querySelector(`[data-id="${card.id}"]`);
    setLength(item, card.length);
    const field = item?.querySelector('textarea');
    if (field) setField(field, card.text);
    for (const part of card.parts) {
      const section = item?.querySelector(`[data-part="${part.id}"]`) ?? null;
      setLength(section, part.length);
      const partField = section?.querySelector('textarea');
      if (partField) setField(partField, part.text);
    }
  }
  byId('own-posts-title').hidden = sheet.posts.length === 0;
  ownPosts.hidden = sheet.posts.length === 0;
  const isConnected = sheet.connectedAs !== null;
  byId('replies-connect-row').hidden = isConnected;
  byId('replies-connect-hint').hidden = isConnected;
  byId('replies-connect-hint').textContent = `At console.x.com, set your app up as a Native App with this callback: ${sheet.callbackUrl}`;
  byId('replies-connected').hidden = !isConnected;
  byId('replies-connected-text').textContent = `Your own posts can go out as ${sheet.connectedAs ?? ''}.`;
  setField(repliesClientId, sheet.clientId);
  buttonById('replies-connect').disabled = sheet.clientId === '';
}

function renderReplyCount(count: number): void {
  const badge = byId('reply-count');
  badge.hidden = count === 0;
  badge.textContent = String(count);
}

/** The account the user usually replies from, on top; until there's one, the question. */
function renderMainAccount(sheet: XDeckIpc.RepliesSheet): void {
  const main = sheet.accounts.find(({ key }) => key === sheet.mainAccount);
  const key = JSON.stringify([sheet.accounts, sheet.mainAccount]);
  byId('replies-ask-account').hidden = main !== undefined || sheet.accounts.length === 0 || sheet.isBroken;
  syncChildren(byId('replies-ask-list'), key, () => accountRows(sheet, null, null));
  syncChildren(replyAccount, key, () => {
    if (main === undefined) return [];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bordered main-account';
    button.setAttribute('aria-label', `Usually post as ${main.name}`);
    button.disabled = sheet.accounts.length < 2;
    button.append(accountPhoto(main, 'large'), textSpan('account-name', main.name));
    if (sheet.accounts.length > 1) button.append(textSpan('', '▾'));
    opensAccounts(button, sheet, main.key, null);
    return [textSpan('hint', 'Usually post as'), button];
  });
}

/** What the strip over 𝕏's page says, with its buttons; null for nothing. */
function composerNotice(composer: XDeckIpc.ReplyComposer): { text: string; isError: boolean; buttons: HTMLElement[] } | null {
  const { name } = composer.account;
  if (composer.phase === 'posted') {
    return { text: `✓ Posted as ${name}.`, isError: false, buttons: [replyButton('bordered', 'View on 𝕏', '', { type: 'composer-view' })] };
  }
  if (composer.phase === 'unsure') {
    return {
      text: 'Did it post? Check here on 𝕏 before trying again, so it doesn’t go out twice.',
      isError: false,
      buttons: [
        replyButton('bordered', 'Yes, I Posted It', '', { type: 'composer-posted' }),
        replyButton('bordered', 'Not Yet', '', { type: 'composer-back' }),
      ],
    };
  }
  if (composer.otherName !== null) {
    return { text: `𝕏 is signed in as ${composer.otherName} here, not ${name}. Go back before you post.`, isError: true, buttons: [] };
  }
  if (composer.files === 'adding') {
    return {
      text:
        composer.postCount > 1
          ? `Adding the ${composer.postCount} posts of your thread… Wait until they’re all here.`
          : `Adding your files… Press ${composer.isReply ? 'Reply' : 'Post'} once you see them here.`,
      isError: false,
      buttons: [],
    };
  }
  if (composer.files === 'failed') {
    return {
      text:
        composer.postCount > 1
          ? 'The thread isn’t complete. Don’t post it yet: try again.'
          : 'Your files weren’t added. Try again, or use 𝕏’s picture button.',
      isError: true,
      buttons: [
        replyButton('bordered', 'Show Files', '', { type: 'composer-show-files' }),
        replyButton('bordered', 'Try Again', '', { type: 'composer-retry' }),
      ],
    };
  }
  return null;
}

/** 𝕏's page is a view of its own over #composer-page: the main process has to know where that is. */
function reportComposerBounds(): void {
  if (composerPane.hidden) return;
  const { x, y, width, height } = composerPage.getBoundingClientRect();
  window.xdeckHost.send({ type: 'composer-bounds', x, y, width, height });
}
new ResizeObserver(reportComposerBounds).observe(composerPage);
window.addEventListener('resize', reportComposerBounds);

function renderComposer(composer: XDeckIpc.ReplyComposer | null): void {
  const wasComposing = !composerPane.hidden;
  composerPane.hidden = composer === null;
  composerPane.parentElement?.classList.toggle('composing', composer !== null);
  if (composer === null) {
    if (wasComposing) buttonById('replies-done').focus();
    return;
  }
  if (!wasComposing) accountMenu.hidePopover();
  const verb = composer.isReply ? 'Replying as' : 'Posting as';
  syncChildren(byId('composer-account'), JSON.stringify([composer.account, verb]), () => accountLabel(composer.account, verb));
  const notice = composerNotice(composer);
  const strip = byId('composer-notice');
  strip.hidden = notice === null;
  strip.classList.toggle('error', notice?.isError === true);
  syncChildren(strip, JSON.stringify([notice?.text]), () => (notice === null ? [] : [textSpan('', notice.text), ...notice.buttons]));
  if (!wasComposing) reportComposerBounds();
}

function renderReplies(sheet: XDeckIpc.RepliesSheet | null): void {
  if (sheet === null) {
    if (repliesWereOpen && deckState?.dialog === null) buttonById('open-replies').focus();
    repliesWereOpen = false;
    return;
  }
  const isOpening = !repliesWereOpen;
  repliesWereOpen = true;
  // The cards are built again only when the list or something fixed in it changes.
  const key = JSON.stringify([
    sheet.accounts,
    sheet.mainAccount,
    ...sheet.cards.map((card) => [card.id, card.name, card.handle, card.text, card.why, card.clip, card.files, card.account, card.isOpened, card.isProfileChecked]),
  ]);
  syncChildren(replyCards, key, () => sheet.cards.map((card) => replyCard(card, sheet)));
  for (const card of sheet.cards) {
    const item = replyCards.querySelector(`[data-id="${card.id}"]`);
    const field = item?.querySelector('textarea');
    if (field) setField(field, card.reply);
    setLength(item, card.length);
    const detail = item?.querySelector('.reply-detail');
    if (detail) detail.textContent = card.detail;
  }
  const isEmpty = sheet.cards.length === 0 && sheet.posts.length === 0;
  replyCards.hidden = sheet.cards.length === 0 && !isEmpty;
  byId('reply-cards-title').hidden = sheet.cards.length === 0;
  replyCards.dataset.empty = sheet.isBroken
    ? ''
    : 'Nothing waiting. Right-click any post in a column and choose Reply Later, or press New Draft.';
  renderOwnPosts(sheet);
  renderFinished(sheet);
  byId('replies-intro').textContent =
    sheet.connectedAs === null
      ? 'Nothing goes out on its own. Continue shows 𝕏’s own page here, and you press Post or Reply.'
      : 'Continue shows 𝕏’s own page here, and you press Post or Reply. Publish sends a post by the API.';
  byId('replies-aged').hidden = sheet.agedCount === 0;
  byId('replies-aged').textContent = `${sheet.agedCount} set aside for being older than ${sheet.maxAgeHours} hours.`;
  const message = byId('replies-message');
  message.hidden = sheet.message === null;
  message.className = sheet.message?.isError === true ? 'error' : 'hint';
  message.textContent = sheet.message?.text ?? '';

  renderMainAccount(sheet);
  renderComposer(sheet.composer);

  buttonById('replies-find').disabled = !sheet.canSearch;
  buttonById('replies-find').textContent = sheet.isSearching ? 'Searching…' : 'Find Threads';
  buttonById('replies-find').title = sheet.runCost;
  buttonById('replies-copy').disabled = !sheet.canCopy;
  buttonById('replies-paste').disabled = sheet.isBroken;
  byId('replies-found').textContent =
    sheet.foundCount === 0 ? `${sheet.runCost}.` : `${sheet.foundCount} found, for Copy for Claude to hand over. ${sheet.runCost}.`;
  byId('replies-spend-fill').style.width = `${sheet.spentShare * 100}%`;
  byId('replies-spend-text').textContent = sheet.spent;
  byId('replies-key-form').hidden = sheet.hasKey;
  byId('replies-key-saved').hidden = !sheet.hasKey;
  setField(repliesSearches, sheet.searches);
  setField(repliesAge, String(sheet.maxAgeHours));
  setField(repliesMin, String(sheet.minReplies));
  setField(repliesCap, String(sheet.capDollars));
  setField(repliesCriteria, sheet.criteria);
  if (isOpening) {
    if (isEmpty && !sheet.isBroken) setFolded(addToggle, addForm, true);
    (isEmpty && !sheet.isBroken ? addUrl : buttonById('replies-done')).focus();
  }
}

function setFolded(toggle: HTMLButtonElement, body: HTMLElement, isOpen: boolean): void {
  toggle.setAttribute('aria-expanded', String(isOpen));
  body.hidden = !isOpen;
}
for (const name of ['replies-finished', 'replies-claude', 'replies-api']) {
  const toggle = buttonById(`${name}-toggle`);
  const body = byId(name);
  toggle.addEventListener('click', () => {
    setFolded(toggle, body, body.hidden !== false);
  });
}

const addToggle = buttonById('replies-add-toggle');
const addForm = byId('replies-add');
const addUrl = inputById('add-url');
const addText = textAreaById('add-text');
const addError = byId('add-error');
addToggle.addEventListener('click', () => {
  setFolded(addToggle, addForm, addForm.hidden !== false);
  if (!addForm.hidden) addUrl.focus();
});
buttonById('add-cancel').addEventListener('click', () => {
  addError.hidden = true;
  setFolded(addToggle, addForm, false);
  addToggle.focus();
});
addForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const url = addUrl.value.trim();
  const text = addText.value.trim();
  // The same addresses parsePostUrl takes; the main process checks again.
  const isPost = /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/\w+\/status\/\d+/i.test(url);
  const error =
    url !== '' && !isPost
      ? 'That isn’t a link to a post on 𝕏. Open the thread and copy its address.'
      : url === '' && text === ''
        ? 'Paste a link, write a post, or both.'
        : '';
  addError.textContent = error;
  addError.hidden = error === '';
  if (error !== '') return;
  window.xdeckHost.send({ type: 'replies-add', url, text });
  addUrl.value = '';
  addText.value = '';
  setFolded(addToggle, addForm, false);
});
buttonById('composer-back').addEventListener('click', () => {
  window.xdeckHost.send({ type: 'composer-back' });
});
byId('replies-key-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (repliesKey.value.trim() === '') return;
  window.xdeckHost.send({ type: 'replies-set-key', key: repliesKey.value });
  repliesKey.value = '';
});
repliesClientId.addEventListener('change', () => {
  window.xdeckHost.send({ type: 'replies-client-id', clientId: repliesClientId.value });
});
repliesCap.addEventListener('change', () => {
  window.xdeckHost.send({ type: 'replies-cap', dollars: repliesCap.valueAsNumber });
});
for (const field of [repliesSearches, repliesAge, repliesMin, repliesCriteria]) {
  field.addEventListener('change', () => {
    window.xdeckHost.send({
      type: 'replies-settings',
      searches: repliesSearches.value,
      minReplies: Number.parseInt(repliesMin.value, 10),
      maxAgeHours: Number.parseInt(repliesAge.value, 10),
      criteria: repliesCriteria.value,
    });
  });
}

// MARK: Look

let lookVars = new Set<string>();

/** The skin and the app's fonts on <html>: data attributes for skins.css and its custom properties. */
function renderLook(look: XDeckIpc.HostLook): void {
  const root = document.documentElement;
  root.dataset.typography = look.typography;
  root.toggleAttribute('data-has-numeric', look.hasNumeric);
  root.toggleAttribute('data-has-control', look.hasControl);
  root.classList.toggle('skinned', look.skin !== 'none');
  root.dataset.skin = look.skin;
  root.dataset.variant = look.variant;
  root.dataset.extras = look.extras.join(' ');
  root.dataset.marker = look.marker;
  root.dataset.loading = look.loading;
  root.dataset.button = look.button;
  root.dataset.heading = look.heading;
  lookVars = setVars(root, look.vars, lookVars);
  if (titleLook !== `${look.skin}:${look.variant}:${look.index ?? ''}:${String(look.metrics)}`) {
    titleLook = `${look.skin}:${look.variant}:${look.index ?? ''}:${String(look.metrics)}`;
    // The title bars' decorations depend on the skin: draw them again.
    titleSignatures.clear();
  }
  currentLook = look;
}

// MARK: Rename Column

const renameInput = inputById('rename-input');
/** The column whose sheet is open, so its title bar gets the focus back when it closes. */
let renamingId: number | null = null;

function renderRename(rename: { id: number; title: string } | null): void {
  if (rename !== null && renamingId !== rename.id) {
    // Filled once when it opens; later state updates (theme, downloads…) keep what's typed.
    renameInput.value = rename.title;
    renameInput.focus();
    renameInput.select();
  } else if (rename === null && renamingId !== null) {
    titleBars.get(renamingId)?.focus();
  }
  renamingId = rename?.id ?? null;
}

byId('rename-form').addEventListener('submit', (event) => {
  event.preventDefault();
  window.xdeckHost.send({ type: 'rename-save', title: renameInput.value });
});

// MARK: Go to Column or Search

const searchInput = inputById('search-input');
const searchResults = byId('search-results');
const searchAccount = selectById('search-account');
let isSearchOpen = false;
/** What had the focus in this page when the sheet opened; null when it came from a column's page. */
let searchReturnFocus: HTMLElement | null = null;
/** A row closes the sheet and goes to a column (or the new search column), so the focus doesn't go back. */
let isSearchActing = false;

type QuickRow =
  | { kind: 'column'; info: XDeckIpc.ColumnInfo; index: number }
  | { kind: 'search'; text: string };

/** The rows on screen and the one Enter acts on. */
let quickRows: QuickRow[] = [];
let quickSelection = 0;

/**
 * The columns whose name, handle or account has the text (any case), in order; all of them when
 * it's empty. Then, if something is typed, a row to search 𝕏 for it.
 */
function quickOpenRows(text: string): QuickRow[] {
  const needle = text.trim().toLocaleLowerCase();
  const rows: QuickRow[] = (deckState?.columns ?? []).flatMap((info, index) => {
    const fields = [info.title, info.handle, info.accountName];
    const matches = needle === '' || fields.some((field) => field?.toLocaleLowerCase().includes(needle) === true);
    return matches ? [{ kind: 'column' as const, info, index }] : [];
  });
  if (needle !== '') rows.push({ kind: 'search', text: text.trim() });
  return rows;
}

function quickRowElement(row: QuickRow, position: number): HTMLLIElement {
  const item = document.createElement('li');
  item.id = `quick-row-${position}`;
  item.className = 'quick-row';
  item.setAttribute('role', 'option');
  const title = document.createElement('span');
  title.className = 'quick-title';
  if (row.kind === 'column') {
    title.textContent = row.info.title;
    item.append(iconElement(row.info.icon, 'type-icon'), title);
    if (row.info.accountColor !== null) {
      const dot = document.createElement('span');
      dot.className = 'account-dot';
      dot.style.background = row.info.accountColor;
      dot.setAttribute('aria-hidden', 'true');
      item.append(dot);
    }
    item.setAttribute(
      'aria-label',
      `Go to ${row.info.title}${row.info.handle === null ? '' : `, ${row.info.handle}`}`,
    );
    // Ctrl+1…9 go to the first nine columns.
    if (row.index < 9) {
      const shortcut = document.createElement('kbd');
      shortcut.className = 'quick-shortcut';
      shortcut.textContent = `Ctrl+${row.index + 1}`;
      item.append(shortcut);
    }
  } else {
    title.textContent = `Search 𝕏 for “${row.text}”`;
    item.append(iconElement('search', 'type-icon'), title);
  }
  // A press keeps the keyboard in the field; the click acts on the row.
  item.addEventListener('pointerdown', (event) => {
    event.preventDefault();
  });
  item.addEventListener('click', () => {
    actOnQuickRow(position);
  });
  return item;
}

/** What the rows show, so a state update that changes none of it leaves them (and a click in progress) alone. */
let quickRowsSignature = '';

function renderQuickRows(): void {
  quickRows = quickOpenRows(searchInput.value);
  quickSelection = quickRows.length === 0 ? 0 : Math.min(quickSelection, quickRows.length - 1);
  const signature = JSON.stringify(
    quickRows.map((row) =>
      row.kind === 'search'
        ? row.text
        : [row.info.id, row.index, row.info.title, row.info.icon, row.info.handle, row.info.accountColor],
    ),
  );
  if (signature !== quickRowsSignature) {
    quickRowsSignature = signature;
    searchResults.replaceChildren(...quickRows.map(quickRowElement));
  }
  searchResults.hidden = quickRows.length === 0;
  selectQuickRow(quickSelection);
}

function selectQuickRow(position: number): void {
  quickSelection = position;
  searchResults.querySelectorAll('[role="option"]').forEach((element, index) => {
    const isSelected = index === position;
    element.setAttribute('aria-selected', String(isSelected));
    element.classList.toggle('selected', isSelected);
    if (isSelected) element.scrollIntoView({ block: 'nearest' });
  });
  if (quickRows.length === 0) searchInput.removeAttribute('aria-activedescendant');
  else searchInput.setAttribute('aria-activedescendant', `quick-row-${position}`);
}

function actOnQuickRow(position: number): void {
  const row = quickRows[position];
  if (row === undefined) return;
  isSearchActing = true;
  if (row.kind === 'column') {
    window.xdeckHost.send({ type: 'quick-open-column', id: row.info.id });
    return;
  }
  window.xdeckHost.send({
    type: 'quick-search-add',
    text: row.text,
    account: deckState?.quickSearch?.accounts.length === 0 ? deckState.quickSearch.account : searchAccount.value,
  });
}

function renderQuickSearch(sheet: XDeckIpc.QuickSearch | null): void {
  if (sheet !== null && !isSearchOpen) {
    // Filled once when it opens; later state updates keep what's typed and the account chosen.
    const previous = document.activeElement;
    searchReturnFocus =
      !sheet.isFromPage && previous instanceof HTMLElement && previous !== document.body ? previous : null;
    isSearchActing = false;
    searchInput.value = '';
    quickSelection = 0;
    searchAccount.replaceChildren(...sheet.accounts.map(({ key, name }) => new Option(name, key)));
    searchAccount.value = sheet.account;
    byId('search-account-row').hidden = sheet.accounts.length === 0;
    renderQuickRows();
    searchInput.focus();
  } else if (sheet !== null) {
    // The columns can change while it's open (a title, a page that loads); the selection stays.
    renderQuickRows();
  } else if (isSearchOpen) {
    if (!isSearchActing && searchReturnFocus?.isConnected === true) searchReturnFocus.focus();
    searchReturnFocus = null;
    quickRows = [];
    quickRowsSignature = '';
    searchResults.replaceChildren();
  }
  isSearchOpen = sheet !== null;
}

function cancelQuickSearch(): void {
  window.xdeckHost.send({ type: 'quick-search-cancel' });
}

searchInput.addEventListener('input', () => {
  quickSelection = 0;
  renderQuickRows();
});
searchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const count = quickRows.length;
  if (count === 0) return;
  const step = event.key === 'ArrowDown' ? 1 : -1;
  selectQuickRow((((quickSelection + step) % count) + count) % count);
});
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  actOnQuickRow(quickSelection);
});
byId('search-cancel').addEventListener('click', cancelQuickSearch);

// MARK: Undo Remove Column

const undoStrip = byId('undo-strip');
const undoToast = byId('undo-toast');
let undoSerial: number | null = null;

function renderUndo(undo: { title: string; serial: number } | null): void {
  if (undo === null) {
    undoSerial = null;
    undoToast.hidden = true;
    byId('undo-text').textContent = '';
    undoStrip.classList.remove('showing');
    return;
  }
  if (undo.serial === undoSerial) return;
  undoSerial = undo.serial;
  byId('undo-text').textContent = `Removed “${undo.title}”`;
  undoStrip.classList.add('showing');
  undoToast.hidden = false;
  // A new removal replaces the toast and plays its entrance again (host.css skips it with reduced motion).
  undoToast.classList.remove('entering');
  undoToast.getBoundingClientRect();
  undoToast.classList.add('entering');
}

undoToast.addEventListener('pointerenter', () => {
  window.xdeckHost.send({ type: 'undo-hover', isHovering: true });
});
undoToast.addEventListener('pointerleave', () => {
  window.xdeckHost.send({ type: 'undo-hover', isHovering: false });
});

// MARK: Download notice

function renderNotice(notice: XDeckIpc.Notice | null): void {
  const box = byId('notice');
  box.hidden = notice === null;
  if (notice === null) return;
  box.className = `notice ${notice.kind}`;
  byId('notice-text').textContent = notice.text;
  byId('notice-text').title = notice.text;
  byId('notice-detail').hidden = notice.detail === null;
  byId('notice-detail').textContent = notice.detail ?? '';
  const bar = byId('notice-bar');
  bar.hidden = notice.kind !== 'working';
  bar.classList.toggle('indeterminate', notice.fraction === null);
  byId('notice-bar-fill').style.width = `${Math.round((notice.fraction ?? 0) * 100)}%`;
  if (notice.fraction === null) bar.removeAttribute('aria-valuenow');
  else bar.setAttribute('aria-valuenow', String(Math.round(notice.fraction * 100)));
  byId('notice-show').hidden = !notice.canShowFile;
  byId('notice-dismiss').hidden = notice.kind === 'working';
  const icon = byId('notice-icon');
  icon.replaceChildren(
    iconElement(notice.kind === 'working' ? 'download' : notice.kind === 'failed' ? 'warning' : 'check', ''),
  );
}

// MARK: Toolbar overflow

const toolbarRow = byId('toolbar');
const toolbarFadeStart = byId('toolbar-fade-start');
const toolbarFadeEnd = byId('toolbar-fade-end');

/** Fades each end of the toolbar that has controls scrolled out of sight. */
function updateToolbarFades(): void {
  const { scrollLeft, scrollWidth, clientWidth } = toolbarRow;
  toolbarFadeStart.hidden = scrollLeft <= 1;
  toolbarFadeEnd.hidden = scrollLeft + clientWidth >= scrollWidth - 1;
}

toolbarRow.addEventListener('scroll', updateToolbarFades, { passive: true });
// The toolbar's width follows the window; its content changes with the notice and the version.
new ResizeObserver(updateToolbarFades).observe(toolbarRow);
new MutationObserver(updateToolbarFades).observe(toolbarRow, { subtree: true, childList: true, attributes: true });

// MARK: Taskbar badge

let drawnBadge = '';

/**
 * Windows shows the unread counts' sum as an overlay icon on the taskbar button, which the main
 * process can't draw: a 32×32 accent circle with the number in white ("99+" past 99).
 */
function renderBadge(text: string): void {
  if (text === drawnBadge) return;
  drawnBadge = text;
  if (text === '') return;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext('2d');
  if (context === null) return;
  const label = Number.parseInt(text, 10) > 99 ? '99+' : text;
  context.fillStyle = '#1D9BF0';
  context.beginPath();
  context.arc(16, 16, 16, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#FFFFFF';
  context.font = `700 ${label.length > 2 ? 12 : label.length > 1 ? 16 : 20}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, 16, 17);
  window.xdeckHost.send({ type: 'badge-image', text, dataUrl: canvas.toDataURL('image/png') });
}

// MARK: Render

/** The launch screen (in the page from the first paint); it fades out, then leaves the layout. */
function renderSplash(state: XDeckIpc.HostSplash | null): void {
  if (state !== null) {
    byId('splash-fact').textContent = state.fact;
    byId('splash-version').textContent = ` · v${state.version}`;
    splash.classList.remove('leaving', 'gone');
    return;
  }
  if (splash.classList.contains('leaving')) return;
  splash.classList.add('leaving');
  setTimeout(() => {
    if (splash.classList.contains('leaving')) splash.classList.add('gone');
  }, 450);
}

function render(state: XDeckIpc.HostState): void {
  currentMode = state.mode;
  document.documentElement.style.setProperty('--background', state.background);
  document.documentElement.classList.toggle(
    'dark',
    state.mode === 'loading' ? state.background !== '#FFFFFF' : state.mode !== 'error' && state.isDarkMode,
  );
  sections.login.hidden = state.mode !== 'login';
  sections.deck.hidden = state.mode !== 'deck';
  sections.error.hidden = state.mode !== 'error';
  sections.dialog.hidden = state.mode !== 'deck' || state.dialog === null;
  sections.shortcuts.hidden = state.mode !== 'deck' || !state.isShortcutsOpen;
  sections.skins.hidden = state.mode !== 'deck' || state.skins === null;
  sections.replies.hidden = state.mode !== 'deck' || state.replies === null;
  // The skin and the app's own fonts (Typography): host.css and skins.css paint with them.
  renderLook(state.look);
  // The app's own accent: the active column, the unread pills, the Sign In chips, focus rings…
  if (state.mode === 'login' || state.mode === 'deck') {
    document.documentElement.style.setProperty('--accent', state.accent);
    document.documentElement.style.setProperty('--on-accent', state.onAccent);
    document.documentElement.style.setProperty('--accent-text', state.accentText);
  }
  renderSplash(state.splash);
  sections.rename.hidden = state.mode !== 'deck' || state.rename === null;
  sections.search.hidden = state.mode !== 'deck' || state.quickSearch === null;

  switch (state.mode) {
    case 'login': {
      deckState = null;
      dialogWasOpen = false;
      shortcutsWereOpen = false;
      skinsWereOpen = false;
      repliesWereOpen = false;
      renamingId = null;
      isSearchOpen = false;
      renderUndo(null);
      // The banner shows for every login, even the first run's single account, and says which
      // sign-in methods work in an embedded browser.
      byId('login-label').textContent =
        state.accountLabel === null ? 'Sign in to 𝕏' : `Sign in to the “${state.accountLabel}” account`;
      byId('login-progress').hidden = state.progress === null;
      byId('login-progress').textContent = state.progress ?? '';
      byId('skip').hidden = !state.canSkip;
      break;
    }
    case 'deck': {
      deckState = state;
      content.style.width = `${state.contentWidth}px`;
      content.classList.toggle('has-dividers', state.gutter > 0);
      renderTitleBars(state.columns);
      renderErrorCards(state.columns);
      renderDividers(state.columns);
      setSwitch(darkModeSwitch, state.isDarkMode);
      // A theme sets 𝕏's mode (its right-click menu is off too, since a disabled button gets no clicks).
      darkModeSwitch.disabled = state.isDarkModeUpdating || state.themeLock !== null;
      darkModeSwitch.title =
        state.themeLock !== null
          ? `Set by the ${state.themeLock}`
          : state.appearance === 'system'
            ? 'Matching the system (right-click for options)'
            : state.isDarkMode
              ? 'Switch to light mode'
              : 'Switch to dark mode';
      setSwitch(hideAdsSwitch, state.hideAds);
      buttonById('fit-window').hidden = !state.isWindowFittingEnabled;
      zoomReset.textContent = `${state.zoomPercent}%`;
      zoomReset.setAttribute('aria-label', `Zoom ${state.zoomPercent} percent. Reset zoom`);
      buttonById('zoom-in').disabled = !state.canZoomIn;
      buttonById('zoom-out').disabled = !state.canZoomOut;
      renderVersion(state.version);
      renderNotice(state.notice);
      renderBadge(state.badge);
      // The deck can't be reached behind a sheet, by keyboard or by a screen reader.
      sections.deck.inert =
        state.dialog !== null ||
        state.isShortcutsOpen ||
        state.skins !== null ||
        state.replies !== null ||
        state.rename !== null ||
        state.quickSearch !== null;
      if (state.dialog !== null) renderDialog(state.dialog);
      else if (dialogWasOpen) buttonById('open-columns').focus();
      dialogWasOpen = state.dialog !== null;
      byId('shortcut-fit').hidden = !state.isWindowFittingEnabled;
      if (state.isShortcutsOpen && !shortcutsWereOpen) buttonById('shortcuts-done').focus();
      else if (!state.isShortcutsOpen && shortcutsWereOpen && state.dialog === null) buttonById('shortcuts').focus();
      shortcutsWereOpen = state.isShortcutsOpen;
      renderSkins(state.skins);
      if (state.skins !== null && !skinsWereOpen) {
        skinGrid.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
      } else if (state.skins === null && skinsWereOpen && state.dialog === null) {
        buttonById('skins').focus();
      }
      skinsWereOpen = state.skins !== null;
      renderReplyCount(state.replyCount);
      renderReplies(state.replies);
      renderRename(state.rename);
      renderQuickSearch(state.quickSearch);
      renderUndo(state.undo);
      break;
    }
    case 'error': {
      deckState = null;
      dialogWasOpen = false;
      shortcutsWereOpen = false;
      skinsWereOpen = false;
      repliesWereOpen = false;
      renamingId = null;
      byId('error-message').textContent = state.message;
      byId('error-path').textContent = state.settingsPath;
      break;
    }
    case 'loading':
      break;
  }
  reportLayout();
}

fillStaticIcons();
window.xdeckHost.onState(render);
window.xdeckHost.onFocusColumn(focusColumn);
window.xdeckHost.onScrollBy((deltaX) => {
  columnsArea.scrollLeft += deltaX;
});

columnsArea.addEventListener('scroll', reportLayout, { passive: true });
const resizeObserver = new ResizeObserver(reportLayout);
resizeObserver.observe(loginArea);
resizeObserver.observe(columnsArea);

function onClick(id: string, action: XDeckIpc.HostAction): void {
  byId(id).addEventListener('click', () => {
    window.xdeckHost.send(action);
  });
}
onClick('skip', { type: 'skip-login' });
onClick('dark-mode', { type: 'toggle-dark-mode' });
darkModeSwitch.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  window.xdeckHost.send({ type: 'appearance-menu' });
});
onClick('hide-ads', { type: 'toggle-hide-ads' });
onClick('open-columns', { type: 'columns-open' });
onClick('zoom-in', { type: 'zoom', direction: 'in' });
onClick('zoom-out', { type: 'zoom', direction: 'out' });
onClick('zoom-reset', { type: 'zoom', direction: 'reset' });
onClick('refresh', { type: 'refresh' });
onClick('fit-window', { type: 'fit-window' });
onClick('settings', { type: 'open-settings-folder' });
onClick('shortcuts', { type: 'shortcuts-open' });
onClick('shortcuts-done', { type: 'shortcuts-close' });
onClick('skins', { type: 'skins-open' });
onClick('skins-done', { type: 'skins-close' });
onClick('open-replies', { type: 'replies-open' });
onClick('replies-find', { type: 'replies-find' });
onClick('replies-copy', { type: 'replies-copy' });
onClick('replies-paste', { type: 'replies-paste' });
onClick('replies-connect', { type: 'replies-connect' });
onClick('replies-disconnect', { type: 'replies-disconnect' });
onClick('replies-remove-key', { type: 'replies-remove-key' });
buttonById('replies-done').addEventListener('click', closeReplies);
onClick('reset-skin', { type: 'reset-skin' });
onClick('github', { type: 'open-link', link: 'github' });
onClick('open-settings', { type: 'open-settings-folder' });
onClick('dialog-cancel', { type: 'columns-cancel' });
onClick('rename-cancel', { type: 'rename-cancel' });
onClick('dialog-save', { type: 'columns-save' });
onClick('notice-show', { type: 'show-downloaded-file' });
onClick('notice-dismiss', { type: 'dismiss-notice' });
onClick('undo-button', { type: 'undo-remove' });
