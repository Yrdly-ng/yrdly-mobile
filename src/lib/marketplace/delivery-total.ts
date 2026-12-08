/** Buyer total in naira: item price plus an optional delivery fee, summed in kobo to avoid float drift. */
export function totalWithDelivery(priceNaira: number, deliveryFeeKobo = 0): number {
  const fee = Number.isSafeInteger(deliveryFeeKobo) && deliveryFeeKobo > 0 ? deliveryFeeKobo : 0;
  return (Math.round(priceNaira * 100) + fee) / 100;
}

/** Formats kobo as naira with plain string maths, so it looks the same on every device. */
export function formatKobo(kobo: number): string {
  const naira = String(Math.floor(kobo / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = kobo % 100;
  return '₦' + naira + (rest ? '.' + String(rest).padStart(2, '0') : '');
}
