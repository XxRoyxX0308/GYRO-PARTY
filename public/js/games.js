/*
 * 遊戲清單
 * 新增遊戲：在這裡加一筆，並建立
 *   games/<id>/host.js  （主畫面，export function create(api)）
 *   games/<id>/pad.js   （手機控制器，export function create(api)）
 */
window.GAMES = [
  {
    id: 'slice',
    name: '切水果',
    en: 'SLICE',
    icon: '🍉',
    color: '#ff4d6d',
    desc: '把手機當刀揮，切水果、閃炸彈、搶寶箱道具',
    players: '1–4 人',
    hold: '直拿手機，像遙控器一樣指著螢幕',
  },
  {
    id: 'race',
    name: '體感賽車',
    en: 'TILT RACER',
    icon: '🏎️',
    color: '#3fa9ff',
    desc: '手機橫拿當方向盤，甩尾、抄捷徑、撿道具互相攻擊，8 條賽道隨機抽，還有跑酷模式',
    players: '1–4 人',
    hold: '橫拿手機，像方向盤一樣轉',
  },
];
