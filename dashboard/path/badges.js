// Значки нагород «Я»: шестикутник кольором розділу, свій малюнок на кожну нагороду,
// ступінь (1-3 зірки) для серій 7/30/100 і тренувань 10/25/50. Закриті сірі з пунктиром.
// Малюнки лінійні 24×24, білим на кольорі. Без емодзі, без градієнтів.

const G = {
  crown: 'M4 17.5h16M5 17.5 4 8l4.6 3.6L12 5.5l3.4 6.1L20 8l-1 9.5M12 13.2v.1',
  moon: 'M17 15.2A7 7 0 0 1 8.8 7a7 7 0 1 0 8.2 8.2ZM17.5 3.5v3.6M15.7 5.3h3.6',
  moonweek: 'M15.5 12.5A6 6 0 0 1 8.5 5.5a6 6 0 1 0 7 7ZM4.5 20h.01M8.2 20h.01M12 20h.01M15.8 20h.01M19.5 20h.01',
  steps: 'M8.5 3.5c1.6 0 2.4 1.8 2.2 4.2-.2 2.2-1 3.8-2.4 3.8S6 10 6 7.6c0-2.3 1-4.1 2.5-4.1ZM6.5 14.5h3.6l-.3 2.6c-.2 1.6-1 2.4-1.9 2.4-1 0-1.6-.9-1.5-2.4ZM15.5 7.5c1.5 0 2.5 1.8 2.5 4.1 0 2.4-.9 3.9-2.3 3.9s-2.2-1.6-2.4-3.8c-.2-2.4.6-4.2 2.2-4.2ZM13.9 18.5h3.6l.1 1.6c.1 1.5-.5 2.4-1.5 2.4-.9 0-1.7-.8-1.9-2.4Z',
  flame: 'M12.5 3c.4 3-2.8 4.6-3.9 7.4-.4-1.2-1-2-2-2.6C5.5 9.6 5 11.4 5 13.4 5 17.6 8.1 21 12 21s7-3.1 7-7.2C19 9 15.8 6 12.5 3ZM12 21c-1.8 0-3-1.3-3-3 0-2 1.6-2.7 2.4-4.4.8 1 3.6 2.4 3.6 4.6 0 1.6-1.3 2.8-3 2.8Z',
  play: 'M4.5 5.5h15v13h-15zM10.3 9.3v5.4l4.4-2.7Z',
  sport: 'M3.5 9.5v5M6.5 7.5v9M17.5 7.5v9M20.5 9.5v5M6.5 12h11',
  mic: 'M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3ZM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5v4M9 20.5h6',
  scale: 'M5 5.5h14l1.5 14h-17ZM9 9.5a3.2 3.2 0 0 1 6 0M12 9.5l1.4-2M12 13.5v4M10 15.6l2 2 2-2',
  box: 'M4 9.5h16v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM3 9.5h18M9 6l1-2.5h4L15 6M9 14.5h6',
  cup: 'M8 4h8v5a4 4 0 0 1-8 0ZM8 5.5H5v1.2a3.2 3.2 0 0 0 3.2 3.2M16 5.5h3v1.2a3.2 3.2 0 0 1-3.2 3.2M12 13v3.5M9.5 16.5h5V20h-5zM8 20h8',
  medal: 'M8 3.5h8l-2 5h-4ZM12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM12 12.5v4',
  lock: 'M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M6 10.5h12v9.5H6z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8Z',
};

// key → [малюнок, колір, ступінь, число на значку]
const B = {
  perfect: ['crown', '--c-diary', 0, ''],
  bed2300: ['moon', '--c-sleep', 0, '23'],
  bedweek: ['moonweek', '--c-sleep', 0, ''],
  steps: ['steps', '--c-pet', 0, '8К'],
  streak7: ['flame', '--critical', 1, '7'],
  streak30: ['flame', '--critical', 2, '30'],
  streak100: ['flame', '--critical', 3, '100'],
  video1: ['play', '--c-fun', 0, ''],
  sport10: ['sport', '--c-body', 1, '10'],
  sport25: ['sport', '--c-body', 2, '25'],
  sport50: ['sport', '--c-body', 3, '50'],
  lessons5: ['mic', '--c-tasks', 0, '5'],
  kg2: ['scale', '--c-health', 0, '−2'],
  mpmonth: ['box', '--c-food', 0, ''],
  weekall: ['cup', '--c-pet', 0, ''],
};
export const badgeColor = (k) => (B[k] || [])[1] || '--accent';

const path = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const HEX = '40,3 75,23 75,65 40,85 5,65 5,23';
const HEX_IN = '40,10 69,26.5 69,61.5 40,78 11,61.5 11,26.5';
const HEX_TOP = '40,3 75,23 40,44 5,23';

// великий значок нагороди
export function badge(key, on) {
  const [g, , , n] = B[key] || ['medal', '', 0, ''];  // ступінь (3-тє поле) читається з числа на значку
  const gy = n ? 15 : 22;
  return `<svg class="bd${on ? ' on' : ''}" viewBox="0 0 80 92" aria-hidden="true">
    <polygon points="${HEX}" class="bd-o"/>${on ? `<polygon points="${HEX_TOP}" class="bd-h"/>` : ''}
    <polygon points="${HEX_IN}" class="bd-i"/>
    <g class="bd-g" transform="translate(22 ${gy}) scale(1.5)">${path(G[g] || G.medal)}</g>
    ${n ? `<text x="40" y="67" text-anchor="middle" class="bd-n">${n}</text>` : ''}
  </svg>`;
}

// малий шестикутник для віх цілей
export function hexMini(on, glyph = 'medal') {
  return `<svg class="hx${on ? ' on' : ''}" viewBox="0 0 80 88" aria-hidden="true"><polygon points="${HEX}" class="bd-o"/>
    <g class="bd-g" transform="translate(16 18) scale(2)">${path(G[on ? glyph : 'lock'])}</g></svg>`;
}

// значок рівня: шестикутник з числом
export function levelBadge(n) {
  return `<svg class="bd on lv" viewBox="0 0 80 88" aria-hidden="true"><polygon points="${HEX}" class="bd-o"/><polygon points="${HEX_TOP}" class="bd-h"/>
    <polygon points="${HEX_IN}" class="bd-i"/><text x="40" y="54" text-anchor="middle" class="bd-n big">${n}</text></svg>`;
}
