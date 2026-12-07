// ミニゲームの結果表示（MinigameModal / MinigameExtraGames で共通に使う）
import React from 'react';
import { describeRewards, isAllPenalty } from './utils/minigames.js';
import TaiyakiImg from './TaiyakiImg.jsx';
import { TAIYAKI_FX, taiyakiUi } from './constants/taiyaki.js';

// 結果に合わせたたい焼きの表情（reaction で上書きできる）
const pickReaction = (rewards = []) => {
  if (isAllPenalty(rewards)) return TAIYAKI_FX.bad;
  if (!rewards || rewards.length === 0) return TAIYAKI_FX.miss;
  const strong = rewards.some(r => ['token', 'levelup'].includes(r.type) || (r.type === 'mult' && r.value >= 2) || (r.type === 'stars_mult' && r.value >= 2));
  return strong ? TAIYAKI_FX.great : TAIYAKI_FX.good;
};

const ResultBox = ({ title, titleClass, rewards, note, reaction }) => {
  const penalty = isAllPenalty(rewards);
  const tClass = titleClass || (penalty ? 'text-red-400' : 'text-amber-300');
  const face = reaction ?? pickReaction(rewards);
  // 大成功は紙吹雪、失敗（代償）は黒煙、ふつうの成功は焼き上がりのキラキラ
  const fx = penalty ? 'fx_fail' : face === TAIYAKI_FX.great ? 'fx_great' : rewards.length > 0 ? 'fx_bake' : null;
  return (
    <div className={`bg-black/40 rounded-xl p-3 border flex items-center gap-3 ${penalty ? 'border-red-500/40' : 'border-white/10'}`}>
      <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
        {fx && <img src={taiyakiUi(fx)} alt="" draggable={false} className="absolute -inset-3 w-[calc(100%+24px)] h-[calc(100%+24px)] object-contain taiyaki-fx-ring pointer-events-none" />}
        <TaiyakiImg n={face} className="relative w-14 h-14 animate-taiyaki-bounce" />
      </div>
      <div className="flex-1 text-center min-w-0">
        <div className={`text-lg font-bold ${tClass}`}>{title}</div>
        {note && <div className="text-[11px] text-fuchsia-300 font-bold mt-1">{note}</div>}
        {penalty && <div className="text-[11px] text-red-300 font-bold mt-1">代償</div>}
        <div className={`text-sm mt-1 font-bold ${penalty ? 'text-red-300' : rewards.length > 0 ? 'text-emerald-300' : 'text-slate-400'}`}>
          {describeRewards(rewards)}
        </div>
      </div>
    </div>
  );
};

export default ResultBox;
