export interface ShippingAddressSnapshot {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  landmark: string | null;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
}
