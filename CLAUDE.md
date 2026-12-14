# puzzle-rogue（パズルローグ）

React + Vite + Tailwind のパズルRPG。ドロップを動かしてコンボを組み、サイクルごとの目標コンボを超え、ショップでトークンを買ってビルドを組む。仕様は `SPECIFICATION.md` と `README.md`。

## コマンド

- `npm run dev` 開発サーバー
- `npm run lint` / `npm test`（vitest run）/ `npm run build`
- PRでは CI（lint とテスト）が走る

## 公開のしくみ

- mainへのpushで GitHub Actions（`.github/workflows/deploy.yml`）が CI を通したあと GitHub Pages にデプロイする
- yurand.com（mori618/yurand-portal）の本番ビルドも、ビルドのたびにmainの最新版を取り込む。mainにマージした変更は公開されると考える

## 参考

- `docs/dev-team.md` 役割別のサブエージェント（`.claude/agents/`）の使い方
- `balance-sim/` 自動プレイでトークンの効果を測る道具。頼まれたときだけ使う

## 共通の決まり（森さんとの約束）

- やりとりは日本語。ゲーム画面の文言も日本語にする
- UIに絵文字を使わない
- 画面の出来を報告する前に、iPhoneの幅（縦向き、幅390px前後）で実際の画面を開いて確かめる。見ていない画面を「できた」「クオリティを上げた」と報告しない
- 調べて分からなかったときは、作り方の案を出さない。分からなかったことと、探した場所だけを伝える
- 新しいゲームの公開や、ゲームを公開状態にする変更は、マージ前に必ず森さんに確認する
- 使用量を節約する。頼まれていない大きな検証やシミュレーションはしない。撮った画面や調べた結果は使い回す
