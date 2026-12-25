/* قعدة — art.js. Deterministic SVG art for every category and every question.
 * No external assets: motifs are drawn in SVG, posters are data-URIs.
 * Browser only: window.Q3Art
 */
(function (root) {
  'use strict';

  function hashStr(s) {
    var h = 2166136261; s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hexToRgb(hex) {
    hex = String(hex || '#25bcec').replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    var n = parseInt(hex, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function shade(hex, p) {
    var c = hexToRgb(hex), f = function (v) { return Math.max(0, Math.min(255, Math.round(v + (p > 0 ? (255 - v) : v) * p))); };
    return '#' + [f(c.r), f(c.g), f(c.b)].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }

  /* Every motif lives in a 100x100 box, drawn with white strokes/fills. */
  var M = {
    masr: '<path d="M8 86 L36 34 L64 86 Z"/><path d="M46 86 L68 48 L92 86 Z"/><circle cx="78" cy="24" r="9"/>',
    'kora-masr': '<circle cx="50" cy="50" r="30"/><path d="M50 20 L61 38 L50 50 L39 38 Z"/><path d="M20 50 L39 38 M80 50 L61 38 M42 78 L50 50 L58 78"/>',
    sports: '<path d="M50 14 L62 34 L86 40 L68 58 L72 82 L50 70 L28 82 L32 58 L14 40 L38 34 Z"/>',
    'aflam-masr': '<rect x="18" y="44" width="64" height="38" rx="6"/><path d="M16 32 L80 22 L82 38 L18 48 Z"/><path d="M32 29 L40 43 M50 26 L58 40 M68 24 L76 38"/>',
    'aflam-agnabi': '<rect x="18" y="44" width="64" height="38" rx="6"/><path d="M16 32 L80 22 L82 38 L18 48 Z"/><path d="M32 29 L40 43 M50 26 L58 40 M68 24 L76 38"/>',
    'mosalsalat-masr': '<rect x="14" y="30" width="72" height="46" rx="8"/><path d="M36 20 L50 30 L64 20"/><path d="M38 88 H62 M50 76 V88"/>',
    'mosalsalat-agnabi': '<rect x="14" y="30" width="72" height="46" rx="8"/><path d="M36 20 L50 30 L64 20"/><path d="M38 88 H62 M50 76 V88"/>',
    masraheyat: '<path d="M12 28 Q30 18 48 28 V54 Q30 76 12 54 Z"/><path d="M52 42 Q70 32 88 42 V68 Q70 90 52 68 Z"/><path d="M20 44 q5 5 10 0 M30 44 q5 5 10 0 M60 58 q5 5 10 0 M70 58 q5 5 10 0"/>',
    'aghani-masr': '<path d="M42 72 V30 L76 22 V64"/><circle cx="33" cy="74" r="9"/><circle cx="67" cy="66" r="9"/>',
    akel: '<circle cx="50" cy="52" r="27"/><circle cx="50" cy="52" r="16"/><path d="M12 20 V46 M6 20 V34 a6 6 0 0 0 12 0 V20 M12 46 V82 M86 20 V82 M86 20 q4 20 -4 28"/>',
    lahgat: '<path d="M10 20 H60 a9 9 0 0 1 9 9 V48 a9 9 0 0 1 -9 9 H36 L20 72 V57 H10 a9 9 0 0 1 -9 -9 V29 a9 9 0 0 1 9 -9 Z"/><path d="M44 42 H86 a8 8 0 0 1 8 8 V66 a8 8 0 0 1 -8 8 H84 V88 L68 74 H44 a8 8 0 0 1 -8 -8 V50 a8 8 0 0 1 8 -8 Z"/>',
    general: '<path d="M50 14 a25 25 0 0 0 -15 45 v9 h30 v-9 a25 25 0 0 0 -15 -45 Z"/><path d="M39 78 h22 M43 88 h14"/>',
    geography: '<circle cx="50" cy="50" r="32"/><ellipse cx="50" cy="50" rx="14" ry="32"/><path d="M18 50 H82 M25 32 H75 M25 68 H75"/>',
    history: '<path d="M16 30 L50 12 L84 30 Z M20 34 H80 M26 38 V76 M42 38 V76 M58 38 V76 M74 38 V76 M16 80 H84 M12 88 H88"/>',
    science: '<circle cx="50" cy="50" r="7"/><ellipse cx="50" cy="50" rx="36" ry="13"/><ellipse cx="50" cy="50" rx="36" ry="13" transform="rotate(60 50 50)"/><ellipse cx="50" cy="50" rx="36" ry="13" transform="rotate(120 50 50)"/>',
    tech: '<rect x="30" y="30" width="40" height="40" rx="6"/><rect x="40" y="40" width="20" height="20" rx="3"/><path d="M38 20 V30 M50 20 V30 M62 20 V30 M38 70 V80 M50 70 V80 M62 70 V80 M20 38 H30 M20 50 H30 M20 62 H30 M70 38 H80 M70 50 H80 M70 62 H80"/>',
    riddles: '<path d="M18 24 h24 a8 8 0 1 1 16 0 h24 v24 a8 8 0 1 0 0 16 v12 h-24 a8 8 0 1 0 -16 0 h-24 Z"/>',
    cars: '<circle cx="50" cy="50" r="32"/><circle cx="50" cy="50" r="8"/><path d="M50 18 V42 M50 58 V82 M18 50 H42 M58 50 H82"/>',
    cartoon: '<path d="M18 84 V52 L28 42 V32 L37 42 V52 L44 44 L50 20 L56 44 L63 52 V42 L72 32 V42 L82 52 V84 Z"/><path d="M44 84 V66 H56 V84"/>',
    disney: '<path d="M16 84 V50 L28 38 V28 L38 40 L50 18 L62 40 L72 28 V38 L84 50 V84 Z"/><path d="M42 84 V64 a8 8 0 0 1 16 0 V84"/>',
    anime: '<path d="M50 10 L58 40 L88 50 L58 60 L50 90 L42 60 L12 50 L42 40 Z"/><path d="M80 14 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z"/>',
    games: '<rect x="12" y="34" width="76" height="36" rx="16"/><path d="M30 46 V58 M24 52 H36"/><circle cx="62" cy="46" r="4"/><circle cx="72" cy="58" r="4"/>',
    dc: '<path d="M50 66 L16 46 L26 42 L20 28 L40 38 L50 24 L60 38 L80 28 L74 42 L84 46 Z"/>',
    dexter: '<rect x="32" y="16" width="26" height="68" rx="4"/><rect x="26" y="8" width="38" height="14" rx="5"/><path d="M45 38 c5 8 8 12 8 19 a8 8 0 0 1 -16 0 c0 -7 3 -11 8 -19z"/>',
    'harry-potter': '<circle cx="34" cy="60" r="14"/><circle cx="66" cy="60" r="14"/><path d="M48 60 H52"/><path d="M60 10 L44 32 L60 32 L44 52"/>',
    marvel: '<path d="M50 10 L84 30 V70 L50 90 L16 70 V30 Z"/><path d="M50 28 L57 46 L76 48 L61 60 L66 78 L50 68 L34 78 L39 60 L24 48 L43 46 Z"/>',
    'star-wars': '<path d="M14 86 L46 54" stroke-width="10"/><path d="M50 50 L84 16" stroke-width="16"/><path d="M40 44 L56 60" stroke-width="6"/>',
    got: '<path d="M50 8 V68" stroke-width="7"/><path d="M28 50 H72" stroke-width="6"/><path d="M50 68 L44 86 H56 Z"/>',
    'breaking-bad': '<path d="M42 14 H58 M46 14 V40 L24 78 a8 8 0 0 0 7 12 H69 a8 8 0 0 0 7 -12 L52 40 V14"/><path d="M34 64 H66"/>',
    friends: '<path d="M22 30 H68 V54 a17 17 0 0 1 -17 17 H39 a17 17 0 0 1 -17 -17 Z"/><path d="M68 38 H77 a10 10 0 0 1 0 20 H68"/><path d="M36 14 c4 4 -4 8 0 12 M50 14 c4 4 -4 8 0 12"/>',
    'money-heist': '<ellipse cx="50" cy="50" rx="24" ry="32"/><path d="M34 42 q6 -6 12 0 M54 42 q6 -6 12 0"/><path d="M42 64 q8 -4 16 0 l-2 -7 M42 64 l2 -7"/>',
    'squid-game': '<circle cx="22" cy="50" r="11"/><path d="M48 38 L60 62 H36 Z"/><rect x="68" y="38" width="22" height="22"/>',
    'stranger-things': '<path d="M8 22 Q50 48 92 22"/><circle cx="24" cy="33" r="6"/><circle cx="50" cy="39" r="6"/><circle cx="76" cy="33" r="6"/><path d="M26 66 l10 18 h-8 l10 12 M62 66 l10 18 h-8 l10 12"/>',
    'prison-break': '<rect x="26" y="44" width="48" height="40" rx="8"/><path d="M36 44 V32 a14 14 0 0 1 28 0 V44"/><circle cx="50" cy="62" r="5"/><path d="M50 67 V74"/>',
    'peaky-blinders': '<path d="M16 58 Q50 26 84 58 Q86 66 78 66 H22 Q14 66 16 58 Z"/><path d="M8 74 H92"/>',
    sherlock: '<circle cx="44" cy="44" r="24"/><path d="M62 62 L86 86"/>',
    vikings: '<path d="M26 88 L60 28" stroke-width="7"/><path d="M50 20 Q82 24 84 54 Q66 58 54 40 Z"/>',
    'the-office': '<path d="M28 12 H62 L76 28 V88 H28 Z"/><path d="M62 12 V28 H76"/><path d="M38 46 H66 M38 58 H66 M38 70 H56"/>',
    dark: '<path d="M26 14 H74 M26 86 H74"/><path d="M32 14 C32 40 50 46 50 50 C50 54 32 60 32 86 M68 14 C68 40 50 46 50 50 C50 54 68 60 68 86"/>',
    arcane: '<path d="M50 12 L76 40 L64 86 H36 L24 40 Z"/><path d="M24 40 H76 M50 12 V86"/>',
    naruto: '<circle cx="50" cy="50" r="31"/><path d="M50 30 a20 20 0 1 0 20 20"/><path d="M50 50 L72 36"/>',
    'one-piece': '<ellipse cx="50" cy="62" rx="40" ry="12"/><path d="M30 60 Q32 30 50 30 Q68 30 70 60"/><path d="M30 56 Q50 64 70 56"/>',
    aot: '<path d="M10 86 H90 M10 86 V52 H90 V86 M10 68 H90"/><path d="M24 52 V42 M40 52 V42 M60 52 V42 M76 52 V42"/><path d="M50 26 l8 6 l-3 10 h-10 l-3 -10z"/>',
    'death-note': '<rect x="24" y="12" width="46" height="74" rx="5"/><path d="M24 26 H70"/><path d="M38 46 H58 M38 58 H58 M38 70 H50"/><circle cx="82" cy="46" r="10"/>',
    'demon-slayer': '<path d="M22 82 L74 24" stroke-width="7"/><path d="M64 14 L82 22 L74 40"/><path d="M28 64 Q42 76 36 90"/>',
    trending: '<path d="M50 10 C60 30 76 38 72 62 a22 22 0 0 1 -44 0 C26 46 42 36 50 10 Z"/><path d="M50 50 C56 58 58 66 54 74 a10 10 0 0 1 -8 0 C42 66 46 58 50 50 Z"/>',
    'emoji-rebus': '<rect x="12" y="22" width="64" height="50" rx="10"/><circle cx="30" cy="40" r="6"/><path d="M14 66 L38 46 L52 58 L62 48 L80 66"/><circle cx="74" cy="26" r="14"/><path d="M69 26 h10 M74 21 v10"/>',
    turkish: '<path d="M62 18 a32 32 0 1 0 0 64 a25 25 0 1 1 0 -64z"/><path d="M76 42 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1z"/>',
    _default: '<path d="M50 12 L60 42 L90 50 L60 58 L50 88 L40 58 L10 50 L40 42 Z"/>'
  };

  function motifGroup(id) { return M[id] || M._default; }

  /* Small inline svg for board tiles / headers */
  function motif(id, cls) {
    return '<svg viewBox="0 0 100 100" class="' + (cls || 'motif') + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' + motifGroup(id) + '</svg>';
  }

  /* Big poster for a question: gradient, shapes, motif, icon/emoji. Returns data URI. */
  function poster(opts) {
    opts = opts || {};
    var id = opts.id || '_default';
    var color = opts.color || '#25bcec';
    var seed = hashStr(String(opts.q || '') + '|' + id + '|' + (opts.emoji || ''));
    var r = rng(seed);
    var c1 = shade(color, 0.26), c2 = shade(color, -0.34), c3 = shade(color, -0.1);
    var W = 800, H = 420;

    var shapes = '';
    for (var i = 0; i < 4; i++) {
      var cx = Math.round(80 + r() * 640), cy = Math.round(40 + r() * 340), rad = Math.round(60 + r() * 150);
      shapes += '<circle cx="' + cx + '" cy="' + cy + '" r="' + rad + '" fill="#ffffff" opacity="' + (0.05 + r() * 0.08).toFixed(2) + '"/>';
    }
    var rot = Math.round(-12 + r() * 24);
    var mx = 470 + Math.round(r() * 60), my = 40 + Math.round(r() * 40);
    var sc = 2.3 + r() * 0.5;

    var dots = '';
    for (var d = 0; d < 14; d++) {
      dots += '<circle cx="' + Math.round(r() * W) + '" cy="' + Math.round(r() * H) + '" r="' + (1.5 + r() * 3).toFixed(1) + '" fill="#ffffff" opacity="' + (0.15 + r() * 0.25).toFixed(2) + '"/>';
    }

    var front;
    if (opts.emoji) {
      front = '<text x="400" y="250" text-anchor="middle" font-size="150" font-family="\'Segoe UI Emoji\',\'Apple Color Emoji\',\'Noto Color Emoji\',sans-serif">' + esc(opts.emoji) + '</text>';
    } else {
      var ico = opts.icon || '❓';
      front = '<text x="64" y="330" font-size="120" font-family="\'Segoe UI Emoji\',\'Apple Color Emoji\',\'Noto Color Emoji\',sans-serif">' + esc(ico) + '</text>' +
        '<text x="64" y="386" font-size="30" font-weight="800" fill="#ffffff" opacity="0.9" font-family="Cairo,Segoe UI,sans-serif" direction="rtl">' + esc(opts.label || '') + '</text>';
    }

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">' +
      '<defs>' +
        '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="' + c1 + '"/><stop offset="0.55" stop-color="' + color + '"/><stop offset="1" stop-color="' + c2 + '"/>' +
        '</linearGradient>' +
        '<radialGradient id="glow" cx="0.72" cy="0.28" r="0.6">' +
          '<stop offset="0" stop-color="#ffffff" stop-opacity="0.42"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>' +
        '</radialGradient>' +
      '</defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#bg)"/>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#glow)"/>' +
      shapes + dots +
      '<rect x="0" y="' + (H - 14) + '" width="' + W + '" height="14" fill="#000000" opacity="0.16"/>' +
      '<g transform="translate(' + mx + ',' + my + ') scale(' + sc.toFixed(2) + ') rotate(' + rot + ' 50 50)" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.55">' + motifGroup(id) + '</g>' +
      front +
      '</svg>';

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }

  root.Q3Art = { motif: motif, poster: poster, motifGroup: motifGroup, MOTIFS: M, shade: shade, hash: hashStr };
})(typeof window !== 'undefined' ? window : this);
