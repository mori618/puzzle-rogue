// リファクタリング後の App.jsx
import React from "react";
import TokenTags from "./TokenTags";
import TurnBreakdownPanel from "./TurnBreakdownPanel";
import ShopScreen from "./ShopScreen";
import TitleScreen from "./TitleScreen";
import PauseScreen from "./PauseScreen";
import HelpScreen from "./HelpScreen";
import StatsScreen from "./StatsScreen";
import CreditsScreen from "./CreditsScreen";
import SettingsScreen from "./SettingsScreen";
import StartOptionScreen from "./StartOptionScreen";
import TokenEncyclopediaScreen from "./TokenEncyclopediaScreen";
import UIPreviewScreen from "./UIPreviewScreen";
import DebugScreen from "./DebugScreen";
import { isDebugMode } from "./utils/debugMode";
import TitleEncyclopediaScreen from "./TitleEncyclopediaScreen";
import TitleInfoPanel, { EquippedTitleChip } from "./TitleInfoPanel";
import PlayLogPanel from "./PlayLogPanel";
import { TurnCycleInfo } from "./GameHud";
import { getAttributeArc } from "./utils/hudUtils.js";
import MinigameModal from "./MinigameModal";
import TaiyakiImg from './TaiyakiImg.jsx';
import { TaiyakiPanel, NorenTitle } from './TaiyakiFrame.jsx';
import { taiyakiUi } from './constants/taiyaki.js';
import playLog from "./utils/playLogger";
import { loadTitleState, isTitleSealedActive } from "./utils/titleManager";
import { ALL_TOKEN_BASES } from './constants/tokens.js';
import { MAX_COMBO, MAX_TARGET, SAVE_KEY, INITIAL_TOKEN_SLOTS, getMaxTokenSlotExpansions } from './constants/gameConstants.js';
import { formatJapaneseNumber } from './utils/numberUtils.js';
import { describeRewards } from './utils/minigames.js';
import { resolveCopiedToken } from './utils/effectiveTokens.js';
import soundManager from './utils/SoundManager';
import { SE_IDS } from './constants/sounds';
import { getEffectiveCost, getTokenDescription } from './utils/tokenUtils';
import { useGameState } from "./hooks/useGameState";
import { useTokenReorder } from "./hooks/useTokenReorder";
import { safeRemoveItem } from "./utils/safeStorage.js";

const App = () => {
  const gameState = useGameState();

  // JSX 内で使用するすべての状態や関数を展開
  const {
    isLoaded,
    hasSaveData,
    setHasSaveData,
    tokens,
    gambleState,
    pickGambleChest,
    startGambleDoubleUp,
    closeGamble,
    minigameState,
    resolveMinigame,
    handleMinigameEvent,
    closeMinigame,
    isGameOver,
    setIsGameOver,
    target,
    goalReached,
    shopItems,
    turn,
    displayTurn,
    freeRerolls,
    cycleTotalCombo,
    effectiveRerollPrice,
    creditLimit,
    isInDebt,
    stars,
    activeBuffs,
    lastTurnCombo,
    lastTurnBreakdown,
    lastErasedColorCounts,
    showLastTurnConditions,
    pendingShopItem,
    setPendingShopItem,
    showTitle, setShowTitle,
    showHelp, setShowHelp,
    showPause, setShowPause,
    showSettings, setShowSettings,
    showShop, setShowShop,
    showStats, setShowStats,
    showCredits, setShowCredits,
    showStartOption, setShowStartOption,
    showEncyclopedia, setShowEncyclopedia,
    settings,
    currentRunTotalCombo,
    currentRunStats,
    triggeredPassives,
    targetPulse,
    starPopups,
    comboPopups,
    currentToast,
    purchasingParticles,
    levelUpTokenId,
    isEndlessMode,
    selectedTokenDetail, setSelectedTokenDetail,
    tokenMoveInput, setTokenMoveInput,
    showGameClear, setShowGameClear,
    isPracticeMode,
    exitPracticeMode,
    practiceTimeLimit, setPracticeTimeLimit,
    isPureMode, setIsPureMode,
    isEnchantShopUnlocked,
    tokenSlotExpansionCount,
    titleSwitchCost,
    payTitleSwitch,
    isAwakeningLevelUpBought,
    showMaxComboWarpDialog, setShowMaxComboWarpDialog,
    
    // ユーティリティ/Ref
    getTokenDynamicInfo,
    getTokenIcon,
    getAttributeBarStyles,
    isBeyondMode, setIsBeyondMode,
    passiveTokenPage, setPassiveTokenPage,
    activeTokenPage, setActiveTokenPage,
    passiveSwipeRef,
    activeSwipeRef,
    getCurseProgress,
    activateSkill,
    
    // Refs
    boardRef,
    timerRef,
    timerTextRef,
    comboRef,
    targetComboRef,
    
    // 計算値
    maxTurns,
    effectiveTarget,
    rows,
    cols,
    
    // 関数
    handleSettingsChange,
    notify,
    startNextCycle,
    skipTurns,
    handleStartOptionSelection,
    handleGiveUp,
    purifyCurse,
    sellToken,
    buyItem,
    buyAwakeningItem,
    moveToken,
    handleChoice,
    handleStartPractice,
    openShop,
    refreshShop,
    getTokenSlotExpandPrice,
  } = gameState;

  const [showSlotExpandConfirm, setShowSlotExpandConfirm] = React.useState(false);
  const [sellConfirmToken, setSellConfirmToken] = React.useState(null); // 売却確認ダイアログ対象
  const [showUIPreview, setShowUIPreview] = React.useState(false);
  const [showDebug, setShowDebug] = React.useState(false);
  const debugMode = React.useMemo(() => isDebugMode(), []);
  // ゲームプレイ中の二つ名表示・切り替え
  const [equippedTitle, setEquippedTitle] = React.useState(() => loadTitleState().equippedTitle);
  const [showTitleInfo, setShowTitleInfo] = React.useState(false);
  const [showTitleSwitcher, setShowTitleSwitcher] = React.useState(false);
  // タイトル画面の図鑑で変更された場合に備え、ゲーム画面へ戻る際に再読込
  React.useEffect(() => {
    if (!showTitle) setEquippedTitle(loadTitleState().equippedTitle);
  }, [showTitle]);
  const [showComboDetails, setShowComboDetails] = React.useState(false);
  // 目標達成時のスキップ確認ダイアログを「いいえ」で閉じたかどうか（目標未達に戻ったらリセット）
  const [skipPromptDismissed, setSkipPromptDismissed] = React.useState(false);
  React.useEffect(() => {
    if (!goalReached) setSkipPromptDismissed(false);
  }, [goalReached]);

  // トークン欄の長押しドラッグ並び替え
  const reorderMaxSlots = INITIAL_TOKEN_SLOTS + (tokenSlotExpansionCount || 0);
  const tokenReorder = useTokenReorder({
    // 空きスロットに落とした場合は末尾扱いにし、位置が変わらないときは何もしない
    moveToken: (tok, pos) => {
      const isSkill = tok.type === 'skill';
      const same = tokens.filter(t => t && (isSkill ? t.type === 'skill' : t.type !== 'skill'));
      const curPos = same.findIndex(t => t.instanceId === tok.instanceId) + 1;
      const clamped = Math.max(1, Math.min(pos, same.length));
      if (curPos === clamped) return;
      moveToken(tok, clamped);
    },
    pages: {
      passive: { count: Math.ceil(Math.max(reorderMaxSlots, tokens.filter(t => t && t.type !== 'skill').length) / 5), set: setPassiveTokenPage },
      active: { count: Math.ceil(Math.max(reorderMaxSlots, tokens.filter(t => t && t.type === 'skill').length) / 5), set: setActiveTokenPage },
    },
    onPickUp: () => soundManager.playSE(SE_IDS.DRAG_START),
  });

  // 確認用（このブランチだけ）: ?screen=gameover|clear|shop で画面を開く
  React.useEffect(() => {
    const screen = new URLSearchParams(window.location.search).get("screen");
    if (!screen) return;
    setShowTitle(false);
    if (screen === "gameover") setIsGameOver(true);
    if (screen === "clear") setShowGameClear(true);
    if (screen === "shop") {
      const pick = (type, r) => ALL_TOKEN_BASES.find(b => b.rarity === r && (type === "skill" ? b.type === "skill" : b.type !== "skill" && b.type !== "curse" && !b.isCurse));
      const items = [];
      [1, 2, 3, 4].forEach(r => { const b = pick("passive", r); if (b) items.push({ ...b, level: 1, charge: 0, price: b.price || 10 }); });
      [1, 2, 3].forEach(r => { const b = pick("skill", r); if (b) items.push({ ...b, level: 1, charge: 0, price: b.price || 10 }); });
      gameState.setShopItems(items);
      setShowShop(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (showDebug) {
    return <DebugScreen onClose={() => setShowDebug(false)} />;
  }

  if (showUIPreview) {
    return (
      <UIPreviewScreen onClose={() => setShowUIPreview(false)} />
    );
  }

  if (!isLoaded) {
    return (
      <div className="h-screen w-full bg-slate-900 flex items-center justify-center text-primary font-bold">
        Loading...
      </div>
    );
  }

  if (showHelp) {
    return (
      <HelpScreen onClose={() => setShowHelp(false)} />
    );
  }

  if (showCredits) {
    return (
      <CreditsScreen onClose={() => setShowCredits(false)} />
    );
  }

  if (showSettings) {
    return (
      <SettingsScreen
        settings={settings}
        onSettingsChange={handleSettingsChange}
        onClose={() => setShowSettings(false)}
      />
    );
  }

  if (showStats) {
    return (
      <StatsScreen
        currentRunStats={currentRunStats}
        onClose={() => setShowStats(false)}
      />
    );
  }

  if (showEncyclopedia) {
    return (
      <TokenEncyclopediaScreen onClose={() => setShowEncyclopedia(false)} />
    );
  }

  if (showTitle) {
    return (
      <TitleScreen
        hasSaveData={hasSaveData}
        onContinue={() => {
          setShowTitle(false);
          // if (engineRef.current && savedBoard) engineRef.current.init(savedBoard);
        }}
        onStart={() => {
          // セーブデータの削除はデッキを選んだ時点まで遅らせる（戻るで中断データを残せるように）
          setShowStartOption(true);
          setShowTitle(false);
        }}
        onHelp={() => setShowHelp(true)}
        onStats={() => setShowStats(true)}
        onCredits={() => setShowCredits(true)}
        onSettings={() => setShowSettings(true)}
        onEncyclopedia={() => setShowEncyclopedia(true)}
        onPractice={handleStartPractice}
        onUIPreview={() => setShowUIPreview(true)}
        onDebug={() => setShowDebug(true)}
      />
    );
  }


  return (
    <div className="bg-background-dark font-display text-slate-100 h-[100dvh] overflow-hidden flex justify-center w-full">
      {debugMode && (
        <button
          data-testid="debug-open"
          onClick={() => setShowDebug(true)}
          className="fixed bottom-2 left-2 z-[290] px-3 py-1.5 rounded-lg bg-black/70 border border-amber-300/60 text-amber-300 text-xs font-bold active:scale-95"
        >
          デバッグ
        </button>
      )}
      {/* 並び替え中に指へ追従するトークン */}
      {tokenReorder.drag && (
        <div
          className={`tk-drag-ghost ${tokenReorder.drag.kind === 'active' ? 'tk-drag-ghost-cir' : ''}`}
          style={{ left: tokenReorder.drag.x, top: tokenReorder.drag.y }}
          aria-hidden="true"
        >
          <span className="material-icons-round">{getTokenIcon(tokenReorder.drag.token)}</span>
        </div>
      )}
      {tokenReorder.drag && (
        <div className="tk-reorder-hint" aria-hidden="true">
          置きたい場所で指を離す（端で止めるとページ送り）
        </div>
      )}
      {showStartOption && (
        <StartOptionScreen
          hasSaveData={hasSaveData}
          onSelect={(id) => {
            safeRemoveItem(SAVE_KEY);
            setHasSaveData(false);
            handleStartOptionSelection(id);
          }}
          onBack={() => {
            setShowStartOption(false);
            setShowTitle(true);
          }}
        />
      )}
      {/* Mobile Container */}
      <div className="w-full max-w-md h-full flex flex-col justify-between relative bg-background-dark shadow-2xl overflow-hidden art-battle">
        {/* Abstract Background Pattern */}
        <div className="absolute inset-0 z-0 opacity-20 pointer-events-none">
          <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-primary/30 to-transparent"></div>
          <div className="absolute bottom-0 right-0 w-64 h-64 bg-primary/20 rounded-full blur-3xl transform translate-x-1/2 translate-y-1/2"></div>
        </div>

        {/* 通知バナー：ヘッダーの上に重ねて表示し、目標スコアや盤面を隠さない（タップは下へ素通し） */}
        <div className="absolute top-[calc(6px+env(safe-area-inset-top,0px))] left-3 right-3 z-[200] pointer-events-none flex flex-col items-center">
          {currentToast && (
            <div key={currentToast.id} className="w-full max-w-sm glass-panel border-white/20 px-3 py-2 rounded-2xl flex items-center gap-3 animate-token-toast shadow-2xl bg-slate-900/95 backdrop-blur-xl border-l-4 border-l-primary">
              <div className="relative w-10 h-10 shrink-0 border border-white/10 rounded-xl flex items-center justify-center bg-slate-800 shadow-inner">
                {currentToast.token && (
                  <>
                    <div className="absolute left-0 top-0 bottom-0 w-1 rounded-l-lg z-10" style={getAttributeBarStyles(currentToast.token?.attributes)}></div>
                    <span className={`material-icons-round text-2xl relative z-20 ${currentToast.token?.type === 'curse' || currentToast.token?.isCurse ? 'text-red-500' : 'text-slate-100'}`}>
                      {getTokenIcon(currentToast.token)}
                    </span>
                  </>
                )}
                {!currentToast.token && (
                  <span className="material-icons-round text-primary text-2xl">info</span>
                )}
              </div>
              <div className="flex flex-col flex-1 min-w-0 pr-2 leading-snug">
                {currentToast.token && <span className="text-[13px] font-black text-white truncate drop-shadow-sm uppercase tracking-wider">{currentToast.token?.name}</span>}
                <span className={`${currentToast.token ? 'text-[11px] text-slate-300' : 'text-[13px] text-white'} font-bold leading-tight line-clamp-2`}>
                  {currentToast.actionText}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* --- Top Area Swipe Handler --- */}
        <div
          className="flex-1 min-h-0 flex flex-col gap-2 relative z-30"
        >
          {/* Top Status Bar: 左=メニュー / 中央=ロゴ / 右=★とショップ */}
          <header className="hud-header relative z-10 px-4 pt-[calc(10px+env(safe-area-inset-top,20px))] pb-2 glass-panel border-b border-white/5 shrink-0">
            <button
              type="button"
              onClick={() => { soundManager.playSE(SE_IDS.UI_CLICK); setShowPause(true); }}
              className="hud-menu-btn"
              aria-label="メニューを開く"
            >
              <span className="material-icons-round">menu</span>
            </button>
            <div className="hud-header-center">
              {/* ロゴは飾りのみ（メニューは左のボタンから。誤タップでのポーズを防ぐ） */}
              <div className="hud-logo hud-logo-static" aria-hidden="true">
                <span className="hud-logo-main">PUZZLE</span>
                <span className="hud-logo-sub">{isPracticeMode ? 'PRACTICE' : 'ROGUE-LIKE'}</span>
              </div>
            </div>
            {!isPracticeMode ? (
              <div className="hud-starshop">
                <span className="hud-star">
                  <span className="material-icons-round">star</span>
                  <span className="hud-star-num">{formatJapaneseNumber(stars)}</span>
                  {starPopups.map((p) => (
                    <div key={p.id} className="value-popup text-yellow-300 left-1/2 -top-4 -translate-x-1/2 animate-float-up-fade text-sm">
                      +{formatJapaneseNumber(p.diff)}
                    </div>
                  ))}
                </span>
                <button
                  type="button"
                  onClick={() => { openShop(); setShowShop(true); }}
                  className="hud-shop-btn"
                  aria-label="ショップを開く"
                >
                  <span className="material-icons-round">storefront</span>
                  <span className="hud-shop-label">ショップ</span>
                </button>
              </div>
            ) : (
              <span className="hud-header-spacer" aria-hidden="true" />
            )}
          </header>

          <div className="hud-flex-spacer" aria-hidden="true"></div>
          {/* Main Stats Area */}
          {isPracticeMode ? (
            <section className="relative z-10 px-4 py-1.5 flex-none w-full animate-fade-in h-[9dvh] min-h-[64px] max-h-[80px] flex flex-col justify-center">
              <div className="bg-indigo-900/40 border border-indigo-500/30 p-2.5 rounded-2xl shadow-lg backdrop-blur-md flex flex-col gap-1.5">
                {/* Operation Time Control */}
                <div className="flex items-center justify-between gap-2 overflow-hidden">
                  <div className="flex items-center gap-1.5">
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/20 flex items-center justify-center text-indigo-300">
                      <span className="material-icons-round text-xs">timer</span>
                    </div>
                    <span className="text-[11px] font-black text-indigo-300 uppercase tracking-tighter">操作時間</span>
                  </div>
                  <div className="flex items-center gap-1 bg-black/30 p-0.5 rounded-xl border border-white/5">
                    <button
                      onClick={() => {
                        setPracticeTimeLimit(prev => Math.max(1000, prev - 1000));
                        soundManager.playSE(SE_IDS.UI_CLICK);
                      }}
                      className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center active:scale-90 transition-all border border-white/5"
                    >
                      <span className="material-icons-round text-sm">remove</span>
                    </button>
                    <div className="w-12 flex flex-col items-center">
                      <span className="text-base font-mono font-black text-white leading-none">{(practiceTimeLimit / 1000).toFixed(0)}</span>
                      <span className="text-[10px] font-black text-indigo-400">秒</span>
                    </div>
                    <button
                      onClick={() => {
                        setPracticeTimeLimit(prev => Math.min(60000, prev + 1000));
                        soundManager.playSE(SE_IDS.UI_CLICK);
                      }}
                      className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center active:scale-90 transition-all border border-white/5"
                    >
                      <span className="material-icons-round text-sm">add</span>
                    </button>
                  </div>
                </div>

                {/* Pure Mode Toggle */}
                <div className="flex items-center justify-between gap-2 border-t border-indigo-500/20 pt-1.5 overflow-hidden">
                  <div className="flex items-center gap-1.5">
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/20 flex items-center justify-center text-indigo-300">
                      <span className="material-icons-round text-xs">psychology</span>
                    </div>
                    <span className="text-[11px] font-black text-indigo-300 uppercase tracking-tighter">ピュアモード</span>
                  </div>
                  <button
                    onClick={() => {
                      setIsPureMode(!isPureMode);
                      soundManager.playSE(SE_IDS.UI_CLICK);
                    }}
                    className={`relative w-12 h-6 rounded-full transition-colors duration-300 flex items-center px-0.5 ${isPureMode ? 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.5)]' : 'bg-slate-800 border border-white/10'}`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform duration-300 ${isPureMode ? 'translate-x-6' : 'translate-x-0'}`}></div>
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section className="hud-goal-sec relative z-10 px-4 pt-3 flex-none w-full">
              <div 
                className="hud-goal-card w-full relative cursor-pointer" 
                onClick={() => lastTurnBreakdown && setShowComboDetails(true)}
                title="タップで前の手番の内訳"
              >
                {/* テキスト情報 */}
                <div className="hud-goal-row flex items-baseline gap-1.5 mb-1.5 px-0.5 min-w-0">
                  <span className={`hud-goal-label ${turn === maxTurns && !goalReached ? 'text-red-400' : goalReached ? 'text-green-400' : 'text-slate-400'}`}>
                    {goalReached ? (
                      <><span className="material-icons-round">check_circle</span>目標達成</>
                    ) : turn === maxTurns ? (
                      <><span className="material-icons-round">warning</span>ラストターン</>
                    ) : '目標'}
                  </span>
                  <span ref={targetComboRef} className={`ml-auto flex items-baseline gap-1 min-w-0 ${goalReached ? 'text-green-300' : 'text-white'} ${targetPulse ? 'animate-target-pulse text-yellow-300' : ''}`}>
                    <span className="hud-goal-now">{formatJapaneseNumber(cycleTotalCombo)}</span>
                    <span className="hud-goal-of">/ {formatJapaneseNumber(isBeyondMode ? target : effectiveTarget)}</span>
                  </span>
                  <span className="hud-goal-pct">
                    {Math.floor(Math.min(100, ((cycleTotalCombo / (isBeyondMode ? target : effectiveTarget)) * 100) || 0))}%
                  </span>
                </div>
                
                {/* ゲージ本体 */}
                <div className={`hud-goal-bar h-4 w-full rounded-full border overflow-hidden transition-all duration-300 relative ${turn === maxTurns && !goalReached ? 'bg-red-950/40 border-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.3)] animate-shake-tension' : goalReached ? 'bg-green-950/20 border-green-500/30' : 'bg-slate-800/40 border-white/10 shadow-inner'}`}>
                  {/* 塗りつぶしバー */}
                  <div 
                    className={`h-full transition-all duration-500 ease-out rounded-full relative ${goalReached ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.6)]' : 'bg-gradient-to-r from-orange-600 to-yellow-500'}`}
                    style={{ width: `${Math.min(100, ((cycleTotalCombo / (isBeyondMode ? target : effectiveTarget)) * 100) || 0)}%` }}
                  >
                    {/* 光沢エフェクト */}
                    <div className="absolute top-0 left-0 right-0 h-1/2 bg-white/20 rounded-t-full"></div>
                  </div>
                </div>

                {/* ポップアップ */}
                <div className="absolute right-0 -top-4 w-full h-full pointer-events-none">
                  {comboPopups.map((p) => (
                    <div key={p.id} className="value-popup text-orange-400 absolute right-0 top-0 animate-float-up-fade text-base font-bold drop-shadow-md z-20">
                      +{formatJapaneseNumber(p.diff)}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <div className="hud-flex-spacer" aria-hidden="true"></div>
          {/* Token/Skill Belt */}
          {(() => {
            const TOKENS_PER_PAGE = 5;
            const maxSlots = INITIAL_TOKEN_SLOTS + (tokenSlotExpansionCount || 0);
            const passiveTokens = tokens.filter(t => t && t.type !== 'skill');
            const activeTokens = tokens.filter(t => t && t.type === 'skill');
            const passivePages = Math.ceil(Math.max(maxSlots, passiveTokens.length) / TOKENS_PER_PAGE);
            const activePages = Math.ceil(Math.max(maxSlots, activeTokens.length) / TOKENS_PER_PAGE);
            // スロット1のみ発動するエフェクト定義
            const SLOT1_ONLY_EFFECTS = ['magical_leadership', 'element_lead', 'tyrant_decree'];
            const safePassivePage = Math.min(passiveTokenPage, passivePages - 1);
            const safeActivePage = Math.min(activeTokenPage, activePages - 1);

            return (
              <section className="hud-belt relative z-30 px-4 pt-2.5 flex-none flex flex-col gap-2 w-full">
                {isPracticeMode ? (
                  <div
                    className={`bg-slate-900/40 border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center backdrop-blur-md shadow-inner w-full min-h-[140px] ${lastTurnBreakdown ? 'cursor-pointer' : ''}`}
                    onClick={() => lastTurnBreakdown && setShowComboDetails(true)}
                    title="タップで前の手番の内訳"
                  >
                    <div className="text-[11px] uppercase font-black text-slate-600 tracking-[0.3em] mb-3 flex items-center gap-2">
                      <span className="w-8 h-[1px] bg-slate-800"></span>
                      Practice Best
                      <span className="w-8 h-[1px] bg-slate-800"></span>
                    </div>
                    <div className="flex items-center gap-4 py-2">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 flex items-center justify-center border border-white/10 shadow-inner">
                        <span className="material-icons-round text-3xl text-slate-500">workspace_premium</span>
                      </div>
                      <div className="flex flex-col">
                        <div className="flex items-baseline gap-1">
                          <span className="text-5xl font-black font-mono text-white opacity-80">
                            {formatJapaneseNumber(currentRunStats.maxCombo || 0)}
                          </span>
                          <span className="text-xl font-black text-slate-500 uppercase tracking-tighter italic">コンボ</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Passive Tokens Row（見出しなし。上に二つ名・ターン・サイクルの行） */}
                    <div className="w-full flex flex-col gap-2">
                      <div className="hud-title-row">
                        <EquippedTitleChip equippedTitle={equippedTitle} onClick={() => setShowTitleInfo(true)} className="hud-title-chip" />
                        <TurnCycleInfo
                          displayTurn={displayTurn}
                          maxTurns={maxTurns}
                          isEndlessMode={isEndlessMode}
                          cycle={(currentRunStats?.currentClears || 0) + 1}
                          danger={turn === maxTurns && !goalReached}
                        />
                      </div>
                      <div className="overflow-hidden -mx-1 -my-1 px-1 py-1 tk-row" data-token-row="passive"
                        onTouchStart={e => { passiveSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
                        onTouchEnd={e => {
                          if (!passiveSwipeRef.current) return;
                          if (tokenReorder.isDragging()) { passiveSwipeRef.current = null; return; }
                          const dx = e.changedTouches[0].clientX - passiveSwipeRef.current.x;
                          const dy = e.changedTouches[0].clientY - passiveSwipeRef.current.y;
                          passiveSwipeRef.current = null;
                          if (Math.abs(dx) < 30 || Math.abs(dy) > Math.abs(dx)) return;
                          if (dx < 0) setPassiveTokenPage(p => Math.min(p + 1, passivePages - 1));
                          else setPassiveTokenPage(p => Math.max(p - 1, 0));
                        }}
                        onMouseDown={e => {
                          const startX = e.clientX;
                          const onUp = eu => {
                            window.removeEventListener('mouseup', onUp);
                            const dx = eu.clientX - startX;
                            if (Math.abs(dx) < 30 || tokenReorder.isDragging()) return;
                            if (dx < 0) setPassiveTokenPage(p => Math.min(p + 1, passivePages - 1));
                            else setPassiveTokenPage(p => Math.max(p - 1, 0));
                          };
                          window.addEventListener('mouseup', onUp);
                        }}
                      >
                        <div className="flex transition-transform duration-300 ease-out h-full" style={{ transform: `translateX(-${safePassivePage * 100}%)` }}>
                          {Array.from({ length: passivePages }).map((_, pageIdx) => (
                            <div key={pageIdx} className="grid grid-cols-5 gap-2 flex-shrink-0 w-full">
                              {Array.from({ length: TOKENS_PER_PAGE }).map((_, slotIdx) => {
                                const globalSlot = pageIdx * TOKENS_PER_PAGE + slotIdx;
                                const t = passiveTokens[globalSlot];
                                const isLocked = globalSlot >= maxSlots;
                                const isExpandable = isLocked && globalSlot === maxSlots && (tokenSlotExpansionCount < getMaxTokenSlotExpansions(isBeyondMode));
                                const isSlot1OnlyToken = t && SLOT1_ONLY_EFFECTS.includes(t.effect);
                                const isSlot1Active = isSlot1OnlyToken && globalSlot === 0;
                                const isSlot1Inactive = isSlot1OnlyToken && globalSlot !== 0;
                                let shadowClass = '';
                                let animClass = '';
                                // スロット1のみ発動トークンの枠装飾
                                if (isSlot1Active && !animClass) {
                                  shadowClass = 'tk-slot1';
                                } else if (isSlot1Inactive && !animClass) {
                                  shadowClass = '';
                                }
                                if (t && triggeredPassives.includes(t.instanceId || t.id)) {
                                  animClass = 'token-trigger-pop';
                                  shadowClass = 'tk-triggered';
                                }
                                if (t && !animClass && !isSlot1Active && showLastTurnConditions) {
                                  let conditionMet = false;
                                  switch (t.effect) {
                                    case 'color_count_bonus': {
                                      const countReq = t.params?.count || 0;
                                      const cColor = t.params?.color;
                                      conditionMet = cColor && (lastErasedColorCounts[cColor] || 0) >= countReq;
                                      break;
                                    }
                                    case 'combo_if_ge':
                                      conditionMet = lastTurnCombo >= (t.params?.combo || 0);
                                      break;
                                    case 'combo_if_le':
                                      conditionMet = lastTurnCombo <= (t.params?.combo || 0);
                                      break;
                                    default:
                                      break;
                                  }
                                  if (conditionMet) {
                                    shadowClass = 'tk-cond';
                                  }
                                }
                                return (
                                  <div
                                    key={`passive-p${pageIdx}-${slotIdx}`}
                                    onClick={() => {
                                      if (tokenReorder.consumeClick()) return;
                                      if (isExpandable) {
                                        setShowSlotExpandConfirm(true);
                                      } else if (!isLocked && t) {
                                        setSelectedTokenDetail({ token: t });
                                      }
                                    }}
                                    {...tokenReorder.getSlotProps(t, 'passive', globalSlot, isLocked)}
                                    className={`tk-slot tk-cap ${tokenReorder.drag && tokenReorder.drag.token === t ? 'tk-lifted' : ''} ${tokenReorder.drag?.kind === 'passive' && tokenReorder.drag.overSlot === globalSlot && tokenReorder.drag.fromSlot !== globalSlot ? 'tk-drop-target' : ''} ${animClass} ${shadowClass} ${levelUpTokenId === (t?.instanceId || t?.id) ? 'animate-token-levelup z-50' : ''} ${isSlot1Inactive ? 'opacity-60' : ''} ${
                                      isLocked
                                        ? (isExpandable ? 'tk-add cursor-pointer' : 'tk-empty tk-locked opacity-40 cursor-not-allowed')
                                        : (t
                                            ? `${(t.isCurse || t.type === 'curse') ? 'tk-on tk-curse' : 'tk-on'} cursor-pointer`
                                            : 'tk-empty'
                                          )
                                    }`}
                                  >
                                    {isLocked ? (
                                      <span className="material-icons-round tk-ico">{isExpandable ? 'add' : 'lock'}</span>
                                    ) : t ? (
                                      <>
                                        {/* 属性（左端の色） */}
                                        {!(t.isCurse || t.type === 'curse') && (
                                          <span className="tk-attr-bar" style={getAttributeBarStyles(t?.attributes)} />
                                        )}
                                        {/* カウント蓄積（左から右へ満ちる） */}
                                        {t.isCountPassive && (
                                          <span
                                            className="tk-cap-fill"
                                            style={{ width: `${Math.min(100, ((t.charge || 0) / (t.values?.[(t.level || 1) - 1] || 30)) * 100)}%` }}
                                          />
                                        )}
                                        <span className={`material-icons-round tk-ico ${t?.type === 'curse' || t?.isCurse ? 'text-red-500' : animClass ? 'text-white' : shadowClass === 'tk-cond' ? 'text-green-300' : 'text-slate-300'}`}>
                                          {getTokenIcon(t)}
                                        </span>
                                        <span className="tk-lv">Lv{t.level || 1}</span>
                                        {isSlot1OnlyToken && <span className="tk-badge-one">1</span>}
                                      </>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                      {passivePages > 1 && (
                        <div className="flex justify-center gap-1 mt-1">
                          {Array.from({ length: passivePages }).map((_, i) => (
                            <button key={i} onClick={() => setPassiveTokenPage(i)}
                              className={`h-1 rounded-full transition-all duration-200 ${i === safePassivePage ? 'bg-primary w-3' : 'bg-slate-600 w-1'}`} />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Active Tokens Row（見出しなし） */}
                    <div className="w-full flex flex-col gap-2">
                      <div className="overflow-hidden -mx-1 -my-1 px-1 py-1 tk-row" data-token-row="active"
                        onTouchStart={e => { activeSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
                        onTouchEnd={e => {
                          if (!activeSwipeRef.current) return;
                          if (tokenReorder.isDragging()) { activeSwipeRef.current = null; return; }
                          const dx = e.changedTouches[0].clientX - activeSwipeRef.current.x;
                          const dy = e.changedTouches[0].clientY - activeSwipeRef.current.y;
                          activeSwipeRef.current = null;
                          if (Math.abs(dx) < 30 || Math.abs(dy) > Math.abs(dx)) return;
                          if (dx < 0) setActiveTokenPage(p => Math.min(p + 1, activePages - 1));
                          else setActiveTokenPage(p => Math.max(p - 1, 0));
                        }}
                        onMouseDown={e => {
                          const startX = e.clientX;
                          const onUp = eu => {
                            window.removeEventListener('mouseup', onUp);
                            const dx = eu.clientX - startX;
                            if (Math.abs(dx) < 30 || tokenReorder.isDragging()) return;
                            if (dx < 0) setActiveTokenPage(p => Math.min(p + 1, activePages - 1));
                            else setActiveTokenPage(p => Math.max(p - 1, 0));
                          };
                          window.addEventListener('mouseup', onUp);
                        }}
                      >
                        <div className="flex transition-transform duration-300 ease-out h-full" style={{ transform: `translateX(-${safeActivePage * 100}%)` }}>
                          {Array.from({ length: activePages }).map((_, pageIdx) => (
                            <div key={pageIdx} className="grid grid-cols-5 gap-2 flex-shrink-0 w-full">
                              {Array.from({ length: TOKENS_PER_PAGE }).map((_, slotIdx) => {
                                const globalSlot = pageIdx * TOKENS_PER_PAGE + slotIdx;
                                const t = activeTokens[globalSlot];
                                const isLocked = globalSlot >= maxSlots;
                                const isExpandable = isLocked && globalSlot === maxSlots && (tokenSlotExpansionCount < getMaxTokenSlotExpansions(isBeyondMode));
                                const isSkill = t?.type === 'skill';
                                const charge = t?.charge || 0;
                                const cost = getEffectiveCost(t, currentRunStats, tokens, activeBuffs);
                                const progress = isSkill ? Math.min(100, (charge / cost) * 100) : 100;
                                // 二つ名「苦行者」でアクティブスキルを封印しているときは使えない
                                const isReady = isSkill && charge >= cost && !isTitleSealedActive(t);
                                const relatedBuffs = t ? activeBuffs.filter(b => b.tokenId === (t.instanceId || t.id)) : [];
                                const activeBuff = relatedBuffs.length > 0 ? relatedBuffs[0] : null;
                                const stackCount = relatedBuffs.length;
                                const buffProgress = activeBuff ? Math.min(100, (activeBuff.duration / activeBuff.maxDuration) * 100) : 0;
                                const isCurse = t?.isCurse;
                                const isActiveSlot1OnlyToken = t && SLOT1_ONLY_EFFECTS.includes(t.effect);
                                const isActiveSlot1Active = isActiveSlot1OnlyToken && globalSlot === 0;
                                const isActiveSlot1Inactive = isActiveSlot1OnlyToken && globalSlot !== 0;
                                let animClass = '';
                                let triggeredShadow = '';
                                if (t && triggeredPassives.includes(t.instanceId || t.id)) {
                                  animClass = 'token-trigger-pop';
                                  triggeredShadow = 'tk-triggered';
                                }
                                const isSealed = !!t && isTitleSealedActive(t);
                                const isCurseToken = !!t && (isCurse || t.type === 'curse');
                                const readyRarityClass = t ? (t.rarity === 3 ? 'tk-ready-r3' : t.rarity === 2 ? 'tk-ready-r2' : 'tk-ready-r1') : '';
                                let containerClasses;
                                if (isLocked) {
                                  containerClasses = isExpandable ? 'tk-add cursor-pointer' : 'tk-empty tk-locked opacity-40 cursor-not-allowed';
                                } else if (!t) {
                                  containerClasses = 'tk-empty';
                                } else {
                                  const parts = ['tk-on', 'cursor-pointer'];
                                  if (isCurseToken) parts.push('tk-curse');
                                  if (stackCount > 0) parts.push('tk-buff');
                                  else if (isReady) parts.push('tk-ready', readyRarityClass);
                                  if (isSealed) parts.push('tk-sealed');
                                  // スロット1のみ発動トークン：スロット1では金枠、それ以外は半透明
                                  if (isActiveSlot1Active && !triggeredShadow) parts.push('tk-slot1');
                                  else if (isActiveSlot1Inactive) parts.push('opacity-50');
                                  containerClasses = parts.join(' ');
                                }
                                containerClasses = `${containerClasses} ${animClass} ${triggeredShadow}`;
                                // リング：チャージ中はチャージ量、効果中は残りターンの割合
                                const ringPercent = stackCount > 0 && activeBuff ? buffProgress : progress;
                                return (
                                  <div
                                    key={`active-p${pageIdx}-${slotIdx}`}
                                    onClick={() => {
                                      if (tokenReorder.consumeClick()) return;
                                      if (isExpandable) {
                                        setShowSlotExpandConfirm(true);
                                      } else if (!isLocked && t) {
                                        setSelectedTokenDetail({ token: t });
                                      }
                                    }}
                                    {...tokenReorder.getSlotProps(t, 'active', globalSlot, isLocked)}
                                    className={`tk-slot tk-cir ${tokenReorder.drag && tokenReorder.drag.token === t ? 'tk-lifted' : ''} ${tokenReorder.drag?.kind === 'active' && tokenReorder.drag.overSlot === globalSlot && tokenReorder.drag.fromSlot !== globalSlot ? 'tk-drop-target' : ''} ${levelUpTokenId === (t?.instanceId || t?.id) ? 'animate-token-levelup z-50' : ''} ${isActiveSlot1Inactive ? 'opacity-60' : ''} ${containerClasses}`}
                                    style={t && !isLocked ? { '--p': `${ringPercent}%`, '--arc': getAttributeArc(t?.attributes) } : undefined}
                                  >
                                    {isLocked ? (
                                      <span className="material-icons-round tk-ico">{isExpandable ? 'add' : 'lock'}</span>
                                    ) : t ? (
                                      <>
                                        {/* 属性（左側の弧） */}
                                        {!isCurseToken && <span className="tk-attr-arc" />}
                                        <span className={`material-icons-round tk-ico ${animClass ? 'text-white' : stackCount > 0 ? 'text-cyan-300' : isCurseToken ? (isReady ? 'text-red-300' : 'text-red-500') : isReady ? '' : 'text-slate-500'}`}>
                                          {getTokenIcon(t)}
                                        </span>
                                        {stackCount > 0 && activeBuff ? (
                                          <span className="tk-lv tk-lv-buff">{activeBuff.duration}T</span>
                                        ) : (
                                          <span className="tk-lv">Lv{t.level || 1}</span>
                                        )}
                                        {stackCount > 1 && <span className="tk-badge-stack">×{stackCount}</span>}
                                        {isSealed && (
                                          <span className="tk-badge-lock"><span className="material-icons-round">lock</span></span>
                                        )}
                                        {isActiveSlot1OnlyToken && <span className="tk-badge-one">1</span>}
                                      </>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                      {activePages > 1 && (
                        <div className="flex justify-center gap-1 mt-1">
                          {Array.from({ length: activePages }).map((_, i) => (
                            <button key={i} onClick={() => setActiveTokenPage(i)}
                              className={`h-1 rounded-full transition-all duration-200 ${i === safeActivePage ? 'bg-primary w-3' : 'bg-slate-600 w-1'}`} />
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>

            );
          })()}



          {/* スキップ確認を「いいえ」で閉じた後に再表示するための小ボタン */}
          {goalReached && turn <= maxTurns && skipPromptDismissed && !isGameOver && (
            <div className="absolute bottom-[50%] left-0 right-0 z-30 px-6 flex justify-end pointer-events-none">
              <button
                onClick={() => setSkipPromptDismissed(false)}
                className="pointer-events-auto bg-slate-800/90 text-green-300 text-xs font-bold py-1.5 px-3 rounded-full border border-green-500/40 shadow-lg flex items-center gap-1 active:scale-95 transition"
              >
                <span className="material-icons-round text-sm">fast_forward</span>
                <span>スキップ</span>
              </button>
            </div>
          )}

          {/* ======================================================== */}
          {/* 1. パズルグリッド・メイン盤面エリア                             */}
          {/* ======================================================== */}
          {/* 操作時間ゲージ（盤面との境目に重ねる。秒数は左） */}
          <div className="hud-flex-spacer" aria-hidden="true"></div>
          <div className="hud-timer-edge" aria-label="残り操作時間">
            <span ref={timerTextRef} className="hud-timer-text"></span>
            <div className="hud-timer-track">
              <div ref={timerRef} className="hud-timer-bar w-full transition-all duration-0 ease-linear"></div>
            </div>
          </div>

          <section className="relative z-20 flex-1 grow-[1000000] min-h-0 bg-slate-900 rounded-t-3xl shadow-[0_-10px_40px_rgba(0,0,0,0.5)] overflow-hidden puzzle-grid-section flex flex-col justify-start p-4 pt-4" style={{ containerType: "size", maxHeight: `calc((min(100vw, 28rem) - 32px) * ${rows} / ${cols} + 16px + var(--grid-pb))` }}>
            
            {/* 盤面背景エフェクト（グラデーション） */}
            <div className="absolute inset-0 bg-gradient-to-b from-slate-900 to-black opacity-90 pointer-events-none"></div>

            {/* 盤面中央のコンボ数ポップアップ表示用コンテナ */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-10 flex justify-center w-full">
              <div ref={comboRef} className="combo-display"></div>
            </div>

            {/* アスペクト比を維持するドロップ配置用グリッドコンテナ（cols/rows の比率で伸縮） */}
            {/* 横幅は「エリア幅」と「エリア高さ×縦横比」の小さいほう。縦が足りない端末では盤面ごと縮めて収める */}
            <div className="mx-auto relative flex-shrink-0" style={{ aspectRatio: `${cols} / ${rows}`, width: `min(100cqw, calc(100cqh * ${cols} / ${rows}))` }}>

              {/* レイヤー 1: パズルボード本体（PuzzleEngine がオーブを描画する DOM ターゲット） */}
              <div
                ref={boardRef}
                className="w-full h-full absolute inset-0 z-0"
                style={{ touchAction: "none" }}
              >
                {/* PuzzleEngine がこの中にオーブを動的生成してレンダリングします */}
              </div>
            {/* ======================================================== */}
            {/* 目標達成時のスキップ確認オーバーレイ                          */}
            {/* ======================================================== */}
            {goalReached && turn <= maxTurns && !skipPromptDismissed && !isGameOver && (
              <div className="absolute inset-0 z-20 bg-slate-900/95 backdrop-blur-sm flex flex-col items-center justify-center animate-fade-in px-8 text-center">
                <h2 className="text-4xl text-green-400 font-black mb-2 tracking-widest font-display italic drop-shadow-glow w-full">
                  GOAL!
                </h2>
                <p className="text-slate-300 text-sm mb-1 font-bold leading-relaxed">
                  目標クリア！<br />残りの手番をスキップしますか？
                </p>
                <p className="text-slate-400 text-xs mb-8">
                  残り {maxTurns - turn + 1} 手番（スキップでスターボーナス獲得）
                </p>

                <div className="flex flex-col gap-4 w-full">
                  <button
                    onClick={skipTurns}
                    className="bg-gradient-to-r from-primary to-indigo-600 text-white py-4 rounded-2xl font-bold shadow-lg shadow-primary/30 hover:shadow-primary/50 hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2 w-full animate-pulse-slow"
                  >
                    <span>はい</span>
                    <span className="material-icons-round">fast_forward</span>
                  </button>
                  <button
                    onClick={() => setSkipPromptDismissed(true)}
                    className="bg-slate-800 text-white py-4 rounded-2xl font-bold border border-white/10 hover:bg-slate-700 transition-all active:scale-95 flex items-center justify-center gap-2 w-full"
                  >
                    <span>いいえ</span>
                  </button>
                </div>
              </div>
            )}

            {/* ======================================================== */}
            {/* 2. サイクルクリア時のオーバーレイ (Layer 2)                 */}
            {/* ======================================================== */}
            {turn > maxTurns && goalReached && !isGameOver && (
              <div className="absolute inset-0 z-20 bg-slate-900/95 backdrop-blur-sm flex flex-col items-center justify-center animate-fade-in px-8 text-center">
                <h2 className="text-4xl text-yellow-400 font-black mb-2 tracking-widest font-display italic drop-shadow-glow w-full">
                  {isBeyondMode ? '∞ CLEARED!' : 'CLEARED!'}
                </h2>
                <p className="text-slate-300 text-sm mb-8 font-bold leading-relaxed">
                  目標達成！<br />装備を整えて次のサイクルへ挑もう
                </p>

                <div className="flex flex-col gap-4 w-full">
                  <button
                    onClick={() => setShowShop(true)}
                    className="group bg-slate-800 text-white py-4 rounded-2xl font-bold border border-white/10 hover:bg-slate-700 transition-all active:scale-95 flex items-center justify-center gap-3 w-full"
                  >
                    <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center group-hover:bg-slate-600 transition-colors">
                      <span className="material-icons-round text-yellow-400 text-lg">storefront</span>
                    </div>
                    <span>ショップで強化</span>
                  </button>

                  {currentRunStats?.hasReachedMaxCombo && ((currentRunStats?.currentClears || 0) + 1 < 25) && (
                    <button
                      onClick={() => startNextCycle(25)}
                      className="bg-gradient-to-r from-red-600 to-purple-800 text-white py-4 rounded-2xl font-bold shadow-lg hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2 w-full animate-pulse-slow"
                    >
                      <span className="material-icons-round">bolt</span>
                      <span>ラストステージへ挑む</span>
                    </button>
                  )}

                  {/* サイクル25クリア時に彼岸モードボタンを表示 */}
                  {!isBeyondMode && (currentRunStats?.currentClears || 0) + 1 >= 25 && (
                    <button
                      onClick={() => {
                        setIsBeyondMode(true);
                        startNextCycle();
                        notify('【彼岸】への扉が開かれた…');
                      }}
                      className="bg-gradient-to-r from-violet-900 via-fuchsia-700 to-violet-900 text-white py-4 rounded-2xl font-bold shadow-[0_0_30px_rgba(168,85,247,0.5)] hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2 w-full border border-fuchsia-400/30"
                    >
                      <span className="material-icons-round text-fuchsia-300">all_inclusive</span>
                      <span className="text-fuchsia-200">彼岸へ至る</span>
                    </button>
                  )}

                  <button
                    onClick={() => startNextCycle()}
                    className="bg-gradient-to-r from-primary to-indigo-600 text-white py-4 rounded-2xl font-bold shadow-lg shadow-primary/30 hover:shadow-primary/50 hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2 w-full animate-pulse-slow"
                  >
                    <span>次のエリアへ</span>
                    <span className="material-icons-round">arrow_forward</span>
                  </button>
                </div>
              </div>
            )}

            {/* ======================================================== */}
            {/* 3. 最大コンボ到達時のワープダイアログ (Layer X)             */}
            {/* ======================================================== */}
            {showMaxComboWarpDialog && (
              <div className="absolute inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-md">
                <div className="bg-slate-900 border-2 border-primary/50 rounded-2xl p-6 text-center max-w-sm w-full shadow-[0_0_50px_rgba(var(--color-primary),0.3)]">
                  <span className="material-icons-round text-5xl text-primary mb-4 block">bolt</span>
                  <h2 className="text-2xl font-bold text-white mb-2 whitespace-pre-wrap">限界突破</h2>
                  <p className="text-slate-300 text-sm mb-6 leading-relaxed">
                    あなたは神の領域（コンボ限界）に到達しました。<br />
                    全てを飛ばして、最終試練である「ラストステージ（サイクル25）」へ直行しますか？
                  </p>
                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => {
                        setShowMaxComboWarpDialog(false);
                        startNextCycle(25);
                      }}
                      className="w-full bg-primary hover:bg-primary/90 text-white font-bold py-3 px-4 rounded-xl transition-all"
                    >
                      はい（ラストへ直行）
                    </button>
                    <button
                      onClick={() => setShowMaxComboWarpDialog(false)}
                      className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold py-3 px-4 rounded-xl transition-all"
                    >
                      いいえ（そのまま続ける）
                    </button>
                  </div>
                </div>
              </div>
            )}



            {/* ======================================================== */}
            {/* 4. ゲームオーバー時のオーバーレイ (Layer 3)                 */}
            {/* ======================================================== */}
            {isGameOver && (
              <div className="absolute inset-0 z-30 bg-black/90 backdrop-blur-md flex flex-col items-center overflow-y-auto animate-fade-in px-8 py-6 text-center art-gameover">
                <span className="material-icons-round text-7xl text-red-500 mb-4 mt-auto animate-pulse drop-shadow-[0_0_15px_rgba(239,68,68,0.5)]">broken_image</span>
                <h2 className="text-4xl font-black font-display text-white mb-2 tracking-tighter">GAME OVER</h2>
                <p className="text-slate-400 mb-6 text-sm font-medium">目標未達成...<br />リトライして再挑戦しよう</p>

                <div className="bg-slate-800/40 border border-white/10 rounded-2xl p-4 mb-4 w-full max-w-[280px] grid grid-cols-2 gap-4 animate-fade-in">
                  <div className="text-center">
                    <div className="text-[11px] uppercase text-slate-400 font-bold tracking-wider">最終到達サイクル</div>
                    <div className="text-2xl font-black text-white font-mono mt-1">{(currentRunStats?.currentClears || 0) + 1}</div>
                  </div>
                  <div className="text-center border-l border-white/10">
                    <div className="text-[11px] uppercase text-slate-400 font-bold tracking-wider">最大コンボ</div>
                    <div className="text-2xl font-black text-yellow-400 font-mono mt-1">{currentRunStats?.maxCombo || 0}</div>
                  </div>
                </div>

                {!isPracticeMode && <PlayLogPanel />}

                <div className="flex flex-col gap-3 w-full mb-auto">
                  <button onClick={handleGiveUp} className="w-full bg-slate-800 text-slate-300 py-4 rounded-2xl font-bold text-sm active:scale-95 hover:bg-slate-700 transition-colors border border-white/5">
                    リトライ
                  </button>
                  <button
                    onClick={() => {
                      setIsGameOver(false);
                      setShowShop(false);
                      exitPracticeMode();
                      setShowTitle(true);
                    }}
                    className="w-full bg-slate-800 text-slate-300 py-4 rounded-2xl font-bold text-sm active:scale-95 hover:bg-slate-700 transition-colors border border-white/5 flex items-center justify-center gap-1"
                  >
                    <span className="material-icons-round text-sm">home</span>
                    タイトルに戻る
                  </button>
                </div>
              </div>
            )}

          </div>


          </section>

          {showSlotExpandConfirm && (() => {
            const price = getTokenSlotExpandPrice();
            const hasEnoughStars = stars >= price;
            const currentSlots = INITIAL_TOKEN_SLOTS + tokenSlotExpansionCount;
            const nextSlots = currentSlots + 1;
            return (
              <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                <div className="bg-slate-900 border-2 border-amber-500/50 rounded-2xl p-4 text-center max-w-[280px] w-full shadow-[0_0_30px_rgba(245,158,11,0.2)]">
                  <span className="material-icons-round text-4xl text-amber-500 mb-2 block animate-pulse">add_box</span>
                  <h2 className="text-base font-bold text-white mb-1">トークン所持枠の拡張</h2>
                  <p className="text-slate-300 text-[11px] mb-3 leading-snug">
                    スターを消費して、トークンの最大所持枠を拡張します。<br />
                    <span className="text-amber-400 font-bold">{currentSlots} 枠 → {nextSlots} 枠</span>
                  </p>
                  
                  <div className="bg-slate-950/50 rounded-xl p-2.5 mb-4 flex justify-around items-center border border-white/5">
                    <div className="text-center">
                      <span className="text-[10px] text-slate-500 block uppercase">必要スター</span>
                      <span className="text-sm font-black text-amber-400 font-mono">★{price}</span>
                    </div>
                    <div className="w-[1px] h-6 bg-slate-800" />
                    <div className="text-center">
                      <span className="text-[10px] text-slate-500 block uppercase">所持スター</span>
                      <span className={`text-sm font-black font-mono ${hasEnoughStars ? 'text-green-400' : 'text-red-400'}`}>★{stars}</span>
                    </div>
                  </div>

                  {!hasEnoughStars && (
                    <p className="text-red-400 text-[11px] mb-3 leading-none">★が足りないため購入できません</p>
                  )}

                  <div className="flex flex-col gap-2">
                    <button
                      disabled={!hasEnoughStars}
                      onClick={() => {
                        buyAwakeningItem('expand_token_slots');
                        setShowSlotExpandConfirm(false);
                      }}
                      className="w-full bg-amber-500 hover:bg-amber-600 disabled:bg-slate-800 disabled:text-slate-600 text-slate-950 font-bold py-2 px-4 rounded-xl text-xs transition-all active:scale-95"
                    >
                      購入する
                    </button>
                    <button
                      onClick={() => setShowSlotExpandConfirm(false)}
                      className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold py-2 px-4 rounded-xl text-xs transition-all active:scale-95"
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Shop Overlay */}
          {
            showShop && (
              <div className="absolute inset-0 z-50 bg-background-dark">
                <ShopScreen
                  items={shopItems}
                  stars={stars}
                  onBuy={buyItem}
                  onClose={() => setShowShop(false)}
                  onRefresh={refreshShop}
                  goalReached={goalReached}
                  rerollPrice={effectiveRerollPrice}
                  onPause={() => setShowPause(true)}
                  isEnchantShopUnlocked={isEnchantShopUnlocked}
                  tokenSlotExpansionCount={tokenSlotExpansionCount}
                  isBeyondMode={isBeyondMode}
                  onAwakeningBuy={buyAwakeningItem}
                  isAwakeningLevelUpBought={isAwakeningLevelUpBought}
                  freeRerolls={freeRerolls}
                  creditLimit={creditLimit}
                  isInDebt={isInDebt}
                />
              </div>
            )
          }

          {
            showPause && (
              <div className="absolute inset-0 z-[400]">
                <PauseScreen
                  onResume={() => setShowPause(false)}
                  onTitle={() => {
                    setShowPause(false);
                    setShowShop(false);
                    // 練習モードの場合は練習前の本編の状態（最大コンボ含む）を復元
                    exitPracticeMode();
                    setShowTitle(true);
                  }}
                  onHelp={() => setShowHelp(true)}
                  onStats={() => setShowStats(true)}
                  onCredits={() => setShowCredits(true)}
                  onSettings={() => setShowSettings(true)}
                  runInfo={isPracticeMode ? null : {
                    cycle: (currentRunStats?.currentClears || 0) + 1,
                    turn: displayTurn,
                    maxTurns,
                    isEndlessMode,
                    stars: formatJapaneseNumber(stars),
                  }}
                  onDownloadLog={!isPracticeMode && playLog.getCurrent() ? () => playLog.download() : undefined}
                />
              </div>
            )
          }

          {/* 装備中二つ名の詳細 (ポーズ画面より上) */}
          {
            showTitleInfo && (
              <TitleInfoPanel
                equippedTitle={equippedTitle}
                onClose={() => setShowTitleInfo(false)}
                onChangeTitle={(tab = 'prefix') => {
                  setShowTitleInfo(false);
                  setShowTitleSwitcher(tab);
                }}
              />
            )
          }

          {/* 二つ名の切り替え (図鑑画面を流用) */}
          {
            showTitleSwitcher && (
              <div className="absolute inset-0 z-[430]">
                <TitleEncyclopediaScreen
                  initialTab={typeof showTitleSwitcher === 'string' ? showTitleSwitcher : 'prefix'}
                  currentRunStats={currentRunStats}
                  switchCost={titleSwitchCost}
                  stars={stars}
                  onPaySwitch={payTitleSwitch}
                  onClose={() => {
                    setEquippedTitle(loadTitleState().equippedTitle);
                    setShowTitleSwitcher(false);
                    setShowTitleInfo(true);
                  }}
                />
              </div>
            )
          }

          {/* 設定画面 (ポーズ画面より上) */}
          {
            showSettings && (
              <div className="absolute inset-0 z-[450] bg-background-dark">
                <SettingsScreen
                  settings={settings}
                  onSettingsChange={handleSettingsChange}
                  onClose={() => setShowSettings(false)}
                />
              </div>
            )
          }

          {
            showCredits && (
              <div className="absolute inset-0 z-[500] bg-background-dark">
                <CreditsScreen onClose={() => setShowCredits(false)} />
              </div>
            )
          }

          {/* Layer 0: Game Clear Screen (Full Overlay) */}
          {(showGameClear || (turn > maxTurns && goalReached && !isBeyondMode && (currentRunStats?.currentClears || 0) + 1 >= 25)) && (
            <div className="absolute inset-0 z-[1100] bg-slate-950/98 backdrop-blur-xl animate-fade-in flex flex-col items-center justify-start overflow-y-auto custom-scrollbar pt-12 pb-24 px-6 select-none shadow-2xl pv-gameclear">
              <div className="flex flex-col items-center mb-10 mt-4 shrink-0">
                <div className="w-24 h-24 bg-yellow-400/20 rounded-full flex items-center justify-center mb-6 border border-yellow-400/30 shadow-[0_0_50px_rgba(250,204,21,0.3)]">
                  <span className="material-icons-round text-6xl text-yellow-400 drop-shadow-glow animate-pulse-slow">emoji_events</span>
                </div>
                <h1 className="text-5xl text-yellow-400 font-black tracking-widest font-display italic drop-shadow-glow text-center">ゲームクリア！</h1>
                <p className="text-slate-500 text-[11px] font-black tracking-[0.3em] uppercase mt-2">全25サイクル達成</p>
                <div className="h-1 w-32 bg-gradient-to-r from-transparent via-yellow-400 to-transparent mt-4 rounded-full shadow-[0_0_15px_rgba(250,204,21,0.5)]"></div>
              </div>

              {/* Statistics Card */}
              <div className="w-full max-w-sm bg-slate-900/60 rounded-3xl p-8 mb-10 border border-white/10 shadow-inner relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-4 opacity-10">
                  <span className="material-icons-round text-6xl rotate-12">trending_up</span>
                </div>
                <div className="flex justify-between items-center mb-4">
                  <span className="text-slate-400 text-xs font-black tracking-wider uppercase">最終結果</span>
                  <span className="bg-yellow-400/10 text-yellow-400 text-[10px] font-black px-2 py-0.5 rounded-full border border-yellow-400/20">お見事！</span>
                </div>
                <div className="flex flex-col gap-4">
                  <div className="flex items-end justify-between border-b border-white/5 pb-4">
                    <span className="text-slate-500 text-xs font-bold">最終サイクルのコンボ</span>
                    <span className="text-3xl text-white font-black font-mono tracking-tighter drop-shadow-sm">{formatJapaneseNumber(cycleTotalCombo)}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-white/5 pb-4">
                    <span className="text-slate-500 text-xs font-bold">累計コンボ</span>
                    <span className="text-sm text-slate-300 font-mono font-bold">{formatJapaneseNumber(currentRunTotalCombo)}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-white/5 pb-4">
                    <span className="text-slate-500 text-xs font-bold">クリアしたサイクル</span>
                    <span className="text-sm text-slate-300 font-mono font-bold">{(currentRunStats?.currentClears || 0) + 1} / 25</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-xs font-bold">使ったスター</span>
                    <span className="text-sm text-slate-300 font-mono font-bold">{currentRunStats?.currentStarsSpent || 0} ★</span>
                  </div>
                </div>
              </div>

              {/* Token Summary Header */}
              <div className="w-full max-w-sm flex items-center gap-3 mb-6 shrink-0 opacity-80">
                <span className="material-icons-round text-primary text-xl">workspace_premium</span>
                <h3 className="text-xs font-black text-slate-300 tracking-widest uppercase">最終トークン</h3>
                <div className="flex-1 h-[1px] bg-gradient-to-r from-white/20 to-transparent"></div>
              </div>

              {/* Tokens Collection Grid */}
              <div className="grid grid-cols-1 gap-4 w-full max-w-sm mb-12 shrink-0">
                {tokens.filter(t => t !== null).map((t, idx) => {
                  const lv = t.level || 1;
                  const isSkill = t.type === 'skill';
                  return (
                    <div key={idx} className="bg-slate-900/40 rounded-3xl p-4 border border-white/5 flex items-center gap-5 backdrop-blur-sm group hover:border-white/20 transition-all active:scale-[0.98]">
                      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-lg relative overflow-hidden ${(t.isCurse || t.type === 'curse') ? 'bg-red-600/20 text-red-400 border border-red-500/20 group-hover:bg-red-600/30' : isSkill ? 'bg-blue-600/20 text-blue-400 border border-blue-500/20 group-hover:bg-blue-600/30' : 'bg-purple-600/20 text-purple-400 border border-purple-500/20 group-hover:bg-purple-600/30'}`}>
                        <span className="material-icons-round text-3xl">
                          {getTokenIcon(t)}
                        </span>
                        {/* 属性丸は削除 */}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <h4 className="text-sm font-bold text-white truncate italic group-hover:text-primary transition-colors">{t.name}</h4>
                          <span className="text-xs font-black text-amber-400">Lv.{lv}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex text-gold text-[11px]">
                            {Array.from({ length: t.rarity || 1 }).map((_, i) => (
                              <span key={i} className="material-icons-round drop-shadow-glow">star</span>
                            ))}
                          </div>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-tighter ${isSkill ? 'bg-blue-500/20 text-blue-400' : 'bg-purple-500/20 text-purple-400'}`}>
                            {isSkill ? 'スキル' : 'パッシブ'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Victory Actions */}
              <div className="flex flex-col gap-4 w-full max-w-sm mt-auto mb-10 shrink-0">
                {/* 彼岸モードボタン (サイクル25クリア時のメインおすすめ) */}
                <button
                  onClick={() => {
                    setShowGameClear(false);
                    setIsBeyondMode(true);
                    startNextCycle();
                    notify('【彼岸】への扉が開かれた…');
                  }}
                  className="bg-gradient-to-r from-violet-900 via-fuchsia-700 to-violet-900 text-white py-5 rounded-3xl font-black shadow-[0_15px_30px_rgba(168,85,247,0.4)] hover:shadow-[0_20px_40px_rgba(168,85,247,0.5)] hover:scale-[1.03] active:scale-95 transition-all flex items-center justify-center gap-3 w-full border border-fuchsia-400/30"
                >
                  <span className="material-icons-round text-fuchsia-300">all_inclusive</span>
                  <span className="font-display italic tracking-widest text-lg text-fuchsia-200">彼岸へ至る</span>
                </button>


                <button
                  onClick={() => {
                    setShowGameClear(false);
                    setShowTitle(true);
                  }}
                  className="bg-white/5 hover:bg-white/10 text-slate-300 py-4 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 border border-white/5"
                >
                  <span className="material-icons-round">home</span>
                  <span>タイトルへ</span>
                </button>
              </div>
            </div>
          )}

          {/* Pending Shop Item Modal */}
          {
            pendingShopItem && (
              <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-6">
                <div className="bg-slate-800 w-full max-w-xs rounded-2xl p-6 border border-white/10 shadow-2xl">
                  <h3 className="text-xl font-bold font-display text-white mb-1 text-center italic">{pendingShopItem.name}</h3>
                  <div className="flex justify-center text-gold text-sm mb-2">
                    {Array.from({ length: pendingShopItem.rarity || 1 }).map((_, i) => (
                      <span key={i} className="material-icons-round drop-shadow-md">star</span>
                    ))}
                  </div>
                  <p className="text-sm text-slate-400 text-center mb-6">既に所持しています。</p>

                  <div className="flex flex-col gap-3">
                    {(() => {
                      const existingToken = tokens.find(t => t?.id === pendingShopItem.id);
                      const isMaxLevel = existingToken && (existingToken.level || 1) >= (existingToken.values?.length || 3);
                      return (
                        <button
                          onClick={() => !isMaxLevel && handleChoice("upgrade")}
                          disabled={isMaxLevel}
                          className={`py-3 rounded-xl font-bold active:scale-95 shadow-lg transition-opacity ${isMaxLevel ? 'bg-slate-600 text-slate-400 cursor-not-allowed opacity-50' : 'bg-primary text-white shadow-primary/25'}`}
                        >
                          {isMaxLevel ? `最大Lv到達済み` : `強化（レベルアップ）`}
                        </button>
                      );
                    })()}
                    <button onClick={() => handleChoice("new")} className="bg-slate-700 text-white py-3 rounded-xl font-bold active:scale-95">
                      2つ目を装備
                    </button>
                    <button onClick={() => setPendingShopItem(null)} className="text-slate-400 text-xs font-bold py-2 mt-2">
                      キャンセル
                    </button>
                  </div>
                </div>
              </div>
            )
          }

          {/* Gamble Modal（ギャンブル: 宝箱選択） */}
          {
            gambleState && (() => {
              const isDouble = gambleState.stage === 'double';
              const picked = gambleState.pickedIndex;
              const resultInfo = {
                double: { label: 'スター×2', img: 33, color: 'text-amber-300' },
                nothing: { label: '何も起きない', img: 13, color: 'text-slate-300' },
                half: { label: 'スター半減', img: 16, color: 'text-red-400' },
                triple: { label: 'スター×3', img: 8, color: 'text-amber-300' },
                levelup: { label: 'レベルアップ', img: 4, color: 'text-emerald-300' },
                tenth: { label: 'スター1/10', img: 23, color: 'text-red-500' },
                quintuple: { label: 'スター×5', img: 29, color: 'text-amber-200' },
                levelup2: { label: 'レベルアップ×2', img: 4, color: 'text-emerald-300' },
                quarter: { label: 'スター1/4', img: 15, color: 'text-red-400' },
                twentieth: { label: 'スター1/20', img: 42, color: 'text-red-500' },
              };
              const chestListText = (list) => (list || []).map(k => `「${resultInfo[k]?.label || k}」`).join('');
              return (
                <div className="fixed inset-0 z-[320] bg-black/80 backdrop-blur-sm flex items-center justify-center p-1">
                  <TaiyakiPanel className="w-full max-w-xl min-h-[min(88dvh,52rem)] flex flex-col">
                    <NorenTitle icon={<TaiyakiImg n={isDouble ? 3 : 24} className="w-11 h-11 shrink-0" />}>
                      {isDouble ? 'ダブルアップチャンス！' : gambleState.tokenName || 'ギャンブル'}
                    </NorenTitle>
                    <div className="taiyaki-panel-scroll px-1 flex-1 flex flex-col justify-center">
                    <p className="text-xs text-slate-400 text-center mb-5">
                      {picked === null
                        ? `${chestListText(isDouble
                          ? (gambleState.doubleChests || ['triple', 'levelup', 'tenth'])
                          : (gambleState.firstChests || ['double', 'nothing', 'half']))}のどれかが入っている`
                        : '結果'}
                    </p>
                    {picked === null && (
                      <p className="text-sm font-bold text-amber-200 text-center -mt-3 mb-4">どのたい焼きを食べる？</p>
                    )}
                    {picked === null && gambleState.luxuryChance > 0 && (
                      <p className="text-[11px] text-fuchsia-300 text-center -mt-3 mb-4" data-testid="gamble-luxury-chance">
                        {Math.round(gambleState.luxuryChance * 100)}%の確率で豪華なたい焼きになり、プラス効果も発動する
                      </p>
                    )}
                    <div className="grid grid-cols-3 gap-3 mb-5">
                      {gambleState.chests.map((content, idx) => {
                        const isOpen = picked !== null;
                        const isPicked = picked === idx;
                        const info = resultInfo[content] || resultInfo.nothing;
                        return (
                          <button
                            key={idx}
                            data-testid={`gamble-chest-${idx}`}
                            onClick={() => pickGambleChest(idx)}
                            disabled={isOpen}
                            className={`aspect-square rounded-xl flex flex-col items-center justify-center border-2 transition-all active:scale-95 ${isOpen
                              ? (isPicked ? 'bg-slate-700 border-amber-300 scale-105' : 'bg-slate-900/60 border-white/5 opacity-50')
                              : 'border-transparent hover:brightness-110'}`}
                          >
                            {isOpen ? (
                              <>
                                <TaiyakiImg n={info.img} className={`w-16 h-16 ${isPicked ? 'animate-taiyaki-bounce' : ''}`} />
                                <span className={`text-[12px] font-bold mt-1 ${info.color}`}>{info.label}</span>
                              </>
                            ) : (
                              <div className="relative w-full h-full flex items-center justify-center">
                                <img src={taiyakiUi('gamble_bag')} alt="" draggable={false} className="w-[86%] h-[86%] object-contain animate-taiyaki-float drop-shadow-lg" style={{ animationDelay: `${idx * -0.4}s`, filter: isDouble ? 'hue-rotate(35deg) saturate(1.3)' : undefined }} />
                                <img src={taiyakiUi('fx_steam')} alt="" draggable={false} className="absolute -top-2 right-1 w-7 animate-taiyaki-steam pointer-events-none" style={{ animationDelay: `${idx * -0.6}s` }} />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {picked !== null && gambleState.luxury && (
                      <div className="mb-4 rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/10 px-3 py-2 text-center" data-testid="gamble-luxury">
                        <div className="text-sm font-black text-fuchsia-200">豪華なたい焼き！</div>
                        <div className="text-[12px] font-bold text-fuchsia-100 mt-0.5">{describeRewards(gambleState.luxury)}</div>
                      </div>
                    )}
                    {picked !== null && (
                      <div className="flex flex-col gap-3">
                        {gambleState.doubleUpOffered ? (
                          <>
                            <p className="text-sm text-amber-300 font-bold text-center">ダブルアップチャンス発生！挑戦しますか？</p>
                            <button onClick={startGambleDoubleUp} className="bg-amber-500 text-slate-900 py-3 rounded-xl font-bold active:scale-95 shadow-lg">
                              挑戦する
                            </button>
                            <button onClick={closeGamble} className="bg-slate-700 text-white py-3 rounded-xl font-bold active:scale-95">
                              やめておく
                            </button>
                          </>
                        ) : (
                          <button onClick={closeGamble} className="bg-primary text-white py-3 rounded-xl font-bold active:scale-95 shadow-lg">
                            閉じる
                          </button>
                        )}
                      </div>
                    )}
                    </div>
                  </TaiyakiPanel>
                </div>
              );
            })()
          }

          {/* Minigame Modal（じゃんけん/釣り/的当て/連打/サイコロ） */}
          {minigameState && (
            <MinigameModal
              key={`${minigameState.type}-${minigameState.tokenInstanceId}`}
              state={minigameState}
              onResolve={resolveMinigame}
              onEvent={handleMinigameEvent}
              onClose={closeMinigame}
            />
          )}

          {/* Turn Breakdown Panel（前の手番の内訳） */}
          {showComboDetails && lastTurnBreakdown && (
            <TurnBreakdownPanel breakdown={lastTurnBreakdown} onClose={() => setShowComboDetails(false)} />
          )}

          {/* Token Detail Modal */}
          {
            selectedTokenDetail && (() => {
              const snapshotToken = selectedTokenDetail.token;
              const t = tokens.find(tok => tok.instanceId === snapshotToken.instanceId) || snapshotToken;
              const lv = t.level || 1;
              const isSkill = t.type === 'skill';
              const charge = t.charge || 0;
              const cost = getEffectiveCost(t);
              const isSealedByTitle = isTitleSealedActive(t);
              const isReady = isSkill && charge >= cost && !isSealedByTitle;
              return (
                <div className="fixed inset-0 z-[450] bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-6" onClick={() => setSelectedTokenDetail(null)}>
                  {selectedTokenDetail.actionText && (
                    <div className="text-xl md:text-3xl font-bold text-white text-center mb-6 drop-shadow-[0_4px_12px_rgba(0,0,0,1)] px-4 py-2 bg-black/40 rounded-xl border border-white/10">
                      {selectedTokenDetail.actionText}
                    </div>
                  )}
                  <div className={`w-full max-w-xs rounded-2xl p-6 ${(t.isCurse || t.type === 'curse') ? 'token-card-curse' : isSkill ? 'token-card-skill' : 'token-card-passive'} token-detail-card`} onClick={e => e.stopPropagation()}>
                    {/* ヘッダー */}
                    <div className="flex items-center gap-3 mb-4">
                      <div className={`w-12 h-12 rounded-tr-xl rounded-br-xl relative flex items-center justify-center overflow-hidden token-icon-wrap`}>
                        {/* 属性バー */}
                        <div
                          className="absolute left-0 top-0 bottom-0 w-1.5 z-30"
                          style={getAttributeBarStyles(t?.attributes)}
                        />
                        <span className={`material-icons-round text-2xl ${(t.isCurse || t.type === 'curse') ? 'text-red-400' : isSkill ? 'text-blue-400' : 'text-purple-400'}`}>
                          {getTokenIcon(t)}
                        </span>
                      </div>
                      <div className="flex-1">
                        <h3 className="text-lg font-bold font-display text-white italic leading-tight">{t.name}</h3>
                        <div className="flex text-gold text-[11px] mt-0.5">
                          {Array.from({ length: t.rarity || 1 }).map((_, i) => (
                            <span key={i} className="material-icons-round drop-shadow-md">star</span>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${isSkill ? 'bg-blue-500/20 text-blue-400' : 'bg-purple-500/20 text-purple-400'}`}>
                            {isSkill ? 'スキル' : 'パッシブ'}
                          </span>
                          <span className="text-[11px] font-bold text-amber-400">Lv.{lv}</span>
                        </div>
                        {/* 属性丸は削除 */}
                      </div>
                    </div>

                    {/* 効果説明 */}
                    <div className="bg-slate-900/60 rounded-xl p-3 mb-3 border border-white/5">
                      <TokenTags token={t} className="mb-2" />
                      <p className="text-xs text-slate-300 leading-relaxed">{getTokenDescription(t, lv, currentRunStats, tokens, activeBuffs)}</p>

                      {/* 動的情報の表示 (メイン) */}
                      {(() => {
                        const dynamicInfos = getTokenDynamicInfo(t, lv, currentRunStats, tokens, activeBuffs, { stars });
                        if (dynamicInfos && dynamicInfos.length > 0) {
                          return (
                            <div className="mt-3 pt-3 border-t border-white/10 flex flex-col gap-1.5">
                              {dynamicInfos.map((info, idx) => (
                                <div key={`dyn-${idx}`} className="flex justify-between items-center text-[11px]">
                                  <span className={`px-2 py-0.5 rounded-sm font-bold tracking-wider ${info.type === 'buff' ? 'bg-amber-500/20 text-amber-300' : 'bg-indigo-500/20 text-indigo-300'}`}>
                                    {info.label}
                                  </span>
                                  <span className={`font-mono font-bold text-[11px] ${info.type === 'boost' ? 'text-green-400' : 'text-slate-200'}`}>
                                    {info.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          );
                        }
                        return null;
                      })()}

                      {/* 呪印の表示 */}
                      {t.curseSeal > 0 && (
                        <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-2">
                          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/30">
                            <span className="material-icons-round text-[11px] text-red-400">history_edu</span>
                            <span className="text-[11px] font-bold text-red-300">呪印</span>
                          </div>
                          <span className="text-[11px] text-slate-300">効果が{t.curseSeal}回発動する（売却できない）</span>
                        </div>
                      )}

                      {/* コピー状態の表示（コピー鏡: 左隣 / 合わせ鏡: 右隣。パッシブ欄の並びで判定） */}
                      {(t.effect === 'copy_left' || t.effect === 'copy_right') && (() => {
                        const currentIndex = tokens.findIndex(tok => tok?.instanceId === t.instanceId);
                        const target = currentIndex >= 0 ? resolveCopiedToken(tokens, tokens, currentIndex) : null;
                        if (target) {
                          return (
                            <div className="mt-3 pt-3 border-t border-white/10">
                              <div className="flex items-center gap-2 mb-1.5 overflow-hidden">
                                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30">
                                  <span className="material-icons-round text-[11px] text-indigo-400">content_copy</span>
                                  <span className="text-[11px] font-bold text-indigo-300 uppercase tracking-tight">コピー中</span>
                                </div>
                                <div className="h-[1px] flex-1 bg-gradient-to-r from-indigo-500/30 to-transparent" />
                              </div>
                              <div className="flex items-center gap-3 bg-slate-900/40 p-2 rounded-lg border border-white/5">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${(target.isCurse || target.type === 'curse') ? 'bg-red-500/10' : target.type === 'skill' ? 'bg-blue-500/10' : 'bg-purple-500/10'}`}>
                                  <span className={`material-icons-round text-lg ${(target.isCurse || target.type === 'curse') ? 'text-red-400' : target.type === 'skill' ? 'text-blue-400' : 'text-purple-400'}`}>
                                    {getTokenIcon(target)}
                                  </span>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between">
                                    <p className="text-xs font-bold text-white truncate">{target.name}</p>
                                    <span className="text-[10px] font-bold text-amber-400 ml-2 whitespace-nowrap">Lv.{target.level || 1}</span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 truncate opacity-80">{getTokenDescription(target, target.level || 1, currentRunStats, tokens, activeBuffs)}</p>
                                  {/* 動的情報の表示 (コピー対象) */}
                                  {(() => {
                                    const dynamicInfos = getTokenDynamicInfo(target, target.level || 1, currentRunStats, tokens, activeBuffs, { stars });
                                    if (dynamicInfos && dynamicInfos.length > 0) {
                                      return (
                                        <div className="mt-1.5 pt-1.5 border-t border-white/5 flex flex-col gap-1">
                                          {dynamicInfos.map((info, idx) => (
                                            <div key={`copy-dyn-${idx}`} className="flex justify-between items-center text-[10px]">
                                              <span className={`px-1.5 py-0.5 rounded-sm font-bold ${info.type === 'buff' ? 'bg-amber-500/10 text-amber-400/80' : 'bg-indigo-500/10 text-indigo-300/80'}`}>
                                                {info.label}
                                              </span>
                                              <span className={`font-mono font-bold ${info.type === 'boost' ? 'text-green-400/90' : 'text-slate-300/90'}`}>
                                                {info.value}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      );
                                    }
                                    return null;
                                  })()}
                                </div>
                              </div>
                            </div>
                          );
                        } else {
                          return (
                            <div className="mt-3 pt-3 border-t border-white/10">
                              <div className="flex items-center gap-2 text-amber-500/60 bg-amber-500/5 p-2 rounded-lg border border-amber-500/10">
                                <span className="material-icons-round text-sm">warning</span>
                                <p className="text-[11px] font-medium leading-tight">左隣にトークンがありません。<br />右側に配置することで効果をコピーします。</p>
                              </div>
                            </div>
                          );
                        }
                      })()}
                    </div>

                    {/* スキルチャージ状態 */}
                    {isSkill && (
                      <div className="bg-slate-900/60 rounded-xl p-3 mb-3 border border-white/5">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] text-slate-500 font-bold uppercase">チャージ</span>
                          <span className={`text-xs font-bold ${isReady ? 'text-green-400' : 'text-orange-400'}`}>{charge} / {cost}</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${isReady ? 'bg-green-400' : 'bg-orange-400'}`} style={{ width: `${Math.min(100, (charge / cost) * 100)}%` }}></div>
                        </div>
                      </div>
                    )}

                    {/* エンチャント情報（廃止に伴いコメントアウト） */}
                    {/*
                    {enchList.length > 0 ? (
                      enchList.map((enc, encIdx) => {
                        const encIsDisabled = enc.disabled;
                        return (
                          <div
                            key={encIdx}
                            onClick={() => setSelectedEnchantDetail({ tokenInstanceId: t.instanceId, enchantIndex: encIdx })}
                            className={`rounded-xl p-3 mb-3 border cursor-pointer hover:scale-[1.02] transition-transform ${encIsDisabled ? 'bg-slate-700/50 border-slate-600/50' : 'bg-amber-500/10 border-amber-500/20'}`}
                          >
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className={`material-icons-round text-sm ${encIsDisabled ? 'text-slate-400' : 'text-amber-400'}`}>auto_fix_high</span>
                              <span className={`text-xs font-bold ${encIsDisabled ? 'text-slate-400' : 'text-amber-400'}`}>{enc.name}</span>
                              {encIsDisabled && <span className="ml-auto text-[11px] text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded-sm">無効</span>}
                            </div>
                            <p className={`text-[11px] leading-relaxed ${encIsDisabled ? 'text-slate-500' : 'text-amber-200/70'}`}>{getEnchantDescription(enc.id)}</p>
                          </div>
                        );
                      })
                    ) : (
                      <div className="bg-slate-900/40 rounded-xl p-3 mb-3 border border-dashed border-white/10">
                        <p className="text-[11px] text-slate-600 text-center">エンチャントなし</p>
                      </div>
                    )}
                    */}

                    {/* 並び替えセクション */}
                    {(() => {
                      const sameTypeTokens = tokens.filter(tok => tok && (isSkill ? tok.type === 'skill' : tok.type !== 'skill'));
                      const currentPos = sameTypeTokens.findIndex(tok => tok.instanceId === t.instanceId) + 1;
                      const total = sameTypeTokens.length;
                      if (total <= 1) return null;
                      return (
                        <div className="bg-slate-900/60 rounded-xl p-3 mb-3 border border-white/5">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">並び替え</span>
                            <span className="text-[11px] text-slate-600">現在: <span className="text-slate-300 font-bold">{currentPos}</span> / {total} 番目</span>
                          </div>
                          <div className="flex gap-2 mb-2">
                            <button
                              onClick={() => moveToken(t, currentPos - 1)}
                              disabled={currentPos <= 1}
                              className="flex-1 py-2 rounded-lg bg-slate-700 text-white text-sm font-bold active:scale-95 disabled:opacity-30 flex items-center justify-center gap-1"
                            >
                              <span className="material-icons-round text-base">chevron_left</span>前へ
                            </button>
                            <button
                              onClick={() => moveToken(t, currentPos + 1)}
                              disabled={currentPos >= total}
                              className="flex-1 py-2 rounded-lg bg-slate-700 text-white text-sm font-bold active:scale-95 disabled:opacity-30 flex items-center justify-center gap-1"
                            >
                              後ろへ<span className="material-icons-round text-base">chevron_right</span>
                            </button>
                          </div>
                          <p className="text-[11px] text-slate-500 mb-2">欄のトークンを長押しして、そのままドラッグでも並び替えできます</p>
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min={1}
                              max={total}
                              value={tokenMoveInput}
                              onChange={e => setTokenMoveInput(e.target.value)}
                              onFocus={e => e.target.select()}
                              placeholder={`1〜${total}`}
                              className="flex-1 bg-slate-700 border border-white/10 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/30 transition-colors text-center font-mono"
                            />
                            <button
                              onClick={() => {
                                const pos = parseInt(tokenMoveInput, 10);
                                if (!isNaN(pos) && pos >= 1 && pos <= total) {
                                  moveToken(t, pos);
                                  setTokenMoveInput('');
                                }
                              }}
                              disabled={(() => {
                                const pos = parseInt(tokenMoveInput, 10);
                                return isNaN(pos) || pos < 1 || pos > total || pos === currentPos;
                              })()}
                              className="px-4 py-2 rounded-lg bg-primary/80 hover:bg-primary text-white text-sm font-bold transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              移動
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* ボタン群 */}
                    <div className="flex flex-col gap-2 mt-4">
                      {isSkill && (
                        <button
                          onClick={() => { setSelectedTokenDetail(null); activateSkill(t, selectedTokenDetail.index); }}
                          disabled={!isReady}
                          className={`py-3 rounded-xl font-bold text-sm transition-all active:scale-95 ${isReady ? 'bg-primary text-white shadow-lg shadow-primary/25' : 'bg-slate-700 text-slate-500 cursor-not-allowed'}`}
                        >
                          {isReady ? 'スキル発動' : isSealedByTitle ? '使用不可（苦行者）' : 'チャージ不足'}
                        </button>
                      )}
                      {/* 呪い解除条件の表示 */}
                      {(t.type === 'curse' || t.isCurse) && (() => {
                        const prog = getCurseProgress(t);
                        if (!prog) return null;
                        return (
                          <div className="bg-slate-900 border border-red-500/30 rounded-xl p-3 mb-2 flex flex-col gap-2 shadow-[inset_0_0_10px_rgba(239,68,68,0.1)] relative overflow-hidden">
                            <div className="flex items-center justify-between">
                              <div className="flex flex-col gap-0.5">
                                <div className="flex items-center gap-1.5 text-red-400">
                                  <span className="material-icons-round text-sm">lock</span>
                                  <span className="text-[11px] font-bold uppercase tracking-wider">呪い解除条件</span>
                                </div>
                                <p className="text-[11px] text-red-200/80 font-bold ml-5">{t.conditionDesc}</p>
                              </div>
                              <span className="text-[11px] font-mono text-slate-400 self-start mt-0.5">{Math.floor(prog.current)} / {prog.target}</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden border border-white/5">
                              <div
                                className="h-full bg-gradient-to-r from-red-600 to-orange-500 transition-all duration-500"
                                style={{ width: `${prog.percent}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-slate-500 italic text-center">条件達成で浄化され、星3の力に変わる...</p>
                            {/* 装飾 */}
                            <div className="absolute top-0 right-0 w-12 h-12 bg-red-500/5 rounded-full -translate-y-1/2 translate-x-1/2 blur-lg" />
                          </div>
                        );
                      })()}

                      {(() => {
                        const curseProg = (t.type === 'curse' || t.isCurse) ? getCurseProgress(t) : null;
                        const isPurifiable = curseProg && curseProg.percent >= 100;

                        if (isPurifiable) {
                          return (
                            <button
                              onClick={() => purifyCurse(t)}
                              className="w-full text-center py-3 rounded-lg font-bold transition-all bg-green-600 hover:bg-green-500 text-white shadow-[0_0_15px_rgba(22,163,74,0.4)] animate-pulse active:scale-95"
                            >
                              <div className="flex items-center justify-center gap-2">
                                <span className="material-icons-round text-sm">auto_fix_high</span>
                                <span>呪いを解除する</span>
                              </div>
                            </button>
                          );
                        }

                        return (
                          <button
                            onClick={() => (t.isLocked ? sellToken(t) : setSellConfirmToken(t))}
                            className={`w-full text-center py-3 rounded-lg font-bold transition-all ${t.isLocked ? 'bg-slate-700/50 text-slate-500 cursor-not-allowed border border-white/5' : 'bg-red-600/20 hover:bg-red-600/40 text-red-300'}`}
                          >
                            {t.isLocked ? (
                              <div className="flex items-center justify-center gap-2">
                                <span className="material-icons-round text-sm">lock_person</span>
                                <span>売却不可</span>
                              </div>
                            ) : (
                              `売却 (+${Math.floor(t.price * (t.enchantments?.some(e => e.effect === "high_sell") ? 3.0 : 0.5))} ★)`
                            )}
                          </button>
                        );
                      })()}
                      <button onClick={() => setSelectedTokenDetail(null)} className="text-slate-400 text-xs font-bold py-2">
                        閉じる
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()
          }

          {/* Sell Confirm Modal */}
          {sellConfirmToken && (() => {
            const t = sellConfirmToken;
            const price = Math.floor(t.price * (t.enchantments?.some(e => e.effect === "high_sell") ? 3.0 : 0.5));
            return (
              <div className="fixed inset-0 z-[460] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setSellConfirmToken(null)}>
                <div className="bg-slate-900 border-2 border-red-500/50 rounded-2xl p-4 text-center max-w-[280px] w-full shadow-[0_0_30px_rgba(239,68,68,0.2)]" onClick={e => e.stopPropagation()}>
                  <span className="material-icons-round text-4xl text-red-400 mb-2 block">sell</span>
                  <h2 className="text-base font-bold text-white mb-1">トークンの売却</h2>
                  <p className="text-slate-300 text-[11px] mb-3 leading-snug">
                    <span className="text-white font-bold">{t.name}</span> を売却します。<br />
                    よろしいですか？
                  </p>
                  <div className="bg-slate-950/50 rounded-xl p-2.5 mb-4 border border-white/5">
                    <span className="text-[10px] text-slate-500 block uppercase">獲得スター</span>
                    <span className="text-sm font-black text-amber-400 font-mono">+{price} ★</span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => {
                        sellToken(t);
                        setSellConfirmToken(null);
                      }}
                      className="w-full bg-red-600 hover:bg-red-500 text-white font-bold py-2 px-4 rounded-xl text-xs transition-all active:scale-95"
                    >
                      売却する
                    </button>
                    <button
                      onClick={() => setSellConfirmToken(null)}
                      className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold py-2 px-4 rounded-xl text-xs transition-all active:scale-95"
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Enchant Detail Modal（廃止に伴いコメントアウト） */}
          {/*
          {
            selectedEnchantDetail && (() => {
              const t = tokens.find(tok => tok.instanceId === selectedEnchantDetail.tokenInstanceId);
              if (!t) {
                setTimeout(() => setSelectedEnchantDetail(null), 0);
                return null;
              }
              const enc = t.enchantments?.[selectedEnchantDetail.enchantIndex];
              if (!enc) {
                setTimeout(() => setSelectedEnchantDetail(null), 0);
                return null;
              }
              const encIsDisabled = enc.disabled;

              return (
                <div className="fixed inset-0 z-[400] bg-black/80 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setSelectedEnchantDetail(null)}>
                  <div className="bg-slate-800 w-full max-w-xs rounded-2xl p-6 border shadow-[0_0_40px_rgba(245,158,11,0.15)] border-amber-500/30" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center gap-3 mb-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${encIsDisabled ? 'bg-slate-700 border-slate-600' : 'bg-amber-500/20 border border-amber-500/30'}`}>
                        <span className={`material-icons-round text-2xl ${encIsDisabled ? 'text-slate-400' : 'text-amber-400'}`}>
                          auto_fix_high
                        </span>
                      </div>
                      <div className="flex-1">
                        <h3 className={`text-lg font-bold font-display italic leading-tight ${encIsDisabled ? 'text-slate-300' : 'text-amber-400'}`}>{enc.name}</h3>
                        <div className="flex items-center gap-2 mt-1">
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${encIsDisabled ? 'bg-slate-700 text-slate-400' : 'bg-amber-500/20 text-amber-500'}`}>
                            {encIsDisabled ? '無効' : '有効'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-900/60 rounded-xl p-3 mb-6 border border-white/5">
                      <p className="text-xs text-slate-300 leading-relaxed">{getEnchantDescription(enc.id)}</p>
                    </div>

                    <div className="flex flex-col gap-3">
                      <button
                        onClick={() => {
                          toggleEnchantStatus(selectedEnchantDetail.tokenInstanceId, selectedEnchantDetail.enchantIndex);
                        }}
                        className={`py-3 rounded-xl font-bold text-sm transition-all active:scale-95 ${encIsDisabled
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-900 shadow-lg shadow-amber-500/25'
                          : 'bg-slate-700 hover:bg-slate-600 text-white'
                          }`}
                      >
                        {encIsDisabled ? '有効にする' : '無効にする'}
                      </button>

                      <button onClick={() => setSelectedEnchantDetail(null)} className="text-slate-400 text-xs font-bold py-2">
                        閉じる
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()
          }
          */}

          {/* Particle Layer */}
          <div className="fixed inset-0 pointer-events-none z-[2000] overflow-hidden">
            {purchasingParticles.map(p => (
              <div
                key={p.id}
                className="absolute text-gold animate-particle-fly"
                style={{
                  left: 0,
                  top: 0,
                  '--start-x': `${p.startX}px`,
                  '--start-y': `${p.startY}px`,
                  '--end-x': `${p.endX}px`,
                  '--end-y': `${p.endY}px`,
                  '--rand-x': `${p.randX}px`,
                  '--rand-y': `${p.randY}px`,
                  animationDelay: `${p.delay}s`,
                }}
              >
                <span className="material-icons-round text-xl">star</span>
              </div>
            ))}
          </div>

        </div >


      </div >
    </div>
  );
};

export default App;

