/*
 * 遊戲清單
 * 新增遊戲：在這裡加一筆，並建立
 *   games/<id>/host.js  （主畫面，export function create(api)）
 *   games/<id>/pad.js   （手機控制器，export function create(api)）
 *   img/<id>.webp、img/<id>-s.webp（主視覺 1760×880、縮圖 480×300，用遊戲實際畫面）
 * color：這款遊戲的主色（大廳底色、選到的關卡…，上面會放黑字，要夠亮）
 * artY：主視覺被裁切時要保留的高度（0＝上緣、100＝下緣）
 * name / desc / hold 可以寫成 { zh, en }，會依目前語言顯示（I18N.pick）
 * mouse: true → 按 M 加入的測試玩家用滑鼠（指向類的遊戲）
 */
window.GAMES = [
  {
    id: 'slice',
    color: '#ff6152',
    artY: 30,
    name: { zh: '切水果', en: 'Fruit Slice' },
    desc: { zh: '把手機當刀揮，切水果、閃炸彈、搶寶箱道具', en: 'Swing your phone like a blade. Slice fruit, dodge bombs, grab power-ups.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
    mouse: true,
  },
  {
    id: 'race',
    color: '#3fabff',
    artY: 62,
    name: { zh: '體感賽車', en: 'Tilt Racer' },
    desc: { zh: '手機橫拿當方向盤，甩尾、抄捷徑、撿道具互相攻擊，還有跑酷模式', en: 'Steer with your phone. Drift, take shortcuts and blast rivals with items, or try parkour mode.' },
    players: '1–4',
    hold: { zh: '橫拿', en: 'Sideways' },
  },
  {
    id: 'move',
    color: '#ffc425',
    artY: 40,
    name: { zh: '搬家大作戰', en: 'Moving Day' },
    desc: { zh: '合作遊戲：每人抬木板的一角，保持水平把東西搬上卡車', en: 'Co-op: each player lifts one corner. Keep the board level and get everything onto the truck.' },
    players: '1–4',
    hold: { zh: '平放', en: 'Flat' },
  },
  {
    id: 'ghost',
    color: '#a991ff',
    artY: 35,
    name: { zh: '鬼屋手電筒', en: 'Ghost Light' },
    desc: { zh: '合作遊戲：手機當手電筒照亮鬼屋，照退鬼魂、解開封印，護送怕黑的小孩', en: 'Co-op: your phone is a flashlight. Banish ghosts, break seals and guide a kid who is afraid of the dark.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
    mouse: true,
  },
  {
    id: 'row',
    color: '#22cfae',
    artY: 88,
    name: { zh: '划龍舟', en: 'Dragon Boat' },
    desc: { zh: '合作遊戲：手機當槳跟著鼓聲一起划，左右兩邊配合轉彎，跟其他龍舟搶第一', en: 'Co-op: your phone is a paddle. Stroke to the drum, steer as a crew and race rival dragon boats.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
  },
  {
    id: 'forge',
    color: '#ff9138',
    artY: 50,
    name: { zh: '打鐵舖', en: 'Forge Beat' },
    desc: { zh: '合作節奏遊戲：手機當鐵鎚，聽師傅敲一段再照著敲回去，把訂單打好賺到營業額', en: 'Co-op rhythm: your phone is a hammer. Listen to the master, hammer the phrase back and fill the day’s orders.' },
    players: '1–4',
    hold: { zh: '直拿', en: 'Upright' },
  },
];
