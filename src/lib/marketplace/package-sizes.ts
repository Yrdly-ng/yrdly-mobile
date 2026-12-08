/**
 * Parcel sizes a seller can choose for YRDLY delivery. Keep in step with the web app
 * (src/lib/marketplace/package-sizes.ts), whose quotes use each size's weight and box.
 */
export const PACKAGE_SIZES = {
  small: { label: 'Small', hint: 'Phone, accessories, folded clothes · up to 2 kg' },
  medium: { label: 'Medium', hint: 'Shoebox, small appliance · up to 5 kg' },
  large: { label: 'Large', hint: 'Microwave, monitor · up to 15 kg' },
  extra_large: { label: 'Extra large', hint: 'Small furniture, large appliance · up to 30 kg' },
} as const;

export type PackageSize = keyof typeof PACKAGE_SIZES;
export const PACKAGE_SIZE_KEYS = Object.keys(PACKAGE_SIZES) as PackageSize[];

export function isPackageSize(value: unknown): value is PackageSize {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PACKAGE_SIZES, value);
}

/** The delivery_package_size column exists only once its migration is applied, so use it only when on. */
export const DELIVERY_ENABLED = process.env.EXPO_PUBLIC_SHIPBUBBLE_DELIVERY_ENABLED === 'true';

const BASE_CATALOG_COLUMNS =
  'id, business_id, title, description, price, images, category, in_stock, quantity, inventory_count, created_at, updated_at' as const;

/** Catalog columns the app reads; typed as the base list so Supabase can infer rows. */
export const CATALOG_ITEM_COLUMNS = (
  DELIVERY_ENABLED ? `${BASE_CATALOG_COLUMNS}, delivery_package_size` : BASE_CATALOG_COLUMNS
) as typeof BASE_CATALOG_COLUMNS;
