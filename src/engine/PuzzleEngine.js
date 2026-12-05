import { MAX_COMBO, MAX_TARGET } from '../constants/gameConstants.js';
import { ALL_TOKEN_BASES } from '../constants/tokens.js';
import { formatJapaneseNumber } from '../utils/numberUtils.js';
import { taiyakiImg, taiyakiUi as taiyakiUiImg, TAIYAKI_PART_IMAGE } from '../constants/taiyaki.js';

// 1ターンの消去回数（リピートの再消去を含む）がこれを超えたら、自動で早送りにする
const AUTO_FAST_FORWARD_CLEARS = 20;
// 虹ドロップの初期カウント（このカウントの回数だけマッチに使える）
const RAINBOW_DEFAULT_COUNT = 3;
// 消去時に付く形状別アニメーションのクラス（生き残る虹ドロップからは外す）
const MATCH_ANIM_CLASSES = ["orb-matching", "orb-matching-len4", "orb-matching-row", "orb-matching-cross", "orb-matching-l-shape", "orb-matching-square", "orb-matching-len5", "orb-matching-column"];
import soundManager from '../utils/SoundManager';
import { SE_IDS } from '../constants/sounds';

// --- Puzzle Engine (Imperative Logic) ---
// --- Puzzle Engine (Imperative Logic) ---
class PuzzleEngine {
  constructor(container, timerBar, comboEl, options = {}) {
    this.container = container;
    this.timerBar = timerBar;
    this.comboEl = comboEl;
    this.rows = options.rows || 5;
    this.cols = options.cols || 6;
    this.timeLimit = options.timeLimit || 5000;
    this.minMatchLength = options.minMatchLength || 3;
    this.onTurnEnd = options.onTurnEnd || (() => { });
    this.onCombo = options.onCombo || (() => { });
    this.onPassiveTrigger = options.onPassiveTrigger || null;
    this.onStarErase = options.onStarErase || null;
    // たい焼きドロップの設定（useGameState から setTaiyakiConfig で渡される）
    this.taiyakiConfig = null;
    this.taiyakiTurnInfo = { bakes: 0, stars: 0, bodies: 0 };
    // 操作（ドロップ移動）開始時のコールバック
    this.onMoveStart = options.onMoveStart || null;
    this.totalMoveTimeRef = options.totalMoveTimeRef || { current: 0 }; // 操作時間加算用Ref
    this.timerText = options.timerText || null; // 残り時間表示用要素
    this.pureMode = options.pureMode || false; // 特殊消しボーナス無効モード
    this.vacationMode = false;
    this.calmActive = false;
    this.fingerTransformConfig = null;
    this.fingerTransformHistory = [];

    // Will be calculated in init()
    this.orbSize = 0;
    this.gap = 0; // Will be set relative to orb size or container

    this.types = ["fire", "water", "wood", "light", "dark", "heart"];
    this.icons = {
      fire: "whatshot",
      water: "water_drop",
      wood: "air",
      light: "bolt",
      dark: "nightlight_round",
      heart: "favorite",
    };

    this.state = [];
    this.dragging = null;
    this.moveStart = null;
    this.timerId = null;
    this.processing = false;
    // 盤面処理中に要求された特殊ドロップ生成を、処理完了後に適用するためのキュー
    this._pendingBoardOps = [];
    this.currentCombo = 0;
    this.noSkyfall = false;
    this.noSpecialEffects = false;
    // 呪い「絶望の癒し」など: 消してもコンボにならない属性（リアルタイム表示からも除く）
    this.noComboColors = [];
    this.cursedComboRemoved = 0;
    // 1ターンの消去回数と、多すぎるときの自動早送り
    this.clearsThisTurn = 0;
    this.autoFastForward = false;
    this.gravityDirection = 'down'; // 重力方向（'down' または 'up'）
    this.hasOneStrokeSeal = false;  // 一筆書きの誓約が有効か
    this.oneStrokeVisited = null;   // ドラッグ中の訪問済みセル（Set で管理）
    this.spawnWeights = {};
    this.types.forEach((t) => (this.spawnWeights[t] = 1));
    this.timerProgress = 1; // Added for external display

    // Bindings
    this.onStart = this.onStart.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onEnd = this.onEnd.bind(this);
    this.updateTimer = this.updateTimer.bind(this);

    this._isDestroyed = false;
    this._rafId = null; // requestAnimationFrame ID
    this.activeTimeouts = new Set();
    this.realtimeBonuses = {
      len4: 0,
      row: 0,
      l_shape: 0,
      rainbow_combo_bonus: 0,
      heart_combo: 0,
      skyfall_bonus: 0,
      enhancedOrbBonus: 0,
      rainbow: 0,
      skyfall: 0
    };
    this.enhanceRates = { global: [], colors: {} };
    this.rainbowRates = []; // chance to spawn rainbow drop
    this.chronosStopActive = false;
    this.chronosTimerId = null;

    // 錬金術パッシブと消去禁止設定
    this.alchemyPassives = {};
    this.noEraseColors = [];
    this.meteorShowerPendingStars = 0;
    this.erasedByBombColors = [];

    // 高速化（ファストフォワード）機能用ステートとバインド
    this.activePointerId = null; // ドラッグ操作中の Pointer ID (マルチタッチ誤動作防止)
    this.isPointerDown = false;
    this.isFastForward = false;
    this.speedMultiplier = options.speedMultiplier || 3;

    this.onPointerDownForSpeed = (e) => {
      if (e.type === 'mousedown' && e.button !== 0) return;
      this.isPointerDown = true;
      this.updateFastForwardState();
    };

    this.onPointerUpForSpeed = () => {
      this.isPointerDown = false;
      this.updateFastForwardState();
    };

    window.addEventListener('mousedown', this.onPointerDownForSpeed);
    window.addEventListener('mouseup', this.onPointerUpForSpeed);
    window.addEventListener('touchstart', this.onPointerDownForSpeed, { passive: true });
    window.addEventListener('touchend', this.onPointerUpForSpeed);
    window.addEventListener('touchcancel', this.onPointerUpForSpeed);

    this.convertAnimUntil = 0; // 変換演出中は盤面操作を受け付けない（時刻 ms）
    this._setupConvertObserver();
  }

  /**
   * ドロップの種類（orb-shape-*）が変わった要素を検知し、変換演出を再生する。
   * スキル・ターン終了時の自動変換・侵食など、className を書き換える全経路を一括でカバーする。
   * 演出は「光る→縮小から拡大して新しいドロップへ」。複数マスは順番にずらして再生（合計0.5秒以内）。
   */
  _setupConvertObserver() {
    if (typeof MutationObserver === 'undefined' || !this.container) return;
    const shapeOf = (cls) => (cls || '').match(/orb-shape-(\S+)/)?.[1] || null;
    this._convertObserver = new MutationObserver((records) => {
      if (this._isDestroyed) return;
      const changed = new Map(); // el -> 最初の変更前 className
      records.forEach((rec) => {
        const el = rec.target;
        if (!el.classList || !el.classList.contains('orb')) return;
        if (!changed.has(el)) changed.set(el, rec.oldValue);
      });
      const targets = [];
      changed.forEach((oldCls, el) => {
        const before = shapeOf(oldCls);
        if (before && before !== shapeOf(el.className)) targets.push(el);
      });
      if (targets.length === 0) return;
      const factor = this.isFastForward ? 1 / (this.speedMultiplier || 3) : 1;
      const duration = 350 * factor;
      const maxStagger = 150 * factor; // 合計 0.5 秒以内
      const step = targets.length > 1 ? Math.min(40 * factor, maxStagger / (targets.length - 1)) : 0;
      targets.forEach((el, i) => {
        el.style.setProperty('--convert-duration', `${duration}ms`);
        el.style.setProperty('--convert-delay', `${Math.round(i * step)}ms`);
        el.classList.remove('orb-converting');
        void el.offsetWidth;
        el.classList.add('orb-converting');
        const done = () => el.classList.remove('orb-converting');
        const id = setTimeout(done, duration + maxStagger + 50);
        this.activeTimeouts?.add?.(id);
      });
      this.convertAnimUntil = Math.max(this.convertAnimUntil, Date.now() + duration + Math.round((targets.length - 1) * step));
    });
    this._convertObserver.observe(this.container, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
      attributeOldValue: true,
    });
  }

  setCalmActive(active) {
    this.calmActive = !!active;
  }

  setFingerTransformConfig(config) {
    this.fingerTransformConfig = config;
  }

  applyFingerTransform(orb) {
    if (!orb || !this.fingerTransformConfig) return;
    if (orb.isRainbow || orb.isTaiyaki) return; // 虹・たい焼きドロップは色を変えない（カウントが消えてしまうため）
    const { color, limit } = this.fingerTransformConfig;

    if (this.fingerTransformHistory.includes(orb)) return;
    if (this.fingerTransformHistory.length >= limit) return;

    this.fingerTransformHistory.push(orb);

    if (orb.type !== color) {
      orb.type = color;

      const inner = orb.el.querySelector('.orb-inner');
      if (inner) {
        inner.className = `orb-inner orb-${color} shadow-lg`;

        orb.isMoveDrop = false;
        orb.isRainbow = false;
        const countSpan = inner.querySelector('.move-count-text, .rainbow-count-text');
        if (countSpan) countSpan.remove();

        let iconSpan = inner.querySelector('.material-icons-round');
        if (!iconSpan) {
          iconSpan = document.createElement("span");
          iconSpan.className = "material-icons-round text-white text-3xl select-none";
          inner.appendChild(iconSpan);
        }
        iconSpan.innerText = this.icons[color];
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${color}`;
      }

      if (this.alchemyPassives && this.alchemyPassives[color]) {
        orb.isEnhanced = true;
        this.addPlusMark(orb.el);

        const { bombChance, repeatChance, starChance } = this.alchemyPassives[color];
        const rVal = Math.random();
        if (rVal < bombChance) {
          orb.isBomb = true;
          this.addBombMark(orb.el);
        } else if (rVal < bombChance + repeatChance) {
          orb.isRepeat = true;
          this.addRepeatMark(orb.el);
        } else if (rVal < bombChance + repeatChance + starChance) {
          orb.isStar = true;
          this.addStarMark(orb.el);
        }
      }
    }
  }

  setAlchemyPassives(passives) {
    this.alchemyPassives = passives || {};
  }

  setNoEraseColors(colors) {
    this.noEraseColors = colors || [];
  }

  setNoComboColors(colors) {
    this.noComboColors = colors || [];
  }

  /** コンボにならない属性かどうか */
  _isNoComboColor(type) {
    return !!type && !!this.noComboColors?.includes(type);
  }

  /** コンボにならない属性の count 個分を加算値から差し引く量を返す（記録もする） */
  _deductNoCombo(addition, count) {
    const d = Math.max(0, Math.min(count, addition));
    this.cursedComboRemoved += d;
    return d;
  }

  setRealtimeBonuses(bonuses) {
    this.realtimeBonuses = { len4: 0, row: 0, l_shape: 0, ...bonuses };
  }

  getAvailableTypes(includeHeart = true) {
    let types = this.types.filter(t => includeHeart || t !== "heart");
    if (this.vacationMode) {
      types = types.filter(t => t !== "light" && t !== "dark");
    }
    return types;
  }

  setEnhanceRates(rates) {
    this.enhanceRates = rates;
  }

  setBombRates(rates) {
    this.bombRates = rates;
  }

  setRainbowRates(rates) {
    this.rainbowRates = rates;
  }

  addPlusMark(el) {
    if (el.querySelector('.enhanced-mark')) return;
    const enhancedMark = document.createElement('div');
    enhancedMark.className = "enhanced-mark absolute top-0 right-0 w-4 h-4 bg-yellow-400 text-white text-xs font-bold flex items-center justify-center rounded-full border-2 border-white";
    enhancedMark.innerText = '+';
    el.appendChild(enhancedMark);
  }

  /** 現在の盤面状態をシリアライズ可能なオブジェクトとして取得 */
  getState() {
    return this.state.map(row =>
      row.map(orb => {
        if (!orb) return null;
        return {
          type: orb.type,
          isEnhanced: !!orb.isEnhanced,
          isBomb: !!orb.isBomb,
          isRepeat: !!orb.isRepeat,
          isRainbow: !!orb.isRainbow,
          rainbowCount: orb.rainbowCount,
          isStar: !!orb.isStar,
          isMoveDrop: !!orb.isMoveDrop,
          isTaiyaki: !!orb.isTaiyaki,
          taiyakiPart: orb.taiyakiPart || null,
          moveTokenId: orb.moveTokenId,
          moveCount: orb.moveCount,
          moveSteps: orb.moveSteps,
          moveRequired: orb.moveRequired,
        };
      })
    );
  }

  init(initialState = null) {
    if (this.processing) return;
    this._isDestroyed = false;

    this.gap = 8;
    // Calculate responsive orb size
    const rect = this.container.getBoundingClientRect();
    if (rect.width > 0) {
      this.orbSize = (rect.width - (this.cols - 1) * this.gap) / this.cols;
    } else {
      // Fallback
      this.orbSize = 60;
    }

    // Ensure height matches grid
    // Important: container height should not force layout shift if possible, but for absolute positioning we need it?
    // Actually, App.jsx sets aspect-ratio, so height is already determined by CSS.
    // We just need to make sure we don't overflow.

    this.state = [];
    for (let r = 0; r < this.rows; r++) {
      const row = [];
      for (let c = 0; c < this.cols; c++) {
        row.push(null);
      }
      this.state.push(row);
    }
    this.container.innerHTML = "";
    this.currentCombo = 0;
    if (this.comboEl) {
      this.comboEl.innerText = "";
      this.comboEl.style.display = "none";
    }

    if (initialState && Array.isArray(initialState)) {
      // 保存された状態から復元
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const savedOrb = initialState[r] && initialState[r][c];
          if (savedOrb) {
            this.spawnOrb(r, c, false, 0, savedOrb);
          }
        }
      }
    } else {
      // 新規盤面を生成
      this.spawnInitialBoard();
    }
    this.render();

    if (this.timerBar) this.timerBar.style.width = "100%";
    this.updateTimerDisplay(this.timeLimit);

    // Resize listener with debounce
    if (!this.resizeListener) {
      this.resizeListener = this.handleResize.bind(this);
      window.addEventListener('resize', this.resizeListener);
    }
  }

  // 初期盤面を生成する（マッチを避けてオーブを配置）
  spawnInitialBoard() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.spawnOrb(r, c, false);
      }
    }
  }

  handleResize() {
    if (!this.container) return;
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0) return;

    this.gap = 8;
    this.orbSize = (rect.width - (this.cols - 1) * this.gap) / this.cols;
    // リサイズ時はbaseTop/baseLeftも再計算
    this.state.forEach((row, r) => {
      row.forEach((orb, c) => {
        if (orb) {
          orb.baseTop = (r * (this.orbSize + this.gap));
          orb.baseLeft = (c * (this.orbSize + this.gap));
          orb.el.style.width = `${this.orbSize}px`;
          orb.el.style.height = `${this.orbSize}px`;
          orb.el.style.top = `${orb.baseTop}px`;
          orb.el.style.left = `${orb.baseLeft}px`;
          orb.el.style.transform = this.getOrbTransform(orb, 0, 0);
        }
      });
    });
  }

  getOrbTransform(orb, dx, dy, scale = 1.0) {
    const scaleStr = scale !== 1.0 ? ` scale(${scale})` : '';
    return `translate3d(${dx}px, ${dy}px, 0)${scaleStr}`;
  }

  spawnOrb(r, c, isNew, startRowOffset = 0, savedData = null) {
    let type;
    if (savedData) {
      type = savedData.type;
    } else if (!isNew) {
      let availableTypes = this.getAvailableTypes(true);
      while (availableTypes.length > 0) {
        const idx = Math.floor(Math.random() * availableTypes.length);
        type = availableTypes[idx];
        let matchHorizontal = false;
        if (c >= this.minMatchLength - 1) {
          matchHorizontal = true;
          for (let k = 1; k < this.minMatchLength; k++) {
            if (this.state[r][c - k]?.type !== type) {
              matchHorizontal = false;
              break;
            }
          }
        }
        let matchVertical = false;
        if (r >= this.minMatchLength - 1) {
          matchVertical = true;
          for (let k = 1; k < this.minMatchLength; k++) {
            if (this.state[r - k][c]?.type !== type) {
              matchVertical = false;
              break;
            }
          }
        }
        if (!matchHorizontal && !matchVertical) break;
        else availableTypes.splice(idx, 1);
      }
      if (!type) {
        const aTypes = this.getAvailableTypes(true);
        type = aTypes[Math.floor(Math.random() * aTypes.length)]; // Fallback
      }
    } else {
      // Weighted Random
      const aTypes = this.getAvailableTypes(true);
      const weights = this.spawnWeights || {};
      const totalWeight = aTypes.reduce(
        (acc, t) => acc + (weights[t] || 0),
        0,
      );
      let rVal = Math.random() * totalWeight;
      for (const t of aTypes) {
        rVal -= weights[t] || 0;
        if (rVal <= 0) {
          type = t;
          break;
        }
      }
      if (!type) type = aTypes[0];
    }

    const el = document.createElement("div");
    el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;

    const inner = document.createElement("div");
    inner.className = `orb-inner orb-${type} shadow-lg`;

    // ムーブドロップかどうか
    let isMoveDrop = false;
    let moveTokenId = null;
    let moveCount = 0;
    let moveSteps = 0;
    let moveRequired = 5;

    if (savedData && savedData.isMoveDrop) {
      isMoveDrop = true;
      moveTokenId = savedData.moveTokenId;
      moveCount = savedData.moveCount || 0;
      moveSteps = savedData.moveSteps || 0;
      moveRequired = savedData.moveRequired || 5;
      type = "move"; // 内部処理・描画上で独立させるため
      inner.className = `orb-inner orb-move shadow-lg`;
    }

    // 虹ドロップかどうか（スキル等で確定生成する場合はtypeが'rainbow'で来るか、isNewのパッシブ判定）
    // 虹ドロップの type は "rainbow"（どの色でもない）。色の判定は findCombos で isRainbow を見てワイルド扱いする
    let isRainbow = false;
    let rainbowCount = RAINBOW_DEFAULT_COUNT;
    if (!isMoveDrop) {
      if (savedData && savedData.isRainbow) {
        isRainbow = true;
        rainbowCount = savedData.rainbowCount > 0 ? savedData.rainbowCount : RAINBOW_DEFAULT_COUNT;
      } else if (type === "rainbow") {
        isRainbow = true;
      } else if (isNew && !savedData && Array.isArray(this.rainbowRates) && this.rainbowRates.length > 0) {
        for (const rate of this.rainbowRates) {
          if (Math.random() < (rate.value || 0)) {
            isRainbow = true;
            if (this.onPassiveTrigger && rate.tokenId) {
              this.onPassiveTrigger(rate.tokenId);
            }
            break;
          }
        }
      }
    }
    if (isRainbow) {
      type = "rainbow";
      el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-rainbow`;
      inner.className = `orb-inner orb-rainbow shadow-lg`;
    }

    // たい焼きドロップ（頭・胴・しっぽ）。色を持たず、どの色とも揃わない
    let isTaiyaki = false;
    let taiyakiPart = null;
    if (!isMoveDrop && !isRainbow) {
      if (savedData && savedData.isTaiyaki) {
        isTaiyaki = true;
        taiyakiPart = savedData.taiyakiPart || "body";
      } else if (type === "taiyaki") {
        isTaiyaki = true;
        taiyakiPart = this._randomTaiyakiPart();
      } else if (isNew && !savedData && !this.noSpecialEffects && this.taiyakiConfig?.skyfallChance > 0
        && Math.random() < this.taiyakiConfig.skyfallChance) {
        isTaiyaki = true;
        taiyakiPart = this._randomTaiyakiPart();
      }
    }
    if (isTaiyaki) {
      type = "taiyaki";
      el.className = `orb absolute flex items-center justify-center orb-shape-taiyaki`;
      inner.className = `orb-inner orb-taiyaki`;
    }

    const iconSpan = document.createElement("span");
    iconSpan.className = "material-icons-round text-white text-3xl select-none";
    iconSpan.innerText = isRainbow || isMoveDrop || isTaiyaki ? "" : this.icons[type];

    if (isMoveDrop) {
      const countSpan = document.createElement("span");
      countSpan.className = "move-count-text";
      countSpan.innerText = moveCount;
      inner.appendChild(countSpan);
    } else if (isRainbow) {
      const countSpan = document.createElement("span");
      countSpan.className = "rainbow-count-text text-white font-bold text-xl select-none";
      countSpan.innerText = rainbowCount;
      inner.appendChild(countSpan);
    } else if (isTaiyaki) {
      inner.appendChild(this._createTaiyakiImg(taiyakiPart));
    } else {
      inner.appendChild(iconSpan);
    }
    el.appendChild(inner);

    // ボムかどうか
    let isBomb = false;
    if (isRainbow || isTaiyaki) {
      // 虹ドロップはボムにならない
    } else if (savedData && savedData.isBomb) {
      isBomb = true;
    } else if (isNew && this.bombRates && this.bombRates.colors && this.bombRates.colors[type]) {
      const rates = this.bombRates.colors[type];
      for (const tokenRate of rates) {
        if (Math.random() < tokenRate.value) {
          isBomb = true;
          if (this.onPassiveTrigger) this.onPassiveTrigger(tokenRate.tokenId);
          break; // Avoid triggering multiple times if we only need one bomb
        }
      }
    }

    // リピートドロップかどうか
    let isRepeat = false;
    if (isRainbow || isTaiyaki) {
      // 虹ドロップはリピートにならない
    } else if (savedData && savedData.isRepeat) {
      isRepeat = true;
    } else if (isNew && this.repeatRates && this.repeatRates.colors && this.repeatRates.colors[type]) {
      const rates = this.repeatRates.colors[type];
      for (const tokenRate of rates) {
        if (Math.random() < tokenRate.value) {
          isRepeat = true;
          if (this.onPassiveTrigger) this.onPassiveTrigger(tokenRate.tokenId);
          break;
        }
      }
    }

    // スタードロップかどうか（スキル等で確定生成する場合はtypeが'star'で来るか、isNewのパッシブ判定）
    let isStar = false;
    if (isTaiyaki) {
      // たい焼きドロップはスターを兼ねない
    } else if (savedData && savedData.isStar && !isRainbow) {
      isStar = true;
    } else if (type === "star") {
      isStar = true;
      const aTypes = this.getAvailableTypes(true);
      type = aTypes[Math.floor(Math.random() * aTypes.length)]; // ランダムな色にする
    } else if (isRainbow) {
      // 虹ドロップはボム・リピート・スターを兼ねない
    } else if (isNew && !savedData && this.meteorShowerPendingStars > 0) {
      isStar = true;
      this.meteorShowerPendingStars--;
    } else if (isNew && this.starRates && this.starRates.colors && this.starRates.colors[type]) {
      const rates = this.starRates.colors[type];
      for (const tokenRate of rates) {
        if (Math.random() < tokenRate.value) {
          isStar = true;
          if (this.onPassiveTrigger) this.onPassiveTrigger(tokenRate.tokenId);
          break;
        }
      }
    }

    // --- New: Starfall (星呼びの刻印) ---
    if (!isStar && !isRainbow && !isTaiyaki && isNew && !savedData && this.starfallChance && Math.random() < this.starfallChance) {
      isStar = true;
    }

    // 基準位置を設定（top/leftは一度だけ設定し、以降transformで移動）
    const baseTop = (r * (this.orbSize + this.gap));
    const baseLeft = (c * (this.orbSize + this.gap));
    el.style.width = `${this.orbSize}px`;
    el.style.height = `${this.orbSize}px`;
    el.style.top = `${baseTop}px`;
    el.style.left = `${baseLeft}px`;

    const isEnhanced = savedData && !isRainbow && !isTaiyaki ? !!savedData.isEnhanced : false;
    const orb = { type, el, r, c, isSkyfall: isNew, baseTop, baseLeft, isEnhanced, isBomb, isRepeat, isStar, isRainbow, rainbowCount, isMoveDrop, moveTokenId, moveCount, moveSteps, moveRequired, isTaiyaki, taiyakiPart };

    if (isBomb) {
      this.addBombMark(el);
    }
    if (isRepeat) {
      this.addRepeatMark(el);
    }
    if (isStar) {
      this.addStarMark(el);
    }
    if (isEnhanced) {
      this.addPlusMark(el);
    }

    const handler = (e) => {
      if (this.processing) return;
      if (Date.now() < this.convertAnimUntil) return;
      if (this.activePointerId !== null) return;
      // 左クリックまたはタッチ・ペン入力のみ受け付ける（従来マウスイベントもサポート）
      if (e.type.startsWith('mouse') && e.button !== 0) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      if (e.type.startsWith('touch') || e.pointerType === 'touch') {
        e.preventDefault();
      }

      this.onStart(e, orb);
    };
    el.addEventListener('pointerdown', handler, { passive: false });
    el.addEventListener('mousedown', handler);
    el.addEventListener('touchstart', handler, { passive: false });

    // 強化ドロップ判定（新規生成時のみ）
    if (isNew && this.enhanceRates && !isTaiyaki) {
      let enhanced = false;
      const globalRates = this.enhanceRates.global || [];
      const colorRates = this.enhanceRates.colors?.[type] || [];
      const combinedRates = [...globalRates, ...colorRates];

      for (const tokenRate of combinedRates) {
        if (Math.random() < tokenRate.value) {
          enhanced = true;
          if (this.onPassiveTrigger) this.onPassiveTrigger(tokenRate.tokenId);
          break;
        }
      }

      if (enhanced) {
        orb.isEnhanced = true;
        this.addPlusMark(el);
      }
    }

    this.state[r][c] = orb;
    this.container.appendChild(el);

    if (isNew) {
      // 重力方向に応じて盤面外からの落下アニメーションを設定
      let offsetX = 0;
      let offsetY = 0;
      if (this.gravityDirection === 'up') {
        offsetY = (startRowOffset + 1) * (this.orbSize + this.gap);
      } else if (this.gravityDirection === 'left') {
        offsetX = (startRowOffset + 1) * (this.orbSize + this.gap);
      } else if (this.gravityDirection === 'right') {
        offsetX = -(startRowOffset + 1) * (this.orbSize + this.gap);
      } else {
        offsetY = -(startRowOffset + 1) * (this.orbSize + this.gap);
      }
      el.style.transition = 'none';
      orb.el.style.transform = this.getOrbTransform(orb, offsetX, offsetY);
      el.classList.add('orb-falling');
      orb.currentDx = offsetX;
      orb.currentDy = offsetY;
    } else {
      orb.el.style.transform = this.getOrbTransform(orb, 0, 0); // 初期状態の位置を明示的にインラインtransformで設定（ブラウザの描画バグ対策）
      orb.currentDx = 0;
      orb.currentDy = 0;
    }
  }

  render(animClass = '') {
    this.state.forEach((row, r) => {
      row.forEach((orb, c) => {
        if (orb && orb !== this.dragging) {
          const targetTop = (r * (this.orbSize + this.gap));
          const targetLeft = (c * (this.orbSize + this.gap));
          // transformで移動量を計算
          const dx = targetLeft - orb.baseLeft;
          const dy = targetTop - orb.baseTop;
          
          if (animClass === 'orb-falling') {
            const prevDx = orb.currentDx !== undefined ? orb.currentDx : 0;
            const prevDy = orb.currentDy !== undefined ? orb.currentDy : 0;
            const moveX = dx - prevDx;
            const moveY = dy - prevDy;
            const dist = Math.sqrt(moveX * moveX + moveY * moveY);
            const gridDist = Math.max(1, dist / (this.orbSize + this.gap));
            
            // 落下距離に応じた動的な落下時間 (1マスあたり約160msの平方根比例)
            const duration = Math.round(160 * Math.sqrt(gridDist));
            
            // 高速化（ファストフォワード）時は transition-duration をスケール
            const speed = this.speedMultiplier || 3;
            const factor = this.isFastForward ? (1.0 / speed) : 1.0;
            const finalDuration = duration * factor;

            orb.el.style.transition = `transform ${finalDuration}ms cubic-bezier(0.25, 1, 0.5, 1), opacity ${finalDuration}ms ease`;
            
            // 既存の落下クリーンアップ用タイマーがあればクリア
            if (orb._fallingTimeout) {
              clearTimeout(orb._fallingTimeout);
              this.activeTimeouts.delete(orb._fallingTimeout);
            }
            
            // アニメーション完了後にクラスとインラインtransitionをクリーンアップ
            const timeoutId = setTimeout(() => {
              this.activeTimeouts.delete(timeoutId);
              if (orb && orb.el && !this._isDestroyed) {
                orb.el.classList.remove('orb-falling');
                orb.el.style.transition = '';
                orb._fallingTimeout = null;
              }
            }, finalDuration);
            this.activeTimeouts.add(timeoutId);
            orb._fallingTimeout = timeoutId;
            
            orb.el.classList.add('orb-falling');

            orb.el.style.transform = this.getOrbTransform(orb, dx, dy);
            orb.currentDx = dx;
            orb.currentDy = dy;
          } else {
            // 位置が実際に変わった場合のみスタイル更新処理を実行（不要な再描画を防ぐ）
            if (dx !== orb.currentDx || dy !== orb.currentDy) {
              if (animClass) {
                orb.el.classList.add(animClass);
              } else {
                orb.el.classList.remove('orb-falling');
                if (orb._fallingTimeout) {
                  clearTimeout(orb._fallingTimeout);
                  this.activeTimeouts.delete(orb._fallingTimeout);
                  orb._fallingTimeout = null;
                }
              }

              if (this.dragging) {
                // ドラッグ中の入れ替え: スワップ頻度（操作速度）に応じて transition 時間を 75ms から 120ms の間で動的に変更
                const duration = Math.max(75, Math.min(120, this.timeSinceLastSwap || 120));
                orb.el.style.transition = `transform ${duration}ms cubic-bezier(0.25, 1, 0.5, 1)`;
              } else {
                orb.el.style.transition = '';
              }

              orb.el.style.transform = this.getOrbTransform(orb, dx, dy);
              orb.currentDx = dx;
              orb.currentDy = dy;
            } else {
              // 位置が変わっていないが、animClassが指定された場合はクラスの付与等のみ行う
              if (animClass) {
                orb.el.classList.add(animClass);
              }
            }
          }
          orb.r = r;
          orb.c = c;
        }
      });
    });
  }

  onStart(e, orbOrR, c) {
    if (this.processing) return;
    if (this.activePointerId !== null) return; // すでに操作中ならマルチタッチを無視

    let target;
    if (typeof orbOrR === 'object') {
      target = orbOrR;
    } else {
      // Fallback (old signature support)
      target = this.state[orbOrR][c];
    }

    if (!target) return;

    // pointerId を取得（テスト等の MouseEvent では pointerId が undefined なので fallback-id とする）
    const pid = e && typeof e.pointerId !== 'undefined' ? e.pointerId : 'fallback-id';
    this.activePointerId = pid;

    // 画面外ドラッグを追従するため pointer capture を設定
    if (e && e.currentTarget && typeof e.currentTarget.setPointerCapture === 'function') {
      try {
        e.currentTarget.setPointerCapture(pid);
      } catch (err) {
        console.warn("setPointerCapture failed", err);
      }
    }

    this._boardRect = this.container.getBoundingClientRect(); // ボード位置をキャッシュ
    this.isPointerDown = false;
    this.updateFastForwardState();
    this.erasedByBombColors = [];

    // 操作開始前に、盤面の全ドロップの skyfall フラグをリセットする
    this.state.forEach(row => {
      row.forEach(orb => {
        if (orb) {
          orb.isSkyfall = false;
          // 残留している可能性のある落下用クラスとスタイルを完全にクリーンアップする
          orb.el.classList.remove('orb-falling');
          orb.el.style.transition = '';
          if (orb._fallingTimeout) {
            clearTimeout(orb._fallingTimeout);
            this.activeTimeouts.delete(orb._fallingTimeout);
            orb._fallingTimeout = null;
          }
        }
      });
    });

    this.fingerTransformHistory = [];
    if (this.fingerTransformConfig) {
      this.applyFingerTransform(target);
    }

    this.lastSwapTime = null;
    this.timeSinceLastSwap = null;
    // 二つ名判定用: この手番でドロップを動かしたマス数
    this.currentMoveSteps = 0;
    // 導火線: この手番にムーブドロップが通ったマス
    this.moveDropPath = new Set();
    if (target.isMoveDrop) this.moveDropPath.add(`${target.r},${target.c}`);

    soundManager.playSE(SE_IDS.DRAG_START);
    this.dragging = target;
    this.dragging.el.classList.add("orb-grabbing");
    this.dragging.el.style.zIndex = "100";

    // 一筆書きの誓約: ドラッグ開始時に訪問済みセットを初期化
    if (this.hasOneStrokeSeal) {
      this.oneStrokeVisited = new Set();
      this.oneStrokeVisited.add(`${target.r},${target.c}`);
      this._createOneStrokeIndicator(target.r, target.c);
    }

    if (this.comboEl) this.comboEl.style.display = "none";

    this.moveStart = null;
    this._lastMovePoint = null; // rAF用

    // pointer イベントがサポートされているか、またはテストの MouseEvent に応じて登録
    if (e && e.type.startsWith('pointer')) {
      window.addEventListener("pointermove", this.onMove);
      window.addEventListener("pointerup", this.onEnd);
      window.addEventListener("pointercancel", this.onEnd);
    } else {
      window.addEventListener("mousemove", this.onMove);
      window.addEventListener("mouseup", this.onEnd);
      window.addEventListener("touchmove", this.onMove, { passive: false });
      window.addEventListener("touchend", this.onEnd);
      window.addEventListener("touchcancel", this.onEnd);
    }
  }

  getNearestGridCell(x, y) {
    const cellSize = this.orbSize + this.gap;
    
    // 現在の座標に最も近いセルを Math.round で計算
    const targetC = Math.max(0, Math.min(this.cols - 1, Math.round(x / cellSize - 0.5)));
    const targetR = Math.max(0, Math.min(this.rows - 1, Math.round(y / cellSize - 0.5)));
    
    const currR = this.dragging.r;
    const currC = this.dragging.c;
    
    if (targetR === currR && targetC === currC) {
      return { r: currR, c: currC };
    }
    
    // 現在位置とターゲット位置の中心座標
    const ccX = (currC + 0.5) * cellSize;
    const ccY = (currR + 0.5) * cellSize;
    const tcX = (targetC + 0.5) * cellSize;
    const tcY = (targetR + 0.5) * cellSize;
    
    const distToCurrent = Math.hypot(x - ccX, y - ccY);
    const distToTarget = Math.hypot(x - tcX, y - tcY);
    
    // ヒステリシスしきい値設定
    // 隣接（上下左右）の場合は少しの侵入でOKだが、斜め移動は意図的な操作を重視するため、より中心に近づく必要がある
    const isDiagonal = targetR !== currR && targetC !== currC;
    const thresholdRatio = isDiagonal ? 0.70 : 0.85; 
    
    if (distToTarget < distToCurrent * thresholdRatio) {
      return { r: targetR, c: targetC };
    }
    
    return { r: currR, c: currC };
  }

  onMove(e) {
    if (!this.dragging) return;
    
    // pointerId をチェック
    const pid = e && typeof e.pointerId !== 'undefined' ? e.pointerId : 'fallback-id';
    if (pid !== this.activePointerId) return;

    if (e.type === "touchmove") e.preventDefault();

    const point = e.touches ? e.touches[0] : e;
    const rect = this._boardRect || this.container.getBoundingClientRect(); // キャッシュ優先
    const x = point.clientX - rect.left;
    const y = point.clientY - rect.top;

    // 1. ドラッグ中のオーブの位置を同期的に更新（描画ラグの解消、極上の追従性）
    const dx = x - this.orbSize / 2 - this.dragging.baseLeft;
    const dy = y - this.orbSize / 2 - this.dragging.baseTop;
    this.dragging.el.style.transform = this.getOrbTransform(this.dragging, dx, dy, 1.25);

    // 2. セルの入れ替え処理と盤面のレンダリングは rAF で非同期にスケジュールしてパフォーマンスを維持
    this._lastMovePoint = { clientX: point.clientX, clientY: point.clientY };

    if (!this._rafId) {
      this._rafId = requestAnimationFrame(() => {
        this._rafId = null;
        if (!this.dragging || !this._lastMovePoint) return;

        const rectCached = this._boardRect || this.container.getBoundingClientRect(); // キャッシュ優先
        const rx = this._lastMovePoint.clientX - rectCached.left;
        const ry = this._lastMovePoint.clientY - rectCached.top;

        // 距離とヒステリシスに基づくセル判定
        const { r: nr, c: nc } = this.getNearestGridCell(rx, ry);

        if (nr !== this.dragging.r || nc !== this.dragging.c) {
          const now = Date.now();
          this.timeSinceLastSwap = this.lastSwapTime ? (now - this.lastSwapTime) : 120;
          this.lastSwapTime = now;

          // 最初の一歩でタイマーを起動
          if (!this.moveStart) {
            this.moveStart = Date.now();
            this.timerId = setInterval(this.updateTimer, 20);
            if (this.onMoveStart) this.onMoveStart();
          }

          // 一筆書きの誓約: 通過済みセルへの移動をブロック
          if (this.hasOneStrokeSeal && this.oneStrokeVisited) {
            const visitKey = `${nr},${nc}`;
            if (this.oneStrokeVisited.has(visitKey)) {
              return;
            }
            this.oneStrokeVisited.add(visitKey);
            this._createOneStrokeIndicator(nr, nc);
          }

          const target = this.state[nr][nc];
          this.state[nr][nc] = this.dragging;
          this.state[this.dragging.r][this.dragging.c] = target;

          target.r = this.dragging.r;
          target.c = this.dragging.c;
          this.dragging.r = nr;
          this.dragging.c = nc;
          this.currentMoveSteps = (this.currentMoveSteps || 0) + 1;

          this._incrementMoveDropCount(this.dragging);
          if (target) {
            this._incrementMoveDropCount(target);
            this.applyFingerTransform(target);
          }
          this._recordMoveDropPath(this.dragging);
          if (target) this._recordMoveDropPath(target);

          soundManager.playSE(SE_IDS.DRAG_MOVE);
          this.render(); // 他オーブの位置関係を更新
        }
      });
    }
  }

  updateTimer() {
    const elapsed = Date.now() - this.moveStart;
    const remain = Math.max(0, this.timeLimit - elapsed);
    this.timerProgress = remain / this.timeLimit; // Update progress for external display
    // If timerBar exists (it might not in new design), update it
    if (this.timerBar) {
      this.timerBar.style.width = `${this.timerProgress * 100}%`;
    }
    this.updateTimerDisplay(remain);
    
    // 残り3秒からカウントダウン音
    if (remain > 0 && remain <= 3000 && Math.floor(remain / 1000) !== Math.floor((remain + 20) / 1000)) {
      soundManager.playSE(SE_IDS.TIME_TICK);
    }

    if (remain <= 0) {
      soundManager.playSE(SE_IDS.TIME_OVER);
      this.onEnd();
    }
  }

  // 導火線: ムーブドロップが通ったマスを記録する
  _recordMoveDropPath(orb) {
    if (!orb || !orb.isMoveDrop) return;
    if (!this.moveDropPath) this.moveDropPath = new Set();
    this.moveDropPath.add(`${orb.r},${orb.c}`);
  }

  _incrementMoveDropCount(orb) {
    if (!orb || !orb.isMoveDrop) return;
    orb.moveSteps++;
    const required = orb.moveRequired || 5;
    if (orb.moveSteps >= required) {
      const boost = this.realtimeBonuses?.moveDropBoost || 0;
      orb.moveCount += (1 + boost);
      orb.moveSteps = 0;
      const textEl = orb.el.querySelector('.move-count-text');
      if (textEl) {
        textEl.innerText = orb.moveCount;
        textEl.classList.remove('rainbow-hit-pulse');
        void textEl.offsetWidth;
        textEl.classList.add('rainbow-hit-pulse'); // ポップアニメーションを流用
      }
    }
  }

  updateTimerDisplay(remainMs) {
    if (!this.timerText) return;
    const seconds = remainMs / 1000;
    // 操作中（remainMs < timeLimit かつ remainMs > 0）は小数点第1位まで表示
    // それ以外（初期状態や終了時）は、端数がある場合のみ小数点表示
    if (remainMs > 0 && remainMs < this.timeLimit) {
      this.timerText.innerText = `${seconds.toFixed(1)}s`;
    } else {
      // 整数なら整数表示、そうでなければ小数点第1位
      const displaySec = Math.round(seconds * 10) / 10;
      this.timerText.innerText = `${displaySec}s`;
    }
  }

  /** ドラッグ中に window へ登録したイベントリスナーをすべて解除する */
  _removeDragListeners() {
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onEnd);
    window.removeEventListener("pointercancel", this.onEnd);
    window.removeEventListener("mousemove", this.onMove);
    window.removeEventListener("mouseup", this.onEnd);
    window.removeEventListener("touchmove", this.onMove);
    window.removeEventListener("touchend", this.onEnd);
    window.removeEventListener("touchcancel", this.onEnd);
  }

  onEnd(e) {
    if (e) {
      const pid = e && typeof e.pointerId !== 'undefined' ? e.pointerId : 'fallback-id';
      if (pid !== this.activePointerId) return;
    }
    if (!this.dragging) return;

    if (e && e.currentTarget && typeof e.currentTarget.releasePointerCapture === "function") {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }

    this.activePointerId = null;

    soundManager.playSE(SE_IDS.DRAG_END);
    clearInterval(this.timerId);
    this.timerProgress = 1; // Reset progress
    if (this.timerBar) this.timerBar.style.width = "100%";
    this.updateTimerDisplay(this.timeLimit);

    // rAFをキャンセル
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._lastMovePoint = null;
    this._boardRect = null; // キャッシュをクリア

    // --- 操作時間の計測と記録 ---
    this.lastTurnRemainingTimeMs = 0;
    this.lastTurnElapsedMs = 0;
    if (this.moveStart) {
      const elapsed = Date.now() - this.moveStart;
      this.totalMoveTimeRef.current += elapsed;
      this.lastTurnRemainingTimeMs = Math.max(0, this.timeLimit - elapsed);
      this.lastTurnElapsedMs = Math.min(this.timeLimit, Math.max(0, elapsed));
    }

    const target = this.dragging;
    const hasMoved = !!this.moveStart;

    // ドラッグしていたオーブを元のマスの位置に滑らかにスナップさせる
    target.el.classList.remove("orb-grabbing");
    target.el.classList.add("orb-returning");
    
    const targetTop = (target.r * (this.orbSize + this.gap));
    const targetLeft = (target.c * (this.orbSize + this.gap));
    const dx = targetLeft - target.baseLeft;
    const dy = targetTop - target.baseTop;
    
    target.el.style.transition = 'transform 120ms cubic-bezier(0.25, 1, 0.5, 1)';
    target.el.style.transform = this.getOrbTransform(target, dx, dy);
    target.el.style.zIndex = "";
    
    this.dragging = null;

    // 全てのイベントハンドラをクリーンアップ
    this._removeDragListeners();

    // 一筆書きインジケーターのクリーンアップ
    this._clearOneStrokeIndicators();
    this.oneStrokeVisited = null;

    // ドラッグ終了時に盤面全体の transition/クラスを一旦リセット
    this.state.forEach(row => {
      row.forEach(orb => {
        if (orb && orb !== target) {
          orb.el.classList.remove('orb-falling');
          orb.el.style.transition = '';
          if (orb._fallingTimeout) {
            clearTimeout(orb._fallingTimeout);
            this.activeTimeouts.delete(orb._fallingTimeout);
            orb._fallingTimeout = null;
          }
        }
      });
    });

    this.render();

    // クロノス・ストップ中はprocess()に進まない
    if (this.chronosStopActive) {
      // スナップアニメーションのクラスのクリーンアップはクロノス・ストップ中であっても行う
      setTimeout(() => {
        if (target && target.el) {
          target.el.classList.remove("orb-returning");
          target.el.style.transition = '';
        }
      }, 120);
      return;
    }

    // パズル操作が終了したので、倍速用ポインターのタッチ状態をリセットする
    this.isPointerDown = false;
    this.updateFastForwardState();

    // スナップアニメーションの完了を待ってから、必要に応じて process() を実行する
    setTimeout(() => {
      if (target && target.el) {
        target.el.classList.remove("orb-returning");
        target.el.style.transition = '';
      }
      
      // 修正: 動かしていない（スワップしていない）場合はターンを進めない
      if (!hasMoved) {
        return;
      }
      
      if (!this._isDestroyed) {
        this.process();
      }
    }, 120);
  }

  setSpawnWeights(weights) {
    this.spawnWeights = { ...weights };
  }

  // --- Skill Actions ---
  // 指定された色のドロップを左上から順に整列させ、他のドロップを下・右に詰める
  organizeColor(targetColor) {
    if (this.processing) return;

    const D_list = [];
    const O_list = [];

    // 下から上、右から左の順に走査して分類
    for (let r = this.rows - 1; r >= 0; r--) {
      for (let c = this.cols - 1; c >= 0; c--) {
        const orb = this.state[r][c];
        if (orb) {
          if (orb.type === targetColor) {
            D_list.push(orb);
          } else {
            O_list.push(orb);
          }
        }
      }
    }

    // 新しい盤面状態を初期化
    const newState = Array.from({ length: this.rows }, () => Array(this.cols).fill(null));

    // 他のドロップ（O_list）を下から上、右から左の順に配置
    let oIdx = 0;
    for (let r = this.rows - 1; r >= 0; r--) {
      for (let c = this.cols - 1; c >= 0; c--) {
        if (oIdx < O_list.length) {
          newState[r][c] = O_list[oIdx++];
        }
      }
    }

    // 整理対象ドロップ（D_list）を残りの空きスペース（上部・左側）に左上から右の順に配置
    let dIdx = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (newState[r][c] === null && dIdx < D_list.length) {
          newState[r][c] = D_list[dIdx++];
        }
      }
    }

    // 状態を更新
    this.state = newState;

    // 再描画（落下アニメーション付きで各ドロップの移動を表現）
    this.render('orb-falling');
  }

  // 指定された色のドロップを全て削除し、コンボ換算消去数と生の個数を返す非同期メソッド
  async eraseColor(targetColor) {
    if (this.processing) return { erasedCount: 0, rawCount: 0 };
    this.processing = true;

    const matchedOrbs = [];
    let erasedCount = 0; // 特殊ドロップ2倍換算の消去数
    let rawCount = 0;    // 実際の消去個数

    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && orb.type === targetColor) {
          matchedOrbs.push(orb);
          // ボム、リピート、スター、虹、ムーブドロップなどの特殊ドロップ判定
          const isSpecial = orb.isBomb || orb.isRepeat || orb.isStar || orb.isRainbow || orb.isMoveDrop;
          erasedCount += isSpecial ? 2 : 1;
          rawCount += 1;
        }
      });
    });

    if (matchedOrbs.length === 0) {
      this.processing = false;
      return { erasedCount: 0, rawCount: 0 };
    }

    // 消去アニメーションクラスの付与とエフェクト生成
    matchedOrbs.forEach((orb) => {
      orb.el.classList.add("orb-matching");
      this.createOrbEffect('len5', orb.r, orb.c);
    });

    soundManager.playSE(SE_IDS.BOMB_EXPLODE);

    // アニメーション完了を待つ (300ms)
    await this.sleep(300);
    if (this._isDestroyed) return { erasedCount, rawCount };

    // DOMからドロップ要素を削除し、盤面状態をクリア
    matchedOrbs.forEach((orb) => {
      orb.el.remove();
      this.state[orb.r][orb.c] = null;
    });

    // 少し待機してから落下処理を実行
    await this.sleep(100);
    if (this._isDestroyed) return { erasedCount, rawCount };

    // 落下および新規ドロップ補充
    await this.simultaneousGravity();
    if (this._isDestroyed) return { erasedCount, rawCount };

    // 落下アニメーションの完了を待機
    await this.sleep(450);
    if (this._isDestroyed) return { erasedCount, rawCount };

    this.processing = false;
    this._flushPendingBoardOps();
    return { erasedCount, rawCount };
  }

  // 盤面上のすべてのドロップを指定した色の強化（プラス）ドロップに変換する
  changeBoardToEnhancedColor(targetColor) {
    if (this._isDestroyed) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && !orb.isMoveDrop && !orb.isTaiyaki && !orb.isRainbow) {
          orb.type = targetColor;
          orb.isEnhanced = true;
          // DOM要素のクラスと見た目の更新
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${targetColor}`;
          orb.el.querySelector(".orb-inner").className = `orb-inner orb-${targetColor} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[targetColor];
          // プラス（強化）マークを追加
          this.addPlusMark(orb.el);
        }
      });
    });
    // 再描画
    this.render();
  }

  convertColor(fromType, toType) {
    if (this.processing) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && orb.type === fromType && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.type = toType;
          // Update shape and color
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${toType}`;
          orb.el.querySelector(".orb-inner").className = `orb-inner orb-${toType} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[toType];
          this.applyAlchemyToOrb(orb, toType);
        }
      });
    });
  }

  convertMultiColor(types, toType) {
    if (this.processing) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && types.includes(orb.type) && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.type = toType;
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${toType}`;
          orb.el.querySelector(".orb-inner").className = `orb-inner orb-${toType} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[toType];
          this.applyAlchemyToOrb(orb, toType);
        }
      });
    });
  }

  convertPairColors(mapping) {
    if (this.processing) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && mapping[orb.type] && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          const toType = mapping[orb.type];
          orb.type = toType;
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${toType}`;
          orb.el.querySelector(".orb-inner").className = `orb-inner orb-${toType} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[toType];
          this.applyAlchemyToOrb(orb, toType);
        }
      });
    });
  }

  applyAlchemyToOrb(orb, color) {
    if (!orb || orb.isRainbow || orb.isMoveDrop || orb.isTaiyaki) return;
    const level = this.alchemyPassives?.[color];
    if (!level) return;

    // 1. 強化ドロップにする
    if (!orb.isEnhanced) {
      orb.isEnhanced = true;
      this.addPlusMark(orb.el);
    }

    // 2. 確率で特殊化
    const prob = [0.03, 0.05, 0.10][level - 1] || 0;
    if (Math.random() < prob) {
      if (!orb.isStar && !orb.isBomb && !orb.isRepeat) {
        const rand = Math.random();
        if (rand < 1/3) {
          orb.isBomb = true;
          this.addBombMark(orb.el);
        } else if (rand < 2/3) {
          orb.isRepeat = true;
          this.addRepeatMark(orb.el);
        } else {
          orb.isStar = true;
          this.addStarMark(orb.el);
        }
      }
    }
  }

  spawnRegeneratedDrops(colorList) {
    if (this.processing || !colorList || colorList.length === 0) return;
    const targets = colorList.slice(0, 30);
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          candidates.push(orb);
        }
      }
    }
    // Shuffle candidates
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const count = Math.min(targets.length, candidates.length);
    for (let i = 0; i < count; i++) {
      const orb = candidates[i];
      const type = targets[i];
      orb.type = type;
      if (orb.el) {
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
        const inner = orb.el.querySelector('.orb-inner');
        if (inner) {
          inner.className = `orb-inner orb-${type} shadow-lg`;
          const star = inner.querySelector('.enhanced-mark');
          const bomb = inner.querySelector('.bomb-mark');
          const repeat = inner.querySelector('.repeat-mark');
          const starMark = inner.querySelector('.star-mark');
          inner.innerHTML = '';
          const iconSpan = document.createElement("span");
          iconSpan.className = "material-icons-round text-white text-3xl select-none";
          iconSpan.innerText = this.icons[type];
          inner.appendChild(iconSpan);
          if (star) inner.appendChild(star);
          if (bomb) inner.appendChild(bomb);
          if (repeat) inner.appendChild(repeat);
          if (starMark) inner.appendChild(starMark);
        }
      }
      this.applyAlchemyToOrb(orb, type);
    }
  }

  /** 全ドロップをスター＋プラスにする（試練の合格時。リピートは付けない） */
  makeAllOrbsStarPlus() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.isStar = true;
          orb.isEnhanced = true;
          if (orb.el) {
            this.addStarMark(orb.el);
            this.addPlusMark(orb.el);
          }
        }
      }
    }
  }

  makeAllOrbsPlus() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.isEnhanced = true;
          if (orb.el) {
            this.addPlusMark(orb.el);
          }
        }
      }
    }
  }

  // --- Star Drop Skills ---
  spawnStarRandom(count) {
    if (this.processing) return;
    const normalOrbs = [];
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && !orb.isStar && !orb.isBomb && !orb.isRepeat && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          normalOrbs.push(orb);
        }
      });
    });

    // Shuffle and pick
    for (let i = normalOrbs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [normalOrbs[i], normalOrbs[j]] = [normalOrbs[j], normalOrbs[i]];
    }

    const targets = normalOrbs.slice(0, count);
    targets.forEach(orb => {
      orb.isStar = true;
      this.addStarMark(orb.el);
    });
  }

  spawnPlusRandom(count) {
    if (this.processing) {
      this._pendingBoardOps.push(() => this.spawnPlusRandom(count));
      return;
    }
    const normalOrbs = [];
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && !orb.isEnhanced && !orb.isBomb && !orb.isRepeat && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          normalOrbs.push(orb);
        }
      });
    });

    // Shuffle and pick
    for (let i = normalOrbs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [normalOrbs[i], normalOrbs[j]] = [normalOrbs[j], normalOrbs[i]];
    }

    const targets = normalOrbs.slice(0, count);
    targets.forEach(orb => {
      orb.isEnhanced = true;
      if (orb.el) {
        this.addPlusMark(orb.el);
      }
    });
  }

  convertStarTargeted(count, targetColor) {
    if (this.processing) return;
    const targetOrbs = [];
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && orb.type === targetColor && !orb.isStar && !orb.isBomb && !orb.isRepeat && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          targetOrbs.push(orb);
        }
      });
    });

    if (count !== "all") {
      // Shuffle and pick if limit exists
      for (let i = targetOrbs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [targetOrbs[i], targetOrbs[j]] = [targetOrbs[j], targetOrbs[i]];
      }
      targetOrbs.splice(count);
    }

    targetOrbs.forEach(orb => {
      orb.isStar = true;
      this.addStarMark(orb.el);
    });
  }

  // tokenInfo: { name: string, id: string } が渡るとパズル後演出と同じスタイルのトークンバナーを表示する
  async animateComboAdd(amount, tokenInfo = null) {
    if (amount <= 0) return;

    // --- トークン演出モード ---
    if (tokenInfo) {
      if (this.currentCombo >= MAX_COMBO) return;
      this.currentCombo = Math.min(this.currentCombo + amount, MAX_COMBO);
      this.onCombo(this.currentCombo);

      // onPassiveTriggerでトークンを跳ねさせる
      if (tokenInfo.id && this.onPassiveTrigger) {
        this.onPassiveTrigger(tokenInfo.id);
      }

      // コンボ音再生
      const pitch = Math.min(2.0, 1.0 + (this.currentCombo * 0.05));
      soundManager.playSE(SE_IDS.MATCH_NORMAL, pitch);

      if (this.comboEl) {
        const safeCombo = isNaN(this.currentCombo) ? 0 : this.currentCombo;

        // 先に comboEl の HTML をコンボ数で更新（既存のコンボカウンタ自体は更新）
        this.comboEl.innerHTML = `<span class="combo-number combo-number--token" id="rt-combo-num">${formatJapaneseNumber(safeCombo)}</span><span class="combo-label">COMBO</span>`;
        this.comboEl.classList.remove('animate-combo-pop');
        void this.comboEl.offsetWidth;
        this.comboEl.classList.add('animate-combo-pop');

        // トークンバナー: combo-bonus-add + combo-step-label 形式（パズル後演出と同じ CSS）
        const numEl = this.comboEl.querySelector('#rt-combo-num');
        if (numEl) {
          // 古いバナーを削除
          this.comboEl.querySelectorAll('.combo-bonus-add').forEach(el => el.remove());

          const bonusEl = document.createElement('span');
          // 5超えの場合は --large クラスで大きめに表示
          bonusEl.className = `combo-bonus-add${amount > 5 ? ' combo-bonus-add--large' : ''}`;
          bonusEl.innerHTML = `+${formatJapaneseNumber(amount)}<span class="combo-step-label">${tokenInfo.name}</span>`;
          numEl.parentNode.appendChild(bonusEl);

          // アニメーション完了後にバナーを削除
          await this.sleep(amount > 5 ? 650 : 500);
          if (!this._isDestroyed) {
            this.comboEl.querySelectorAll('.combo-bonus-add').forEach(el => el.remove());
          }
        } else {
          await this.sleep(300);
        }
      } else {
        await this.sleep(300);
      }
      return;
    }

    // --- 通常モード（トークン情報なし）---

    // 5より多い場合は一括で加算する簡略演出
    if (amount > 5) {
      if (this.currentCombo >= MAX_COMBO) return;
      this.currentCombo = Math.min(this.currentCombo + amount, MAX_COMBO);
      this.onCombo(this.currentCombo);

      // コンボ音の再生（新しいコンボ数に応じたピッチで1回のみ再生）
      const pitch = Math.min(2.0, 1.0 + (this.currentCombo * 0.05));
      soundManager.playSE(SE_IDS.MATCH_NORMAL, pitch);

      if (this.comboEl) {
        const safeCombo = isNaN(this.currentCombo) ? 0 : this.currentCombo;
        this.comboEl.innerHTML = `<span class="combo-number">${formatJapaneseNumber(safeCombo)}</span><span class="combo-label">COMBO</span>`;
        this.comboEl.classList.remove('animate-combo-pop');
        void this.comboEl.offsetWidth;
        this.comboEl.classList.add('animate-combo-pop');
      }
      await this.sleep(150); // ぽんと加算された後の短い余韻ウェイト
      return;
    }

    // 5以下の場合は従来通りの段階的な演出
    const stepDelay = Math.max(50, Math.min(250, 600 / amount)); // 段階的に増えるように速度調整
    for (let i = 0; i < amount; i++) {
      if (this.currentCombo >= MAX_COMBO) break;
      this.currentCombo = Math.min(this.currentCombo + 1, MAX_COMBO);
      this.onCombo(this.currentCombo);
      
      // コンボ音の再生（ピッチを段階的に上げる）
      const pitch = Math.min(2.0, 1.0 + (this.currentCombo * 0.05));
      soundManager.playSE(SE_IDS.MATCH_NORMAL, pitch);

      if (this.comboEl) {
        const safeCombo = isNaN(this.currentCombo) ? 0 : this.currentCombo;
        this.comboEl.innerHTML = `<span class="combo-number">${formatJapaneseNumber(safeCombo)}</span><span class="combo-label">COMBO</span>`;
        this.comboEl.classList.remove('animate-combo-pop');
        void this.comboEl.offsetWidth;
        this.comboEl.classList.add('animate-combo-pop');
      }
      await this.sleep(stepDelay);
      if (this._isDestroyed) return;
    }
  }

  changeBoardColors(types) {
    if (this.processing) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          const type = types[Math.floor(Math.random() * types.length)];
          orb.type = type;
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
          orb.el.querySelector(".orb-inner").className = `orb-inner orb-${type} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[type];
          this.applyAlchemyToOrb(orb, type);
        }
      });
    });
  }

  fixRowColor(rowIdx, type) {
    if (this.processing) return;

    let targetRow = rowIdx;
    if (rowIdx === -1) {
      targetRow = this.rows - 1;
    } else if (rowIdx === 'center') {
      targetRow = Math.floor(this.rows / 2);
    }

    if (targetRow < 0 || targetRow >= this.rows) return;

    this.state[targetRow].forEach((orb) => {
      if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
        orb.type = type;
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
        orb.el.querySelector(".orb-inner").className = `orb-inner orb-${type} shadow-lg`;
        const span = orb.el.querySelector("span");
        if (span) span.innerText = this.icons[type];
        this.applyAlchemyToOrb(orb, type);
      }
    });
  }

  fixColColor(colIdx, type) {
    if (this.processing) return;

    let targetCol = colIdx;
    if (colIdx === -1) {
      targetCol = this.cols - 1;
    } else if (colIdx === 'center') {
      targetCol = Math.floor(this.cols / 2);
    }

    if (targetCol < 0 || targetCol >= this.cols) return;

    this.state.forEach(row => {
      const orb = row[targetCol];
      if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
        orb.type = type;
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
        orb.el.querySelector(".orb-inner").className = `orb-inner orb-${type} shadow-lg`;
        const span = orb.el.querySelector("span");
        if (span) span.innerText = this.icons[type];
        this.applyAlchemyToOrb(orb, type);
      }
    });
  }

  // --- Step 4: 強化ドロップ操作 ---
  enhanceColorOrbs(colors) {
    if (this.processing) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && colors.includes(orb.type) && !orb.isEnhanced && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.isEnhanced = true;
          this.addPlusMark(orb.el);
        }
      });
    });
  }

  // --- Step 4: クロノス・ストップ ---
  activateChronosStop(duration = 10000) {
    if (this.processing) return;
    this.chronosStopActive = true;
    clearInterval(this.timerId);
    this.moveStart = null;
    clearTimeout(this.chronosTimerId);
    this.chronosTimerId = setTimeout(() => {
      this.endChronosStop();
    }, duration);
  }

  endChronosStop() {
    this.chronosStopActive = false;
    clearTimeout(this.chronosTimerId);
    this.chronosTimerId = null;
    clearInterval(this.timerId);
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.dragging) {
      this.dragging.el.classList.remove("orb-grabbing");
      this.dragging.el.style.zIndex = "";
      this.dragging = null;
    }
    // ドラッグ中に終了した場合も操作中ポインターを解放する
    // （解放しないと onEnd が dragging=null で早期 return し、以降の操作がすべて弾かれる）
    this.activePointerId = null;
    this._lastMovePoint = null;
    this._boardRect = null;
    this._removeDragListeners();
    this.render();
    this.process();
  }

  addBombMark(el) {
    if (el.querySelector('.bomb-mark')) return;
    const bombSpan = document.createElement('span');
    bombSpan.className = 'bomb-mark material-icons-round';
    bombSpan.style.color = 'white';
    bombSpan.innerText = 'cyclone';
    el.appendChild(bombSpan);
  }

  addRepeatMark(el) {
    if (el.querySelector('.repeat-mark')) return;
    const repeatSpan = document.createElement('span');
    repeatSpan.className = 'repeat-mark material-icons-round absolute bottom-0 left-0 text-white text-xs drop-shadow-md font-bold z-10';
    repeatSpan.style.color = 'white';
    repeatSpan.innerText = 'autorenew';
    el.appendChild(repeatSpan);
  }

  addStarMark(el) {
    if (el.querySelector('.star-mark')) return;
    const starSpan = document.createElement('span');
    starSpan.className = 'star-mark material-icons-round absolute bottom-0 right-0 text-yellow-300 text-sm drop-shadow-md font-bold z-10';
    starSpan.innerText = 'star';
    el.appendChild(starSpan);
  }

  /** 特殊消し形状に応じたエフェクトを生成 */
  createShapeEffect(shape, group) {
    if (!group || group.length === 0) return;

    // 各ドロップに形状別の消滅用クラスを付与
    const animationClass = `orb-matching-${shape.replace('_', '-')}`;
    group.forEach(orb => {
      if (orb && orb.el) {
        orb.el.classList.add(animationClass);
      }
    });
  }

  /** 特殊ドロップ消滅時のエフェクト生成 (ボム、スター、虹用) */
  createOrbEffect(type, r, c) {
    const effectEl = document.createElement('div');
    effectEl.className = `shape-effect effect-${type}`;

    const top = r * (this.orbSize + this.gap) + this.orbSize / 2;
    const left = c * (this.orbSize + this.gap) + this.orbSize / 2;

    effectEl.style.top = `${top}px`;
    effectEl.style.left = `${left}px`;

    this.container.appendChild(effectEl);
    effectEl.addEventListener('animationend', () => effectEl.remove(), { once: true });
    setTimeout(() => { if (effectEl.parentNode) effectEl.remove(); }, 1000);
  }

  async forceRefresh() {
    if (this.processing) return;
    this.processing = true;

    // 1. Clear all orbs with animation
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && !orb.isMoveDrop && !orb.isTaiyaki) orb.el.classList.add("orb-matching");
      });
    });

    await this.sleep(300);
    if (this._isDestroyed) return;

    this.state.forEach((row, r) => {
      row.forEach((orb, c) => {
        if (orb && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.el.remove();
          this.state[r][c] = null;
        }
      });
    });

    await this.sleep(100);
    if (this._isDestroyed) return;

    // 2. Gravity naturally spawns new orbs
    await this.simultaneousGravity();
    if (this._isDestroyed) return;
    await this.sleep(450);
    if (this._isDestroyed) return;

    // this.processing = false; // process() にロック管理を委ねる
    this.process(); // Start natural combo sequence
  }

  sortOrbs(color) {
    // 盤面全体の有効なオーブ（ムーブドロップや空きスロットを除く）を集める
    const allOrbs = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isMoveDrop && !orb.isTaiyaki) {
          allOrbs.push(orb);
        }
      }
    }

    // color属性のオーブとそれ以外のオーブに分ける
    const targetOrbs = allOrbs.filter(o => o.type === color);
    const otherOrbs = allOrbs.filter(o => o.type !== color);

    // ソートされた新しいオーブのリスト（対象オーブが先頭、残りはその後）
    const sortedOrbs = [...targetOrbs, ...otherOrbs];

    // 新しい配置を作成
    let idx = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const currentOrb = this.state[r][c];
        if (currentOrb && !currentOrb.isMoveDrop && !currentOrb.isTaiyaki) {
          const nextOrb = sortedOrbs[idx++];
          this.state[r][c] = nextOrb;
          nextOrb.r = r;
          nextOrb.c = c;
          
          // ビジュアル上の位置（top/left）を更新
          const baseTop = (r * (this.orbSize + this.gap));
          const baseLeft = (c * (this.orbSize + this.gap));
          nextOrb.baseTop = baseTop;
          nextOrb.baseLeft = baseLeft;
          if (nextOrb.el) {
            nextOrb.el.style.top = `${baseTop}px`;
            nextOrb.el.style.left = `${baseLeft}px`;
          }
        }
      }
    }
    this.render();
  }

  // 処理中に保留された盤面操作（プラス/リピート生成など）をまとめて適用する
  _flushPendingBoardOps() {
    if (this._isDestroyed || this.processing || !this._pendingBoardOps?.length) return;
    const ops = this._pendingBoardOps;
    this._pendingBoardOps = [];
    ops.forEach(op => op());
  }

  async process() {
    this.processing = true;
    this.currentCombo = 0;
    this.taiyakiTurnInfo = { bakes: 0, stars: 0, bodies: 0 };
    this.cursedComboRemoved = 0;
    this.clearsThisTurn = 0;
    this.autoFastForward = false;
    if (this.comboEl) {
      this.comboEl.innerText = "";
      this.comboEl.style.display = "block";
    }
    const colorComboCounts = {};
    const erasedColorCounts = {};
    this.types.forEach(t => {
      colorComboCounts[t] = 0;
      erasedColorCounts[t] = 0;
    });
    let hasSkyfallCombo = false;
    this.starCrossBoostActive = false;
    const shapes = []; // 特殊消し形状判定結果を蓄積
    const detailedShapes = []; // 新設: マッチごとの詳細情報 { shape, color, length }
    let overLinkMultiplier = 1; // 過剰結合倍率

    // --- 全消し判定用のカウンター ---
    const initialOrbCount = this.state.flat().filter(orb => orb !== null).length;
    let clearedInitialOrbs = 0;

    // --- ボムで消えたドロップ数のカウンター ---
    let erasedByBombTotal = 0;
    const erasedRowInfos = [];
    const erasedColumnInfos = [];

    // --- リピートドロップで消えた回数のカウンター ---
    let erasedByRepeatTotal = 0;

    // --- スタードロップで消えた数のカウンター ---
    let erasedByStarTotal = 0;

    // --- 特殊ドロップ自体の消滅数のカウンター ---
    let bombSelfErased = 0;
    let repeatSelfErased = 0;
    let starSelfErased = 0;
    let rainbowSelfErased = 0;
    let enhancedSelfErased = 0;

    let loopGuard = 0;
    const MAX_LOOP = 50; // 無限ループ防止（1色100%など極端な状況の安全弁）
    while (loopGuard++ < MAX_LOOP) {
      const iterationErasedColors = new Set(); // このイテレーションで消えた色を追跡
      // たい焼きの焼き上がり判定（頭→胴→しっぽが並んでいたら焼き上がり）
      const bakedNow = await this._bakeTaiyaki();
      if (this._isDestroyed) return;
      const groups = this.findCombos();
      if (groups.length === 0) {
        if (bakedNow > 0) {
          // 焼き上がりで空いたマスを埋めて、もう一度判定する
          if (this.noSkyfall) await this.gravityOnly();
          else await this.simultaneousGravity();
          if (this._isDestroyed) return;
          await this.sleep(450);
          if (this._isDestroyed) return;
          continue;
        }
        break;
      }

      // --- ボム処理を一番初めに行う ---
      const bombGroups = this.noSpecialEffects ? [] : groups.filter(g => g.some(o => o.isBomb));
      if (bombGroups.length > 0) {
        // ボムの起爆色をすべて収集
        const targetColors = new Set();
        bombGroups.forEach(g => {
          if (g.length > 0 && g.groupType) { // Access virt type for bombs
            targetColors.add(g.groupType);
          } else if (g.length > 0) {
            targetColors.add(g[0].type); // Fallback
          }
        });

        // 盤面から起爆色のドロップをすべて収集
        const bombTargets = [];
        this.state.forEach(row => {
          row.forEach(orb => {
            if (orb && targetColors.has(orb.type) && !orb.isMoveDrop && !orb.isTaiyaki) {
              bombTargets.push(orb);
            }
          });
        });

        // 輪廻の火種: 巻き込まれたリピートドロップが確率で消えずにボムへ変化する
        const repeatToBombChance = this.noSpecialEffects ? 0 : (this.realtimeBonuses?.repeat_to_bomb || 0);
        if (repeatToBombChance > 0) {
          for (let i = bombTargets.length - 1; i >= 0; i--) {
            const orb = bombTargets[i];
            if (orb.isRepeat && !orb.isBomb && Math.random() < repeatToBombChance) {
              bombTargets.splice(i, 1);
              orb.isRepeat = false;
              orb.isBomb = true;
              if (orb.el) {
                const repeatMark = orb.el.querySelector('.repeat-mark');
                if (repeatMark) repeatMark.remove();
                this.addBombMark(orb.el);
              }
              if (this.onPassiveTrigger && this.realtimeBonuses?.tokenIds?.repeat_to_bomb) {
                this.realtimeBonuses.tokenIds.repeat_to_bomb.forEach(id => this.onPassiveTrigger(id));
              }
            }
          }
        }

        if (bombTargets.length > 0) {
          erasedByBombTotal += bombTargets.length;
          const starsInBomb = bombTargets.filter(o => o.isStar).length;
          erasedByStarTotal += starsInBomb;
          // 流星爆弾: 爆発に巻き込まれたスタードロップからも★を獲得（倍率付き）
          const bombStarMult = this.noSpecialEffects ? 0 : (this.realtimeBonuses?.bomb_star_mult || 0);
          if (starsInBomb > 0 && bombStarMult > 0 && this.onStarErase) {
            soundManager.playSE(SE_IDS.MATCH_STAR);
            this.onStarErase(starsInBomb * bombStarMult);
            if (this.onPassiveTrigger && this.realtimeBonuses?.tokenIds?.bomb_star_mult) {
              this.realtimeBonuses.tokenIds.bomb_star_mult.forEach(id => this.onPassiveTrigger(id));
            }
          }
          bombTargets.forEach(orb => this.erasedByBombColors.push(orb.type));

          const enhancedBonusPerOrb = 1 + (this.realtimeBonuses?.enhancedOrbBonus || 0);

          let totalAddition = 0;
          let noComboCount = 0;

          for (const targetOrb of bombTargets) {
            targetOrb.el.classList.add("orb-matching");
            this.createOrbEffect('len5', targetOrb.r, targetOrb.c);

            let addition = 1;
            // プラスドロップ効果は発動する（特殊消し効果は乗らない）
            if (targetOrb.isEnhanced) {
              addition += enhancedBonusPerOrb;
            }
            totalAddition += addition;

            const type = targetOrb.type;
            if (colorComboCounts[type] !== undefined) {
              colorComboCounts[type]++;
              erasedColorCounts[type]++; // NOTE: This adds +1 per orb, not per group. Compatible with color combo.
              iterationErasedColors.add(type);
              if (this._isNoComboColor(type)) noComboCount++;
            }
            if (!targetOrb.isSkyfall) clearedInitialOrbs++;
          }

          soundManager.playSE(SE_IDS.BOMB_EXPLODE);

          await this.sleep(300);
          if (this._isDestroyed) return;

          for (const targetOrb of bombTargets) {
            targetOrb.el.remove();
            this.state[targetOrb.r][targetOrb.c] = null;
          }

          // コンボにならない属性（呪い）の分は表示前に差し引く
          totalAddition -= this._deductNoCombo(totalAddition, noComboCount);
          await this.animateComboAdd(totalAddition);
          await this.sleep(50);
          if (this._isDestroyed) return;

          // --- ボム消去ボーナス (エンチャント) ---
          const destroyedBombsCount = bombTargets.filter(o => o.isBomb).length;
          const bombBurstCombo = this.realtimeBonuses?.bomb_burst_combo || 0;
          if (destroyedBombsCount > 0 && bombBurstCombo > 0) {
            await this.animateComboAdd(destroyedBombsCount * bombBurstCombo);
          }

          // ボム処理後の落下処理
          // --- 単色全消しチェック（ボムパス）---
          await this._checkMonoClear(iterationErasedColors);
          if (this._isDestroyed) return;
          if (this.noSkyfall) {
            await this.gravityOnly();
            if (this._isDestroyed) return;
            await this.sleep(450);
            if (this._isDestroyed) return;
          } else {
            await this.simultaneousGravity();
            if (this._isDestroyed) return;
            await this.sleep(450);
            if (this._isDestroyed) return;
          }
        }

        // ボム処理を行った場合、盤面が変わったので最初からコンボ判定をやり直す
        continue;
      }

      // To handle Rainbow drops being matched in multiple color combos at the same time,
      // we need to gather all drops scheduled for matching in this turn, reduce their counts,
      // and defer actual deletion from the DOM/state until all combos for this turn are processed.
      const orbsToEraseThisTurn = new Set();
      const rainbowOrbsToUpdate = new Set();
      const groupComboPromises = [];

      for (const group of groups) {
        // Find if this group has a meaningful property
        const hasRainbow = group.some(o => o.isRainbow);

        // Calculate count decrement rules.
        // We do this per group. So one group = one "hit".
        // 1グループ＝虹ドロップ1回分の使用。虹だけのグループは全カウントを使い切って消える
        if (hasRainbow) {
          group.filter(o => o.isRainbow).forEach(o => {
            const hits = group.isPureRainbow ? Math.max(1, o.rainbowCount || 0) : 1;
            o._pendingRainbowHits = (o._pendingRainbowHits || 0) + hits;
            rainbowOrbsToUpdate.add(o);
          });
        }

        // グループ内のリピートドロップ数をカウント
        const repeatCount = this.noSpecialEffects ? 0 : group.filter(o => o.isRepeat).length;
        // リピート回数は最低1回（通常の消去）＋リピートドロップ数
        let extraRepeat = 0;
        if (repeatCount > 0 && this.realtimeBonuses?.extra_repeat_activations) {
          extraRepeat = this.realtimeBonuses.extra_repeat_activations;
          if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.extra_repeat_activations) {
            this.realtimeBonuses.tokenIds.extra_repeat_activations.forEach(id => this.onPassiveTrigger(id));
          }
        }
        const totalClears = 1 + repeatCount + extraRepeat;
        const shape = this.classifyShape(group);
        if (shape === "row") {
          const rowsInGroup = new Set(group.map(o => o.r));
          const minR = Math.min(...rowsInGroup);
          const type = group.groupType || (group.length > 0 ? group[0].type : null);
          erasedRowInfos.push({ r: minR, type });
        }
        if (shape === "column") {
          const colIdx = group.length > 0 ? group[0].c : 0;
          const type = group.groupType || (group.length > 0 ? group[0].type : null);
          erasedColumnInfos.push({ c: colIdx, type });
        }
        if (shape === "cross" && group.some(o => o.isStar)) {
          this.starCrossBoostActive = true;
        }

        for (let clearNum = 0; clearNum < totalClears; clearNum++) {
          // リピートの連鎖などで消去が続くときは、自動で早送りにして待ち時間を短くする
          this.clearsThisTurn++;
          if (this.clearsThisTurn > AUTO_FAST_FORWARD_CLEARS) this.autoFastForward = true;
          if (clearNum > 0) {
            // 2回目以降の消去時：復活アニメーション（アイコンを消して再度準備）
            group.forEach((o) => {
              o.isRepeat = false;
              if (o.el) {
                // すべての消滅アニメーション用クラスを削除
                o.el.classList.remove("orb-matching");
                o.el.classList.remove("orb-matching-len4");
                o.el.classList.remove("orb-matching-row");
                o.el.classList.remove("orb-matching-cross");
                o.el.classList.remove("orb-matching-l-shape");
                o.el.classList.remove("orb-matching-square");
                o.el.classList.remove("orb-matching-len5");
                const repeatMark = o.el.querySelector('.repeat-mark');
                if (repeatMark) repeatMark.remove();

                // --- 復活演出 ---
                // 光のリングを追加（アニメーション後に自動削除）
                const ring = document.createElement('div');
                ring.className = 'orb-revive-ring';
                o.el.appendChild(ring);
                ring.addEventListener('animationend', () => ring.remove(), { once: true });

                // オーブ本体をバウンス＋グローさせる
                o.el.classList.add('orb-reviving');
                const innerEl = o.el.querySelector('.orb-inner');
                if (innerEl) {
                  innerEl.addEventListener('animationend', () => {
                    if (o.el) o.el.classList.remove('orb-reviving');
                  }, { once: true });
                }
              }
            });
            // 復活演出の表示時間
            soundManager.playSE(SE_IDS.ORB_REVIVE);
            await this.sleep(220);
            if (this._isDestroyed) return;
            erasedByRepeatTotal += repeatCount; // 消えたリピートドロップ数を加算
          }
          const starsMatched = this.noSpecialEffects ? 0 : group.filter(o => o.isStar).length;
          erasedByStarTotal += starsMatched; // スタードロップ消去数を加算
          if (starsMatched > 0 && this.onStarErase) {
            soundManager.playSE(SE_IDS.MATCH_STAR);
            this.onStarErase(starsMatched);
          }

          // 消した色とコンボ数を記録
          const type = group.groupType || (group.length > 0 ? group[0].type : null);
          if (type) {
            if (colorComboCounts[type] !== undefined) {
              colorComboCounts[type]++;
              erasedColorCounts[type] += group.length;
              // Add to iteration tracking
              iterationErasedColors.add(type);
            }
          }

          // 落ちコンで消えたグループかチェック（skyfall_bonus判定用、1回目のみ判定）
          if (clearNum === 0 && group.some(o => o.isSkyfall)) {
            hasSkyfallCombo = true;
          }

          // --- カウント：初期盤のドロップがどれだけ消えたか ---
          if (clearNum === 0) { // 1回目だけカウント
            const nonSkyfallCount = group.filter(o => !o.isSkyfall).length;
            clearedInitialOrbs += nonSkyfallCount;
          }

          if (clearNum === 0 && type) {
            detailedShapes.push({ shape: shape || null, color: type, length: group.length });
          }

          if (shape && clearNum === 0) {
            shapes.push(shape);
            this.createShapeEffect(shape, group);
            soundManager.playSE(SE_IDS.SHAPE_BONUS);
          }

          // --- 特殊消しリアルタイム加算 ---
          let addition = 1;
          // トークン演出用ボーナス（通常加算後に個別表示）
          const tokenBonuses = [];


          if (!this.pureMode) {
            // Rainbow Combo Bonus
            if (hasRainbow && !this.noSpecialEffects && this.realtimeBonuses?.rainbow_combo_bonus) {
              addition += this.realtimeBonuses.rainbow_combo_bonus;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.rainbow_combo_bonus) {
                this.realtimeBonuses.tokenIds.rainbow_combo_bonus.forEach(id => this.onPassiveTrigger(id));
              }
            }

            // 強化ドロップボーナス（1回目のみ加算するのが自然だが、リピートという性質上毎回適用する）
            const enhancedCount = this.noSpecialEffects ? 0 : group.filter(o => o.isEnhanced).length;
            const enhancedBonusPerOrb = 1 + (this.realtimeBonuses?.enhancedOrbBonus || 0);
            if (enhancedCount > 0 && this.realtimeBonuses?.enhancedOrbBonus > 0 && this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.enhancedOrbBonus) {
              this.realtimeBonuses.tokenIds.enhancedOrbBonus.forEach(id => this.onPassiveTrigger(id));
              soundManager.playSE(SE_IDS.MATCH_PLUS);
            }
            addition += enhancedCount * enhancedBonusPerOrb;

            // 過剰結合チェック
            if (enhancedCount >= (this.realtimeBonuses?.overLink?.count || 999)) {
              if (!overLinkMultiplier || overLinkMultiplier < (this.realtimeBonuses?.overLink?.value || 1)) {
                overLinkMultiplier = this.realtimeBonuses?.overLink?.value || 1;
                if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.overLink) {
                  this.realtimeBonuses.tokenIds.overLink.forEach(id => this.onPassiveTrigger(id));
                }
              }
            }

            // Base Bonuses
            if (shape === "len5") addition += 1;
            if (shape === "l_shape") addition += 1;
            if (shape === "cross") addition += 2;
            if (shape === "row") addition += 2;

            if (shape === "len4" && this.realtimeBonuses?.len4) {
              addition += this.realtimeBonuses.len4;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.len4) {
                this.realtimeBonuses.tokenIds.len4.forEach(id => this.onPassiveTrigger(id));
              }
            }
            if (shape === "len4" && this.realtimeBonuses?.stat_shape_additions?.len4) {
              addition += this.realtimeBonuses.stat_shape_additions.len4;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.stat_shape_additions?.len4) {
                this.realtimeBonuses.tokenIds.stat_shape_additions.len4.forEach(id => this.onPassiveTrigger(id));
              }
            }
            if (shape === "row" && this.realtimeBonuses?.row) {
              addition += this.realtimeBonuses.row;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.row) {
                this.realtimeBonuses.tokenIds.row.forEach(id => this.onPassiveTrigger(id));
              }
            }
            if (shape === "l_shape" && this.realtimeBonuses?.l_shape) {
              addition += this.realtimeBonuses.l_shape;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.l_shape) {
                this.realtimeBonuses.tokenIds.l_shape.forEach(id => this.onPassiveTrigger(id));
              }
            }
            if (shape === "cross" && this.realtimeBonuses?.stat_shape_additions?.cross) {
              addition += this.realtimeBonuses.stat_shape_additions.cross;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.stat_shape_additions?.cross) {
                this.realtimeBonuses.tokenIds.stat_shape_additions.cross.forEach(id => this.onPassiveTrigger(id));
              }
            }

            // Color Combo Bonus: トークン情報付き配列形式に対応
            if (type && this.realtimeBonuses?.color_combo?.[type]) {
              const colorEntries = this.realtimeBonuses.color_combo[type];
              // tokenBonusInfo: 合算値 + 代表トークン情報
              const tokenBonusValue = colorEntries.reduce((s, e) => s + (e.value || 0), 0);
              const tokenBonusInfo = colorEntries.length > 0
                ? { name: colorEntries[0].tokenName, id: colorEntries[0].tokenId }
                : null;
              if (tokenBonusValue > 0) {
                tokenBonuses.push({ amount: tokenBonusValue, info: tokenBonusInfo });
              }
            }

            // Heart Combo Bonus: トークン情報付き配列形式に対応
            if (type === 'heart' && this.realtimeBonuses?.heart_combo?.length > 0) {
              const heartEntries = this.realtimeBonuses.heart_combo;
              const heartBonusValue = heartEntries.reduce((s, e) => s + (e.value || 0), 0);
              const heartBonusInfo = { name: heartEntries[0].tokenName, id: heartEntries[0].tokenId };
              if (heartBonusValue > 0) {
                tokenBonuses.push({ amount: heartBonusValue, info: heartBonusInfo });
              }
              if (this.onPassiveTrigger) {
                heartEntries.forEach(e => this.onPassiveTrigger(e.tokenId));
              }
            }

            // Skyfall Bonus
            const isSkyfall = group.some(o => o.isSkyfall);
            if (isSkyfall && this.realtimeBonuses?.skyfall) {
              addition += this.realtimeBonuses.skyfall;
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.skyfall) {
                this.realtimeBonuses.tokenIds.skyfall.forEach(id => this.onPassiveTrigger(id));
              }
            }

            // Rainbow Bridge (虹ドロップがコンボに関与した際のボーナス)
            const involvedRainbow = group.some(o => o.isRainbow);
            if (involvedRainbow && this.realtimeBonuses?.rainbow) {
              addition += Number(this.realtimeBonuses.rainbow || 0);
              if (this.onPassiveTrigger && this.realtimeBonuses.tokenIds?.rainbow) {
                this.realtimeBonuses.tokenIds.rainbow.forEach(id => this.onPassiveTrigger(id));
              }
              soundManager.playSE(SE_IDS.MATCH_RAINBOW);
            }

            // Apply Mastery Multiplier (Real-time)
            if (this.realtimeBonuses?.masteryMultiplier) {
              addition *= this.realtimeBonuses.masteryMultiplier;
            }
          }

          group.forEach((o) => {
            if (o.el) {
              void o.el.offsetWidth; // force reflow
              // 虹ドロップ以外のみ消滅アニメーションを適用（ガタつき防止）
              if (!o.isRainbow) {
                o.el.classList.add("orb-matching");
                orbsToEraseThisTurn.add(o); // Mark for deferred deletion
              }
            }
          });

          // コンボにならない属性（呪い）のグループは1コンボ分を差し引く
          if (this._isNoComboColor(type)) addition -= this._deductNoCombo(addition, 1);

          // 通常コンボ加算（トークンボーナスなし）
          groupComboPromises.push(this.animateComboAdd(addition));

          await this.sleep(300);
          if (this._isDestroyed) return;
          // We no longer remove DOM immediately here!

          await groupComboPromises[groupComboPromises.length - 1]; // Wait for this specific combo
          await this.sleep(50);
          if (this._isDestroyed) return;

          // トークン演出（color_combo / heart_combo によるボーナス）
          for (const tb of tokenBonuses) {
            if (this._isDestroyed) break;
            await this.animateComboAdd(tb.amount, tb.info);
            await this.sleep(100);
            if (this._isDestroyed) break;
          }
        }
      }

      // Defer DOM/State cleanup for Rainbow drops
      for (const ro of rainbowOrbsToUpdate) {
        if (ro._pendingRainbowHits) {
          ro.rainbowCount -= ro._pendingRainbowHits;
          ro._pendingRainbowHits = 0; // Reset

          if (ro.rainbowCount <= 0) {
            orbsToEraseThisTurn.add(ro); // It's completely destroyed, queue for normal deletion
          } else if (ro.el) {
            // Survive: update UI
            const countText = ro.el.querySelector('.rainbow-count-text');
            if (countText) countText.innerText = ro.rainbowCount;
            // 形状別の消滅アニメーション（forwards で消えたまま残る）を外して、盤面に見える状態へ戻す
            ro.el.classList.remove(...MATCH_ANIM_CLASSES);

            // Add a hit animation (pulse) instead of deletion
            ro.el.classList.add("rainbow-hit-pulse");
            setTimeout(() => { if (ro && ro.el) ro.el.classList.remove("rainbow-hit-pulse") }, 300);
          }
        }
      }

      // Proceed with actual deletion
      for (const orb of orbsToEraseThisTurn) {
        if (orb.isBomb) bombSelfErased++;
        if (orb.isRepeat) repeatSelfErased++;
        if (orb.isStar) starSelfErased++;
        if (orb.isRainbow) rainbowSelfErased++;
        if (orb.isEnhanced) enhancedSelfErased++;

        if (orb.el) {
          // スタードロップ消滅時の固有エフェクト
          if (orb.isStar) {
            this.createOrbEffect('len4', orb.r, orb.c); // len4エフェクトを流用
          }
          // 虹ドロップ消滅時の固有エフェクト
          if (orb.isRainbow) {
            this.createOrbEffect('len5', orb.r, orb.c); // len5エフェクトを流用
          }
          orb.el.remove();
        }
        // Safeguard: only nullify if the reference is still matching, to avoid overlaps
        if (this.state[orb.r][orb.c] === orb) {
          this.state[orb.r][orb.c] = null;
          // 消えた色をイテレーション追跡に追加
          if (orb.type && this.types.includes(orb.type)) {
            iterationErasedColors.add(orb.type);
          }
        }
      }

      // --- 単色全消しチェック（通常パス）---
      await this._checkMonoClear(iterationErasedColors);
      if (this._isDestroyed) return;

      // noSkyfall時はオーブを落下させるが新規オーブは生成しない
      if (this.noSkyfall) {
        await this.gravityOnly();
        if (this._isDestroyed) return;
        await this.sleep(450);
        if (this._isDestroyed) return;
        // ループを継続し、落下後の配置でコンボ判定を行う
        continue;
      }

      await this.simultaneousGravity();
      if (this._isDestroyed) return;
      await this.sleep(450);
      if (this._isDestroyed) return;
    }

    // noSkyfallの場合、コンボ連鎖が完全に終了した後で盤面を補充する
    if (this.noSkyfall) {
      await this.simultaneousGravity();
      if (this._isDestroyed) return;
      await this.sleep(200);
    }

    // --- Special Bonus: All Initial Orbs Cleared ---
    const allInitialOrbsCleared = initialOrbCount > 0 && clearedInitialOrbs >= initialOrbCount;
    if (allInitialOrbsCleared && this.currentCombo > 0) {
      if (!this.realtimeBonuses?.hasMastery) {
        this.currentCombo = Math.min(this.currentCombo * 2, MAX_COMBO);
      }
      if (this.comboEl) {
        const safeCombo = isNaN(this.currentCombo) ? 0 : this.currentCombo;
        this.comboEl.innerHTML = `<div class="combo-perfect-label">✦ ALL CLEAR ✦</div><span class="combo-number combo-number-final">${formatJapaneseNumber(safeCombo)}</span><span class="combo-label">×2</span>`;
        this.comboEl.classList.remove('animate-combo-pop');
        void this.comboEl.offsetWidth;
        this.comboEl.classList.add('animate-combo-pop');
      }
      await this.sleep(1000);
      if (this._isDestroyed) return;
    }


    // --- Special Bonus: Perfect Clear ---
    const isPerfect = this.state.every((row) =>
      row.every((orb) => orb === null),
    );
    if (isPerfect && this.currentCombo > 0) {
      soundManager.playSE(SE_IDS.PERFECT_CLEAR);
      // 全消しボーナス: +10コンボ
      let pBonus = 10;
      if (this.realtimeBonuses?.masteryMultiplier) {
        pBonus *= this.realtimeBonuses.masteryMultiplier;
      }
      this.currentCombo = Math.min(this.currentCombo + pBonus, MAX_COMBO);
      if (!this.realtimeBonuses?.hasMastery) {
        this.currentCombo = Math.min(this.currentCombo * 2, MAX_COMBO);
      }
      if (this.comboEl) {
        const safeCombo = isNaN(this.currentCombo) ? 0 : this.currentCombo;
        this.comboEl.innerHTML = `<div class="combo-perfect-label">✦ PERFECT CLEAR ✦</div><span class="combo-number combo-number-final">${formatJapaneseNumber(safeCombo)}</span><span class="combo-label">+10 & ×2</span>`;
        this.comboEl.classList.remove('animate-combo-pop');
        void this.comboEl.offsetWidth;
        this.comboEl.classList.add('animate-combo-pop');
      }
      await this.sleep(1000);
      if (this._isDestroyed) return;
    }

    // --- たい焼き: ターン終了時の効果（売れ残り・よだれ抹茶） ---
    await this._taiyakiTurnEnd(detailedShapes);
    if (this._isDestroyed) return;

    if (this.onTurnEnd) {
      // 自動早送りは盤面の消去演出だけ。ターン終了後のコンボ内訳演出は通常速度で見せる
      this.autoFastForward = false;
      this.updateFastForwardState();
      await this.onTurnEnd(
        this.currentCombo,
        colorComboCounts,
        erasedColorCounts,
        hasSkyfallCombo,
        shapes,
        overLinkMultiplier,
        erasedByBombTotal,
        erasedByRepeatTotal,
        erasedByStarTotal,
        isPerfect || allInitialOrbsCleared,
        { bombSelfErased, repeatSelfErased, starSelfErased, rainbowSelfErased, enhancedSelfErased, erasedRowInfos, erasedColumnInfos, moveDropPath: Array.from(this.moveDropPath || []), moveSteps: this.currentMoveSteps || 0, moveElapsedMs: this.lastTurnElapsedMs || 0, cursedComboRemoved: this.cursedComboRemoved || 0, taiyaki: { ...this.taiyakiTurnInfo } },
        detailedShapes,
        this.lastTurnRemainingTimeMs || 0
      );
    }

    this.currentMoveSteps = 0;
    this.moveDropPath = new Set();
    this.lastTurnElapsedMs = 0;

    // ターン終了したため、盤面上のすべてのムーブドロップのカウントとステップをリセットする
    this.state.forEach(row => {
      row.forEach(orb => {
        if (orb && orb.isMoveDrop) {
          orb.moveCount = 0;
          orb.moveSteps = 0;
          const textEl = orb.el.querySelector('.move-count-text');
          if (textEl) textEl.innerText = orb.moveCount;
        }
      });
    });

    this.processing = false;
    // 自動早送りを解除し、早送り表示も消す
    this.autoFastForward = false;
    this.updateFastForwardState();
    this._flushPendingBoardOps();
  }


  // =====================================================================
  // たい焼きドロップ
  // =====================================================================

  /** たい焼きの設定を受け取る（useGameState から） */
  setTaiyakiConfig(config) {
    this.taiyakiConfig = config || null;
  }

  _randomTaiyakiPart() {
    const r = Math.random();
    if (r < 0.3) return "head";
    if (r < 0.7) return "body";
    return "tail";
  }

  _createTaiyakiImg(part) {
    const img = document.createElement("img");
    img.className = `taiyaki-part-img taiyaki-part-${part}`;
    img.src = taiyakiImg(TAIYAKI_PART_IMAGE[part] || TAIYAKI_PART_IMAGE.body);
    img.alt = "";
    img.draggable = false;
    return img;
  }

  /** 既存のドロップをたい焼きパーツに変える */
  _turnIntoTaiyaki(orb, part) {
    if (!orb || orb.isMoveDrop) return;
    orb.isTaiyaki = true;
    orb.taiyakiPart = part;
    orb.type = "taiyaki";
    orb.isBomb = false;
    orb.isRepeat = false;
    orb.isStar = false;
    orb.isEnhanced = false;
    orb.isRainbow = false;
    if (!orb.el) return;
    orb.el.className = `orb absolute flex items-center justify-center orb-shape-taiyaki`;
    orb.el.querySelectorAll('.bomb-mark, .repeat-mark, .star-mark, .enhanced-mark').forEach(m => m.remove());
    const inner = orb.el.querySelector('.orb-inner');
    if (inner) {
      inner.className = `orb-inner orb-taiyaki`;
      inner.innerHTML = '';
      inner.appendChild(this._createTaiyakiImg(part));
    }
    orb.el.classList.add('orb-taiyaki-pop');
    setTimeout(() => { if (orb.el) orb.el.classList.remove('orb-taiyaki-pop'); }, 500);
  }

  /** ランダムな通常ドロップをたい焼きパーツに変える（parts: ["head","body","tail"] など） */
  spawnTaiyakiParts(parts = []) {
    if (!parts.length) return 0;
    if (this.processing) {
      this._pendingBoardOps.push(() => this.spawnTaiyakiParts(parts));
      return 0;
    }
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isTaiyaki && !orb.isMoveDrop && !orb.isRainbow && !orb.isStar && !orb.isBomb && !orb.isRepeat) candidates.push(orb);
      }
    }
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    let n = 0;
    parts.forEach((part, i) => {
      if (candidates[i]) { this._turnIntoTaiyaki(candidates[i], part); n++; }
    });
    return n;
  }

  /** 盤面のたい焼きパーツの数（part 省略で全部） */
  countTaiyakiParts(part = null) {
    let n = 0;
    this.state.forEach(row => row.forEach(o => {
      if (o && o.isTaiyaki && (!part || o.taiyakiPart === part)) n++;
    }));
    return n;
  }

  /** 指定パーツを全部食べる（消して落下補充）。食べた数を返す */
  async eatTaiyakiParts(part) {
    if (this.processing) return 0;
    const targets = [];
    this.state.forEach(row => row.forEach(o => {
      if (o && o.isTaiyaki && o.taiyakiPart === part) targets.push(o);
    }));
    if (targets.length === 0) return 0;
    this.processing = true;
    targets.forEach(o => o.el && o.el.classList.add('orb-taiyaki-eaten'));
    soundManager.playSE(SE_IDS.SHAPE_BONUS);
    await this.sleep(450);
    if (this._isDestroyed) return targets.length;
    targets.forEach(o => {
      if (o.el) o.el.remove();
      if (this.state[o.r][o.c] === o) this.state[o.r][o.c] = null;
    });
    await this.simultaneousGravity();
    if (this._isDestroyed) return targets.length;
    await this.sleep(450);
    this.processing = false;
    this._flushPendingBoardOps();
    return targets.length;
  }

  /** 焼き上がっているたい焼き（頭→胴1個以上→しっぽ）を探す */
  _findTaiyakiBakes() {
    const cfg = this.taiyakiConfig || {};
    const dirs = [{ dr: 0, dc: 1, vertical: false }];
    if (cfg.allowTurn) {
      dirs.push({ dr: 0, dc: -1, vertical: false, reversed: true });
      dirs.push({ dr: 1, dc: 0, vertical: true });
      dirs.push({ dr: -1, dc: 0, vertical: true, reversed: true });
    }
    const minBody = cfg.allowNoBody ? 0 : 1;
    const used = new Set();
    const bakes = [];
    const at = (r, c) => (r >= 0 && r < this.rows && c >= 0 && c < this.cols ? this.state[r][c] : null);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const head = at(r, c);
        if (!head || !head.isTaiyaki || head.taiyakiPart !== "head" || used.has(head)) continue;
        for (const d of dirs) {
          const cells = [head];
          let rr = r + d.dr, cc = c + d.dc;
          let bodies = 0;
          while (at(rr, cc)?.isTaiyaki && at(rr, cc).taiyakiPart === "body" && !used.has(at(rr, cc))) {
            cells.push(at(rr, cc)); bodies++;
            rr += d.dr; cc += d.dc;
          }
          const tail = at(rr, cc);
          if (bodies >= minBody && tail?.isTaiyaki && tail.taiyakiPart === "tail" && !used.has(tail)) {
            cells.push(tail);
            cells.forEach(o => used.add(o));
            // 一番下の段で焼けたか（横なら全体が最下段、縦ならしっぽ側の端が最下段）
            const bottom = cells.some(o => o.r === this.rows - 1) && (!d.vertical || Math.max(...cells.map(o => o.r)) === this.rows - 1);
            bakes.push({ cells, bodies, vertical: d.vertical, reversed: !!d.reversed, bottom: d.vertical ? false : bottom });
            break;
          }
        }
      }
    }
    return bakes;
  }

  /** 焼き上がりの湯気とキラキラ（fx_bake）を、たい焼きの中心に出す */
  _showBakeFx(bake) {
    try {
      if (!this.container || typeof document === 'undefined') return;
      const els = bake.cells.map(o => o.el).filter(Boolean);
      if (!els.length) return;
      const cRect = this.container.getBoundingClientRect();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      els.forEach(el => {
        const r = el.getBoundingClientRect();
        minX = Math.min(minX, r.left); minY = Math.min(minY, r.top);
        maxX = Math.max(maxX, r.right); maxY = Math.max(maxY, r.bottom);
      });
      const img = document.createElement('img');
      img.src = taiyakiUiImg('fx_bake');
      img.alt = '';
      img.className = 'board-bake-fx';
      const size = Math.max(maxX - minX, maxY - minY) * 1.25 || 120;
      img.style.width = `${size}px`;
      img.style.left = `${(minX + maxX) / 2 - cRect.left}px`;
      img.style.top = `${(minY + maxY) / 2 - cRect.top}px`;
      this.container.appendChild(img);
      setTimeout(() => img.remove(), 900);
    } catch { /* 演出のみなので失敗しても無視 */ }
  }

  /** 焼き上がり処理。焼き上がった数を返す */
  async _bakeTaiyaki() {
    if (this.noSpecialEffects) return 0;
    const bakes = this._findTaiyakiBakes();
    if (bakes.length === 0) return 0;
    const cfg = this.taiyakiConfig || {};

    bakes.forEach(b => b.cells.forEach(o => o.el && o.el.classList.add('orb-taiyaki-bake')));
    bakes.forEach(b => this._showBakeFx(b));
    soundManager.playSE(SE_IDS.SHAPE_BONUS);
    await this.sleep(550);
    if (this._isDestroyed) return bakes.length;

    for (const b of bakes) {
      let bonus = 3 + b.bodies * 2;
      const labels = [];
      if (b.bottom && cfg.bottomMult > 1) {
        bonus = Math.round(bonus * cfg.bottomMult);
        labels.push("鉄板焼き");
        if (cfg.tokenIds?.bottom && this.onPassiveTrigger) this.onPassiveTrigger(cfg.tokenIds.bottom);
      }

      // 消す
      b.cells.forEach(o => {
        if (o.el) o.el.remove();
        if (this.state[o.r][o.c] === o) this.state[o.r][o.c] = null;
      });
      this.taiyakiTurnInfo.bakes++;
      this.taiyakiTurnInfo.bodies += b.bodies;

      if (!this.pureMode) {
        await this.animateComboAdd(bonus, { id: null, name: labels.length ? `たい焼き（${labels.join("・")}）` : "たい焼き焼き上がり" });
        if (this._isDestroyed) return bakes.length;
      }

      // にっこり: スター
      if (cfg.starsPerBake > 0) {
        this.taiyakiTurnInfo.stars += cfg.starsPerBake;
        if (cfg.tokenIds?.stars && this.onPassiveTrigger) this.onPassiveTrigger(cfg.tokenIds.stars);
      }
      // キラキラ: 両脇のドロップを強化
      if (cfg.enhanceNeighbors) {
        b.cells.forEach(o => {
          const sides = b.vertical ? [[o.r, o.c - 1], [o.r, o.c + 1]] : [[o.r - 1, o.c], [o.r + 1, o.c]];
          sides.forEach(([rr, cc]) => {
            const n = rr >= 0 && rr < this.rows && cc >= 0 && cc < this.cols ? this.state[rr][cc] : null;
            if (n && !n.isEnhanced && !n.isTaiyaki && !n.isRainbow && !n.isMoveDrop) {
              n.isEnhanced = true;
              this.addPlusMark(n.el);
            }
          });
        });
        if (cfg.tokenIds?.enhance && this.onPassiveTrigger) this.onPassiveTrigger(cfg.tokenIds.enhance);
      }
      // あんこもれ: 胴の数 × N 個を月に
      if (cfg.ankoPerBody > 0 && b.bodies > 0) {
        const cnt = Math.round(b.bodies * cfg.ankoPerBody);
        const cands = [];
        this.state.forEach(row => row.forEach(o => {
          if (o && o.type !== "dark" && this.types.includes(o.type) && !o.isRainbow && !o.isTaiyaki && !o.isMoveDrop) cands.push(o);
        }));
        for (let i = cands.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [cands[i], cands[j]] = [cands[j], cands[i]];
        }
        cands.slice(0, cnt).forEach(o => {
          o.type = "dark";
          o.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-dark`;
          const inner = o.el.querySelector('.orb-inner');
          if (inner) {
            inner.className = `orb-inner orb-dark shadow-lg`;
            const ic = inner.querySelector('.material-icons-round');
            if (ic) ic.innerText = this.icons.dark;
          }
        });
        if (cfg.tokenIds?.anko && this.onPassiveTrigger) this.onPassiveTrigger(cfg.tokenIds.anko);
      }
      // 半分こ: 確率で頭としっぽがまた出てくる（落下後に配置）
      if (cfg.regenChance > 0 && Math.random() < cfg.regenChance) {
        this._taiyakiRegenPending = (this._taiyakiRegenPending || 0) + 1;
        if (cfg.tokenIds?.regen && this.onPassiveTrigger) this.onPassiveTrigger(cfg.tokenIds.regen);
      }
    }
    return bakes.length;
  }

  /** ターン終了時のたい焼き効果 */
  async _taiyakiTurnEnd(detailedShapes = []) {
    const cfg = this.taiyakiConfig || {};
    if (this.noSpecialEffects) { this._taiyakiRegenPending = 0; return; }

    // 売れ残り（しょんぼり）: 盤面に残っているパーツ1つにつきコンボ加算
    if (cfg.leftoverCombo > 0 && !this.pureMode) {
      const left = this.countTaiyakiParts();
      if (left > 0) {
        await this.animateComboAdd(Math.round(left * cfg.leftoverCombo), { id: cfg.tokenIds?.leftover || null, name: "売れ残りたい焼き" });
      }
    }

    const newParts = [];
    // 半分こ: 頭としっぽ
    for (let i = 0; i < (this._taiyakiRegenPending || 0); i++) newParts.push("head", "tail");
    this._taiyakiRegenPending = 0;
    // よだれ抹茶: 風を5個以上まとめて消すと胴
    if (cfg.woodBody?.count > 0) {
      const hits = (detailedShapes || []).filter(d => d.color === "wood" && d.length >= (cfg.woodBody.need || 5)).length;
      if (hits > 0) {
        for (let i = 0; i < hits * cfg.woodBody.count; i++) newParts.push("body");
        if (cfg.tokenIds?.wood && this.onPassiveTrigger) this.onPassiveTrigger(cfg.tokenIds.wood);
      }
    }
    if (newParts.length > 0) {
      const wasProcessing = this.processing;
      this.processing = false;
      this.spawnTaiyakiParts(newParts);
      this.processing = wasProcessing;
    }
  }

  findCombos() {
    if (this.calmActive) {
      return [];
    }
    // Instead of matching by exact type, we check for each basic color
    const basicTypes = ["fire", "water", "wood", "light", "dark", "heart"];
    const allGroups = [];

    // Keep track of visited nodes per color to avoid duplicate groups per color
    const visitedPerColor = {};
    basicTypes.forEach(t => {
      visitedPerColor[t] = Array.from({ length: this.rows }, () => Array(this.cols).fill(false));
    });

    // 虹ドロップはワイルド（全色の代わり）。試練中（特殊ドロップ停止）はどの色とも揃わない
    const isWild = (o) => !!(o && o.isRainbow && !this.noSpecialEffects);
    const fits = (o, color) => !!o && (isWild(o) || (!o.isRainbow && o.type === color));
    const pureRainbowGroups = [];
    // 虹ドロップだけのグループは1回だけ数える（消せる色のうち最初の色で判定する）
    const pureRainbowColor = basicTypes.find(t => !(this.noEraseColors && this.noEraseColors.includes(t)));

    for (const color of basicTypes) {
      if (this.noEraseColors && this.noEraseColors.includes(color)) continue;
      const matched = Array.from({ length: this.rows }, () => Array(this.cols).fill(false));

      // Horizontal
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c <= this.cols - this.minMatchLength; c++) {
          const orb = this.state[r][c];
          if (!fits(orb, color)) continue;

          let isMatch = true;
          for (let k = 1; k < this.minMatchLength; k++) {
            const nextOrb = this.state[r][c + k];
            if (!fits(nextOrb, color)) {
              isMatch = false;
              break;
            }
          }
          if (isMatch) {
            for (let k = 0; k < this.minMatchLength; k++) matched[r][c + k] = true;
            let k = c + this.minMatchLength;
            while (k < this.cols && fits(this.state[r][k], color)) {
              matched[r][k++] = true;
            }
          }
        }
      }

      // Vertical
      for (let c = 0; c < this.cols; c++) {
        for (let r = 0; r <= this.rows - this.minMatchLength; r++) {
          const orb = this.state[r][c];
          if (!fits(orb, color)) continue;

          let isMatch = true;
          for (let k = 1; k < this.minMatchLength; k++) {
            const nextOrb = this.state[r + k][c];
            if (!fits(nextOrb, color)) {
              isMatch = false;
              break;
            }
          }
          if (isMatch) {
            for (let k = 0; k < this.minMatchLength; k++) matched[r + k][c] = true;
            let k = r + this.minMatchLength;
            while (k < this.rows && fits(this.state[k][c], color)) {
              matched[k++][c] = true;
            }
          }
        }
      }

      // Extract groups for this color
      const visited = visitedPerColor[color];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (matched[r][c] && !visited[r][c]) {
            const group = [];
            const q = [{ r, c }];
            visited[r][c] = true;
            let hasBaseColor = false; // A valid group must contain at least one non-rainbow orb of the target color, or be pure rainbows

            while (q.length > 0) {
              const curr = q.shift();
              const orb = this.state[curr.r][curr.c];
              group.push(orb);
              if (!orb.isRainbow && orb.type === color) hasBaseColor = true;

              [
                [0, 1], [0, -1], [1, 0], [-1, 0]
              ].forEach(([dr, dc]) => {
                const nr = curr.r + dr, nc = curr.c + dc;
                if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) {
                  if (matched[nr][nc] && !visited[nr][nc] && fits(this.state[nr][nc], color)) {
                    visited[nr][nc] = true;
                    q.push({ r: nr, c: nc });
                  }
                }
              });
            }

            // A group is only valid if it contains at least one base color orb, OR if we are processing "heart"
            // and the entire group is pure rainbow drops (we process pure rainbows only once under "heart" to avoid 6x duplication).
            if (hasBaseColor) {
              // Assign a virtual groupType so we know which color combo this was
              group.groupType = color;
              allGroups.push(group);
            } else if (color === pureRainbowColor) {
              // 虹ドロップだけのグループ（6色ぶん重複して数えないよう1回だけ）
              group.groupType = color;
              group.isPureRainbow = true;
              pureRainbowGroups.push(group);
            }
          }
        }
      }
    }

    // 虹ドロップだけのグループは、どれかの虹がすでに色つきのグループで使われていれば数えない
    // （同じ虹の並びが「色のコンボ」と「虹だけのコンボ」で二重に数えられるのを防ぐ）
    const usedInColorGroups = new Set();
    allGroups.forEach(g => g.forEach(o => usedInColorGroups.add(o)));
    pureRainbowGroups.forEach(g => {
      if (!g.some(o => usedInColorGroups.has(o))) allGroups.push(g);
    });

    let filteredGroups = allGroups;
    if (this.fourMatchRestriction) {
      filteredGroups = filteredGroups.filter(g => this.classifyShape(g) === "len4");
    } else if (this.rowMatchRestriction) {
      filteredGroups = filteredGroups.filter(g => this.classifyShape(g) === "row");
    }

    return filteredGroups;
  }

  // グループの形状を判定する
  classifyShape(group) {
    const checkShape = (coords) => {
      const len = coords.length;
      const rows = new Set(coords.map(c => c.r));
      const cols = new Set(coords.map(c => c.c));
      const coordSet = new Set(coords.map(c => `${c.r},${c.c}`));

      // 十字型: ちょうど5個で、中心があり上下左右がある
      if (len === 5) {
        for (const { r, c } of coords) {
          if (coordSet.has(`${r - 1},${c}`) && coordSet.has(`${r + 1},${c}`) &&
            coordSet.has(`${r},${c - 1}`) && coordSet.has(`${r},${c + 1}`)) {
            return "cross";
          }
        }
      }

      // L字型: ちょうど5個で、3x3の範囲に収まり、十字ではない
      if (len === 5 && rows.size === 3 && cols.size === 3) {
        return "l_shape";
      }

      // 3x3正方形: ちょうど9個で3行3列
      if (len === 9 && rows.size === 3 && cols.size === 3) {
        const minR = Math.min(...rows);
        const minC = Math.min(...cols);
        let isSquare = true;
        for (let dr = 0; dr < 3; dr++)
          for (let dc = 0; dc < 3; dc++)
            if (!coordSet.has(`${minR + dr},${minC + dc}`)) isSquare = false;
        if (isSquare) return "square";
      }

      // 横1列: 盤面幅分のオーブが同じ行にある
      if (len === this.cols && rows.size === 1) return "row";

      // 縦1列: 盤面高さ（行数）分のオーブが同じ列にある
      if (len === this.rows && cols.size === 1) return "column";

      // 4個ちょうど
      if (len === 4) return "len4";

      // 5個以上連結（L字含む）
      if (len >= 5) return "len5";

      return null;
    };

    // 1. 全体での判定 (虹ドロップを含めて形を作るケース)
    let shape = checkShape(group.map(o => ({ r: o.r, c: o.c })));
    if (shape) return shape;

    // 2. 虹ドロップを除外したサブセットでの判定 (純粋な色ドロップのみで形ができているケース)
    const baseColorOrbs = group.filter(o => !o.isRainbow);
    if (baseColorOrbs.length > 0 && baseColorOrbs.length < group.length) {
      shape = checkShape(baseColorOrbs.map(o => ({ r: o.r, c: o.c })));
    }

    return shape;
  }

  spawnRandom(type, count) {
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        // Exclude cells that are already of the target type
        // Also check if state exists (it should)
        const orb = this.state[r][c];
        if (orb && orb.type !== type && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          candidates.push({ r, c });
        }
      }
    }
    // Shuffle
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    // Select
    const targets = candidates.slice(0, count);
    targets.forEach(({ r, c }) => {
      const orb = this.state[r][c];
      if (type === "rainbow") {
        this._turnIntoRainbow(orb, RAINBOW_DEFAULT_COUNT);
        return;
      }
      orb.type = type;
      // Update DOM directly for performance and visual effect
      if (orb.el) {
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
        const inner = orb.el.querySelector('.orb-inner');
        if (inner) {
          inner.className = `orb-inner orb-${type} shadow-lg`;
          // Preserve marking if present (e.g. enhanced)
          const star = inner.querySelector('.enhanced-mark');
          inner.innerHTML = '';
          const iconSpan = document.createElement("span");
          iconSpan.className = "material-icons-round text-white text-3xl select-none";
          iconSpan.innerText = this.icons[type];
          inner.appendChild(iconSpan);
          if (star) inner.appendChild(star);
        }
      }
      this.applyAlchemyToOrb(orb, type);
    });
  }

  changeBoardBalanced() {
    let basicTypes = ["fire", "water", "wood", "light", "dark"];
    if (this.vacationMode) {
      basicTypes = ["fire", "water", "wood"];
    }
    let deck = [];
    basicTypes.forEach(t => {
      for (let i = 0; i < 6; i++) deck.push(t);
    });

    // Fill remainder with random types if board is larger than 30
    const totalSlots = this.rows * this.cols;
    while (deck.length < totalSlots) {
      deck.push(basicTypes[Math.floor(Math.random() * basicTypes.length)]);
    }

    // Shuffle
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    let idx = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        // 虹ドロップ・ムーブドロップはそのまま残す（デッキの札は消費しない）
        if (!orb || orb.isRainbow || orb.isMoveDrop || orb.isTaiyaki) continue;
        const type = deck[idx++] || "heart"; // Fallback to heart if deck empty (shouldn't happen)
        orb.type = type;
        orb.isBomb = false;

        if (orb.el) {
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
          const inner = orb.el.querySelector('.orb-inner');
          if (inner) {
            inner.className = `orb-inner orb-${type} shadow-lg`;
            const star = inner.querySelector('.enhanced-mark');
            inner.innerHTML = '';
            const iconSpan = document.createElement("span");
            iconSpan.className = "material-icons-round text-white text-3xl select-none";
            iconSpan.innerText = this.icons[type];
            inner.appendChild(iconSpan);
            if (star) inner.appendChild(star);
          }
          const bombMark = orb.el.querySelector('.bomb-mark');
          if (bombMark) bombMark.remove();
        }
        this.applyAlchemyToOrb(orb, type);
      }
    }
  }

  /**
   * 試練用: 盤面を「理論上ちょうど comboCount コンボ組める」盤面に変える。
   * 3個1組を comboCount 組、基本属性に順番に割り振る（5属性×10コンボなら各属性6個）。
   * 特殊ドロップ（プラス・ボム・リピート・スター）の印も外し、素の盤面にする。
   * 虹ドロップとムーブドロップはそのまま残す。
   */
  changeBoardToComboCount(comboCount = 10) {
    let basicTypes = ["fire", "water", "wood", "light", "dark"];
    if (this.vacationMode) {
      basicTypes = ["fire", "water", "wood"];
    }

    const cells = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) cells.push(orb);
      }
    }

    // 盤面に収まる組数までに抑える
    const sets = Math.min(comboCount, Math.floor(cells.length / 3));
    const deck = [];
    for (let i = 0; i < sets; i++) {
      const type = basicTypes[i % basicTypes.length];
      deck.push(type, type, type);
    }
    // 余りのマス（盤面が30マスより大きい場合など）はハートで埋める。
    // ハートは3個未満になるようにし、コンボ数が増えないようにする。
    while (deck.length < cells.length) {
      const heartCount = deck.filter(t => t === "heart").length;
      if (heartCount < 2) {
        deck.push("heart");
      } else {
        // それ以上余る場合は、既存の属性に1個ずつ足す（3個1組の数は変わらない範囲で）
        const counts = {};
        deck.forEach(t => { counts[t] = (counts[t] || 0) + 1; });
        const addType = basicTypes.find(t => (counts[t] || 0) % 3 !== 2) || basicTypes[0];
        deck.push(addType);
      }
    }

    // シャッフル
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    cells.forEach((orb, idx) => {
      const type = deck[idx];
      orb.type = type;
      orb.isBomb = false;
      orb.isEnhanced = false;
      orb.isRepeat = false;
      orb.isStar = false;
      if (orb.el) {
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
        orb.el.querySelectorAll('.bomb-mark, .repeat-mark, .star-mark, .enhanced-mark').forEach(m => m.remove());
        const inner = orb.el.querySelector('.orb-inner');
        if (inner) {
          inner.className = `orb-inner orb-${type} shadow-lg`;
          inner.innerHTML = '';
          const iconSpan = document.createElement("span");
          iconSpan.className = "material-icons-round text-white text-3xl select-none";
          iconSpan.innerText = this.icons[type];
          inner.appendChild(iconSpan);
        }
      }
      // 試練中はパッシブ（錬金術）が止まるので、強化・特殊化はしない
    });
  }

  // 落雷の柱: 指定した列のランダムなドロップをプラスドロップにする
  makeColumnPlus(col, count) {
    if (this.processing) {
      this._pendingBoardOps.push(() => this.makeColumnPlus(col, count));
      return;
    }
    if (col < 0 || col >= this.cols) return;
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      const orb = this.state[r]?.[col];
      if (orb && !orb.isEnhanced && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) candidates.push(orb);
    }
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    candidates.slice(0, count).forEach(orb => {
      orb.isEnhanced = true;
      if (orb.el) this.addPlusMark(orb.el);
    });
  }

  // 導火線: 指定したマス（"r,c" の配列）のドロップをボムドロップにする（色は維持）
  convertCellsToBomb(cells = []) {
    if (this.processing) {
      this._pendingBoardOps.push(() => this.convertCellsToBomb(cells));
      return;
    }
    cells.forEach(key => {
      const [r, c] = String(key).split(',').map(Number);
      const orb = this.state[r]?.[c];
      if (!orb || orb.isBomb || orb.isRainbow || orb.isMoveDrop || orb.isTaiyaki) return;
      orb.isBomb = true;
      if (orb.el) this.addBombMark(orb.el);
    });
  }

  spawnBombRandom(count) {
    if (this.processing) return;
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isBomb && !orb.isRainbow && !orb.isTaiyaki) {
          candidates.push(orb);
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const targets = candidates.slice(0, count);
    targets.forEach((orb) => {
      // ランダムな色に変更してボム化
      const aTypes = this.getAvailableTypes(true);
      const type = aTypes[Math.floor(Math.random() * aTypes.length)];
      orb.type = type;
      orb.isBomb = true;

      if (orb.el) {
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${type}`;
        const inner = orb.el.querySelector('.orb-inner');
        if (inner) {
          inner.className = `orb-inner orb-${type} shadow-lg`;
          const star = inner.querySelector('.enhanced-mark');
          inner.innerHTML = '';
          const iconSpan = document.createElement("span");
          iconSpan.className = "material-icons-round text-white text-3xl select-none";
          iconSpan.innerText = this.icons[type];
          inner.appendChild(iconSpan);
          if (star) inner.appendChild(star);
        }
        this.addBombMark(orb.el);
      }
    });
  }

  convertBombTargeted(count, targetType) {
    if (this.processing) return;
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isBomb && !orb.isRainbow && !orb.isTaiyaki && (!targetType || orb.type === targetType)) {
          candidates.push(orb);
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const targets = candidates.slice(0, count);
    targets.forEach((orb) => {
      // 色は維持したままボム化
      orb.isBomb = true;
      if (orb.el) {
        this.addBombMark(orb.el);
      }
    });
  }

  spawnRepeatRandom(count) {
    if (this.processing) {
      this._pendingBoardOps.push(() => this.spawnRepeatRandom(count));
      return;
    }
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRepeat && !orb.isRainbow && !orb.isTaiyaki) {
          candidates.push(orb);
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const targets = candidates.slice(0, count);
    targets.forEach((orb) => {
      orb.isRepeat = true;
      if (orb.el) {
        this.addRepeatMark(orb.el);
      }
    });
  }

  // ムーブドロップのカウントを乗算する
  multiplyMoveDropCounts(multiplier) {
    if (this.processing) return;
    this.state.forEach((row) => {
      row.forEach((orb) => {
        if (orb && orb.isMoveDrop && orb.moveCount > 0) {
          orb.moveCount = Math.floor(orb.moveCount * multiplier);
          const textEl = orb.el?.querySelector('.move-count-text');
          if (textEl) {
            textEl.innerText = orb.moveCount;
            // アニメーション効果を再適用して演出する
            textEl.classList.remove('rainbow-hit-pulse');
            void textEl.offsetWidth;
            textEl.classList.add('rainbow-hit-pulse');
          }
        }
      });
    });
  }

  // 盤面上の指定範囲を特定の属性のドロップに変換する
  convertAreaToColor(startRow, startCol, numRows, numCols, color) {
    if (this.processing) return;
    for (let r = startRow; r < Math.min(this.rows, startRow + numRows); r++) {
      for (let c = startCol; c < Math.min(this.cols, startCol + numCols); c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          orb.type = color;
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${color}`;
          const inner = orb.el.querySelector(".orb-inner");
          if (inner) inner.className = `orb-inner orb-${color} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[color];
          this.applyAlchemyToOrb(orb, color);
        }
      }
    }
  }



  convertRepeatTargeted(count, targetType) {
    if (this.processing) return;
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRepeat && !orb.isRainbow && (!targetType || orb.type === targetType)) {
          candidates.push(orb);
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const targets = candidates.slice(0, count);
    targets.forEach((orb) => {
      orb.isRepeat = true;
      if (orb.el) {
        this.addRepeatMark(orb.el);
      }
    });
  }

  /** ドロップを虹ドロップに変える（ボム・リピート・スター・プラスは外す） */
  _turnIntoRainbow(orb, count = RAINBOW_DEFAULT_COUNT) {
    if (!orb || orb.isMoveDrop || orb.isTaiyaki) return;
    orb.isRainbow = true;
    orb.rainbowCount = count;
    orb.type = "rainbow";
    orb.isBomb = false;
    orb.isRepeat = false;
    orb.isStar = false;
    orb.isEnhanced = false;
    if (!orb.el) return;
    orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-rainbow`;
    orb.el.querySelectorAll('.bomb-mark, .repeat-mark, .star-mark, .enhanced-mark').forEach(m => m.remove());
    const inner = orb.el.querySelector('.orb-inner');
    if (inner) {
      inner.className = `orb-inner orb-rainbow shadow-lg`;
      inner.innerHTML = '';
      const countSpan = document.createElement("span");
      countSpan.className = "rainbow-count-text text-white font-bold text-xl select-none";
      countSpan.innerText = orb.rainbowCount;
      inner.appendChild(countSpan);
    }
  }

  spawnRainbowRandom(count) {
    if (this.processing) {
      this._pendingBoardOps.push(() => this.spawnRainbowRandom(count));
      return;
    }
    const candidates = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki) {
          candidates.push(orb);
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    candidates.slice(0, count).forEach((orb) => this._turnIntoRainbow(orb, RAINBOW_DEFAULT_COUNT));
  }

  setAllRainbowCounts(count) {
    if (this.processing) {
      this._pendingBoardOps.push(() => this.setAllRainbowCounts(count));
      return;
    }
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const orb = this.state[r][c];
        if (orb && orb.isRainbow) {
          orb.rainbowCount = count;
          if (orb.el) {
            const countText = orb.el.querySelector('.rainbow-count-text');
            if (countText) countText.innerText = orb.rainbowCount;
          }
        }
      }
    }
  }

  // 重力処理のみ（新規オーブ生成なし）- noSkyfall時に使用
  async gravityOnly() {
    if (this.gravityDirection === 'up') {
      // 上方向重力: オーブを上へ詰める
      for (let c = 0; c < this.cols; c++) {
        let emptySlots = 0;
        for (let r = 0; r < this.rows; r++) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r - emptySlots][c] = orb;
            this.state[r][c] = null;
            orb.r = r - emptySlots;
          }
        }
      }
    } else if (this.gravityDirection === 'left') {
      // 左方向重力: オーブを左へ詰める
      for (let r = 0; r < this.rows; r++) {
        let emptySlots = 0;
        for (let c = 0; c < this.cols; c++) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r][c - emptySlots] = orb;
            this.state[r][c] = null;
            orb.c = c - emptySlots;
          }
        }
      }
    } else if (this.gravityDirection === 'right') {
      // 右方向重力: オーブを右へ詰める
      for (let r = 0; r < this.rows; r++) {
        let emptySlots = 0;
        for (let c = this.cols - 1; c >= 0; c--) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r][c + emptySlots] = orb;
            this.state[r][c] = null;
            orb.c = c + emptySlots;
          }
        }
      }
    } else {
      // 下方向重力（デフォルト）
      for (let c = 0; c < this.cols; c++) {
        let emptySlots = 0;
        for (let r = this.rows - 1; r >= 0; r--) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r + emptySlots][c] = orb;
            this.state[r][c] = null;
            orb.r = r + emptySlots;
          }
        }
      }
    }
    // 強制的にリフローを発生させ、既存のstyle変更をブラウザに認識させる
    void this.container.offsetHeight;

    // 落下アニメーションクラスを付与してrender
    await this.sleep(10);
    if (this._isDestroyed) return;
    this.render('orb-falling');
  }

  async simultaneousGravity() {
    if (this.gravityDirection === 'up') {
      // 上方向重力: オーブを上へ詰め、下端から新規オーブを生成
      for (let c = 0; c < this.cols; c++) {
        let emptySlots = 0;
        for (let r = 0; r < this.rows; r++) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r - emptySlots][c] = orb;
            this.state[r][c] = null;
            orb.r = r - emptySlots;
          }
        }
        // 下端（rows-1 から上方向）に空きスロット分の新規オーブを生成
        for (let i = 0; i < emptySlots; i++) {
          const targetRow = this.rows - 1 - i;
          this.spawnOrb(targetRow, c, true, emptySlots - 1);
        }
      }
    } else if (this.gravityDirection === 'left') {
      // 左方向重力: オーブを左へ詰め、右端から新規オーブを生成
      for (let r = 0; r < this.rows; r++) {
        let emptySlots = 0;
        for (let c = 0; c < this.cols; c++) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r][c - emptySlots] = orb;
            this.state[r][c] = null;
            orb.c = c - emptySlots;
          }
        }
        // 右端（cols-1 から左方向）に空きスロット分の新規オーブを生成
        for (let i = 0; i < emptySlots; i++) {
          const targetCol = this.cols - 1 - i;
          this.spawnOrb(r, targetCol, true, emptySlots - 1);
        }
      }
    } else if (this.gravityDirection === 'right') {
      // 右方向重力: オーブを右へ詰め、左端から新規オーブを生成
      for (let r = 0; r < this.rows; r++) {
        let emptySlots = 0;
        for (let c = this.cols - 1; c >= 0; c--) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r][c + emptySlots] = orb;
            this.state[r][c] = null;
            orb.c = c + emptySlots;
          }
        }
        // 左端（0 から右方向）に空きスロット分の新規オーブを生成
        for (let i = 0; i < emptySlots; i++) {
          this.spawnOrb(r, i, true, emptySlots - 1);
        }
      }
    } else {
      // 下方向重力（デフォルト）
      for (let c = 0; c < this.cols; c++) {
        let emptySlots = 0;
        for (let r = this.rows - 1; r >= 0; r--) {
          if (this.state[r][c] === null) {
            emptySlots++;
          } else if (emptySlots > 0) {
            const orb = this.state[r][c];
            this.state[r + emptySlots][c] = orb;
            this.state[r][c] = null;
            orb.r = r + emptySlots;
          }
        }
        // 新規ドロップは全て「空きマス数」ぶん盤面外にずらして配置し、列ごと一体で落下させる
        for (let i = 0; i < emptySlots; i++) {
          this.spawnOrb(i, c, true, emptySlots - 1);
        }
      }
    }
    // 強制的にリフローを発生させ、初期のtransform位置をブラウザに確実に認識させる
    void this.container.offsetHeight;

    // 少し待ってから落下アニメーションを開始
    await this.sleep(10);
    if (this._isDestroyed) return;
    this.render('orb-falling');
  }


  /** 一筆書きの誓約: 通過セルのビジュアルインジケーターを生成 */
  _createOneStrokeIndicator(r, c) {
    const indicator = document.createElement('div');
    indicator.className = 'one-stroke-tile';
    // オーブと同じサイズ・位置に絶対配置
    const baseTop = r * (this.orbSize + this.gap);
    const baseLeft = c * (this.orbSize + this.gap);
    indicator.style.width = `${this.orbSize}px`;
    indicator.style.height = `${this.orbSize}px`;
    indicator.style.top = `${baseTop}px`;
    indicator.style.left = `${baseLeft}px`;
    this.container.appendChild(indicator);
  }

  /** 一筆書きの誓約: 全インジケーターを削除 */
  _clearOneStrokeIndicators() {
    if (!this.container) return;
    const indicators = this.container.querySelectorAll('.one-stroke-tile');
    indicators.forEach(el => el.remove());
  }

  // --- 単色全消しチェック（ヘルパー） ---
  // 盤面が空 かつ このイテレーションで消えた色がちょうど1種類なら +20コンボ
  async _checkMonoClear(iterationErasedColors) {
    if (iterationErasedColors.size !== 1) return;
    const boardEmpty = this.state.every(row => row.every(orb => orb === null));
    if (!boardEmpty || this.currentCombo <= 0) return;

    this.currentCombo = Math.min(this.currentCombo + 20, MAX_COMBO);
    if (this.comboEl) {
      const safeCombo = isNaN(this.currentCombo) ? 0 : this.currentCombo;
      this.comboEl.innerHTML = `<div class="combo-perfect-label">✦ MONO CLEAR ✦</div><span class="combo-number combo-number-final">${formatJapaneseNumber(safeCombo)}</span><span class="combo-label">+20</span>`;
      this.comboEl.classList.remove('animate-combo-pop');
      void this.comboEl.offsetWidth;
      this.comboEl.classList.add('animate-combo-pop');
    }
    await this.sleep(800);
  }

  updateFastForwardState() {
    const shouldFast = this.processing && !this.dragging && (this.isPointerDown || this.autoFastForward);
    if (shouldFast) {
      if (!this.isFastForward) {
        this.isFastForward = true;
        this.container.classList.add('is-fast-forward');
        this.container.setAttribute('data-speed-multiplier', `${this.speedMultiplier || 3}x`);
      }
    } else {
      if (this.isFastForward) {
        this.isFastForward = false;
        this.container.classList.remove('is-fast-forward');
        this.container.removeAttribute('data-speed-multiplier');
      }
    }
  }

  sleep(ms) {
    this.updateFastForwardState();
    const speed = this.speedMultiplier || 3;
    const factor = this.isFastForward ? (1.0 / speed) : 1.0;
    return new Promise((res) => setTimeout(res, ms * factor));
  }

  // --- ムーブドロップの同期処理 ---
  syncMoveDrops(moveDropConfigs) {
    if (this._isDestroyed || !this.state || this.state.length === 0) return;

    const currentMoveDrops = [];
    const normalOrbs = [];

    // 現在の盤面を走査
    this.state.forEach(row => {
      row.forEach(orb => {
        if (!orb) return;
        if (orb.isMoveDrop) {
          currentMoveDrops.push(orb);
        } else if (!orb.isRainbow && !orb.isBomb && !orb.isRepeat && !orb.isStar) {
          normalOrbs.push(orb);
        }
      });
    });

    // config に存在しないものを削除（通常のドロップに戻す）
    const configIds = moveDropConfigs.map(c => c.tokenId);
    currentMoveDrops.forEach(orb => {
      if (!configIds.includes(orb.moveTokenId)) {
        // 通常ドロップに書き換える
        orb.isMoveDrop = false;
        orb.moveTokenId = null;
        const aTypes = this.getAvailableTypes(true);
        orb.type = aTypes[Math.floor(Math.random() * aTypes.length)];
        
        orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${orb.type}`;
        const inner = orb.el.querySelector('.orb-inner');
        if (inner) {
          inner.className = `orb-inner orb-${orb.type} shadow-lg`;
          inner.innerHTML = ''; // span等をクリア
          const iconSpan = document.createElement("span");
          iconSpan.className = "material-icons-round text-white text-3xl select-none";
          iconSpan.innerText = this.icons[orb.type];
          inner.appendChild(iconSpan);
        }
      }
    });

    // 新たに追加すべきものをさがす
    const existingIds = currentMoveDrops.filter(o => o.isMoveDrop && configIds.includes(o.moveTokenId)).map(o => o.moveTokenId);
    moveDropConfigs.forEach(config => {
      if (!existingIds.includes(config.tokenId)) {
        // 新規追加
        if (normalOrbs.length > 0) {
          // ランダムな位置の通常ドロップを選ぶ
          const targetIdx = Math.floor(Math.random() * normalOrbs.length);
          const orb = normalOrbs.splice(targetIdx, 1)[0];
          
          orb.isMoveDrop = true;
          orb.moveTokenId = config.tokenId;
          orb.moveCount = 0;
          orb.moveSteps = 0;
          orb.moveRequired = config.requiredWalks || 5;
          orb.type = "move"; // 内部処理用
          
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-move`;
          const inner = orb.el.querySelector('.orb-inner');
          if (inner) {
            inner.className = `orb-inner orb-move shadow-lg`;
            inner.innerHTML = '';
            const countSpan = document.createElement("span");
            countSpan.className = "move-count-text";
            countSpan.innerText = orb.moveCount;
            inner.appendChild(countSpan);
          }
        }
      } else {
        // 既存のドロップの設定更新（レベルアップ等でrequiredWalksが変わった場合など）
        const orb = currentMoveDrops.find(o => o.isMoveDrop && o.moveTokenId === config.tokenId);
        if (orb) {
          orb.moveRequired = config.requiredWalks || 5;
        }
      }
    });
  }

  convertRowNeighbors(r, toType, probability) {
    const targetRows = [r - 1, r + 1].filter(tr => tr >= 0 && tr < this.rows);
    targetRows.forEach(tr => {
      this.state[tr].forEach(orb => {
        if (orb && !orb.isRainbow && !orb.isMoveDrop && !orb.isTaiyaki && Math.random() < probability) {
          orb.type = toType;
          orb.el.className = `orb absolute flex items-center justify-center orb-shadow orb-shape-${toType}`;
          const inner = orb.el.querySelector(".orb-inner");
          if (inner) inner.className = `orb-inner orb-${toType} shadow-lg`;
          const span = orb.el.querySelector("span");
          if (span) span.innerText = this.icons[toType];
          this.applyAlchemyToOrb(orb, toType);
        }
      });
    });
  }

  enhanceRandomOrbs(count) {
    const candidates = [];
    this.state.forEach(row => {
      row.forEach(orb => {
        if (orb && !orb.isEnhanced && !orb.isMoveDrop && !orb.isTaiyaki) {
          candidates.push(orb);
        }
      });
    });

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const targets = candidates.slice(0, count);
    targets.forEach(orb => {
      orb.isEnhanced = true;
      if (orb.el) {
        this.addPlusMark(orb.el);
      }
    });
  }

  destroy() {
    this._isDestroyed = true;
    if (this._convertObserver) {
      this._convertObserver.disconnect();
      this._convertObserver = null;
    }
    clearInterval(this.timerId);
    clearTimeout(this.chronosTimerId);
    
    // アクティブなタイマー（落下アニメーションのクリーンアップ用など）をすべてクリア
    if (this.activeTimeouts) {
      this.activeTimeouts.forEach(id => clearTimeout(id));
      this.activeTimeouts.clear();
    }
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.resizeListener) {
      window.removeEventListener('resize', this.resizeListener);
    }
    this._removeDragListeners();
    window.removeEventListener('mousedown', this.onPointerDownForSpeed);
    window.removeEventListener('mouseup', this.onPointerUpForSpeed);
    window.removeEventListener('touchstart', this.onPointerDownForSpeed);
    window.removeEventListener('touchend', this.onPointerUpForSpeed);
    window.removeEventListener('touchcancel', this.onPointerUpForSpeed);
  }
}

export { PuzzleEngine };
