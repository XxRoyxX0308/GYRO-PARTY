/*
 * 2D 畫布暖身
 * 瀏覽器第一次遇到某種畫法（形狀 × 漸層 × 半透明）要準備 0.1～0.25 秒，畫面會卡一下。
 * 在大廳先用看不見的濃度每格畫一種，玩到一半才第一次出現的特效就不會卡。
 *
 *   const warm = warmer([['rect', 'linear', 1], ...]);  // [形狀, 漸層, 要不要半透明]
 *   每格畫完世界之後：warm(g, x, y)                       // x, y = 畫面裡的任一點
 *
 * 形狀：rect 方塊、oval 圓滑的凸形、star 凹進去的形狀
 * 漸層：linear、radial（從圓心開始）、ring（從一圈的半徑開始）
 */
const R = 60;
const FRAMES = 120; // 剛進遊戲的前幾格不一定真的會畫到螢幕上，所以整份清單重複畫約 2 秒
function path(g, shape, x, y) {
  g.beginPath();
  if (shape === 'oval') {
    g.moveTo(x - R, y);
    g.quadraticCurveTo(x - R, y - R, x, y - R);
    g.quadraticCurveTo(x + R, y - R, x + R, y);
    g.quadraticCurveTo(x + R, y + R * 0.7, x, y + R * 0.7);
    g.quadraticCurveTo(x - R, y + R * 0.7, x - R, y);
  } else {
    g.moveTo(x - R, y - R);
    g.quadraticCurveTo(x, y, x + R, y - R);
    g.quadraticCurveTo(x, y, x + R, y + R);
    g.quadraticCurveTo(x, y, x - R, y + R);
    g.quadraticCurveTo(x, y, x - R, y - R);
  }
}
export function warmer(list) {
  let i = 0;
  return (g, x, y) => {
    if (i >= FRAMES) return;
    const [shape, kind, alpha] = list[i++ % list.length];
    const c = kind === 'linear' ? g.createLinearGradient(x - R, y - R, x + R, y + R) : g.createRadialGradient(x, y, kind === 'ring' ? R * 0.3 : 0, x, y, R);
    c.addColorStop(0, 'rgba(255,255,255,0.004)');
    c.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.globalAlpha = alpha ? 0.9 : 1;
    g.fillStyle = c;
    // 方塊要用 fillRect、而且不能對齊像素：對齊的方塊走另一條捷徑，暖不到遊戲用的那條
    if (shape === 'rect') g.fillRect(x - R + 0.37, y - R + 0.37, R * 2 - 0.23, R * 2 - 0.23);
    else {
      path(g, shape, x, y);
      g.fill();
    }
    g.restore();
  };
}
