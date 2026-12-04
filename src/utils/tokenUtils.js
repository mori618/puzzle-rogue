import { ALL_TOKEN_BASES, ALL_TOKEN_BASES_WITH_DEPRECATED } from '../constants/tokens.js';
import { createElement } from 'react';
import { getTokenIconImage } from '../constants/taiyaki.js';
import { getTitleSkillCostReduction, getTitleNewTokenLevel, getTitleSkillCostFixed } from './titleManager.js';

// --- Utils ---
// --- Utils ---
const formatNum = (n) => {
  const num = Number(n);
  return isNaN(num) ? 0 : Math.round(num * 100) / 100;
};

const getEffectiveCost = (token, currentRunStats = null, currentTokens = [], currentBuffs = []) => {
  if (!token || token.type !== 'skill') return token?.cost || 0;
  const baseCost = token.cost || 0;
  if (baseCost === 0) return 0;

  // 二つ名「詠唱者」: 消費エネルギーを固定
  const titleFixedCost = getTitleSkillCostFixed(token);
  if (titleFixedCost != null) return titleFixedCost;
  const level = token.level || 1;
  const reduction = Math.max(0, level - 1);

  const isEnchantDisabled = currentTokens.some(t => t?.effect === "contract_of_void") ||
    currentBuffs.some(b => b?.action === "seal_of_power");

  let enchantReduction = 0;
  let resonanceReduction = 0;

  if (!isEnchantDisabled) {
    enchantReduction = token.enchantments?.filter(e => e.effect === "cost_down").length || 0;
    const resonanceEnc = token.enchantments?.find(e => e.effect === "stat_skill_use");
    if (currentRunStats && resonanceEnc) {
      resonanceReduction = Math.floor((currentRunStats.currentSkillsUsed || 0) / 10) * (resonanceEnc.value || 1);
    }
  }

  let leadershipReduction = 0;
  if (currentTokens[0] && currentTokens[0].effect === 'magical_leadership') {
    const leaderLv = currentTokens[0].level || 1;
    leadershipReduction = currentTokens[0].values?.[leaderLv - 1] || leaderLv;
  }

  // 二つ名: スキルの消費エネルギー軽減
  const titleReduction = getTitleSkillCostReduction(token);

  const minCost = 1;
  return Math.max(minCost, baseCost - reduction - enchantReduction - resonanceReduction - leadershipReduction - titleReduction);
};

const getTokenDescription = (item, level, currentRunStats = null, currentTokens = [], currentBuffs = []) => {
  const base = ALL_TOKEN_BASES_WITH_DEPRECATED.find((b) => b.id === (item.id || item));
  if (!base) return item?.desc || "";

  // level も item.level も指定されていない場合は、図鑑表示用として全レベルの値を併記する
  const isEncyclopedia = (level === undefined && item?.level === undefined);
  const targetLv = level || item?.level || 1;
  let d = base.desc;

  // {cost} の置換（コスト表示対応）
  if (d.includes('{cost}')) {
    if (isEncyclopedia && base.costLevels) {
      // 図鑑用かつコストがレベルで変動する場合: [Lv1/Lv2/Lv3] の形式にする
      const baseCost = base.cost || item?.cost || 0;
      const costs = [1, 2, 3].map(lv => {
        return getEffectiveCost({ ...item, cost: baseCost, level: lv, type: 'skill' }, currentRunStats, currentTokens, currentBuffs);
      });
      d = d.replace(/{cost}/g, `[${costs.join('/')}]`);
    } else {
      const baseCost = base.cost || item?.cost || 0;
      const cost = getEffectiveCost({ ...item, cost: baseCost, level: targetLv, type: 'skill' }, currentRunStats, currentTokens, currentBuffs);
      d = d.replace(/{cost}/g, cost);
    }
  }

  let valuesToUse = base.values;
  const isMultiplierEffect = (base.effect && [
    "color_multiplier", "color_count_bonus", "min_match",
    "clutch", "sniper", "berserk", "aftershock", "critical",
    "shape_variety_mult", "desperate_stance", "stat_spend_star",
    "stat_progress_clear", "stat_time_move", "no_attribute_multiplier",
    "combo_if_ge", "speed_of_light_thought", "last_turn_burst", "enhanced_link_multiplier"
  ].includes(base.effect)) ||
  base.action === "gale_gravity" ||
  (base.effect === "shape_bonus" && base.params?.shape === "square");

  if (base.values && isMultiplierEffect) {
    const isActuallyMultiplierDesc = d.includes("倍になる") || d.includes("倍される");
    valuesToUse = base.values.map(v => {
      const num = parseFloat(v);
      if (isActuallyMultiplierDesc) {
        return v;
      }
      return !isNaN(num) ? num - 1.0 : v;
    });
  }

  if (valuesToUse) {
    if (isEncyclopedia) {
      // 図鑑用: [値1/値2/値3] の形式にする
      const allValuesStr = valuesToUse.map(v => !isNaN(parseFloat(v)) ? Math.round(parseFloat(v) * 100) / 100 : v).join('/');
      d = d.replace(/{values}/g, `[${allValuesStr}]`);
      d = d.replace(/Lvに応じ/g, "");
      d = d.replace(/Lv分/g, `[${allValuesStr}]`);
    } else {
      const value = valuesToUse[targetLv - 1];
      if (value !== undefined) {
        const formattedValue = !isNaN(parseFloat(value)) ? Math.round(parseFloat(value) * 100) / 100 : value;
        d = d.replace(/{values}/g, formattedValue);

        d = d.replace(/\[?([−±\-\d.]+(?:\/[−±\-\d.]+)+)\]?/g, (match, contents) => {
          const parts = contents.split('/');
          const val = parts[targetLv - 1] !== undefined ? parts[targetLv - 1] : value;
          // 小数点を含む数値の場合、フォーマット（最大小数第二位、末尾の0削除）
          if (!isNaN(parseFloat(val))) {
            return Math.round(parseFloat(val) * 100) / 100;
          }
          return val;
        });
        d = d.replace(/Lvに応じ/g, "");
        d = d.replace(/Lv分/g, `${formattedValue}`);
      }
    }
  }

  // {charge} の置換（累積カウント表示対応）
  if (d.includes('{charge}')) {
    d = d.replace(/{charge}/g, item?.charge || 0);
  }

  // {sublimationBonus} の置換（昇華のルーンのバフ表示用）
  if (d.includes('{sublimationBonus}')) {
    d = d.replace(/{sublimationBonus}/g, (item?.sublimationBonus || 0).toFixed(1));
  }

  return d;
};

// --- 動的情報を取得する関数 ---
const getTokenDynamicInfo = (item, level, currentRunStats = null, currentTokens = [], currentBuffs = [], extraState = {}) => {
  const base = ALL_TOKEN_BASES_WITH_DEPRECATED.find((b) => b.id === (item.id || item));
  if (!base) return [];

  const targetLv = level || item?.level || 1;
  let infoList = [];

  // 1. アクティブなバフの残り手番数
  if (currentBuffs && currentBuffs.length > 0 && item.instanceId) {
    const buff = currentBuffs.find(b => b.tokenId === item.instanceId);
    if (buff && buff.duration !== undefined) {
      infoList.push({ label: '効果時間', value: `残り ${buff.duration} 手番`, type: 'buff' });
    }
  }

  // うさぎ / 狼: 現在の数値を表示
  if (item && (item.id === 'rabbit_passive' || item.id === 'rabbit_active')) {
    const count = countRabbitTokens(currentTokens);
    const v = base.values?.[targetLv - 1] || 1;
    infoList.push({ label: '所持うさぎ', value: `${count} 個`, type: 'stat' });
    if (item.id === 'rabbit_passive') {
      infoList.push({ label: '倍率加算値', value: `+${formatNum(count * v + 1)}`, type: 'boost' });
    } else {
      infoList.push({ label: '加算値', value: `+${formatNum(count * v)}`, type: 'boost' });
    }
  }
  // 遊び系: 道楽の極み / 負けの美学 の現在値を表示
  if (item && item.id === 'play_count_mult') {
    const count = countPlayTokens(currentTokens);
    const v = base.values?.[targetLv - 1] || 1;
    infoList.push({ label: '所持遊び系', value: `${count} 個`, type: 'stat' });
    infoList.push({ label: '倍率加算値', value: `+${formatNum(count * v)}`, type: 'boost' });
  }
  if (item && item.id === 'play_loss_mult') {
    const losses = item.charge || 0;
    const v = base.values?.[targetLv - 1] || 0.3;
    infoList.push({ label: '悪い結果', value: `${losses} 回`, type: 'stat' });
    infoList.push({ label: '倍率加算値', value: `+${formatNum(losses * v)}`, type: 'boost' });
  }
  if (item && item.id === 'wolf_active') {
    const eaten = item.eatenRabbits || 0;
    const v = base.values?.[targetLv - 1] || 2;
    infoList.push({ label: '捕食したうさぎ', value: `${eaten} 匹`, type: 'stat' });
    infoList.push({ label: '倍率加算値', value: `+${formatNum(eaten * v)}`, type: 'boost' });
  }

  // 消滅スキルの累積消去数を表示
  if (item && item.action === 'erase_color') {
    const count = item.erasedCount || 0;
    infoList.push({ label: '累計消去数', value: `${count} / 30`, type: 'stat' });
  }

  // 2. 現在値（値が存在する場合）
  if (currentRunStats && base.values) {
    const v = base.values[targetLv - 1];
    const effect = base.effect;
    const attrNames = { fire: '炎', water: '雨', wood: '風', light: '雷', dark: '月', heart: '心' };

    if (effect === 'stat_combo_記憶') {
      const currentVal = currentRunStats.maxBaseCombo || currentRunStats.maxCombo || 0;
      const currentAdd = Math.floor(currentVal / 5) * v;
      infoList.push({ label: '現在最大コンボ', value: `${formatNum(currentVal)} コンボ`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(currentAdd)}`, type: 'boost' });
    } else if (effect === 'stat_mult_余韻') {
      const maxMult = currentRunStats.maxComboMultiplier || 1;
      const m = 1 + (maxMult * v);
      infoList.push({ label: '現在最大倍率', value: `x${formatNum(maxMult)}`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'stat_mult_千手') {
      const count = Math.floor((currentRunStats.currentTotalCombo || 0) / 100);
      const m = Math.pow(v, count);
      infoList.push({ label: '累計コンボ', value: `${formatNum(currentRunStats.currentTotalCombo || 0)} コンボ`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'stat_curse_removed') {
      const count = currentRunStats.currentCursesRemoved || 0;
      infoList.push({ label: '呪い解除数', value: `${count} 回`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(count * v)}`, type: 'boost' });
    } else if (effect === 'stat_heart_chalice') {
      const count = Math.floor((currentRunStats.totalHeartsErased || 0) / 30);
      const m = Math.pow(v, count);
      infoList.push({ label: 'ハート消去累計', value: `${currentRunStats.totalHeartsErased || 0} 個`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'stat_time_skipper') {
      const skipped = currentRunStats.skippedTurns || 0;
      const count = Math.floor(skipped / 5);
      // 実際の計算と同じく「v^(スキップターン数÷5) − 1」をコンボ倍率に加算する
      const add = Math.pow(v, count) - 1;
      infoList.push({ label: 'スキップしたターン数', value: `${skipped} ターン`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(add)}`, type: 'boost' });
    } else if (effect === 'stat_shape_cross') {
      const b = Math.floor((currentRunStats.currentShapeCross || 0) / 5) * v;
      infoList.push({ label: '十字消し累計', value: `${currentRunStats.currentShapeCross || 0} 回`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(b)}`, type: 'boost' });
    } else if (effect === 'stat_shape_len4') {
      const b = Math.floor((currentRunStats.currentShapeLen4 || 0) / 20) * v;
      infoList.push({ label: '4個消し累計', value: `${currentRunStats.currentShapeLen4 || 0} 回`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(b)}`, type: 'boost' });
    } else if (effect === 'stat_shape_l') {
      const count = currentRunStats.currentShapeLShape || 0;
      infoList.push({ label: 'L字消し累計', value: `${count} 回`, type: 'stat' });
      infoList.push({ label: '売却値増加', value: `+${formatNum(count * v)}`, type: 'boost' });
    } else if (effect === 'stat_shape_row') {
      const count = Math.floor((currentRunStats.currentShapeRow || 0) / 5);
      const m = Math.pow(v, count);
      infoList.push({ label: '横一列累計', value: `${currentRunStats.currentShapeRow || 0} 回`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'attribute_count_combo_add' && base.params?.attribute) {
      const count = currentTokens.filter(t => t && t.attributes?.includes(base.params.attribute)).length;
      const attrName = attrNames[base.params.attribute] || base.params.attribute;
      infoList.push({ label: `${attrName}属性トークン`, value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(count * v)}`, type: 'boost' });
    } else if (effect === 'star_count_combo_add') {
      const count = currentTokens.filter(t => t && (t.rarity || 1) === base.params.rarity).length;
      infoList.push({ label: `★${base.params.rarity}トークン`, value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(count * v)}`, type: 'boost' });
    } else if (effect === 'star_count_time_ext') {
      const count = currentTokens.filter(t => t && (t.rarity || 1) === base.params.rarity).length;
      infoList.push({ label: `★${base.params.rarity}トークン`, value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '延長時間', value: `+${formatNum(count * v)}秒`, type: 'boost' });
    } else if (effect === 'star_count_combo_mult') {
      const count = currentTokens.filter(t => t && (t.rarity || 1) === base.params.rarity).length;
      const m = Math.pow(v, count);
      infoList.push({ label: `★${base.params.rarity}トークン`, value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'enchant_count_combo_mult') {
      const count = currentTokens.reduce((sum, tok) => sum + (tok?.enchantments?.length || 0), 0);
      const m = Math.pow(v, count);
      infoList.push({ label: 'エンチャント合計', value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'total_level_combo_add') {
      const count = currentTokens.reduce((sum, tok) => sum + (tok?.level || 1), 0);
      infoList.push({ label: 'トークン合計Lv', value: `Lv ${count}`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(count * v)}`, type: 'boost' });
    } else if (effect === 'level3_count_combo_mult') {
      // 実際の計算と同じく「Lv3トークン数 × v − 1」をコンボ倍率に加算する
      const count = currentTokens.filter(tok => tok?.level === 3).length;
      const add = Math.max(0, count * v - 1);
      infoList.push({ label: 'Lv3トークン', value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(add)}`, type: 'boost' });
    } else if (effect === 'curse_count_combo_mult') {
      // 実際の計算と同じく「v^呪いの数 − 1」をコンボ倍率に加算する
      const count = currentTokens.filter(tok => tok?.isCurse || tok?.type === 'curse').length;
      const add = Math.pow(v, count) - 1;
      infoList.push({ label: '呪いトークン', value: `${count} 個`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(add)}`, type: 'boost' });
    } else if (effect === 'greed_power') {
      const threshold = base.values?.[targetLv - 1] || 10;
      const greedBonus = Math.floor((extraState?.stars || 0) / threshold);
      infoList.push({ label: '所持スター', value: `${formatNum(extraState?.stars || 0)} 個`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(greedBonus)}`, type: 'boost' });
    } else if (effect === 'stat_shape_square') {
      const count = Math.floor((currentRunStats.currentShapeSquare || 0) / 5);
      const m = Math.pow(v, count);
      infoList.push({ label: '正方形消し累計', value: `${currentRunStats.currentShapeSquare || 0} 回`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'stat_shape_len5') {
      const b = Math.floor((currentRunStats.currentShapeLen5 || 0) / 10) * v;
      infoList.push({ label: '5個消し累計', value: `${currentRunStats.currentShapeLen5 || 0} 回`, type: 'stat' });
      infoList.push({ label: '加算値', value: `+${formatNum(b)}`, type: 'boost' });
    } else if (effect === 'stat_spend_star') {
      const count = Math.floor((currentRunStats.currentStarsSpent || 0) / 50);
      const m = Math.pow(v, count);
      infoList.push({ label: '消費スター累計', value: `${currentRunStats.currentStarsSpent || 0} 個`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'stat_progress_clear') {
      const clears = currentRunStats.currentClears || 0;
      const m = Math.pow(v, clears);
      infoList.push({ label: 'クリア階層数', value: `${clears} 階層`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'stat_time_move') {
      const minutes = Math.floor((currentRunStats.currentTotalMoveTime || 0) / 60000);
      const m = Math.pow(v, minutes);
      infoList.push({ label: 'パズル累計時間', value: `${minutes} 分間`, type: 'stat' });
      infoList.push({ label: '乗算値', value: `x${formatNum(m)}`, type: 'boost' });
    } else if (effect === 'no_attribute_multiplier') {
      const colorlessTokens = currentTokens.filter(tok => tok && (!tok.attributes || tok.attributes.length === 0) && tok.id !== "time_ext");
      if (colorlessTokens.length === 0) {
        infoList.push({ label: '無属性(時の砂以外)', value: '0 個', type: 'stat' });
        infoList.push({ label: '乗算値', value: `x${formatNum(v)}`, type: 'boost' });
      } else {
        infoList.push({ label: '無属性(時の砂以外)', value: `${colorlessTokens.length} 個`, type: 'stat' });
        infoList.push({ label: '発動状態', value: '未発動', type: 'buff' });
      }
    } else if (effect === 'l_shape_count') {
      const threshold = base.values[targetLv - 1];
      infoList.push({ label: 'L字消し累積', value: `${item?.charge || 0} / ${threshold} 回`, type: 'stat' });
    } else if (effect === 'cross_count') {
      const threshold = base.values[targetLv - 1];
      infoList.push({ label: '十字消し累積', value: `${item?.charge || 0} / ${threshold} 回`, type: 'stat' });
    } else if (effect === 'square_count') {
      const threshold = base.values[targetLv - 1];
      infoList.push({ label: '正方形消し累積', value: `${item?.charge || 0} / ${threshold} 回`, type: 'stat' });
    } else if (effect === 'row_count') {
      const threshold = base.values[targetLv - 1];
      infoList.push({ label: '横一列消し累積', value: `${item?.charge || 0} / ${threshold} 回`, type: 'stat' });
    } else if (effect === 'len4_count') {
      const threshold = base.values[targetLv - 1];
      infoList.push({ label: '4個消し累積', value: `${item?.charge || 0} / ${threshold} 回`, type: 'stat' });
    } else if (effect === 'len5_count') {
      const threshold = base.values[targetLv - 1];
      infoList.push({ label: '5個以上連結消し累積', value: `${item?.charge || 0} / ${threshold} 回`, type: 'stat' });
    }
  }

  return infoList;
};

export { formatNum, getEffectiveCost, getTokenDescription, getTokenDynamicInfo };

/**
 * 属性リストから属性バーのスタイル（背景色やグラデーション）を生成する
 */
export const getAttributeBarStyles = (attributes) => {
  if (!attributes || attributes.length === 0) {
    return { background: '#ffffff' };
  }
  if (attributes.length === 1) {
    return { background: `var(--color-attr-${attributes[0]})` };
  }
  // 複数属性の場合のグラデーション生成 (等分)
  const stops = attributes.map((attr, i) => {
    const start = (i / attributes.length) * 100;
    const end = ((i + 1) / attributes.length) * 100;
    const color = `var(--color-attr-${attr})`;
    return `${color} ${start}%, ${color} ${end}%`;
  }).join(', ');
  return { background: `linear-gradient(to bottom, ${stops})` };
};

/**
 * トークンの効果や属性に基づいて適切なアイコン名を返す
 */
export const getTokenIcon = (token) => {
    if (!token) return 'help_outline';

    // たい焼き画像アイコン（【遊び】トークン・たい焼きシリーズ）
    const img = getTokenIconImage(token);
    if (img) return createElement('img', { src: img, alt: '', className: 'token-img-icon', draggable: false });

    // トークン定義に直接アイコンが指定されている場合はそれを優先
    if (token.icon) return token.icon;

    // 呪いトークンの特定アイコン設定
    const curseIcons = {
        curse_turns: 'lock_clock',
        curse_heart: 'heart_broken',
        curse_time: 'hourglass_bottom',
        curse_skyfall: 'cloud_off',
        curse_half: 'trending_down',
        curse_init: 'money_off',
        curse_double_target: 'track_changes',
        curse_active_time: 'timer',
        curse_active_passive_null: 'do_not_disturb_on'
    };
    if (curseIcons[token.id]) return curseIcons[token.id];

    // アクティブ呪いトークン (isCurse + type:'skill') / 呪いタイプ
    if (token.isCurse || token.type === 'curse') return 'skull';

    if (token.type === 'skill') {
        const action = token.action;
        if (action === 'refresh' || action === 'force_refresh') return 'refresh';
        if (action === 'skyfall' || action === 'skyfall_limit') return 'cloud_download';
        if (action === 'convert' || action === 'convert_multi' || action === 'convert_pair') return 'swap_horiz';
        if (action === 'board_change') return 'grid_view';
        if (action === 'row_fix') return 'view_stream';
        if (action === 'col_fix') return 'view_column';
        if (action === 'spawn_random' || action === 'spawn_rainbow') return 'flare';
        if (action === 'spawn_star' || action === 'convert_star') return 'stars';
        if (action === 'spawn_repeat' || action === 'convert_repeat' || action === 'spawn_bomb_random' || action === 'convert_bomb_targeted') return 'settings_backup_restore';
        if (action === 'chronos_stop') return 'timer_off';
        if (action === 'temp_mult' || action === 'active_mult_1' || action === 'active_mult_2' || action === 'seal_of_power') return 'trending_up';
        if (action === 'charge_boost') return 'battery_charging_full';
        if (action === 'forbidden_temp') return 'block';
        if (action === 'enhance_color') return 'auto_fix_high';
        if (action === 'random_levelup') return 'upgrade';
        // アクティブ呪いスキル用（isCurse判定で上流に捕捉されるが念のため）
        if (action === 'op_time_boost') return 'timer';
        if (action === 'curse_op_time_fix') return 'timer';
        if (action === 'curse_multiply') return 'content_copy';
        return 'bolt';
    }

    if (token.type === 'passive') {
        const effect = token.effect || token.id;
        if (effect === 'time' || effect === 'time_ext') return 'hourglass_empty';
        if (effect === 'power_up' || effect === 'stat_time_move') return 'fitness_center';
        if (effect === 'collector' || effect === 'star_earn_boost') return 'savings';
        if (effect === 'forbidden' || effect === 'dangerous') return 'block';
        if (effect === 'bargain' || effect === 'shop_expand') return 'shopping_cart';
        if (effect === 'percent') return 'percent';
        if (effect === 'skip_master') return 'fast_forward';
        if (effect === 'color_multiplier' || effect === 'color_count_bonus' || effect === 'filter_vintage') return 'filter_vintage';
        if (effect === 'shape_bonus' || effect === 'category') return 'category';
        if (effect === 'expand_board') return 'aspect_ratio';
        if (effect === 'stat_curse_removed') return 'cleaning_services';
        if (effect === 'stat_heart_chalice') return 'local_drink';
        if (effect === 'stat_time_skipper') return 'shutter_speed';
        if (effect === 'shop_attribute_weight') return 'storefront';
        if (effect.startsWith('stat_')) return 'query_stats';

        const countPassiveIcons = {
            passive_fire_count: 'whatshot',
            passive_water_count: 'water_drop',
            passive_wood_count: 'eco',
            passive_dark_count: 'brightness_2',
            passive_light_count: 'bolt'
        };
        if (countPassiveIcons[token.id]) return countPassiveIcons[token.id];

        return 'auto_awesome';
    }

    if (token.type === 'enchant_grant' || token.type === 'enchant_random') return 'auto_fix_high';
    if (token.type === 'upgrade_random') return 'arrow_upward';
    if (token.type === 'grant_random_curse') return 'skull';

    return 'star';
};

// ---------------------------------------------------------------------------
// トークン枠の空き判定（UI と同じく type === 'skill' をアクティブ枠、それ以外をパッシブ枠とする）
// ---------------------------------------------------------------------------

/** アクティブ枠に入るトークンか */
export const isActiveSlotToken = (t) => t?.type === 'skill';

/** パッシブ枠・アクティブ枠それぞれの空き状況 */
export const getFreeSlotInfo = (tokens = [], maxSlots = 0) => {
    const list = (tokens || []).filter(Boolean);
    const activeCount = list.filter(isActiveSlotToken).length;
    const passiveCount = list.length - activeCount;
    return {
        activeCount,
        passiveCount,
        activeFree: activeCount < maxSlots,
        passiveFree: passiveCount < maxSlots,
    };
};

/**
 * 抽選候補を「現在空いている枠に入るもの」だけに絞り込む。
 * 先に枠の空きを見てから抽選することで、空き枠があるのに受け取れない事態を防ぐ。
 */
export const filterPoolByFreeSlots = (pool = [], tokens = [], maxSlots = 0) => {
    const { activeFree, passiveFree } = getFreeSlotInfo(tokens, maxSlots);
    return pool.filter(b => {
        // 増殖の呪いはパッシブ枠にもダミーを置くため、両方の空きが必要
        if (b.id === 'curse_multiply') return activeFree && passiveFree;
        return isActiveSlotToken(b) ? activeFree : passiveFree;
    });
};

// ---------------------------------------------------------------------------
// 新しく手に入れたトークンの初期レベル（二つ名「先達の」: new_token_level）
// ---------------------------------------------------------------------------

/**
 * 初期レベルの補正の対象か。
 * 呪い、noLevelUp、copy_left・copy_right、ダミートークン（parentId を持つもの）は対象外。
 */
export const isNewTokenLevelTarget = (token) => !!token
    && token.type !== 'curse' && token.isCurse !== true
    && !token.noLevelUp
    && token.effect !== 'copy_left' && token.effect !== 'copy_right'
    && token.parentId == null;

/**
 * 新しく手に入れたトークンに、二つ名の初期レベル（new_token_level）を適用する。
 * トークンを新しく作るすべての経路（ショップ購入・初期トークン・呪いの報酬・効果での生成など）で使う。
 * すでに持っているトークンのレベルアップには使わない。
 * @param {Object} token 新しく作ったトークン（level 未設定なら 1 とみなす）
 * @param {Object} [opts]
 * @param {number} [opts.level] 初期レベル（省略時は装備中の二つ名から取得）
 * @param {Object} [opts.currentRunStats] 説明文の再計算用
 * @param {Array} [opts.tokens] 説明文の再計算用
 * @param {Array} [opts.activeBuffs] 説明文の再計算用
 */
export const applyNewTokenLevel = (token, opts = {}) => {
    if (!isNewTokenLevelTarget(token)) return token;
    const titleLevel = opts.level != null ? opts.level : getTitleNewTokenLevel();
    const currentLevel = token.level || 1;
    const maxLevel = Math.min(3, token.values?.length || 3);
    const nextLevel = Math.min(maxLevel, Math.max(currentLevel, titleLevel));
    if (nextLevel === currentLevel) return token;
    const leveled = { ...token, level: nextLevel };
    leveled.desc = getTokenDescription(leveled, nextLevel, opts.currentRunStats || null, opts.tokens || [], opts.activeBuffs || []);
    return leveled;
};


/**
 * 前提トークン（base.requires）を所持しているか判定する。
 * requires は所持トークンの id または effect と照合する。requires 未指定なら常に true。
 */
/**
 * 悪魔の融資: 借金で買い物できる上限（所持スターが −上限 まで下がってもよい）。
 * 融資トークンが無ければ 0。複数あれば一番大きい値を使う。
 */
export const getDebtCreditLimit = (tokens = []) => tokens.reduce((max, t) => {
  if (!t || t.effect !== 'debt_credit') return max;
  return Math.max(max, t.values?.[(t.level || 1) - 1] || 0);
}, 0);

/** 所持スターと借金枠から、その価格のものを買えるか */
export const canAffordWithCredit = (stars, price, creditLimit = 0) => (stars - price) >= -Math.max(0, creditLimit);

export const isTokenRequirementMet = (base, tokens = []) => {
  if (!base?.requires) return true;
  const reqs = Array.isArray(base.requires) ? base.requires : [base.requires];
  return reqs.every(req => tokens.some(t => t && (t.id === req || t.effect === req)));
};

// ---------------------------------------------------------------------------
// 確率で発動するトークン（ターン終了時の生成・変換・侵食など）
// triggerPassive の確率発動フラグと、二つ名「賭博師」の解放条件で共通に使う
// ---------------------------------------------------------------------------

const PROBABILITY_TOKEN_IDS = new Set([
    "turn_end_spawn_h", "turn_end_spawn_bomb_1", "turn_end_spawn_star_3",
    "turn_end_spawn_repeat_1", "turn_end_spawn_mixed_1", "turn_end_spawn_plus_5",
    "erosion_fire", "erosion_dark", "turn_end_convert_f_d", "turn_end_full_board_w",
]);
const PROBABILITY_TOKEN_EFFECTS = new Set([
    "turn_end_special_spawn", "turn_end_spawn", "turn_end_convert",
    "erosion_color", "turn_end_full_board", "turn_end_star_gamble", "turn_end_token_gamble",
]);

/** 確率で発動するトークンか */
export const isProbabilityToken = (token) => !!token
    && (PROBABILITY_TOKEN_IDS.has(token.id) || PROBABILITY_TOKEN_EFFECTS.has(token.effect));

// ---------------------------------------------------------------------------
// 遊び系トークン（ギャンブル・ミニゲーム・ダイス・砥石など）
// 二つ名「遊び人」「酔狂な」、パッシブ「道楽の極み」「負けの美学」で共通に使う
// ---------------------------------------------------------------------------

export const PLAY_TOKEN_IDS = [
    "gamble", "gamble_high",
    "minigame_janken", "minigame_fishing", "minigame_target", "minigame_mash", "minigame_dice",
    "minigame_fishing_big", "minigame_demon", "minigame_target_pro", "minigame_mash_duo",
    "minigame_dice_duo", "minigame_highlow", "minigame_running",
    "passive_star_gamble", "passive_star_gamble_2",
    "passive_token_gamble", "passive_token_gamble_2",
    "play_count_mult", "play_loss_mult",
    // たい焼きシリーズ
    "taiyaki_stand", "taiyaki_smile", "taiyaki_sparkle", "taiyaki_sad", "taiyaki_turn",
    "taiyaki_eat_head", "taiyaki_anko", "taiyaki_half", "taiyaki_matcha", "taiyaki_flat",
];
const PLAY_TOKEN_ID_SET = new Set(PLAY_TOKEN_IDS);

/** 遊び系トークンか */
export const isPlayToken = (token) => !!token && PLAY_TOKEN_ID_SET.has(token.id);

/** 所持している遊び系トークンの数 */
export const countPlayTokens = (tokens = []) => (tokens || []).filter(isPlayToken).length;

// ---------------------------------------------------------------------------
// うさぎ / 狼
// ---------------------------------------------------------------------------

/** うさぎトークン（パッシブ・アクティブ）のID */
export const RABBIT_TOKEN_IDS = ["rabbit_passive", "rabbit_active"];

/** うさぎトークンか */
export const isRabbitToken = (token) => !!token && RABBIT_TOKEN_IDS.includes(token.id);

/** 所持しているうさぎトークンの数 */
export const countRabbitTokens = (tokens = []) => (tokens || []).filter(isRabbitToken).length;

