import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
// 生成した絵の差し替え（消すと元のCSSの見た目に戻る）
import './art-images.css'
// ホーム画面追加プロンプト（beforeinstallprompt）を起動直後から捕まえるため先に読み込む
import './utils/pwaInstall'
import { initServiceWorker } from './utils/swUpdate'

// オフライン対応（Service Worker）の登録
initServiceWorker()

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
)
