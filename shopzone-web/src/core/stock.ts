export type StockLevel = 'in' | 'low' | 'out';

/** Out at zero, low up to the product's own Reorder Level (the same rule as the Low Stock list), otherwise in stock. */
export const stockLevel = (available: number, reorderLevel: number): StockLevel => {
  if (available <= 0) return 'out';
  return available <= reorderLevel ? 'low' : 'in';
};
