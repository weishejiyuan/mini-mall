import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(rootDir, 'public', 'images');
mkdirSync(outDir, { recursive: true });

const bgPalette = [
  ['#fff1db', '#ffd8ad'],
  ['#fff5e6', '#ffe0bd'],
  ['#ffefe0', '#ffd1a8'],
  ['#fff7ea', '#ffdfba'],
];

const scenes = {
  'wireless-earbuds': `
    <circle cx="400" cy="420" r="250" fill="#ffffff" opacity=".45"/>
    <rect x="265" y="430" width="270" height="210" rx="88" fill="#ffffff" stroke="#f97316" stroke-width="8"/>
    <path d="M265 520 H535" stroke="#fdba74" stroke-width="6"/>
    <circle cx="400" cy="575" r="12" fill="#16a34a"/>
    <path d="M330 250 C285 250 265 295 272 355 C278 405 300 445 326 445 C346 445 350 415 348 385 L354 290 C354 266 346 250 330 250 Z" fill="#ffffff" stroke="#ea580c" stroke-width="8"/>
    <ellipse cx="292" cy="322" rx="20" ry="28" fill="#431407"/>
    <rect x="302" y="380" width="20" height="120" rx="10" fill="#fff7ed" stroke="#ea580c" stroke-width="7"/>
    <g transform="translate(800,0) scale(-1,1)">
      <path d="M330 250 C285 250 265 295 272 355 C278 405 300 445 326 445 C346 445 350 415 348 385 L354 290 C354 266 346 250 330 250 Z" fill="#ffffff" stroke="#ea580c" stroke-width="8"/>
      <ellipse cx="292" cy="322" rx="20" ry="28" fill="#431407"/>
      <rect x="302" y="380" width="20" height="120" rx="10" fill="#fff7ed" stroke="#ea580c" stroke-width="7"/>
    </g>
    <path d="M205 300 Q180 350 205 400" fill="none" stroke="#fb923c" stroke-width="10" stroke-linecap="round"/>
    <path d="M595 300 Q620 350 595 400" fill="none" stroke="#fb923c" stroke-width="10" stroke-linecap="round"/>`,
  'mechanical-keyboard-87': `
    <g transform="rotate(-6 400 430)">
      <rect x="105" y="265" width="590" height="330" rx="42" fill="#431407"/>
      <rect x="120" y="280" width="560" height="300" rx="32" fill="#fffbeb"/>
      ${Array.from({ length: 4 }, (_, row) =>
        Array.from({ length: 11 }, (_, col) => {
          const x = 138 + col * 48;
          const y = 298 + row * 56;
          const special = (row === 0 && (col === 0 || col === 10)) || (row === 3 && (col < 2 || col > 8));
          return `<rect x="${x}" y="${y}" width="40" height="42" rx="9" fill="${special ? '#ea580c' : (row + col) % 7 === 0 ? '#fdba74' : '#ffffff'}" stroke="${special ? '#c2410c' : '#f3d3ae'}" stroke-width="2"/>`;
        }).join(''),
      ).join('')}
      <rect x="254" y="466" width="240" height="42" rx="9" fill="#fb923c"/>
      <rect x="138" y="524" width="150" height="36" rx="10" fill="#fde6c4"/>
      <rect x="510" y="524" width="150" height="36" rx="10" fill="#fde6c4"/>
    </g>`,
  'charger-65w': `
    <rect x="230" y="300" width="250" height="270" rx="58" fill="#ffffff" stroke="#ea580c" stroke-width="9"/>
    <rect x="230" y="300" width="250" height="80" rx="40" fill="#fb923c" opacity=".32"/>
    <rect x="300" y="235" width="28" height="68" rx="8" fill="#9a3412"/>
    <rect x="382" y="235" width="28" height="68" rx="8" fill="#9a3412"/>
    <path d="M360 372 L330 438 H372 L348 505 L412 420 H370 Z" fill="#ea580c"/>
    <text x="355" y="545" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="800" fill="#9a3412">65W</text>
    <path d="M480 495 C585 495 625 565 595 630 C570 680 515 675 500 640" fill="none" stroke="#431407" stroke-width="20" stroke-linecap="round"/>
    <rect x="476" y="615" width="42" height="52" rx="10" fill="#ffffff" stroke="#431407" stroke-width="8"/>`,
  'usb-c-cable-1-5m': `
    <path d="M250 590 C120 520 130 315 285 285 C450 252 625 320 610 455 C595 585 410 595 340 520 C280 455 340 365 450 370 C555 375 665 470 650 605" fill="none" stroke="#ea580c" stroke-width="30" stroke-linecap="round"/>
    <path d="M250 590 C120 520 130 315 285 285 C450 252 625 320 610 455" fill="none" stroke="#fdba74" stroke-width="8" stroke-dasharray="14 12" stroke-linecap="round"/>
    <rect x="620" y="585" width="64" height="78" rx="14" transform="rotate(28 652 624)" fill="#ffffff" stroke="#431407" stroke-width="8"/>
    <rect x="633" y="655" width="34" height="20" rx="6" transform="rotate(28 650 665)" fill="#9ca3af"/>
    <rect x="204" y="565" width="62" height="76" rx="14" transform="rotate(-32 235 603)" fill="#ffffff" stroke="#431407" stroke-width="8"/>
    <rect x="204" y="533" width="34" height="20" rx="6" transform="rotate(-32 221 543)" fill="#9ca3af"/>`,
  'ceramic-mug': `
    <ellipse cx="405" cy="628" rx="200" ry="34" fill="#ea580c" opacity=".16"/>
    <path d="M518 370 H565 C628 370 640 515 565 525 H515" fill="none" stroke="#c2410c" stroke-width="34" stroke-linecap="round"/>
    <path d="M518 370 H565 C628 370 640 515 565 525 H515" fill="none" stroke="#fff7ed" stroke-width="16" stroke-linecap="round"/>
    <path d="M280 310 H530 L512 565 C508 608 475 628 405 628 C335 628 302 608 298 565 Z" fill="#fff7ed" stroke="#ea580c" stroke-width="8"/>
    <ellipse cx="405" cy="312" rx="125" ry="26" fill="#6b2d12"/>
    <ellipse cx="405" cy="310" rx="108" ry="18" fill="#8a3b16"/>
    <circle cx="385" cy="455" r="52" fill="#fb923c"/>
    <path d="M362 470 Q385 432 410 470" fill="none" stroke="#fff7ed" stroke-width="8" stroke-linecap="round"/>
    <path d="M355 240 Q335 205 360 175 M405 235 Q385 195 410 165 M455 240 Q435 205 460 175" fill="none" stroke="#fdba74" stroke-width="10" stroke-linecap="round"/>`,
  'thermos-bottle-500ml': `
    <rect x="300" y="210" width="200" height="72" rx="24" fill="#431407"/>
    <rect x="325" y="275" width="150" height="28" rx="8" fill="#fdba74"/>
    <rect x="285" y="300" width="230" height="345" rx="62" fill="url(#cupGrad)" stroke="#c2410c" stroke-width="7"/>
    <rect x="315" y="340" width="32" height="250" rx="16" fill="#ffffff" opacity=".35"/>
    <rect x="375" y="425" width="100" height="72" rx="36" fill="#fff7ed"/>
    <text x="425" y="472" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="800" fill="#ea580c">500ml</text>
    <ellipse cx="400" cy="658" rx="150" ry="24" fill="#ea580c" opacity=".14"/>
    <defs><linearGradient id="cupGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fb923c"/><stop offset=".5" stop-color="#ea580c"/><stop offset="1" stop-color="#c2410c"/></linearGradient></defs>`,
  'soft-towels-2pack': `
    <rect x="210" y="420" width="390" height="175" rx="42" fill="#fffbeb" stroke="#f59e0b" stroke-width="7"/>
    <rect x="210" y="468" width="390" height="22" fill="#fed7aa"/>
    <rect x="190" y="265" width="400" height="170" rx="42" fill="#fb923c" stroke="#c2410c" stroke-width="7"/>
    <rect x="190" y="318" width="400" height="22" fill="#ffedd5" opacity=".8"/>
    <ellipse cx="392" cy="265" rx="62" ry="20" fill="#fff7ed" opacity=".55"/>
    <ellipse cx="405" cy="420" rx="58" ry="18" fill="#fff7ed" opacity=".65"/>
    <path d="M250 532 H560" stroke="#fde68a" stroke-width="8" stroke-dasharray="12 12" stroke-linecap="round"/>
    <circle cx="585" cy="238" r="26" fill="#fff" opacity=".7"/>`,
  'desk-organizer-box': `
    <path d="M185 360 L585 335 L628 562 L210 590 Z" fill="#fff7ed" stroke="#9a3412" stroke-width="8" stroke-linejoin="round"/>
    <path d="M185 360 L225 260 L615 240 L585 335 Z" fill="#ffedd5" stroke="#9a3412" stroke-width="8" stroke-linejoin="round"/>
    <path d="M355 350 L375 575 M488 342 L512 568" stroke="#9a3412" stroke-width="7"/>
    <rect x="232" y="225" width="30" height="140" rx="8" transform="rotate(-8 247 295)" fill="#ea580c"/>
    <rect x="276" y="215" width="28" height="145" rx="8" transform="rotate(5 290 288)" fill="#fbbf24"/>
    <rect x="520" y="215" width="42" height="112" rx="8" transform="rotate(4 541 271)" fill="#fdba74"/>
    <rect x="222" y="468" width="120" height="72" rx="12" fill="#fde6c4"/>`,
  'javascript-book': `
    <g transform="rotate(-7 400 420)">
      <rect x="220" y="185" width="360" height="470" rx="18" fill="#431407"/>
      <rect x="208" y="175" width="352" height="466" rx="18" fill="#ea580c"/>
      <rect x="208" y="175" width="34" height="466" rx="12" fill="#9a3412"/>
      <rect x="276" y="228" width="230" height="44" rx="10" fill="#fff7ed" opacity=".92"/>
      <text x="391" y="258" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="800" fill="#9a3412">JavaScript</text>
      <rect x="298" y="330" width="180" height="150" rx="24" fill="#fbbf24"/>
      <text x="388" y="438" text-anchor="middle" font-family="sans-serif" font-size="84" font-weight="900" fill="#431407">JS</text>
      <rect x="280" y="530" width="220" height="12" rx="6" fill="#fed7aa"/>
      <rect x="312" y="558" width="156" height="12" rx="6" fill="#fed7aa"/>
    </g>`,
  'hardcover-notebook-a5': `
    <g transform="rotate(6 400 420)">
      <rect x="218" y="182" width="365" height="472" rx="24" fill="#9a3412"/>
      <rect x="236" y="174" width="352" height="466" rx="22" fill="#ffedd5"/>
      <rect x="236" y="174" width="26" height="466" fill="#fdba74"/>
      <rect x="290" y="232" width="240" height="128" rx="16" fill="#ffffff" stroke="#fdba74" stroke-width="4"/>
      <path d="M318 278 H500 M318 310 H460" stroke="#ea580c" stroke-width="9" stroke-linecap="round"/>
      <circle cx="412" cy="465" r="72" fill="#fb923c" opacity=".35"/>
      <path d="M372 470 L402 502 L460 428" fill="none" stroke="#ea580c" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="420" y="640" width="22" height="68" fill="#ea580c"/>
    </g>`,
  'metal-bookmark-gift': `
    <rect x="205" y="435" width="390" height="205" rx="32" fill="#fff7ed" stroke="#ea580c" stroke-width="7"/>
    <rect x="188" y="412" width="424" height="64" rx="20" fill="#fb923c"/>
    <rect x="376" y="412" width="48" height="228" fill="#fed7aa"/>
    <g transform="translate(405 258)">
      <circle cx="0" cy="-62" r="28" fill="none" stroke="#b45309" stroke-width="10"/>
      <path d="M-52 -20 Q0 -68 52 -20 L38 112 L0 86 L-38 112 Z" fill="#f59e0b" stroke="#92400e" stroke-width="7" stroke-linejoin="round"/>
      <circle cx="0" cy="20" r="20" fill="none" stroke="#92400e" stroke-width="6"/>
      <path d="M-14 60 H14 M0 46 V76" stroke="#92400e" stroke-width="6" stroke-linecap="round"/>
      <path d="M0 -34 C8 -10 8 0 0 0 C-8 0 -8 -10 0 -34 Z" fill="#ea580c"/>
    </g>
    <path d="M490 210 C545 250 535 335 572 392" fill="none" stroke="#ea580c" stroke-width="10" stroke-linecap="round"/>
    <path d="M554 380 L590 380 L578 452 L566 464 L554 452 Z" fill="#c2410c"/>`,
  'canvas-tote-bag': `
    <path d="M300 315 C300 205 500 205 500 315" fill="none" stroke="#9a3412" stroke-width="24" stroke-linecap="round"/>
    <path d="M246 295 H554 L588 642 H212 Z" fill="#fffbeb" stroke="#c2410c" stroke-width="9" stroke-linejoin="round"/>
    <path d="M278 328 H522 L546 612 H254 Z" fill="#ffedd5" opacity=".5"/>
    <rect x="302" y="400" width="196" height="150" rx="20" fill="#fb923c" opacity=".24"/>
    <path d="M345 495 Q400 430 455 495" fill="none" stroke="#ea580c" stroke-width="14" stroke-linecap="round"/>
    <circle cx="400" cy="465" r="22" fill="#ea580c"/>
    <path d="M268 318 V360 M532 318 V360" stroke="#c2410c" stroke-width="10" stroke-linecap="round"/>`,
  'default-product': `
    <circle cx="400" cy="415" r="230" fill="#ffffff" opacity=".5"/>
    <rect x="235" y="355" width="330" height="255" rx="38" fill="#fff7ed" stroke="#fb923c" stroke-width="9" stroke-dasharray="20 14"/>
    <path d="M315 355 C315 280 485 280 485 355" fill="none" stroke="#fb923c" stroke-width="18" stroke-linecap="round"/>
    <circle cx="365" cy="470" r="13" fill="#fb923c"/>
    <circle cx="435" cy="470" r="13" fill="#fb923c"/>
    <path d="M355 525 Q400 562 445 525" fill="none" stroke="#fb923c" stroke-width="11" stroke-linecap="round"/>`,
};

const slugs = [
  ['wireless-earbuds', '无线蓝牙耳机', 0],
  ['mechanical-keyboard-87', '机械键盘 87 键', 1],
  ['charger-65w', '65W 快充充电器', 2],
  ['usb-c-cable-1-5m', 'Type-C 编织数据线', 3],
  ['ceramic-mug', '北欧陶瓷马克杯', 0],
  ['thermos-bottle-500ml', '大容量保温杯', 1],
  ['soft-towels-2pack', '柔软亲肤毛巾', 2],
  ['desk-organizer-box', '简约桌面收纳盒', 3],
  ['javascript-book', 'JavaScript 入门与实践', 0],
  ['hardcover-notebook-a5', '精装硬壳笔记本 A5', 1],
  ['metal-bookmark-gift', '国风金属书签礼盒', 2],
  ['canvas-tote-bag', '极简帆布袋', 3],
];

function wrap(slug, scene, paletteIndex, label) {
  const [c1, c2] = bgPalette[paletteIndex % bgPalette.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 840" width="800" height="840" role="img" aria-label="${label}">
  <defs>
    <linearGradient id="bg-${slug}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="1" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="800" height="840" fill="url(#bg-${slug})"/>
  <circle cx="130" cy="130" r="86" fill="#ffffff" opacity=".28"/>
  <circle cx="690" cy="170" r="54" fill="#fb923c" opacity=".16"/>
  <circle cx="668" cy="706" r="102" fill="#ffffff" opacity=".3"/>
  <path d="M86 704 L102 738 L136 754 L102 770 L86 804 L70 770 L36 754 L70 738 Z" fill="#ffffff" opacity=".65"/>
  ${scene}
  <rect x="36" y="34" width="12" height="44" rx="6" fill="#ea580c" opacity=".75"/>
</svg>
`;
  writeFileSync(path.join(outDir, `${slug}.svg`), svg, 'utf8');
}

for (const [slug, label, paletteIndex] of slugs) {
  wrap(slug, scenes[slug], paletteIndex, label);
}
wrap('default-product', scenes['default-product'], 3, '默认商品插画');

console.log(`Generated ${slugs.length + 1} SVG illustrations in public/images`);
