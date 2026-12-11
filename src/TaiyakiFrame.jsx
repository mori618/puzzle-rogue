// 屋台看板風の枠と、のれんの見出し
import React from 'react';
import { taiyakiUi } from './constants/taiyaki.js';

// 枠は1枚絵を引き伸ばさず、部品で組み立てる。
// 木の柱と横木はコードで描くので、画面の大きさが変わっても形が崩れない。
// たい焼きと花の飾り（ui_panel から切り出した絵）は元の縦横比のまま置く。
export const TaiyakiPanel = ({ children, className = '', testId }) => (
  <div className={`taiyaki-panel ${className}`} data-testid={testId}>
    <div className="tp-frame" aria-hidden="true">
      <div className="tp-interior" />
      <div className="tp-wood tp-post tp-post-l" />
      <div className="tp-wood tp-post tp-post-r" />
      <div className="tp-wood tp-leg tp-leg-l" />
      <div className="tp-wood tp-leg tp-leg-r" />
      <img className="tp-crest" src={taiyakiUi('ui_panel_crest')} alt="" draggable={false} />
      <div className="tp-wood tp-beam tp-beam-top" />
      <div className="tp-wood tp-beam tp-beam-bottom" />
      <img className="tp-flower tp-flower-l" src={taiyakiUi('ui_panel_flower')} alt="" draggable={false} />
      <img className="tp-flower tp-flower-r" src={taiyakiUi('ui_panel_flower')} alt="" draggable={false} />
    </div>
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

