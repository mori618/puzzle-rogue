// 屋台看板風の枠（ui_panel を border-image で伸縮）と、のれんの見出し
import React from 'react';
import { taiyakiUi } from './constants/taiyaki.js';

// ui_panel.webp（593x900）の切り位置: 上185 / 左右105 / 下135
export const TaiyakiPanel = ({ children, className = '', testId }) => (
  <div
    className={`taiyaki-panel ${className}`}
    // url() はインラインで直接指定する（CSS変数に入れると CSSファイル基準で解決され、
    // assets/ 配下を探して画像が読めず、枠が白い太線になっていた）
    style={{ borderImageSource: `url(${taiyakiUi('ui_panel')})` }}
    data-testid={testId}
  >
    {children}
  </div>
);

export const NorenTitle = ({ children, icon }) => (
  <div className="relative mx-auto -mt-2 mb-3 w-full max-w-[26rem]">
    <img src={taiyakiUi('ui_noren')} alt="" draggable={false} className="w-full select-none pointer-events-none" />
    <div className="absolute inset-x-0 top-[22%] bottom-[30%] flex items-center justify-center gap-1.5 px-6">
      {icon}
      <h3 className="text-2xl font-bold font-display text-white text-center leading-tight drop-shadow">{children}</h3>
    </div>
  </div>
);

