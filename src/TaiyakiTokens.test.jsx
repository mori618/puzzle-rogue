import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PuzzleEngine } from './engine/PuzzleEngine.js';
import { ALL_TOKEN_BASES } from './constants/tokens.js';
import { getTokenIconImage, TAIYAKI_ICON_BY_TOKEN_ID, TAIYAKI_MAX_PARTS } from './constants/taiyaki.js';
import { isPlayToken } from './utils/tokenUtils.js';

class MockAudioContext {
  createOscillator() { return { connect: () => {}, start: () => {}, stop: () => {}, frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} } }; }
  createGain() { return { connect: () => {}, gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} } }; }
  destination = {};
  close() {}
  state = 'suspended';
  resume() { return Promise.resolve(); }
}
global.AudioContext = MockAudioContext;
window.AudioContext = MockAudioContext;

const COLORS = ['fire', 'water', 'wood', 'light', 'dark', 'heart'];

describe('たい焼きドロップ', () => {
  let engine;
  let onTurnEnd;

  // 揃わない盤面にしてから、指定位置にたい焼きパーツを置く
  const setupBoard = (parts) => {
    for (let r = 0; r < engine.rows; r++) {
      for (let c = 0; c < engine.cols; c++) {
        const o = engine.state[r][c];
        o.type = COLORS[(r * 2 + c) % 6];
        o.isBomb = o.isRepeat = o.isStar = o.isRainbow = o.isEnhanced = false;
      }
    }
    parts.forEach(([r, c, part]) => engine._turnIntoTaiyaki(engine.state[r][c], part));
  };

  const runTurn = async () => {
    const p = engine.process();
    await vi.advanceTimersByTimeAsync(20000);
    await p;
    return onTurnEnd.mock.calls.at(-1);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    onTurnEnd = vi.fn();
    engine = new PuzzleEngine(container, document.createElement('div'), document.createElement('div'), {
      rows: 5, cols: 6, timeLimit: 5000, minMatchLength: 3,
      onTurnEnd, onCombo: vi.fn(), totalMoveTimeRef: { current: 0 },
    });
    container.getBoundingClientRect = () => ({ width: 300, height: 300, left: 0, top: 0 });
    engine.init();
    engine.noSkyfall = true;
  });

  afterEach(() => {
    vi.clearAllTimers();
    document.body.innerHTML = '';
  });

  it('頭→胴→胴→しっぽを横に並べると焼き上がり、コンボ+7', async () => {
    setupBoard([[2, 0, 'head'], [2, 1, 'body'], [2, 2, 'body'], [2, 3, 'tail']]);
    const call = await runTurn();
    expect(call[10].taiyaki.bakes).toBe(1);
    expect(call[10].taiyaki.bodies).toBe(2);
    expect(call[0]).toBeGreaterThanOrEqual(7);
    expect(engine.countTaiyakiParts()).toBe(0);
  });

  it('胴がない・逆向き・縦向きは、振り向きなしでは焼き上がらない', async () => {
    setupBoard([
      [0, 0, 'head'], [0, 1, 'tail'],                 // 胴なし
      [1, 0, 'tail'], [1, 1, 'body'], [1, 2, 'head'], // 逆向き
      [2, 5, 'head'], [3, 5, 'body'], [4, 5, 'tail'], // 縦
    ]);
    const call = await runTurn();
    expect(call[10].taiyaki.bakes).toBe(0);
    expect(engine.countTaiyakiParts()).toBe(8);
  });

  it('振り向き（allowTurn）で逆向き・縦向きも焼き上がる', async () => {
    engine.setTaiyakiConfig({ allowTurn: true });
    setupBoard([
      [1, 0, 'tail'], [1, 1, 'body'], [1, 2, 'head'],
      [2, 5, 'head'], [3, 5, 'body'], [4, 5, 'tail'],
    ]);
    const call = await runTurn();
    expect(call[10].taiyaki.bakes).toBe(2);
  });

  it('ぺちゃんこ: 最下段の焼き上がりは倍率がかかる / にっこり: スターが入る', async () => {
    engine.setTaiyakiConfig({ bottomMult: 2, starsPerBake: 3 });
    setupBoard([[4, 1, 'head'], [4, 2, 'body'], [4, 3, 'tail']]);
    const call = await runTurn();
    expect(call[0]).toBeGreaterThanOrEqual(10); // (3+2)×2
    expect(call[10].taiyaki.stars).toBe(3);
  });

  it('しょんぼり: 残ったパーツ1つにつきコンボ加算', async () => {
    engine.setTaiyakiConfig({ leftoverCombo: 2 });
    setupBoard([[0, 0, 'head'], [3, 3, 'tail']]);
    const call = await runTurn();
    expect(call[0]).toBeGreaterThanOrEqual(4);
  });

  it('パーツは色の変換や盤面保存で壊れない', () => {
    setupBoard([[0, 0, 'head']]);
    engine.convertColor('taiyaki', 'fire');
    engine.changeBoardColors(['fire', 'water']);
    expect(engine.state[0][0].isTaiyaki).toBe(true);
    const saved = engine.getState();
    expect(saved[0][0]).toMatchObject({ isTaiyaki: true, taiyakiPart: 'head' });
  });

  it('spawnTaiyakiParts / eatTaiyakiParts', async () => {
    setupBoard([]);
    expect(engine.spawnTaiyakiParts(['head', 'body', 'tail', 'head'])).toBe(4);
    expect(engine.countTaiyakiParts('head')).toBe(2);
    const p = engine.eatTaiyakiParts('head');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await p).toBe(2);
    expect(engine.countTaiyakiParts('head')).toBe(0);
  });

  it('かじる派: "all" で頭・胴・しっぽをすべて食べる', async () => {
    setupBoard([]);
    engine.spawnTaiyakiParts(['head', 'body', 'body', 'tail']);
    const p = engine.eatTaiyakiParts('all');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await p).toBe(4);
    expect(engine.countTaiyakiParts()).toBe(0);
  });

  it('共通: パズルのあとに確率で頭・胴・しっぽ1セットが出てくる', async () => {
    engine.setTaiyakiConfig({ setChance: 1 });
    setupBoard([]);
    await runTurn();
    expect(engine.countTaiyakiParts('head')).toBe(1);
    expect(engine.countTaiyakiParts('body')).toBe(1);
    expect(engine.countTaiyakiParts('tail')).toBe(1);
  });

  it('共通: 盤面にパーツが上限以上あると新しく出てこない', async () => {
    engine.setTaiyakiConfig({ setChance: 1 });
    const parts = [];
    for (let i = 0; i < TAIYAKI_MAX_PARTS; i++) parts.push([Math.floor(i / 6), i % 6, 'body']);
    setupBoard(parts);
    await runTurn();
    expect(engine.countTaiyakiParts()).toBe(TAIYAKI_MAX_PARTS);
  });

  it('よだれ抹茶: 風を5個以上消すと確定でセットが出る', async () => {
    engine.setTaiyakiConfig({ setChance: 0, woodBody: { need: 5, count: 2 } });
    setupBoard([]);
    await engine._taiyakiTurnEnd([{ color: 'wood', length: 5 }]);
    expect(engine.countTaiyakiParts()).toBe(6);
  });

  it('半分こ: おかわりで焼き上がりのコンボが2倍 / 振り向きLv3: +2', async () => {
    engine.setTaiyakiConfig({ doubleChance: 1, bakeBonus: 2 });
    setupBoard([[2, 0, 'head'], [2, 1, 'body'], [2, 2, 'tail']]);
    const call = await runTurn();
    expect(call[10].taiyaki.bakes).toBe(1);
    expect(call[0]).toBeGreaterThanOrEqual(14); // (3+2+2)×2
  });

  it('キラキラ: 確率0なら強化されない', async () => {
    engine.setTaiyakiConfig({ enhanceNeighbors: 0.0001 });
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    setupBoard([[2, 0, 'head'], [2, 1, 'body'], [2, 2, 'tail']]);
    await runTurn();
    rnd.mockRestore();
    const enhanced = engine.state.flat().filter(o => o && o.isEnhanced).length;
    expect(enhanced).toBe(0);
  });
});

describe('たい焼きアイコン', () => {
  it('【遊び】20種とたい焼きシリーズ10種がたい焼き画像アイコンを持つ', () => {
    const play = ALL_TOKEN_BASES.filter(t => (t.desc || '').includes('【遊び】'));
    expect(play.length).toBe(30);
    play.forEach(t => {
      expect(getTokenIconImage(t), t.id).toMatch(/taiyaki\/t\d+\.webp$/);
      expect(isPlayToken(t), t.id).toBe(true);
    });
    Object.keys(TAIYAKI_ICON_BY_TOKEN_ID).forEach(id => {
      expect(ALL_TOKEN_BASES.some(t => t.id === id), id).toBe(true);
    });
  });
});
