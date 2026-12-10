/*
 * 遊戲清單
 * 新增遊戲：在這裡加一筆，並建立
 *   games/<id>/host.js  （主畫面，export function create(api)）
 *   games/<id>/pad.js   （手機控制器，export function create(api)）
 * name / tag / desc / hold 可以寫成 { zh, en }，會依目前語言顯示（I18N.pick）
 * mouse: true → 按 M 加入的測試玩家用滑鼠（指向類的遊戲）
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
    mouse: true,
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
  {
    id: 'move',
    en: 'MOVING DAY',
    icon: '📦',
    color: '#46e08a',
    color2: '#ffc83d',
    name: { zh: '搬家大作戰', en: 'Moving Day' },
    tag: { zh: 'MOVING DAY', en: 'CO-OP' },
    desc: { zh: '合作遊戲：每人抬木板的一角，保持水平把東西搬上卡車', en: 'Co-op: each player lifts one corner. Keep the board level and get everything onto the truck.' },
    players: '1–4',
    hold: { zh: '平放', en: 'Flat' },
  },
  {
    id: 'ghost',
    en: 'GHOST LIGHT',
    icon: '🔦',
    color: '#9fe8ff',
    color2: '#b066ff',
    name: { zh: '鬼屋手電筒', en: 'Ghost Light' },
    tag: { zh: 'GHOST LIGHT', en: 'CO-OP' },
    desc: { zh: '合作遊戲：手機當手電筒照亮鬼屋，照退鬼魂、解開封印，護送怕黑的小孩', en: 'Co-op: your phone is a flashlight. Banish ghosts, break seals and guide a kid who is afraid of the dark.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
    mouse: true,
  },
  {
    id: 'row',
    en: 'DRAGON BOAT',
    icon: '🐉',
    color: '#1fd1b5',
    color2: '#ff5b3a',
    name: { zh: '划龍舟', en: 'Dragon Boat' },
    tag: { zh: 'DRAGON BOAT', en: 'CO-OP' },
    desc: { zh: '合作遊戲：手機當槳跟著鼓聲一起划，左右兩邊配合轉彎，跟其他龍舟搶第一', en: 'Co-op: your phone is a paddle. Stroke to the drum, steer as a crew and race rival dragon boats.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
  },
  {
    id: 'forge',
    en: 'FORGE BEAT',
    icon: '🔨',
    color: '#ff8a2a',
    color2: '#ffd84d',
    name: { zh: '打鐵舖', en: 'Forge Beat' },
    tag: { zh: 'FORGE BEAT', en: 'CO-OP RHYTHM' },
    desc: { zh: '合作節奏遊戲：手機當鐵鎚，聽師傅敲一段再照著敲回去，把訂單打好賺到營業額', en: 'Co-op rhythm: your phone is a hammer. Listen to the master, hammer the phrase back and fill the day’s orders.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
  },
];
