// ミニゲームで使うたい焼きの演出部品（MinigameModal / MinigameExtraGames で共通）
import React from 'react';
import TaiyakiImg from './TaiyakiImg.jsx';
import { TAIYAKI_FX, taiyakiUi, sceneBg } from './constants/taiyaki.js';

// 釣りの演出（大物釣りでも使う）。釣り竿とウキを、背景の絵と同じ座標（1024x683、cover）で描く。
// 竿の絵とウキの絵は釣りゲーム（fishing）の素材。
const ROD_LEN = 570;      // 竿の長さ（背景の絵の座標）
const ROD_W = 70;
const ROD_BUTT = [-30, 260];
const rodTip = (deg) => {
  const r = (deg * Math.PI) / 180;
  return [ROD_BUTT[0] + ROD_LEN * Math.sin(r), ROD_BUTT[1] - ROD_LEN * Math.cos(r)];
};
const BOBBER_W = 46;
const BOBBER_H = 61;
const WATER_Y = 188;      // 水面の高さ

const FishingRig = ({ phase }) => {
  const deg = phase === 'idle' ? 66 : 70;
  const [tx, ty] = rodTip(deg);
  // ウキの位置: 構えているときは竿先からぶら下がる。投げたあとは水面に浮かぶ（引いたら沈む）
  const bx = phase === 'idle' ? tx : 600;
  const by = phase === 'idle' ? ty + 70 : phase === 'bite' ? WATER_Y + 4 : WATER_Y - BOBBER_H * 0.55;
  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox="0 0 1024 683"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      data-testid="fishing-rig"
    >
      {phase !== 'idle' && (
        <g className={phase === 'bite' ? 'fishing-ripple-fast' : 'fishing-ripple'}>
          <ellipse cx={bx} cy={WATER_Y + 6} rx="40" ry="9" fill="none" stroke="#e6fffb" strokeWidth="4" />
        </g>
      )}
      <g className={phase === 'bite' ? 'fishing-rig-bite' : ''} style={{ transformOrigin: `${ROD_BUTT[0]}px ${ROD_BUTT[1]}px` }}>
        <line x1={tx} y1={ty} x2={bx} y2={by + 4} stroke="#f8fafc" strokeWidth="3" strokeOpacity="0.85" />
        <image
          href={taiyakiUi('fishing_rod')}
          x={ROD_BUTT[0] - ROD_W / 2}
          y={ROD_BUTT[1] - ROD_LEN}
          width={ROD_W}
          height={ROD_LEN}
          transform={`rotate(${deg} ${ROD_BUTT[0]} ${ROD_BUTT[1]})`}
        />
        <g className={phase === 'bite' ? 'fishing-bobber-bite' : 'fishing-bobber'} style={{ transformOrigin: `${bx}px ${by + BOBBER_H / 2}px` }}>
          <image href={taiyakiUi('fishing_bobber')} x={bx - BOBBER_W / 2} y={by} width={BOBBER_W} height={BOBBER_H} />
        </g>
      </g>
      {phase === 'bite' && (
        <g className="fishing-splash">
          <ellipse cx={bx} cy={WATER_Y + 8} rx="56" ry="12" fill="#e6fffb" fillOpacity="0.55" />
        </g>
      )}
    </svg>
  );
};

export const FishingIdle = ({ text }) => (
  <>
    <FishingRig phase="idle" />
    <span className="relative text-white text-sm font-bold px-3 py-1 rounded-full bg-black/45">{text}</span>
  </>
);
export const FishingWaiting = () => (
  <>
    <FishingRig phase="waiting" />
    <span className="relative text-xs text-white mt-16 px-2 rounded bg-black/40">待っています…</span>
  </>
);
export const FishingBite = ({ text }) => (
  <>
    <FishingRig phase="bite" />
    <span className="relative text-lg font-black text-amber-200 animate-pulse mt-16 px-3 rounded bg-black/45">{text}</span>
  </>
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

