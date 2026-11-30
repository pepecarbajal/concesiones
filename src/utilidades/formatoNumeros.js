/**
 * Formato numérico uniforme para toda la app:
 * coma para separar miles y punto para decimales (ej. 15,366.1273).
 */
const LOCALE = 'en-US';

export const formatearNumero = (valor, maxDecimales = 2, minDecimales = 0) => {
  const n = typeof valor === 'number' ? valor : parseFloat(valor);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString(LOCALE, {
    minimumFractionDigits: minDecimales,
    maximumFractionDigits: maxDecimales,
  });
};

export const formatearHectareas = (valor, maxDecimales = 4) => {
  const n = typeof valor === 'number' ? valor : parseFloat(valor);
  if (!Number.isFinite(n)) return null;
  return `${formatearNumero(n, maxDecimales)} ha`;
};
