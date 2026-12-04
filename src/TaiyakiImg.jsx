// たい焼き画像（public/taiyaki/t{n}.webp）を表示する小さな部品
import React from 'react';
import { taiyakiImg } from './constants/taiyaki.js';

const TaiyakiImg = ({ n, className = '', style, alt = '' }) => (
  <img
    src={taiyakiImg(n)}
    alt={alt}
    draggable={false}
    className={`select-none pointer-events-none object-contain ${className}`}
    style={style}
  />
);

export default TaiyakiImg;
