// ミニゲームで使うたい焼きの演出部品（MinigameModal / MinigameExtraGames で共通）
import React from 'react';
import TaiyakiImg from './TaiyakiImg.jsx';
import { TAIYAKI_FX, taiyakiUi, sceneBg } from './constants/taiyaki.js';

// 釣りの水中演出（大物釣りでも使う）
export const FishingIdle = ({ text }) => (
  <div className="flex flex-col items-center gap-2">
    <div className="flex gap-6 opacity-40">
      <TaiyakiImg n={2} className="w-10 h-10 animate-taiyaki-swim" />
      <TaiyakiImg n={30} className="w-8 h-8 animate-taiyaki-swim" style={{ animationDelay: '-1.2s' }} />
      <TaiyakiImg n={8} className="w-9 h-9 animate-taiyaki-swim" style={{ animationDelay: '-2s' }} />
    </div>
    <span className="text-white text-sm font-bold px-3 py-1 rounded-full bg-black/45">{text}</span>
  </div>
);
export const FishingWaiting = () => (
  <div className="flex flex-col items-center">
    <TaiyakiImg n={13} className="w-20 h-20 animate-taiyaki-float" />
    <span className="text-xs text-white mt-2 px-2 rounded bg-black/40">待っています…</span>
  </div>
);
export const FishingBite = ({ text }) => (
  <div className="flex flex-col items-center">
    <TaiyakiImg n={3} className="w-24 h-24 animate-taiyaki-shake" />
    <span className="text-lg font-black text-amber-200 animate-pulse px-3 rounded bg-black/45">{text}</span>
  </div>
);


// 連打するほど大きく焼けていくたい焼き（交互連打でも使う）
export const MashTaiyaki = ({ taps, active, n, max = 60 }) => {
  const grow = Math.min(1, taps / max);
  return (
    <div className="relative mx-auto w-52 h-52 rounded-2xl overflow-hidden border-2 border-amber-900/60 flex items-center justify-center" style={sceneBg('bg_mash')}>
      <TaiyakiImg
        key={taps}
        n={taps >= max ? TAIYAKI_FX.great : n}
        className={active ? 'animate-taiyaki-shake' : ''}
        style={{ width: `${70 + grow * 60}px`, height: `${70 + grow * 60}px`, filter: `saturate(${1 + grow}) brightness(${1 + grow * 0.15}) drop-shadow(0 3px 4px rgba(0,0,0,0.6))` }}
      />
      {grow > 0.3 && (
        <img src={taiyakiUi('fx_steam')} alt="" className="absolute top-1 right-6 w-12 animate-taiyaki-steam pointer-events-none" style={{ opacity: grow }} />
      )}
    </div>
  );
};


// サイコロの目（点で描く）。face が null のときはたい焼き
const PIP_POS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
  6: [[28, 22], [72, 22], [28, 50], [72, 50], [28, 78], [72, 78]],
};
export const DieFace = ({ face, size = 96, rolling = false, n = 40 }) => (
  <div
    className={`relative rounded-2xl bg-white border-4 border-amber-200 shadow-lg ${rolling ? 'animate-spin' : ''}`}
    style={{ width: size, height: size, animationDuration: '0.4s' }}
  >
    {face ? PIP_POS[face].map(([x, y], i) => (
      <span
        key={i}
        className={`absolute rounded-full ${face === 1 ? 'bg-red-500' : 'bg-slate-900'}`}
        style={{ width: size * 0.17, height: size * 0.17, left: `${x}%`, top: `${y}%`, transform: 'translate(-50%, -50%)' }}
      />
    )) : <TaiyakiImg n={n} className="absolute inset-2" style={{ width: 'calc(100% - 16px)', height: 'calc(100% - 16px)' }} />}
  </div>
);

