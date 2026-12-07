// デバッグ画面（URLに ?debug を付けたときだけ開ける）
// ゲーム本体の状態には一切触れず、ミニゲームを単独で起動して動きを確認する。
import React, { useMemo, useState } from 'react';
import MinigameModal from './MinigameModal.jsx';
import { ALL_TOKEN_BASES } from './constants/tokens.js';
import { describeRewards } from './utils/minigames.js';

const MINIGAME_ACTIONS = [
  'minigame_janken', 'minigame_fishing', 'minigame_fishing_big', 'minigame_target', 'minigame_target_pro',
  'minigame_mash', 'minigame_mash_duo', 'minigame_dice', 'minigame_dice_duo',
  'minigame_demon', 'minigame_highlow', 'minigame_running',
];

const DebugScreen = ({ onClose }) => {
  const bases = useMemo(
    () => MINIGAME_ACTIONS.map(a => ALL_TOKEN_BASES.find(t => t.action === a)).filter(Boolean),
    [],
  );
  const [level, setLevel] = useState(1);
  const [boost, setBoost] = useState(1);
  const [state, setState] = useState(null);
  const [runId, setRunId] = useState(0);
  const [log, setLog] = useState([]);

  const launch = (base) => {
    setRunId(n => n + 1);
    setState({
      type: base.action.replace('minigame_', ''),
      bonus: { fishDoubleChance: 0, targetCenterBoost: 1, jankenWinStars: 0, rewardBoost: boost },
      level,
      values: base.values,
      effectValues: base.effectValues,
      tokenName: base.name,
      tokenInstanceId: `debug-${base.id}`,
      resolved: false,
    });
  };

  const onResolve = (rewards = [], info = {}) => {
    setLog(l => [
      { name: state?.tokenName, text: describeRewards(rewards), info: JSON.stringify(info) },
      ...l,
    ].slice(0, 30));
    setState(prev => (prev ? { ...prev, resolved: true } : prev));
  };

  return (
    <div className="fixed inset-0 z-[300] bg-slate-950 text-slate-100 overflow-y-auto" data-testid="debug-screen">
      <div className="max-w-lg mx-auto p-4 space-y-5">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-black text-amber-300">デバッグ</h1>
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-700 text-sm font-bold active:scale-95">
            閉じる
          </button>
        </header>

        <section className="rounded-xl bg-slate-900 border border-white/10 p-4 space-y-4">
          <h2 className="text-sm font-bold text-slate-300">遊びトークンの設定</h2>
          <label className="block text-sm">
            レベル: <span className="font-black text-amber-300">{level}</span>
            <input type="range" min={1} max={3} value={level} onChange={e => setLevel(Number(e.target.value))} className="w-full" />
          </label>
          <label className="block text-sm">
            報酬ブースト（二つ名の効果）: <span className="font-black text-amber-300">x{boost}</span>
            <input type="range" min={1} max={3} step={0.5} value={boost} onChange={e => setBoost(Number(e.target.value))} className="w-full" />
          </label>
          <p className="text-[11px] text-slate-400">結果はゲーム本体には反映されません。何度でも試せます。</p>
        </section>

        <section className="rounded-xl bg-slate-900 border border-white/10 p-4">
          <h2 className="text-sm font-bold text-slate-300 mb-3">ミニゲームを起動</h2>
          <div className="grid grid-cols-2 gap-2">
            {bases.map(b => (
              <button
                key={b.id}
                onClick={() => launch(b)}
                data-testid={`debug-launch-${b.action}`}
                className="py-3 rounded-lg bg-gradient-to-b from-amber-500 to-orange-600 text-white text-sm font-bold active:scale-95"
              >
                {b.name}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-xl bg-slate-900 border border-white/10 p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-slate-300">結果ログ</h2>
            {log.length > 0 && (
              <button onClick={() => setLog([])} className="text-xs text-slate-400 underline">消す</button>
            )}
          </div>
          {log.length === 0 ? (
            <p className="text-xs text-slate-500">まだありません</p>
          ) : (
            <ul className="space-y-2">
              {log.map((l, i) => (
                <li key={i} className="text-xs border-b border-white/5 pb-2">
                  <div className="font-bold text-amber-200">{l.name}</div>
                  <div className="text-slate-200">{l.text || '（効果なし）'}</div>
                  <div className="text-slate-500 break-all">{l.info}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {state && (
        <MinigameModal
          key={runId}
          state={state}
          onResolve={onResolve}
          onEvent={() => {}}
          onClose={() => setState(null)}
        />
      )}
    </div>
  );
};

export default DebugScreen;
