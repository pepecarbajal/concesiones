import React from 'react';
import { formatearNumero } from '../../../utilidades/formatoNumeros';

/**
 * Tarjeta para mostrar una estadística (solo número y descripción)
 * @param {string} etiqueta - Etiqueta de la estadística
 * @param {string|number} valor - Valor de la estadística
 * @param {string} color - Clase CSS para el color
 * @param {boolean} pequeno - Si el texto debe ser más pequeño
 */
const TarjetaEstadistica = ({ etiqueta, valor, color, pequeno }) => (
  <div className="stat-card">
    <div className="stat-label">{etiqueta}</div>
    <div className={`stat-value ${pequeno ? 'small' : ''} ${color}`}>
      {typeof valor === 'number' ? formatearNumero(valor, 2) : valor}
    </div>
  </div>
);

export default TarjetaEstadistica;
