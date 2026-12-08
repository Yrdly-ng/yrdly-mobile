/** What buyers and sellers see of a courier order (mirrors the web app's delivery view). */
export type CourierDeliveryView = {
  option: 'shipbubble';
  delivery_status: string;
  courier_name: string | null;
  fee_kobo: number | null;
  tracking_url: string | null;
  booked: boolean;
};

const str = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** Null unless the order is a courier delivery. */
export function courierDeliveryView(details: unknown): CourierDeliveryView | null {
  if (!details || typeof details !== 'object') return null;
  const value = details as Record<string, unknown>;
  if (value.option !== 'shipbubble') return null;
  const fee = Number(value.fee_kobo);
  const tracking = str(value.tracking_url);
  return {
    option: 'shipbubble',
    delivery_status: str(value.delivery_status) ?? 'awaiting_seller',
    courier_name: str(value.courier_name),
    fee_kobo: Number.isSafeInteger(fee) && fee > 0 ? fee : null,
    tracking_url: tracking?.startsWith('https://') ? tracking : null,
    booked: Boolean(str(value.shipment_id)),
  };
}

/**
 * The only parts of an order's delivery_details the app asks for. The stored row also holds the
 * sealed courier quote and the buyer's address, which a phone never needs.
 */
export const COURIER_DETAIL_COLUMNS = [
  'd_option:delivery_details->>option',
  'd_status:delivery_details->>delivery_status',
  'd_courier:delivery_details->>courier_name',
  'd_fee:delivery_details->>fee_kobo',
  'd_tracking:delivery_details->>tracking_url',
  'd_shipment:delivery_details->>shipment_id',
].join(', ');
