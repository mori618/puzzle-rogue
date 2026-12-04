// ミニゲームの結果表示（MinigameModal / MinigameExtraGames で共通に使う）
import React from 'react';
import { describeRewards, isAllPenalty } from './utils/minigames.js';
import TaiyakiImg from './TaiyakiImg.jsx';
import { TAIYAKI_FX } from './constants/taiyaki.js';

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
  return (
    <div className={`bg-slate-900/70 rounded-xl p-3 border flex items-center gap-3 ${penalty ? 'border-red-500/40' : 'border-white/10'}`}>
      <TaiyakiImg n={face} className="w-16 h-16 shrink-0 animate-taiyaki-bounce" />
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
