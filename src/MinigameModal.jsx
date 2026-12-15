// ミニゲーム系スキル（じゃんけん / 釣り / 的当て / 連打 / サイコロ）の専用ダイアログ
// 結果が確定したら onResolve(rewards, logInfo) を1回だけ呼び、閉じるボタンで onClose を呼ぶ。
import React, { useEffect, useRef, useState } from 'react';
import ResultBox from './MinigameResultBox.jsx';
import TaiyakiImg from './TaiyakiImg.jsx';
import { TAIYAKI_ICON_BY_TOKEN_ID, TAIYAKI_FX } from './constants/taiyaki.js';
import { TaiyakiPanel, NorenTitle } from './TaiyakiFrame.jsx';
import { taiyakiUi, sceneBg } from './constants/taiyaki.js';
import { FishingIdle, FishingWaiting, FishingBite, MashTaiyaki, DieFace } from './MinigameTaiyaki.jsx';
import {
  BigFishingGame, DemonGame, DuoMashGame, DoubleDiceGame, HighLowGame, RunningGame,
} from './MinigameExtraGames.jsx';
import {
  getLevelValue, EXTRA_MINIGAME_TITLES,
  judgeJanken, randomJankenHand, getJankenFinalRewards, JANKEN_DRAW_BONUS_COUNT,
  rollFish, boostRewards, addJankenWinStars,
  getTargetResult, getAimPosition, getPrecisionTargetResult, getPrecisionAimPosition, TARGET_CORE_RADIUS,
  MASH_DURATION_MS, MASH_FAIL_THRESHOLD, MASH_ENERGY_THRESHOLD, MASH_MULT_THRESHOLD, getMashRewards,
  DICE_FACES, rollDie, getDiceRewards,
} from './utils/minigames.js';

const TITLES = {
  janken: 'じゃんけん',
  fishing: '釣り',
  target: '的当て',
  mash: '連打',
  dice: 'サイコロ',
  ...EXTRA_MINIGAME_TITLES,
};

// ---------------------------------------------------------------------------
// じゃんけん
// ---------------------------------------------------------------------------
const HAND_LABEL = { rock: 'グー', scissors: 'チョキ', paper: 'パー' };

// じゃんけんするたい焼き（手は吹き出しで出す）
const JankenTaiyaki = ({ n, hand, label, flip }) => (
  <div className="flex flex-col items-center w-28">
    <div className={`h-12 w-14 mb-1 rounded-2xl flex items-center justify-center art-janken-bubble ${hand ? 'is-open ' : ''}${hand ? 'bg-white/95 shadow animate-taiyaki-bounce' : 'bg-slate-900/50 text-slate-300 font-black'}`}>
      {hand ? <img src={taiyakiUi(`hand_${hand}`)} alt={HAND_LABEL[hand]} className="w-10 h-10 object-contain" style={flip ? { transform: 'scaleX(-1)' } : undefined} /> : '？'}
    </div>
    <TaiyakiImg n={n} className="w-24 h-24 animate-taiyaki-bounce" style={flip ? { transform: 'scaleX(-1)' } : undefined} />
    <div className="text-[11px] text-white font-bold mt-1 px-2 rounded bg-black/40">{label}</div>
  </div>
);

const JankenGame = ({ state, onResolve }) => {
  const perWin = getLevelValue(state.values, state.level, 3);
  const [streak, setStreak] = useState(0);
  const [last, setLast] = useState(null); // { player, cpu, outcome }
  const [rewards, setRewards] = useState(null);
  // 隠し要素: あいこ連続回数と「以心伝心」の発動回数
  const [drawStreak, setDrawStreak] = useState(0);
  const [drawBonusCount, setDrawBonusCount] = useState(0);
  const [bonusJustTriggered, setBonusJustTriggered] = useState(false);

  const play = (hand) => {
    if (rewards) return;
    const cpu = randomJankenHand();
    const outcome = judgeJanken(hand, cpu);
    setLast({ player: hand, cpu, outcome });
    setBonusJustTriggered(false);
    if (outcome === 0) {
      const nextDraw = drawStreak + 1;
      if (nextDraw >= JANKEN_DRAW_BONUS_COUNT) {
        setDrawBonusCount(c => c + 1);
        setDrawStreak(0);
        setBonusJustTriggered(true);
      } else {
        setDrawStreak(nextDraw);
      }
      return;
    }
    setDrawStreak(0);
    if (outcome === 1) {
      setStreak(s => s + 1);
    } else {
      const r = addJankenWinStars(getJankenFinalRewards(streak, perWin, drawBonusCount), streak, state.bonus?.jankenWinStars);
      setRewards(r);
      onResolve(r, { streak, drawBonus: drawBonusCount });
    }
  };

  const outcomeText = !last ? '手を選んでください'
    : bonusJustTriggered ? '以心伝心！あいこ3連続で特殊効果発動！'
      : last.outcome === 1 ? '勝ち！続けて勝負！'
        : last.outcome === 0 ? 'あいこ！もう一度！' : '負け…';

  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <div className="text-xs text-slate-400">連勝数</div>
        <div className="text-4xl font-black text-amber-300" data-testid="janken-streak">{streak}</div>
      </div>
      <div className="flex items-end justify-center gap-4 h-64 pb-3 rounded-xl border-2 border-amber-900/60 overflow-hidden" style={sceneBg('bg_janken', { backgroundPosition: 'center 70%' })}>
        <JankenTaiyaki
          n={!last ? 1 : last.outcome === 1 ? TAIYAKI_FX.great : last.outcome === -1 ? 15 : TAIYAKI_FX.surprise}
          hand={last?.player}
          label="あなた"
          key={`p-${last ? `${last.player}-${streak}-${drawStreak}` : 'none'}`}
        />
        <div className="text-slate-500 font-black pb-10">VS</div>
        <JankenTaiyaki
          n={!last ? 30 : last.outcome === -1 ? 29 : last.outcome === 1 ? 31 : 24}
          hand={last?.cpu}
          label="相手"
          flip
          key={`c-${last ? `${last.cpu}-${streak}-${drawStreak}` : 'none'}`}
        />
      </div>
      <p
        data-testid="janken-message"
        className={`text-center text-sm font-bold ${bonusJustTriggered ? 'text-fuchsia-300 animate-pulse' : last?.outcome === 1 ? 'text-amber-300' : last?.outcome === -1 ? 'text-red-400' : 'text-slate-200'}`}
      >
        {outcomeText}
      </p>
      {drawBonusCount > 0 && !rewards && (
        <p className="text-center text-[11px] text-fuchsia-300 font-bold -mt-2">以心伝心 ×{drawBonusCount}（終了時に効果追加）</p>
      )}
      {rewards ? (
        <ResultBox title={streak > 0 ? `${streak}連勝！` : '1回も勝てなかった…'} rewards={rewards} />
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {['rock', 'scissors', 'paper'].map(h => (
            <button
              key={h}
              data-testid={`janken-${h}`}
              onClick={() => play(h)}
              className="bg-slate-700 hover:bg-slate-600 border border-white/10 rounded-xl py-3 flex flex-col items-center active:scale-95"
            >
              <img src={taiyakiUi(`hand_${h}`)} alt="" className="w-12 h-12 object-contain" draggable={false} />
              <span className="text-[12px] text-amber-100 font-bold mt-0.5">{HAND_LABEL[h]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 釣り
// ---------------------------------------------------------------------------
const FishingGame = ({ state, onResolve }) => {
  // 二つ名「釣り好きの」: 一定確率で魚が2匹釣れる（効果も2回）
  const doubleChance = state?.bonus?.fishDoubleChance || 0;
  // idle → waiting → bite → caught
  const [phase, setPhase] = useState('idle');
  const [fish, setFish] = useState(null);
  const [fish2, setFish2] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const cast = () => {
    if (phase !== 'idle') return;
    setPhase('waiting');
    timerRef.current = setTimeout(() => setPhase('bite'), 1000 + Math.random() * 1500);
  };

  const reel = () => {
    if (phase !== 'bite') return;
    const f = rollFish();
    const f2 = doubleChance > 0 && Math.random() < doubleChance ? rollFish() : null;
    setFish(f);
    setFish2(f2);
    setPhase('caught');
    const fishes = [f, f2].filter(Boolean);
    onResolve(fishes.flatMap(x => x.rewards), { fish: f.id, fishes: fishes.map(x => ({ id: x.id })) });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-72 rounded-xl overflow-hidden border-2 border-amber-900/60 flex items-center justify-center pt-10" style={sceneBg('bg_fishing')}>
        {phase === 'idle' && <FishingIdle text="たい焼きを釣ろう" />}
        {phase === 'waiting' && <FishingWaiting />}
        {phase === 'bite' && <FishingBite text="ヒット！" />}
        {phase === 'caught' && fish && (
          <div className="flex items-center gap-2" data-testid="fishing-catch">
            <TaiyakiImg n={fish.img} className="w-28 h-28 animate-taiyaki-bounce" />
            {fish2 && <TaiyakiImg n={fish2.img} className="w-28 h-28 animate-taiyaki-bounce" />}
          </div>
        )}
      </div>
      {phase === 'caught' && fish ? (
        <ResultBox
          title={fish2 ? `${fish.name}と${fish2.name}が一度に釣れた！` : `${fish.name}が釣れた！`}
          note={fish2 ? '釣り好き：2匹同時！' : undefined}
          rewards={[...fish.rewards, ...(fish2?.rewards || [])]}
        />
      ) : phase === 'bite' ? (
        <button data-testid="fishing-reel" onClick={reel} className="bg-amber-500 text-slate-900 py-3 rounded-xl font-bold active:scale-95 shadow-lg animate-pulse">
          引き上げる！
        </button>
      ) : (
        <button data-testid="fishing-cast" onClick={cast} disabled={phase !== 'idle'} className="bg-sky-600 text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg disabled:opacity-50">
          {phase === 'idle' ? '竿を投げる' : '待機中…'}
        </button>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 的当て
// ---------------------------------------------------------------------------
const TargetGame = ({ state, onResolve }) => {
  // 強化版「精密射撃」（target_pro）は、ど真ん中のさらに中心に「真芯」がある
  const isPro = state.type === 'target_pro';
  const bullseyeMult = getLevelValue(state.values, state.level, 2);
  const coreMult = getLevelValue(state.effectValues, state.level, 8);
  const aimFn = isPro ? getPrecisionAimPosition : getAimPosition;
  const [aim, setAim] = useState({ x: 0.8, y: -0.6 });
  const [shot, setShot] = useState(null); // { x, y, result }
  const aimRef = useRef(aim);
  const startRef = useRef(null);

  useEffect(() => {
    if (shot) return undefined;
    let raf;
    const tick = (now) => {
      if (startRef.current === null) startRef.current = now;
      const p = aimFn(now - startRef.current);
      aimRef.current = p;
      setAim(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot]);

  const fire = () => {
    if (shot) return;
    const { x, y } = aimRef.current;
    const d = Math.hypot(x, y);
    const raw = isPro ? getPrecisionTargetResult(d, bullseyeMult, coreMult) : getTargetResult(d, bullseyeMult);
    // 二つ名「スナイパー」: 中心（ど真ん中・真芯）に当てたときの効果アップ
    const boost = state.bonus?.targetCenterBoost || 1;
    const isCenter = raw.id === 'bullseye' || raw.id === 'core';
    const result = isCenter && boost > 1 ? { ...raw, rewards: boostRewards(raw.rewards, boost), boosted: true } : raw;
    setShot({ x, y, result });
    onResolve(result.rewards, { result: result.id, distance: Math.round(Math.hypot(x, y) * 100) / 100 });
  };

  const pos = shot || aim;
  // 的の半径 = コンテナの 40%（-1.1〜1.1 の照準座標がはみ出さないように）
  const toPct = (v) => 50 + v * 40;

  return (
    <div className="flex flex-col gap-4">
      <div
        className="relative mx-auto w-80 aspect-square max-w-full rounded-xl border-2 border-amber-900/60 overflow-hidden select-none art-target"
        onPointerDown={fire}
        style={sceneBg('bg_table', { touchAction: 'manipulation' })}
      >
        {[
          { r: 1, cls: 'bg-slate-200' },
          { r: 0.65, cls: 'bg-sky-500' },
          { r: 0.35, cls: 'bg-red-500' },
          { r: 0.12, cls: 'bg-amber-300' },
          ...(isPro ? [{ r: TARGET_CORE_RADIUS, cls: 'bg-fuchsia-500' }] : []),
        ].map(({ r, cls }) => (
          <div
            key={r}
            className={`absolute rounded-full ${cls}`}
            data-ring={r}
            style={{ width: `${r * 80}%`, height: `${r * 80}%`, left: `${50 - r * 40}%`, top: `${50 - r * 40}%` }}
          />
        ))}
        <TaiyakiImg n={isPro ? 34 : 1} className="absolute w-[14%] h-[14%] left-[43%] top-[43%] opacity-90" />
        <div
          className="absolute pointer-events-none"
          style={{ left: `${toPct(pos.x)}%`, top: `${toPct(pos.y)}%`, transform: 'translate(-50%, -50%)' }}
        >
          {shot ? (
            <div className="w-4 h-4 rounded-full bg-slate-950 border-2 border-white shadow" />
          ) : (
            <span className="material-icons-round text-4xl text-emerald-400 drop-shadow">add_circle_outline</span>
          )}
        </div>
      </div>
      {shot ? (
        <ResultBox title={shot.result.name} titleClass={shot.result.color} note={shot.result.boosted ? 'スナイパー：効果アップ！' : undefined} rewards={shot.result.rewards} />
      ) : (
        <button data-testid="target-fire" onClick={fire} className="bg-red-500 text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg">
          撃つ！
        </button>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 連打
// ---------------------------------------------------------------------------
const MashGame = ({ state, onResolve }) => {
  const perTap = getLevelValue(state.values, state.level, 0.2);
  // 二つ名「連打の」: 結果の良い効果アップ（制限時間などのルールは変えない）
  const boost = state.bonus?.rewardBoost || 1;
  // ready → countdown → playing → done
  const [phase, setPhase] = useState('ready');
  const [count, setCount] = useState(3);
  const [taps, setTaps] = useState(0);
  const [remaining, setRemaining] = useState(MASH_DURATION_MS);
  const [rewards, setRewards] = useState(null);
  const tapsRef = useRef(0);
  const onResolveRef = useRef(onResolve);
  useEffect(() => { onResolveRef.current = onResolve; }, [onResolve]);

  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    const id = setTimeout(() => {
      if (count <= 0) setPhase('playing');
      else setCount(c => c - 1);
    }, count <= 0 ? 300 : 700);
    return () => clearTimeout(id);
  }, [phase, count]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const start = performance.now();
    const id = setInterval(() => {
      const left = Math.max(0, MASH_DURATION_MS - (performance.now() - start));
      setRemaining(left);
      if (left <= 0) {
        clearInterval(id);
        const total = tapsRef.current;
        const r = boostRewards(getMashRewards(total, perTap), boost);
        setRewards(r);
        setPhase('done');
        onResolveRef.current(r, { taps: total });
      }
    }, 50);
    return () => clearInterval(id);
  }, [phase, perTap, boost]);

  const tap = (e) => {
    e.preventDefault();
    if (phase !== 'playing') return;
    tapsRef.current += 1;
    setTaps(tapsRef.current);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between items-end px-1">
        <div>
          <div className="text-xs text-slate-400">連打数</div>
          <div className="text-4xl font-black text-amber-300" data-testid="mash-count">{taps}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">残り</div>
          <div className="text-2xl font-bold text-white">{(remaining / 1000).toFixed(1)}秒</div>
        </div>
      </div>
      <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
        <div className="h-full bg-amber-400" style={{ width: `${(remaining / MASH_DURATION_MS) * 100}%` }} />
      </div>
      <MashTaiyaki taps={taps} active={phase === 'playing'} n={14} />
      <p className="text-[11px] text-slate-400 text-center">
        {taps < MASH_FAIL_THRESHOLD
          ? `${MASH_FAIL_THRESHOLD}回未満は代償あり！`
          : `コンボ +${Math.floor(taps * perTap + 1e-9)}`}（{MASH_ENERGY_THRESHOLD}回でエネルギー+3／{MASH_MULT_THRESHOLD}回で倍率×2）
      </p>
      {phase === 'done' && rewards ? (
        <ResultBox title={`${taps}回連打！`} note={boost > 1 ? '連打の：効果アップ！' : undefined} rewards={rewards} />
      ) : phase === 'ready' ? (
        <button data-testid="mash-start" onClick={() => setPhase('countdown')} className="bg-primary text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg">
          スタート
        </button>
      ) : (
        <button
          data-testid="mash-button"
          onPointerDown={tap}
          disabled={phase !== 'playing'}
          className="h-32 rounded-2xl font-black text-3xl text-white bg-gradient-to-b from-rose-500 to-rose-700 border-4 border-rose-300/60 shadow-lg active:scale-95 disabled:opacity-60 select-none"
          style={{ touchAction: 'manipulation' }}
        >
          {phase === 'countdown' ? (count > 0 ? count : 'GO!') : '連打！'}
        </button>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// サイコロ
// ---------------------------------------------------------------------------
const DiceGame = ({ state, onResolve }) => {
  const maxRerolls = getLevelValue(state.values, state.level, 0);
  const [face, setFace] = useState(null);
  const [rolling, setRolling] = useState(false);
  const [rerollsLeft, setRerollsLeft] = useState(maxRerolls);
  const [confirmed, setConfirmed] = useState(false);
  const timersRef = useRef([]);

  useEffect(() => () => timersRef.current.forEach(clearInterval), []);

  // 二つ名「賽振り」: 良い目の効果アップ（目の出方・代償は変えない）
  const rewardsFor = (f) => boostRewards(getDiceRewards(f), state.bonus?.rewardBoost || 1);
  const finalize = (f) => {
    setConfirmed(true);
    onResolve(rewardsFor(f), { face: f });
  };

  const roll = () => {
    if (rolling || confirmed) return;
    const isReroll = face !== null;
    if (isReroll) setRerollsLeft(n => n - 1);
    setRolling(true);
    const result = rollDie();
    let ticks = 0;
    const id = setInterval(() => {
      ticks += 1;
      if (ticks >= 10) {
        clearInterval(id);
        setFace(result);
        setRolling(false);
        // 振り直しが残っていなければ、その場で確定
        if ((isReroll ? rerollsLeft - 1 : rerollsLeft) <= 0) finalize(result);
      } else {
        setFace(rollDie());
      }
    }, 70);
    timersRef.current.push(id);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center py-12 rounded-xl border-2 border-amber-900/60" style={sceneBg('bg_table')}>
        <div data-testid="dice-face" data-face={face || ''}>
          <DieFace face={face} rolling={rolling} size={104} />
        </div>
        {!rolling && face && <div className="text-sm text-white mt-2 font-bold px-3 rounded-full bg-black/45">{face}の目</div>}
      </div>
      <div className="grid grid-cols-3 gap-1 text-[11px]">
        {[1, 2, 3, 4, 5, 6].map(n => (
          <div key={n} className={`rounded px-1 py-1 text-center border ${!rolling && face === n ? 'border-amber-300 bg-amber-500/20 text-amber-200' : 'border-white/5 bg-slate-900/50 text-slate-400'}`}>
            {n}: {DICE_FACES[n].label}
          </div>
        ))}
      </div>
      {confirmed ? (
        <ResultBox title={`${face}の目！`} note={(state.bonus?.rewardBoost || 1) > 1 ? '賽振り：良い効果アップ！' : undefined} rewards={rewardsFor(face)} />
      ) : face === null ? (
        <button data-testid="dice-roll" onClick={roll} disabled={rolling} className="bg-primary text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg disabled:opacity-50">
          {rolling ? '…' : 'サイコロを振る'}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <button data-testid="dice-confirm" onClick={() => finalize(face)} disabled={rolling} className="bg-primary text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg disabled:opacity-50">
            この目で決定
          </button>
          <button data-testid="dice-reroll" onClick={roll} disabled={rolling || rerollsLeft <= 0} className="bg-slate-700 text-white py-3 rounded-xl font-bold active:scale-95 disabled:opacity-50">
            振り直す（残り{rerollsLeft}）
          </button>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------

const GAMES = {
  janken: JankenGame,
  fishing: FishingGame,
  target: TargetGame,
  mash: MashGame,
  dice: DiceGame,
  target_pro: TargetGame,
  fishing_big: BigFishingGame,
  demon: DemonGame,
  mash_duo: DuoMashGame,
  dice_duo: DoubleDiceGame,
  highlow: HighLowGame,
  running: RunningGame,
};

const MinigameModal = ({ state, onResolve, onEvent, onClose }) => {
  if (!state) return null;
  const Game = GAMES[state.type];
  if (!Game) return null;
  return (
    <div className="fixed inset-0 z-[320] bg-black/80 backdrop-blur-sm flex items-center justify-center p-1">
      <TaiyakiPanel className="w-full max-w-xl min-h-[min(88dvh,52rem)] flex flex-col" testId={`minigame-${state.type}`}>
        <NorenTitle
          icon={TAIYAKI_ICON_BY_TOKEN_ID[`minigame_${state.type}`] ? (
            <TaiyakiImg n={TAIYAKI_ICON_BY_TOKEN_ID[`minigame_${state.type}`]} className="w-11 h-11 shrink-0" />
          ) : null}
        >
          {state.tokenName || TITLES[state.type]}
        </NorenTitle>
        <div className="taiyaki-panel-scroll px-1 flex-1 flex flex-col justify-center">
          <Game state={state} onResolve={onResolve} onEvent={onEvent} />
          {state.resolved && (
            <button data-testid="minigame-close" onClick={onClose} className="w-full mt-4 bg-gradient-to-b from-amber-500 to-orange-600 border-2 border-amber-200/70 text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg">
              閉じる
            </button>
          )}
        </div>
      </TaiyakiPanel>
    </div>
  );
};

export default MinigameModal;
