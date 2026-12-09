/*
 * 遊戲清單
 * 新增遊戲：在這裡加一筆，並建立
 *   games/<id>/host.js  （主畫面，export function create(api)）
 *   games/<id>/pad.js   （手機控制器，export function create(api)）
 * name / tag / desc / hold 可以寫成 { zh, en }，會依目前語言顯示（I18N.pick）
 */
window.GAMES = [
  {
    id: 'slice',
    en: 'SLICE',
    icon: '🍉',
    color: '#ff4d6d',
    color2: '#ff9f1c',
    name: { zh: '切水果', en: 'Fruit Slice' },
    tag: { zh: 'SLICE', en: 'PARTY ARCADE' },
    desc: { zh: '把手機當刀揮，切水果、閃炸彈、搶寶箱道具', en: 'Swing your phone like a blade. Slice fruit, dodge bombs, grab power-ups.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
  },
  {
    id: 'race',
    en: 'TILT RACER',
    icon: '🏎️',
    color: '#3fa9ff',
    color2: '#7d5cff',
    name: { zh: '體感賽車', en: 'Tilt Racer' },
    tag: { zh: 'TILT RACER', en: 'KART RACING' },
    desc: { zh: '手機橫拿當方向盤，甩尾、抄捷徑、撿道具互相攻擊，還有跑酷模式', en: 'Steer with your phone. Drift, take shortcuts and blast rivals with items, or try parkour mode.' },
    players: '1–4',
    hold: { zh: '橫拿', en: 'Sideways' },
  },
];
