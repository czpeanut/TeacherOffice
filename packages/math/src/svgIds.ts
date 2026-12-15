/**
 * 內嵌 SVG 的 id 隔離。
 *
 * 同一頁放多張 inline SVG 時，若各自都有 `id="clip_1"` 之類的定義，
 * 瀏覽器只會採用第一張的定義，其餘圖的裁切、漸層、箭頭會錯亂甚至整張空白。
 * 這裡依 SVG 內容算出固定前綴，把 id 與所有 `#id` 參照一起改名，
 * 同一張圖每次輸出結果相同（不影響編輯器重繪與列印比對）。
 */
const SCOPE_ATTR = 'data-svg-scope';

function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function scopeSvgIds(markup: string): string {
  if (!markup || markup.includes(SCOPE_ATTR)) return markup;
  const ids = new Set<string>();
  for (const match of markup.matchAll(/\sid\s*=\s*(["'])([^"']+)\1/g)) ids.add(match[2]);
  if (ids.size === 0) return markup;
  const prefix = `s${hashString(markup)}-`;
  let out = markup.replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_m, lead: string, q: string, id: string) => `${lead}${q}${prefix}${id}${q}`);
  for (const id of ids) {
    const name = escapeRegExp(id);
    // url(#id)、url('#id')、href="#id"、xlink:href="#id"、<style> 內的 #id 選擇器
    out = out
      .replace(new RegExp(`url\\(\\s*(["']?)#${name}\\1\\s*\\)`, 'g'), (_m, q: string) => `url(${q}#${prefix}${id}${q})`)
      .replace(new RegExp(`(href\\s*=\\s*)(["'])#${name}\\2`, 'g'), (_m, lead: string, q: string) => `${lead}${q}#${prefix}${id}${q}`)
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, (block) =>
        block.replace(new RegExp(`#${name}(?![\\w-])`, 'g'), `#${prefix}${id}`),
      );
  }
  return out.replace(/<svg\b/, `<svg ${SCOPE_ATTR}="${prefix.slice(0, -1)}"`);
}
