// URLに ?debug が付いているときだけデバッグ画面を使えるようにする
export const isDebugMode = () => {
  try {
    return new URLSearchParams(window.location.search).has('debug');
  } catch {
    return false;
  }
};
