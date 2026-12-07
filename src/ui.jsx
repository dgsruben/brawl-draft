import React, { useState } from 'react';
import { CLS, role, img } from './roles.js';

// Retrato del brawler con el color de su clase; si no carga la imagen, sus iniciales
export function Portrait({ id, name, size = 48, dim }) {
  const [bad, setBad] = useState(false);
  const col = (CLS[role(name).c] || CLS.x)[1];
  return (
    <span className="por" style={{ width: size, height: size, '--c': col, opacity: dim ? 0.35 : 1 }}>
      {!bad ? <img src={img(id)} alt="" loading="lazy" onError={() => setBad(true)} /> : <b>{(name || '?').slice(0, 2)}</b>}
    </span>
  );
}
