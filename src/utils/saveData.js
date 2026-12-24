/**
 * まだ始まっていないラン（デッキ未選択）のセーブかどうか。
 * 以前は初回起動時やリトライ直後にも初期状態を保存していたため、
 * 空のデッキのセーブが端末に残っていることがある。それを「続きから」の対象から外すために使う。
 * 1手でも遊んだ・何か買った／売ったなど、進んだ跡が1つでもあれば途中データとして扱う。
 */
export const isUnstartedSave = (save) => {
  if (!save) return false;
  if ((save.tokens || []).some(Boolean)) return false;
  if ((save.turn || 1) > 1) return false;
  const run = save.currentRunStats || {};
  const progress = [
    save.cycleTotalCombo,
    save.currentRunTotalCombo,
    save.totalPurchases,
    save.totalStarsSpent,
    save.tokenSlotExpansionCount,
    run.currentPlays,
    run.currentClears,
    run.currentStarsSpent,
    run.currentShopRerolls,
    run.currentCursesRemoved,
    run.tokensSold,
  ];
  return !progress.some((v) => v > 0);
};
