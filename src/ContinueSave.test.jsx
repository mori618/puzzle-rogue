/**
 * タイトル画面の「続きから」のテスト
 * デッキを選んで始めたランだけをセーブし、空のデッキの状態を途中データとして扱わない。
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, screen, fireEvent, act, cleanup } from '@testing-library/react';
vi.mock('./utils/SoundManager', () => {
  const m = new Proxy({}, { get: (t, k) => (t[k] ??= vi.fn()) });
  return { default: m, soundManager: m };
});
import App from './App';
import { useGameState } from './hooks/useGameState.js';
import { SAVE_KEY } from './constants/gameConstants.js';
import { isUnstartedSave } from './utils/saveData.js';

// 直す前の版が、初回起動の直後に保存していた内容
const EMPTY_FIRST_SAVE = {
  turn: 1, cycleTotalCombo: 0, target: 100, goalReached: false, stars: 10,
  tokens: [null, null, null, null, null, null],
  totalPurchases: 0, totalStarsSpent: 0, isGameOver: false, currentRunTotalCombo: 0,
  tokenSlotExpansionCount: 0,
  currentRunStats: { currentPlays: 0, currentClears: 0, tokensSold: 0, maxComboMultiplier: 1 },
  board: null,
};
const readSave = () => JSON.parse(localStorage.getItem(SAVE_KEY));
const open = () => { render(<App />); act(() => { vi.advanceTimersByTime(100); }); };
const reopen = () => { cleanup(); open(); };
const button = (name) => screen.queryByRole('button', { name });
const pickDeck = () => {
  fireEvent.click(document.querySelector('[data-deck="solid"]'));
  act(() => { vi.advanceTimersByTime(1000); });
};

describe('タイトル画面の「続きから」', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('初めて開いたときは出ず、セーブも作らない', () => {
    open();
    expect(button(/続きから/)).toBeNull();
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
    reopen();
    expect(button(/続きから/)).toBeNull();
  });

  it('デッキを選ばずに戻っても出ない。中断データが消える注意も出ない', () => {
    open();
    fireEvent.click(button(/GAME START/));
    expect(screen.queryByText(/中断中のプレイデータは消えます/)).toBeNull();
    fireEvent.click(button('タイトルへ戻る'));
    expect(button(/続きから/)).toBeNull();
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  });

  it('デッキを選ぶとセーブされ、開き直しても同じデッキで続けられる', () => {
    open();
    fireEvent.click(button(/GAME START/));
    pickDeck();
    const ids = readSave().tokens.map((t) => t.instanceId);
    expect(ids).toHaveLength(2);
    reopen();
    fireEvent.click(button(/続きから/));
    act(() => { vi.advanceTimersByTime(100); });
    expect(readSave().tokens.map((t) => t.instanceId)).toEqual(ids);
  });

  it('途中データがあるとき、デッキ選択から戻ってもそのまま残る', () => {
    open();
    fireEvent.click(button(/GAME START/));
    pickDeck();
    const ids = readSave().tokens.map((t) => t.instanceId);
    reopen();
    fireEvent.click(button(/初めから/));
    fireEvent.click(button('タイトルへ戻る'));
    expect(button(/続きから/)).not.toBeNull();
    expect(readSave().tokens.map((t) => t.instanceId)).toEqual(ids);
  });

  it('直す前の版が残した空のセーブでは出ない', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(EMPTY_FIRST_SAVE));
    open();
    expect(button(/続きから/)).toBeNull();
  });

  it('ゲームオーバーからリトライを押しただけでは、空のセーブを作らない', () => {
    const { result } = renderHook(() => useGameState());
    act(() => result.current.handleStartOptionSelection('solid'));
    expect(readSave().tokens).toHaveLength(2);
    act(() => result.current.setIsGameOver(true));
    act(() => result.current.handleGiveUp());
    expect(result.current.hasSaveData).toBe(false);
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  });

  it('練習モードだけ遊んで戻っても出ない', () => {
    open();
    fireEvent.click(button(/練習モード/));
    act(() => { vi.advanceTimersByTime(100); });
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  });
});

describe('isUnstartedSave', () => {
  it('空のデッキで何もしていないセーブだけを対象にする', () => {
    expect(isUnstartedSave(EMPTY_FIRST_SAVE)).toBe(true);
    // リトライのデッキ選択中に保存されていた内容
    expect(isUnstartedSave({ ...EMPTY_FIRST_SAVE, tokens: [], target: 8 })).toBe(true);
    expect(isUnstartedSave(null)).toBe(false);
  });

  it.each([
    ['トークンを持っている', { tokens: [{ id: 'x' }] }],
    ['手番が進んでいる', { turn: 2 }],
    ['コンボを出している', { currentRunTotalCombo: 5 }],
    ['買い物をしている', { totalPurchases: 1 }],
    ['枠を広げている', { tokenSlotExpansionCount: 1 }],
    ['サイクルを越えている', { currentRunStats: { currentClears: 1 } }],
    ['トークンを全部売っている', { tokens: [], currentRunStats: { tokensSold: 2 } }],
  ])('%s なら途中データとして残す', (_, diff) => {
    expect(isUnstartedSave({ ...EMPTY_FIRST_SAVE, ...diff })).toBe(false);
  });
});
