// One icon set for the whole UI: 24 px line icons that take the colour of the text beside them.
const P = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M10 6l-6 6 6 6M4 12h16"/>', next: '<path d="M14 6l6 6-6 6M20 12H4"/>', up: '<path d="M6 10l6-6 6 6M12 4v16"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', todo: '<circle cx="12" cy="12" r="6.5"/>',
  play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>', plus: '<path d="M12 5v14M5 12h14"/>', redo: '<path d="M19 12a7 7 0 1 1-2.2-5.1M19 4v4.5h-4.5"/>',
  orders: '<path d="M8 5H5.5v15h13V5H16"/><path d="M8.5 3.5h7v3.5h-7zM9 12h6M9 16h4"/>',
  gem: '<path d="M7 4.5h10l4 5.5-9 10-9-10z"/><path d="M3 10h18M9 10l3 10 3-10-3-5.5z"/>',
  hammer: '<path d="M4 8.5L9 4l5 1.5L16.5 8 12 12.5z"/><path d="M11 10.5l8.5 9.5"/>',
  pick: '<path d="M4 9c5-5.5 11-5.5 16 0-5-2.5-11-2.5-16 0z"/><path d="M12 7v14"/>',
  shop: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10c0 2.6 4.5 2.6 4.5 0 0 2.6 4.5 2.6 4.5 0 0 2.6 4.5 2.6 4.5 0 0 2.6 4.5 2.6 4.5 0M9.5 20v-5h5v5"/>',
  sunrise: '<path d="M6 16a6 6 0 0 1 12 0M3 16h18M12 4v3M4.8 8.2l1.9 1.9M19.2 8.2l-1.9 1.9M7 20h10"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
  moon: '<path d="M19 14.5A7.8 7.8 0 0 1 9.5 5a7.8 7.8 0 1 0 9.5 9.5z"/>',
  bulb: '<path d="M9 17.5h6M10 20.5h4M8.5 14.5a5.8 5.8 0 1 1 7 0c-.6.5-.8 1.2-.8 3h-5.4c0-1.8-.2-2.5-.8-3z"/>',
  home: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6"/>', folder: '<path d="M3.5 6h6l2 2.5h9V19h-17z"/>',
  book: '<path d="M12 6.5C9.5 4.7 6.5 4.5 3.5 5.200V18.5c3-.7 6-.5 8.5 1.300 2.5-1.800 5.5-2 8.5-1.300V5.200c-3-.7-6-.5-8.5 1.300zM12 6.5v13.300"/>',
  music: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>', bell: '<path d="M5 17h14c-1.5-1.5-1.800-3.5-1.800-6a5.200 5.200 0 0 0-10.400 0c0 2.5-.3 4.5-1.800 6zM10.5 20h3M12 3v2.5"/>',
  trash: '<path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>', key: '<circle cx="8" cy="8.5" r="4"/><path d="M11 11.5l8 8M16 16.5l2.5-2.5"/>',
  lock: '<path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2"/>', pencil: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5"/>',
  gift: '<path d="M4 9h16v4H4zM5.5 13v7h13v-7M12 9v11M12 9C9 9 7.5 7.800 7.5 6.300 7.5 4 11 4 12 9c1-5 4.5-5 4.5-2.700C16.5 7.800 15 9 12 9z"/>',
  lens: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>', scissors: '<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.700 8.300L20 16.5M8.700 15.700L20 7.5"/>',
  news: '<path d="M4 5.5h13V19H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-3 1.700M7 9h7M7 12.5h3M7 15.5h3M12 12.5h2v3h-2z"/>', heart: '<path d="M12 19.5C5 14.5 4 11.5 4 9.300A4 4 0 0 1 12 8a4 4 0 0 1 8 1.300c0 2.200-1 5.200-8 10.200z"/>', chat: '<path d="M4 5.5h16v11h-9l-4.5 3.5v-3.5H4z"/>', save: '<path d="M12 4v10M8 10.5l4 4 4-4M5 16v4h14v-4"/>',
  star: '<path d="M12 4l2.400 5.200 5.600.6-4.200 3.800 1.200 5.600L12 16.300 7 19.200l1.200-5.600L4 9.800l5.600-.6z"/>', warn: '<path d="M12 4.5l9 15.5H3zM12 10v5M12 17.200v.3"/>',
  hand: '<path d="M7 12V7.5a1.5 1.5 0 0 1 3 0V11 5.5a1.5 1.5 0 0 1 3 0V11 6.5a1.5 1.5 0 0 1 3 0V12 9a1.5 1.5 0 0 1 3 0v5c0 4-2.5 6.5-6 6.5-3 0-4.5-1.5-6-4l-2.5-4c-.8-1.5 1-2.700 2-1.5z"/>',
  case: '<path d="M3.5 10h17V20h-17zM5.5 10l1.5-5h10l1.5 5M8 15a4 2.5 0 0 1 8 0"/>',
};
/** SVG markup for an icon by name. Decorative: the label beside it carries the meaning. */
export const icon = (name, size = 20) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
