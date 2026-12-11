// たい焼きシリーズの画像まわりの定義
// 画像は public/taiyaki/t{番号}.webp（番号は元画像 Taiyaki-{番号}.png と同じ。1 は Taiyaki.png）
// ---------------------------------------------------------------------------

const BASE = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.BASE_URL) || "./";

/** たい焼き画像のパスを返す（例: taiyakiImg(3) → "./taiyaki/t3.webp"） */
export const taiyakiImg = (n) => `${BASE}taiyaki/t${n}.webp`;

/** 【遊び】トークンのアイコンをたい焼きにする（トークンID → 画像番号） */
export const TAIYAKI_ICON_BY_TOKEN_ID = {
  gamble: 24,                 // ギャンブル → はてな抹茶
  gamble_high: 3,             // 大博打 → びっくり
  minigame_janken: 39,        // じゃんけん → 〇札
  minigame_fishing: 13,       // 釣り → すやすや（泡）
  minigame_fishing_big: 28,   // 大物釣り → くねくね
  minigame_target: 30,        // 的当て → ジト目
  minigame_target_pro: 34,    // 精密射撃 → 照準目
  minigame_mash: 14,          // 連打 → ブルブル
  minigame_mash_duo: 10,      // 交互連打 → ガーン
  minigame_dice: 40,          // サイコロ → ＋札
  minigame_dice_duo: 29,      // ダブルダイス → キラキラ抹茶
  minigame_demon: 6,          // デーモン → 湯気
  minigame_highlow: 12,       // ハイアンドロー → はっ！
  minigame_running: 37,       // ランニング → 二足歩行
  passive_star_gamble: 7,     // 星屑のダイス → ハート目
  passive_star_gamble_2: 8,   // 星屑の大ダイス → ラブラブ
  passive_token_gamble: 41,   // 気まぐれ砥石 → 真っ二つ
  passive_token_gamble_2: 23, // 狂気の砥石 → 黒焦げ
  play_count_mult: 36,        // 道楽の極み → お茶
  play_loss_mult: 15,         // 負けの美学 → 号泣
};

/** トークンのアイコン画像のパス（なければ null） */
export const getTokenIconImage = (token) => {
  if (!token) return null;
  if (token.iconImage) return taiyakiImg(token.iconImage);
  const n = TAIYAKI_ICON_BY_TOKEN_ID[token.id];
  return n ? taiyakiImg(n) : null;
};

/** ゲーム中の演出に使うたい焼き画像 */
export const TAIYAKI_FX = {
  great: 4,      // 大成功
  good: 2,       // 成功
  miss: 9,       // 失敗
  bad: 5,        // 大失敗
  starUp: 33,    // スター増
  starDown: 16,  // スター減
  sleep: 32,     // 寝ている
  walk: 38,      // 歩く
  run: 37,       // 走る
  shop: 1,       // ふつう
  drool: 31,
  sweat: 35,
  turn: 11,
  angry: 6,
  surprise: 3,
  // かじられていく順（スターが減るほど食べられる）
  bitten: [1, 19, 17, 18, 20, 21, 22],
};

/** たい焼きシリーズ共通: パズル終了後に頭・胴・しっぽ1セットが出てくる確率 */
export const TAIYAKI_SET_CHANCE = 0.35;
/** 盤面のたい焼きパーツがこの数以上あるときは、新しく出さない（共通の出現・屋台・よだれ抹茶） */
export const TAIYAKI_MAX_PARTS = 9;

/** たい焼きドロップのパーツ画像（頭・胴・しっぽ） */
export const TAIYAKI_PART_IMAGE = { head: 25, body: 26, tail: 27 };

/** GPT生成のUI素材（public/taiyaki/ui/{name}.webp） */
export const taiyakiUi = (name) => `${BASE}taiyaki/ui/${name}.webp`;

/** ミニゲームごとの背景 */
export const MINIGAME_BG = {
  fishing: 'bg_fishing', fishing_big: 'bg_fishing',
  janken: 'bg_janken',
  demon: 'bg_demon',
  mash: 'bg_mash', mash_duo: 'bg_mash',
  dice: 'bg_table', dice_duo: 'bg_table', highlow: 'bg_table', target: 'bg_table', target_pro: 'bg_table',
  running: 'bg_running',
};

// ミニゲームの表示エリア背景
export const sceneBg = (name, extra = {}) => ({
  backgroundImage: `url(${taiyakiUi(name)})`,
  backgroundSize: 'cover',
  backgroundPosition: 'center',
  ...extra,
});
