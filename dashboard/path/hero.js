// «Віртуальний я», напрям «Портрет» .
// Пласка векторна ілюстрація тоновими площинами, без контурів. Намальовано за фото: попелясто-русявий чуб
// невисоко догори й назад праворуч, коротші боки, сіро-блакитні очі, прямі брови, чітке підборіддя,
// кремовий светр з блискавкою під горло, чорне пальто. Фото в репозиторій не кладемо, лише цей SVG.
// Шари знизу догори: пальто → светр → шия → вуха → обличчя і тіні → брови, очі, рот → волосся.
// Настрій: happy, fresh, ok, tired, sad (mood() у path.js).

const FACE = 'M66 96 C66 74 80 62 100 62 C120 62 134 74 134 96 L133 116 C131 136 120 152 108 158 C103 161 97 161 92 158 C80 152 69 136 67 116 Z';
const HAIR = 'M65 104 C62 94 60 84 62 76 C63 68 66 62 70 57 C73 50 79 44 88 41 C96 38.5 106 38.5 114 40 C126 41.5 136 46 141 54 C145 61 144 71 140 80 C138 88 137.5 96 136 104 C134 95 131 87 126 81 C118 75 108 73 98 73.5 C88 74 78 78 72 86 C68 92 66 98 65 104 Z';
const COAT = 'M12 240 C14 206 32 190 62 182 L86 174 L114 174 L138 182 C168 190 186 206 188 240 Z';
const LAP_L = 'M62 182 L86 174 L94 210 L78 240 L58 240 C60 220 61 200 62 182 Z';
const LAP_R = 'M138 182 L114 174 L106 210 L122 240 L142 240 C140 220 139 200 138 182 Z';
const NECK = 'M87 140 L87 164 C93 170 107 170 113 164 L113 140 Z';
const KNIT = 'M80 178 C81 166 84 156 88 152 L112 152 C116 156 119 166 120 178 L108 214 L92 214 Z';
const EARS = (f) => `<ellipse cx="64.5" cy="113" rx="7" ry="11.5" ${f}/><ellipse cx="135.5" cy="113" rx="7" ry="11.5" ${f}/>`;
const EL = 84, ER = 116, EY = 106;

function draw(m, cls, label) {
  const c = { skin: '#f1cdb3', sh: '#e2b394', sh2: '#d29c7e', hl: '#f8dcc6', hair: '#c4a479', hairD: '#9e8158', hairDD: '#7f6646', hairL: '#dcc49a', hairLL: '#ecdcb9',
    brow: '#8e7354', iris: '#7193ab', irisD: '#4e6b80', pup: '#1e252b', white: '#f7f3ee', lid: '#5a4536', lip: '#c98670', lipD: '#a9624f',
    coat: '#1f2227', coatL: '#2e323a', coatD: '#16181c', knit: '#ede6d7', knitD: '#d5cab5', knitDD: '#c2b69e' };
  const eye = (x, s) => {
    const dy = m === 'sad' ? 1.6 : m === 'fresh' || m === 'happy' ? -0.6 : 0.4;
    // радісний: очі відкриті, щоки трохи примружують знизу (раніше дуги ^^ читались як сон)
    const smile = m === 'happy' ? `<path d="M${x - 9.5} ${EY + 5.2} Q${x} ${EY - 0.6} ${x + 9.5} ${EY + 5.2} L${x + 9.5} ${EY + 8} L${x - 9.5} ${EY + 8} Z" fill="${c.skin}"/>
      <path d="M${x - 7.5} ${EY + 3.4} Q${x} ${EY + 0.2} ${x + 7.5} ${EY + 3.4}" fill="none" stroke="${c.sh2}" stroke-width="1.3" stroke-linecap="round" opacity=".7"/>` : '';
    const lid = m === 'tired' ? `<path d="M${x - 9} ${EY - 8} L${x + 9} ${EY - 8} L${x + 9} ${EY + 0.6} Q${x} ${EY - 3.8} ${x - 9} ${EY + 0.6} Z" fill="${c.sh}"/>
      <path d="M${x - 8.6} ${EY + 0.6} Q${x} ${EY - 3.8} ${x + 8.6} ${EY + 0.6}" fill="none" stroke="${c.lid}" stroke-width="2" stroke-linecap="round"/>
      <path d="M${x - 6} ${EY + 7.5} Q${x} ${EY + 10.5} ${x + 6} ${EY + 7.5}" fill="none" stroke="${c.sh2}" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>` : '';
    return `<path d="M${x - 9} ${EY - 7} Q${x} ${EY - 12} ${x + 9} ${EY - 7} L${x + 9} ${EY - 3} Q${x} ${EY - 8} ${x - 9} ${EY - 3} Z" fill="${c.sh}" opacity=".7"/>
      <path d="M${x - 8.5} ${EY} Q${x} ${EY - 7} ${x + 8.5} ${EY} Q${x} ${EY + 5.4} ${x - 8.5} ${EY} Z" fill="${c.white}"/>
      <circle cx="${x + 0.4 * s * -1}" cy="${EY + dy}" r="4.3" fill="${c.iris}"/>
      <path d="M${x - 4} ${EY - 1.6 + dy} A4.3 4.3 0 0 1 ${x + 4} ${EY - 1.6 + dy} Z" fill="${c.irisD}" opacity=".6"/>
      <circle cx="${x}" cy="${EY + dy}" r="1.9" fill="${c.pup}"/>
      <circle cx="${x + 1.5}" cy="${EY - 1.3 + dy}" r="1.1" fill="#fff"/>
      <path d="M${x - 8.8} ${EY + 0.2} Q${x} ${EY - 7.4} ${x + 8.8} ${EY - 0.4}" fill="none" stroke="${c.lid}" stroke-width="2.1" stroke-linecap="round"/>${lid}${smile}`;
  };
  const by = { happy: -2.5, fresh: -1.6, tired: 1.4, sad: 0 }[m] ?? 0;
  const browL = m === 'sad' ? 'M73 95 Q82 92 93 89' : `M72 ${94 + by} Q82 ${89 + by} 93 ${91.5 + by}`;
  const browR = m === 'sad' ? 'M127 95 Q118 92 107 89' : `M128 ${94 + by} Q118 ${89 + by} 107 ${91.5 + by}`;
  const mouth = {
    happy: `<path d="M87 133 Q100 138 113 133 Q111 147 100 148 Q89 147 87 133 Z" fill="#7a3a31"/><path d="M89 133.6 Q100 137.4 111 133.6 L110.4 136.6 Q100 139.6 89.6 136.6 Z" fill="#fbf7f2"/>`,
    fresh: `<path d="M89 136.5 Q100 143.5 111 135.5" fill="none" stroke="${c.lipD}" stroke-width="2.4" stroke-linecap="round"/><path d="M94 140.6 Q100 144.4 106 140.4 Q100 146 94 140.6 Z" fill="${c.lip}"/>`,
    tired: `<path d="M92 139 Q100 139.8 108 138.6" fill="none" stroke="${c.lipD}" stroke-width="2.3" stroke-linecap="round"/>`,
    sad: `<path d="M91 141.5 Q100 136 109 141.5" fill="none" stroke="${c.lipD}" stroke-width="2.4" stroke-linecap="round"/>`,
  }[m] || `<path d="M90 137.4 Q100 140.6 110 136.6" fill="none" stroke="${c.lipD}" stroke-width="2.3" stroke-linecap="round"/><path d="M94.5 140.4 Q100 143.6 105.5 140.2 Q100 145 94.5 140.4 Z" fill="${c.lip}" opacity=".85"/>`;
  return `<svg viewBox="0 0 200 240" class="hero m-${m}${cls ? ` ${cls}` : ''}" role="img" aria-label="${label}">
    <path d="${COAT}" fill="${c.coat}"/>
    <path d="${LAP_L}" fill="${c.coatL}"/><path d="${LAP_R}" fill="${c.coatD}"/>
    <path d="M150 200 C160 214 166 228 168 240 L178 240 C174 222 166 208 150 200 Z" fill="${c.coatD}"/>
    <path d="${KNIT}" fill="${c.knit}"/>
    <path d="M80 178 C88 184 95 186 100 186 C105 186 112 184 120 178 L118 186 C111 192 105 193.5 100 193.5 C95 193.5 89 192 82 186 Z" fill="${c.knitD}"/>
    <path d="M100 154 L113 158 L108 214 L100 214 Z" fill="${c.knitD}" opacity=".6"/>
    <path d="M100 152 L100 214" stroke="${c.knitDD}" stroke-width="2"/>
    <rect x="97.6" y="187" width="4.8" height="8.5" rx="2" fill="${c.knitDD}"/>
    <path d="${NECK}" fill="${c.sh}"/>
    <path d="M87 150 C93 158 107 158 113 150 L113 158 C107 166 93 166 87 158 Z" fill="${c.sh2}" opacity=".7"/>
    ${EARS(`fill="${c.sh}"`)}
    <path d="M62 107 Q65 113 63.5 119 M138 107 Q135 113 136.5 119" fill="none" stroke="${c.sh2}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="${FACE}" fill="${c.skin}"/>
    <path d="M116 64 C128 70 134 82 134 96 L133 116 C131 136 120 152 108 158 C103 161 99 161 96 160 C110 150 122 132 124 112 C126 94 122 76 116 64 Z" fill="${c.sh}" opacity=".75"/>
    <path d="M70 124 C74 140 84 152 93 157.5 C86 150 79 138 76 124 Z" fill="${c.sh}" opacity=".6"/>
    <path d="M74 112 Q80 116 86 115 Q80 120 74 118 Z" fill="${c.hl}" opacity=".7"/>
    <path d="M100 104 C99 112 97 119 95.6 124.6 C98.4 127.6 103 127.6 105.4 125 C103 124 101.8 118 101.6 104 Z" fill="${c.sh}"/>
    <path d="M96 125 C98.5 127.8 102.5 127.8 105 125.4" fill="none" stroke="${c.sh2}" stroke-width="1.7" stroke-linecap="round"/>
    <path d="M92 148 Q100 152 108 148 Q100 150.5 92 148 Z" fill="${c.sh}"/>
    ${m === 'happy' ? `<ellipse cx="76" cy="123" rx="7" ry="3.6" fill="#ec9c88" opacity=".4"/><ellipse cx="124" cy="123" rx="7" ry="3.6" fill="#ec9c88" opacity=".4"/>` : ''}
    <path d="${browL}" fill="none" stroke="${c.brow}" stroke-width="4" stroke-linecap="round"/>
    <path d="${browR}" fill="none" stroke="${c.brow}" stroke-width="4" stroke-linecap="round"/>
    ${eye(EL, 1)}${eye(ER, -1)}
    ${mouth}
    <path d="${HAIR}" fill="${c.hair}"/>
    <path d="M65 106 C61 94 60 82 62 72 C63 66 65 61 68 56 C67 66 68 76 71 86 C68 92 66 99 65 106 Z" fill="${c.hairD}"/>
    <path d="M136 106 C139 92 141 80 142 68 C144 64 143 58 141 54 C138 64 134 73 128 82 C132 88 134 96 136 106 Z" fill="${c.hairD}"/>
    <path d="M72 86 C74 68 86 54 104 47 C92 57 82 70 78 82 Z" fill="${c.hairL}"/>
    <path d="M84 77 C90 63 104 52 124 48 C108 55 96 64 90 75 Z" fill="${c.hairLL}"/>
    <path d="M98 73.5 C106 64 120 57 137 56 C124 61 112 66 106 73 Z" fill="${c.hairL}"/>
    <path d="M84 45 C98 41 116 41 130 45 C138 48 143 54 144 62 C136 54 124 49 108 48 C98 47.5 90 46.5 84 45 Z" fill="${c.hairD}" opacity=".55"/>
    <path d="M118 75 C124 68 132 65 141 65 C136 70 130 75 126 81 Z" fill="${c.hairDD}" opacity=".5"/>
    ${m === 'sad' ? `<path d="M128 113 Q131.5 120 128 123 Q124.5 120 128 113 Z" fill="#86b6da"/>` : ''}
  </svg>`;
}

export const MOODS = ['happy', 'fresh', 'ok', 'tired', 'sad'];
export function hero(m = 'ok', o = {}) {
  return draw(MOODS.includes(m) ? m : 'ok', o.cls || '', o.label || 'Віртуальний я');
}
