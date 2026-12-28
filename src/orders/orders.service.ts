import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThan, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Address } from '../addresses/entities/address.entity.js';
import { CartItem } from '../cart/entities/cart.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { User } from '../users/entities/user.entity.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { CancelInTransitDto } from './dto/cancel-in-transit.dto.js';
import { CourierClaimDto } from './dto/courier-claim.dto.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatus, PaymentMethod } from './enums/order-status.enum.js';
import { ShipmentDirection, ShipmentStatus } from '../shipments/enums/shipment.enum.js';
import { ReturnPolicyService } from '../returns/return-policy.service.js';
import { bachsAmountToKobo, fromKobo, toKobo } from '../utils/money.js';
import { nextPickupDate } from '../utils/pickup-date.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { PaymentStatus } from '../payments/enums/payment-status.enum.js';
import { BachsService } from '../payments/bachs.service.js';
import { RefundsService } from '../payments/refunds.service.js';
import { ShipbubbleService } from '../shipments/shipbubble.service.js';
import { ReturnShipmentService } from '../shipments/return-shipment.service.js';
import { Shipment } from '../shipments/entities/shipment.entity.js';
import { LedgerEntry } from '../ledger/entities/ledger-entry.entity.js';
import { LedgerEntryStatus, LedgerEntryType } from '../ledger/enums/ledger.enum.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { safeNotify, safeNotifyRole } from '../utils/safe-notify.js';
import { formatNgn } from '../utils/money.js';
import config from '../config/keys.js';
import type { ShipbubbleRate, ShipbubbleRatesResponse } from '../shipments/interfaces/shipbubble.interface.js';
import { buildRatePayload } from '../shipments/shipping-package.util.js';

interface QuotedSellerGroup {
  sellerId: string;
  addressCode: number;
  lines: CartItem[];
  quote: ShipbubbleRatesResponse;
  chosen: ShipbubbleRate;
  shippingKobo: number; // buyer-facing (rate_card_amount) in kobo
  walletShippingKobo: number; // ShipBubble wallet debit (total) in kobo
  pickupDate: string;
  insuranceCode?: string;
  quotedUnitPrices: Map<string, number>;
}

@Injectable()
export class OrdersService {
  private readonly log = new Logger(OrdersService.name);

  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly items: Repository<OrderItem>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(Address) private readonly addresses: Repository<Address>,
    @InjectRepository(CartItem) private readonly cartItems: Repository<CartItem>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(SellerApplication) private readonly sellerApps: Repository<SellerApplication>,
    @InjectRepository(Shipment) private readonly shipments: Repository<Shipment>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    private readonly ds: DataSource,
    private readonly returnPolicy: ReturnPolicyService,
    private readonly bachs: BachsService,
    private readonly refunds: RefundsService,
    private readonly shipbubble: ShipbubbleService,
    private readonly returnShipments: ReturnShipmentService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * bachs.md §4 + §2.1, shipbubble.md §4 + §11.
   * 1) validate cart/address; 2) fetch rates BEFORE tx; 3) tx: re-check prices/stock, reserve stock,
   * create per-seller orders + payment records; 4) commit; 5) create separate Bachs checkout
   * sessions outside tx with safe recovery (release stock on failure).
   */
  async checkout(user: AuthUser, dto: CheckoutDto) {
    const address = await this.addresses.findOne({ where: { id: dto.addressId, userId: user.id } });
    if (!address) throw new NotFoundException('Address not found');

    const cart = await this.cartItems.find({
      where: { user: { id: user.id } },
      relations: { product: { category: { parent: true } } },
    });
    if (!cart.length) throw new BadRequestException('Cart is empty');

    const bySeller = new Map<string, CartItem[]>();
    for (const item of cart) {
      if (item.product.sellerId === user.id) {
        throw new ForbiddenException('You cannot buy your own product');
      }
      const arr = bySeller.get(item.product.sellerId) ?? [];
      arr.push(item);
      bySeller.set(item.product.sellerId, arr);
    }

    // Step 2: validate receiver address and fetch ShipBubble rates BEFORE opening DB transaction.
    const receiverAddressCode = await this.ensureAddressCode(address, user);
    const quotedGroups: QuotedSellerGroup[] = [];
    for (const [sellerId, lines] of bySeller.entries()) {
      const sellerApp = await this.sellerApps.findOne({ where: { user: { id: sellerId } } });
      if (!sellerApp?.addressCode) {
        throw new ConflictException(`Seller ${sellerId.slice(0, 8)} has no validated pickup address; checkout unavailable`);
      }
      const quotedUnitPrices = new Map(lines.map((l) => [l.product.id, toKobo(l.product.currentPrice)]));
      const { quote, chosen, shippingKobo, walletShippingKobo, pickupDate, insuranceCode } = await this.quoteShippingForSeller(
        sellerApp.addressCode,
        receiverAddressCode,
        lines,
      );
      quotedGroups.push({
        sellerId,
        addressCode: sellerApp.addressCode,
        lines,
        quote,
        chosen,
        shippingKobo,
        walletShippingKobo,
        pickupDate,
        insuranceCode,
        quotedUnitPrices,
      });
    }

    // Step 3-4: DB transaction with price/stock re-check, stock reservation and per-seller records.
    const groupId = randomUUID();
    const prepared: Array<{
      order: Order;
      payment: Payment;
      quote: ShipbubbleRatesResponse;
      chosen: ShipbubbleRate;
      insuranceCode?: string;
      requestedRefund: string;
      lowStockAlerts: Array<{ sellerId: string; product: Product }>;
    }> = [];

    await this.ds.transaction(async (m) => {
      for (const group of quotedGroups) {
        const productIds = group.lines.map((l) => l.product.id);
        const dbProducts = await m.getRepository(Product).createQueryBuilder('p')
          .setLock('pessimistic_write')
          .leftJoinAndSelect('p.category', 'category')
          .leftJoinAndSelect('category.parent', 'categoryParent')
          .where('p.id IN (:...productIds)', { productIds })
          .getMany();
        const map = new Map(dbProducts.map((p) => [p.id, p]));

        const orderItems: OrderItem[] = [];
        const lowStockAlerts: Array<{ sellerId: string; product: Product }> = [];
        let subtotalKobo = 0;

        for (const line of group.lines) {
          const p = map.get(line.product.id);
          if (!p) throw new NotFoundException(`Product ${line.product.id} not found`);
          if (p.sellerId !== group.sellerId) throw new BadRequestException('Cart contains invalid product');
          const priceKobo = toKobo(p.currentPrice);
          if (priceKobo !== group.quotedUnitPrices.get(p.id)) {
            throw new ConflictException(`Price of ${p.name} changed since checkout quote; please retry`);
          }
          if (p.stock < line.quantity) {
            throw new ConflictException(`${p.name} is out of stock or has insufficient quantity`);
          }
          p.stock -= line.quantity;
          await m.getRepository(Product).save(p);
          if (p.stock <= config.lowStockThreshold) {
            lowStockAlerts.push({ sellerId: p.sellerId, product: p });
          }

          subtotalKobo += priceKobo * line.quantity;
          orderItems.push(m.getRepository(OrderItem).create({
            productId: p.id,
            name: p.name,
            image: p.imageUrls?.[0] ?? null,
            unitPriceKobo: String(priceKobo),
            quantity: line.quantity,
            returnPolicy: this.returnPolicy.resolve(p as any),
            refundedQuantity: 0,
            weightKgSnapshot: p.weightKg ?? null,
            lengthCmSnapshot: p.lengthCm ?? null,
            widthCmSnapshot: p.widthCm ?? null,
            heightCmSnapshot: p.heightCm ?? null,
          }));
        }

        const totalKobo = subtotalKobo + group.shippingKobo;
        const reference = `ord_${randomUUID().replace(/-/g, '')}`;
        const order = await m.getRepository(Order).save(m.getRepository(Order).create({
          buyerId: user.id,
          sellerId: group.sellerId,
          status: OrderStatus.PendingPayment,
          subtotalKobo: String(subtotalKobo),
          shippingKobo: String(group.shippingKobo),
          totalKobo: String(totalKobo),
          paymentMethod: PaymentMethod.Bachs,
          shippingAddress: this.snapshotAddress(address, receiverAddressCode),
          paymentReference: reference,
          checkoutGroupId: groupId,
          shippingQuote: {
            request_token: group.quote.request_token,
            sender_address_code: group.addressCode,
            reciever_address_code: receiverAddressCode,
            courier_id: group.chosen.courier_id,
            service_code: group.chosen.service_code,
            service_type: 'pickup',
            rate_card_amount: group.chosen.rate_card_amount,
            rate_card_amount_kobo: group.shippingKobo,
            total: group.chosen.total,
            total_kobo: group.walletShippingKobo,
            currency: group.chosen.currency ?? 'NGN',
            insurance_code: group.insuranceCode ?? null,
            pickup_date: group.pickupDate,
            quoted_at: new Date().toISOString(),
          },
        }));
        for (const item of orderItems) item.orderId = order.id;
        await m.getRepository(OrderItem).save(orderItems);

        const payment = await m.getRepository(Payment).save(m.getRepository(Payment).create({
          buyerId: user.id,
          orderGroupId: groupId,
          orderId: order.id,
          providerReference: reference,
          amountKobo: String(totalKobo),
          method: 'bachs',
          processingFeeKobo: '0',
          status: PaymentStatus.Pending,
          rawEvent: null,
          paymentUrl: null,
        }));
        prepared.push({
          order,
          payment,
          quote: group.quote,
          chosen: group.chosen,
          insuranceCode: group.insuranceCode,
          requestedRefund: reference,
          lowStockAlerts,
        });
      }
    });

    // Step 5: external Bachs checkout sessions OUTSIDE the transaction, one per seller order.
    const buyer = await this.users.findOne({ where: { id: user.id } });
    const customer = { email: buyer?.email ?? '', name: buyer?.name, phone_number: address.phone };
    const checkouts: any[] = [];
    const failures: Array<{ orderId: string; error: string }> = [];
    const successUrl = config.frontendSuccessUrl ?? `${config.publicUrl ?? ''}/orders/paid`;
    const cancelUrl = config.frontendCancelUrl ?? `${config.publicUrl ?? ''}/cart`;

    for (const entry of prepared) {
      const idempotencyKey = `order-${entry.order.id}`;
      let session;
      try {
        session = await this.bachs.createCheckoutSession({
          pricing: { currency: 'NGN', amount: fromKobo(Number(entry.order.totalKobo)).toFixed(2) },
          reference: entry.requestedRefund,
          customer,
          success_url: successUrl,
          cancel_url: cancelUrl,
          metadata: { seller_order_id: entry.order.id, order_group_id: groupId },
          expires_in_minutes: config.orderExpiryMinutes,
        }, idempotencyKey);
      } catch {
        // Safe recovery: retry once with the SAME idempotency key (Bachs returns the in-flight/existing session).
        try {
          session = await this.bachs.createCheckoutSession({
            pricing: { currency: 'NGN', amount: fromKobo(Number(entry.order.totalKobo)).toFixed(2) },
            reference: entry.requestedRefund,
            customer,
            success_url: successUrl,
            cancel_url: cancelUrl,
            metadata: { seller_order_id: entry.order.id, order_group_id: groupId },
            expires_in_minutes: config.orderExpiryMinutes,
          }, idempotencyKey);
        } catch (retryErr: any) {
          this.log.error(`Bachs checkout failed for order ${entry.order.id}: ${retryErr?.message ?? retryErr}`);
          failures.push({ orderId: entry.order.id, error: retryErr?.message ?? 'checkout creation failed' });
          await this.releasePendingOrderStock(entry.order.id, 'Checkout session creation failed');
          continue;
        }
      }

      if (!session?.checkout_id || !session?.checkout_url) {
        failures.push({ orderId: entry.order.id, error: 'Bachs checkout response missing checkout_id/checkout_url' });
        await this.releasePendingOrderStock(entry.order.id, 'Invalid Bachs checkout response');
        continue;
      }

      const expiresAt = session.expires_at ? new Date(session.expires_at) : new Date(Date.now() + config.orderExpiryMinutes * 60 * 1000);
      await this.ds.transaction(async (m) => {
        await m.getRepository(Order).update({ id: entry.order.id }, {
          checkoutId: session.checkout_id,
          checkoutUrl: session.checkout_url,
          checkoutExpiresAt: expiresAt,
        });
        await m.getRepository(Payment).update({ id: entry.payment.id }, {
          checkoutId: session.checkout_id,
          paymentUrl: session.checkout_url,
          checkoutExpiresAt: expiresAt,
          rawEvent: session as any,
        });
      });

      checkouts.push({
        orderId: entry.order.id,
        sellerId: entry.order.sellerId,
        paymentReference: session.reference ?? entry.requestedRefund,
        checkoutId: session.checkout_id,
        checkoutUrl: session.checkout_url,
        expiresAt: expiresAt.toISOString(),
        subtotalKobo: Number(entry.order.subtotalKobo),
        shippingKobo: Number(entry.order.shippingKobo),
        walletShippingKobo: (entry.order.shippingQuote as any)?.total_kobo ?? Number(entry.order.shippingKobo),
        amountKobo: Number(entry.order.totalKobo),
        currency: 'NGN',
        courier: entry.chosen.courier_name,
        serviceCode: entry.chosen.service_code,
        requestToken: entry.quote.request_token,
      });

      for (const alert of entry.lowStockAlerts) {
        await safeNotify(this.notifications, alert.sellerId, {
          type: 'product.low_stock',
          title: 'Low stock alert',
          body: `${alert.product.name} has ${alert.product.stock} left in stock.`.slice(0, 120),
          data: { productId: alert.product.id, stock: String(alert.product.stock), url: `/seller/products/${alert.product.id}` },
        });
      }
    }

    return {
      orderGroupId: groupId,
      orderIds: checkouts.map((c) => c.orderId),
      checkouts,
      failures,
      paymentReference: checkouts[0]?.paymentReference ?? null,
      paymentUrl: checkouts[0]?.checkoutUrl ?? null,
      amountKobo: checkouts.reduce((s, c) => s + c.amountKobo, 0),
      currency: 'NGN',
    };
  }

  private snapshotAddress(address: Address, addressCode: number) {
    return {
      id: address.id,
      label: address.label,
      recipientName: address.recipientName,
      phone: address.phone,
      line1: address.line1,
      landmark: address.landmark,
      city: address.city,
      state: address.state,
      latitude: address.latitude,
      longitude: address.longitude,
      addressCode,
    };
  }

  private async ensureAddressCode(address: Address, user: AuthUser): Promise<number> {
    if (address.addressCode != null) return address.addressCode;
    const buyer = await this.users.findOne({ where: { id: user.id } });
    const validated = await this.shipbubble.validateAddress({
      name: address.recipientName,
      email: buyer?.email ?? '',
      phone: address.phone,
      address: [address.line1, address.landmark, address.city, address.state, 'Nigeria'].filter(Boolean).join(', '),
      ...(address.latitude != null && address.longitude != null
        ? { latitude: address.latitude, longitude: address.longitude }
        : {}),
    });
    if (validated?.address_code == null) {
      throw new ConflictException('Unable to validate delivery address');
    }
    await this.addresses.update(address.id, {
      addressCode: Number(validated.address_code),
      formattedAddress: validated.formatted_address ?? null,
    });
    return Number(validated.address_code);
  }

  private async quoteShippingForSeller(
    senderAddressCode: number,
    receiverAddressCode: number,
    lines: CartItem[],
  ): Promise<{ quote: ShipbubbleRatesResponse; chosen: ShipbubbleRate; shippingKobo: number; walletShippingKobo: number; pickupDate: string; insuranceCode?: string }> {
    const pickupDate = nextPickupDate();
    let payload;
    try {
      payload = buildRatePayload({
        senderAddressCode,
        receiverAddressCode,
        pickupDate,
        lines: lines.map((l) => ({
          name: l.product.name,
          description: l.product.description,
          unitAmountNgn: fromKobo(toKobo(l.product.currentPrice)),
          weightKg: l.product.weightKg,
          lengthCm: l.product.lengthCm,
          widthCm: l.product.widthCm,
          heightCm: l.product.heightCm,
          quantity: l.quantity,
        })),
      });
    } catch (e: any) {
      throw new ConflictException(e?.message ?? 'Invalid shipping details for quote');
    }
    let quote: ShipbubbleRatesResponse;
    try {
      quote = await this.shipbubble.getRates(payload);
    } catch (e: any) {
      throw new ConflictException(`Unable to get shipping quote. Please try again. (${e?.message ?? 'quote failed'})`);
    }
    const rates = quote?.couriers ?? [];
    const valid = rates.filter((r) => {
      const serviceType = String((r as any).service_type ?? 'pickup').toLowerCase();
      if (serviceType && serviceType !== 'pickup') return false;
      const buyerAmt = Number(r.rate_card_amount ?? r.total);
      const walletAmt = Number(r.total ?? r.rate_card_amount);
      return r.service_code && r.courier_id != null && Number.isFinite(buyerAmt) && buyerAmt > 0 && Number.isFinite(walletAmt) && walletAmt > 0;
    });
    if (!valid.length || !quote.request_token) {
      throw new ConflictException('No pickup courier is available for the selected delivery state. Please choose a different delivery address.');
    }
    const chosen = valid.reduce((a, b) =>
      Number(b.rate_card_amount ?? b.total) < Number(a.rate_card_amount ?? a.total) ? b : a,
    );
    const shippingKobo = bachsAmountToKobo(String(chosen.rate_card_amount ?? chosen.total)); // buyer-facing
    const walletShippingKobo = bachsAmountToKobo(String(chosen.total ?? chosen.rate_card_amount)); // ShipBubble wallet
    if (!Number.isFinite(shippingKobo) || shippingKobo <= 0 || !Number.isFinite(walletShippingKobo) || walletShippingKobo <= 0) {
      throw new ConflictException('Shipping quote is invalid.');
    }
    let insuranceCode: string | undefined;
    const declaredValueKobo = lines.reduce((s, l) => s + toKobo(l.product.currentPrice) * l.quantity, 0);
    if (declaredValueKobo >= config.insuranceThresholdKobo) {
      try {
        const insuranceRates = await this.shipbubble.getInsuranceRates(quote.request_token);
        insuranceCode = insuranceRates?.sort((a, b) => Number(a.amount) - Number(b.amount))?.[0]?.code;
      } catch (e: any) {
        this.log.warn(`Insurance rates unavailable for token ${quote.request_token}: ${e?.message ?? e}`);
      }
    }
    return { quote, chosen, shippingKobo, walletShippingKobo, pickupDate, insuranceCode };
  }

  private async releasePendingOrderStock(orderId: string, reason: string) {
    await this.ds.transaction(async (m) => {
      const order = await m.getRepository(Order).findOne({
        where: { id: orderId },
        relations: { items: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order || order.status !== OrderStatus.PendingPayment) return;
      for (const item of order.items) {
        await m.query(`UPDATE product SET stock = stock + $1 WHERE id = $2`, [item.quantity, item.productId]);
      }
      order.status = OrderStatus.Cancelled;
      await m.getRepository(Order).save(order);
      await m.getRepository(Payment).update({ orderId: order.id }, {
        status: PaymentStatus.Failed,
        failureReason: reason.slice(0, 255),
      });
    });
  }

  async cancelOrder(user: AuthUser, orderId: string, reason?: string) {
    const order = await this.orders.findOne({
      where: { id: orderId },
      relations: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (user.role !== 'admin' && order.buyerId !== user.id) throw new ForbiddenException();
    if (order.status === OrderStatus.Cancelled || order.status === OrderStatus.Refunded) {
      throw new ConflictException('Order is already cancelled or refunded');
    }
    if (order.status !== OrderStatus.PendingPayment && order.status !== OrderStatus.Paid && order.status !== OrderStatus.AwaitingPickup) {
      throw new ConflictException('Cancellation is only allowed before pickup. The parcel has already been collected or is in transit; please request a return after delivery.');
    }

    const shipment = await this.shipments.findOne({
      where: { orderId, direction: ShipmentDirection.Outbound },
    });
    if (shipment && ![ShipmentStatus.Booked, ShipmentStatus.Pending].includes(shipment.status)) {
      throw new ConflictException('Cancellation is only allowed before pickup. The shipment has already been processed by the courier.');
    }
    if (shipment?.scheduledFor && shipment.scheduledFor <= new Date()) {
      throw new ConflictException('Cancellation is only allowed while the scheduled shipment processing date has not passed. Please request a return after delivery.');
    }
    if (shipment?.shipbubbleId) {
      let cancelled: any;
      try {
        cancelled = await this.shipbubble.cancelShipment(shipment.shipbubbleId);
      } catch (e: any) {
        throw new ConflictException(`Shipment could not be cancelled: ${e?.message ?? 'provider refused cancellation'}`);
      }
      if (cancelled?.status && cancelled.status !== 'success') {
        throw new ConflictException(`Shipment could not be cancelled: ${cancelled.message ?? 'label already processed'}`);
      }
    }

    const payment = await this.payments.findOne({ where: { orderId } });
    await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(Order).findOne({ where: { id: order.id }, lock: { mode: 'pessimistic_write' } });
      if (!fresh || fresh.status !== order.status) throw new ConflictException('Order state changed; retry cancellation');
      const freshItems = await m.getRepository(OrderItem).find({ where: { orderId: order.id } });
      for (const item of freshItems) {
        await m.query(`UPDATE product SET stock = stock + $1 WHERE id = $2`, [item.quantity, item.productId]);
      }
      fresh.status = OrderStatus.Cancelled;
      await m.getRepository(Order).save(fresh);
      if (shipment) {
        await m.getRepository(Shipment).update(shipment.id, { status: ShipmentStatus.Cancelled });
      }
      if (payment && payment.status === PaymentStatus.Paid) {
        await m.getRepository(Payment).update(payment.id, { refundStatus: 'pending' });
      }
    });

    const cancelBody = `Order #${order.id.slice(0, 8)} was cancelled.${order.status === OrderStatus.Paid ? ' A refund has been initiated.' : ''}`.slice(0, 120);
    await safeNotify(this.notifications, order.buyerId, {
      type: 'order.cancelled',
      title: 'Order cancelled',
      body: cancelBody,
      data: { orderId: order.id, url: `/orders/${order.id}` },
    });
    await safeNotify(this.notifications, order.sellerId, {
      type: 'order.cancelled',
      title: 'Order cancelled',
      body: cancelBody,
      data: { orderId: order.id, url: `/seller/orders/${order.id}` },
    });

    if (payment && payment.status === PaymentStatus.Paid && payment.chargeId) {
      await this.refunds.initiate(payment.id, Number(order.totalKobo), reason ?? 'Buyer cancelled before pickup', `refund-cancel-${order.id}`);
    }
    return { orderId: order.id, status: OrderStatus.Cancelled };
  }

  /**
   * Admin cancellation after dispatch: return-to-sender + return fee allocated to the
   * responsible party (buyer/seller/platform) with ledger deductions.
   */
  async cancelInTransit(user: AuthUser, orderId: string, dto: CancelInTransitDto) {
    const order = await this.orders.findOne({ where: { id: orderId }, relations: { items: true } });
    if (!order) throw new NotFoundException('Order not found');
    if (![OrderStatus.Paid, OrderStatus.AwaitingPickup, OrderStatus.InTransit].includes(order.status)) {
      throw new ConflictException('Order is not eligible for in-transit cancellation');
    }
    const shipment = await this.shipments.findOne({ where: { orderId, direction: ShipmentDirection.Outbound } });
    const payment = await this.payments.findOne({ where: { orderId } });

    // Independent normal ShipBubble return shipment (no /shipping/returns/.../fetch_rates).
    // Only charge a return fee when a real return label was created.
    let returnFeeKobo = 0;
    let returnShipmentId: string | null = null;
    const returnNotifyTasks: any[] = [];
    if (shipment?.shipbubbleId) {
      try {
        const result = await this.returnShipments.ensureReturnShipment({
          order,
          lines: (order.items ?? []).map((item) => ({ item, quantity: item.quantity })),
          reason: dto.reason,
        }, returnNotifyTasks);
        if (result.shipment?.shipbubbleId) {
          returnShipmentId = result.shipment.id;
          returnFeeKobo = result.costKobo;
        }
      } catch (e: any) {
        this.log.warn(`Return shipment could not be created for in-transit cancellation ${order.id}: ${e?.message ?? e}`);
      }
    }

    // If the shipment is still scheduled/cancellable, use the documented cancel endpoint outside tx.
    if (shipment?.shipbubbleId && (!shipment.scheduledFor || shipment.scheduledFor > new Date())) {
      try {
        const cancelled = await this.shipbubble.cancelShipment(shipment.shipbubbleId);
        if (cancelled?.status === 'success') {
          await this.shipments.update(shipment.id, { status: ShipmentStatus.Cancelled });
        }
      } catch {
        // Already dispatched or courier refused: continue with return-to-sender handling recorded below.
      }
    }

    const refundKobo = dto.responsibleParty === 'buyer'
      ? Math.max(Number(order.totalKobo) - returnFeeKobo, 0)
      : Number(order.totalKobo);

    await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(Order).findOne({ where: { id: order.id }, lock: { mode: 'pessimistic_write' } });
      if (!fresh) throw new NotFoundException('Order not found');
      fresh.status = OrderStatus.Cancelled;
      await m.getRepository(Order).save(fresh);

      if (shipment) {
        await m.getRepository(Shipment).update(shipment.id, {
          claimStatus: returnShipmentId ? 'return_shipment_created' : 'return_to_sender_pending',
          quote: { ...(shipment.quote ?? {}), returnShipmentId, returnFeeKobo } as any,
        });
      }

      const idem = `cancel_in_transit:${order.id}`;
      if (dto.responsibleParty === 'seller' && returnFeeKobo > 0) {
        const existing = await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: idem } });
        if (!existing) {
          await m.getRepository(LedgerEntry).save(m.getRepository(LedgerEntry).create({
            sellerId: order.sellerId,
            orderId: order.id,
            type: LedgerEntryType.ReturnShippingDeduction,
            amountKobo: String(-returnFeeKobo),
            status: LedgerEntryStatus.Available,
            availableAt: new Date(),
            note: `Return-to-sender fee for order ${order.id} (${dto.reason})`.slice(0, 255),
            idempotencyKey: idem,
          }));
        }
      } else if (dto.responsibleParty === 'platform' && returnFeeKobo > 0) {
        const existing = await m.getRepository(LedgerEntry).findOne({ where: { idempotencyKey: idem } });
        if (!existing) {
          await m.getRepository(LedgerEntry).save(m.getRepository(LedgerEntry).create({
            sellerId: null,
            orderId: order.id,
            type: LedgerEntryType.Adjustment,
            amountKobo: String(-returnFeeKobo),
            status: LedgerEntryStatus.Available,
            availableAt: new Date(),
            note: `Platform-borne return fee for order ${order.id}`.slice(0, 255),
            idempotencyKey: idem,
          }));
        }
      }
      if (payment && payment.status === PaymentStatus.Paid) {
        await m.getRepository(Payment).update(payment.id, { refundStatus: 'pending' });
      }
    });

    if (dto.responsibleParty === 'seller' && returnFeeKobo > 0) {
      await safeNotify(this.notifications, order.sellerId, {
        type: 'payout.deduction',
        title: 'Return fee deducted',
        body: `${formatNgn(returnFeeKobo)} will be deducted for cancelling order #${order.id.slice(0, 8)}.`.slice(0, 120),
        data: { orderId: order.id, url: '/seller/earnings' },
      });
    }
    for (const task of returnNotifyTasks) {
      if (task.kind === 'user') await safeNotify(this.notifications, task.userId, task.input);
      else await safeNotifyRole(this.notifications, task.role, task.input);
    }
    if (!returnShipmentId) {
      await safeNotifyRole(this.notifications, 'admin', {
        type: 'order.return_to_sender',
        title: 'Return to sender required',
        body: `Order #${order.id.slice(0, 8)} cancelled in transit; arrange courier return.`.slice(0, 120),
        data: { orderId: order.id, responsibleParty: dto.responsibleParty, url: `/admin/orders/${order.id}` },
      });
    }
    const transitCancelBody = `Order #${order.id.slice(0, 8)} was cancelled and a refund of ${formatNgn(refundKobo)} was initiated.`.slice(0, 120);
    await safeNotify(this.notifications, order.buyerId, {
      type: 'order.cancelled',
      title: 'Order cancelled in transit',
      body: transitCancelBody,
      data: { orderId: order.id, url: `/orders/${order.id}` },
    });
    await safeNotify(this.notifications, order.sellerId, {
      type: 'order.cancelled',
      title: 'Order cancelled in transit',
      body: transitCancelBody,
      data: { orderId: order.id, url: `/seller/orders/${order.id}` },
    });

    if (payment && payment.status === PaymentStatus.Paid && payment.chargeId && refundKobo > 0) {
      await this.refunds.initiate(payment.id, refundKobo, `In-transit cancellation (${dto.responsibleParty} fault): ${dto.reason}`, `refund-in-transit-${order.id}`);
    }

    return { orderId: order.id, status: OrderStatus.Cancelled, returnFeeKobo, refundKobo, responsibleParty: dto.responsibleParty };
  }

  /**
   * ShipBubble addendum G: delivery failure is an admin action (never a provider status).
   * Update order/shipment state using existing conventions and notify buyer+seller
   * with order.delivery_failed outside the DB transaction.
   */
  async markDeliveryFailed(user: AuthUser, orderId: string, reason?: string) {
    if (user.role !== 'admin') throw new ForbiddenException();
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.Cancelled || order.status === OrderStatus.Refunded) {
      throw new ConflictException('Order is already cancelled or refunded');
    }
    if (![OrderStatus.Paid, OrderStatus.AwaitingPickup, OrderStatus.InTransit].includes(order.status)) {
      throw new ConflictException('Order is not in a deliverable state');
    }
    await this.ds.transaction(async (m) => {
      const fresh = await m.getRepository(Order).findOne({ where: { id: order.id }, lock: { mode: 'pessimistic_write' } });
      if (!fresh) throw new NotFoundException('Order not found');
      if (fresh.status === OrderStatus.Cancelled || fresh.status === OrderStatus.Refunded) {
        throw new ConflictException('Order is already cancelled or refunded');
      }
      fresh.status = OrderStatus.Cancelled;
      await m.getRepository(Order).save(fresh);
      const shipment = await m.getRepository(Shipment).findOne({ where: { orderId: order.id, direction: ShipmentDirection.Outbound }, lock: { mode: 'pessimistic_write' } });
      if (shipment && shipment.status !== ShipmentStatus.Cancelled) {
        shipment.status = ShipmentStatus.Cancelled;
        const events = Array.isArray(shipment.events) ? shipment.events : [];
        events.push({ at: new Date().toISOString(), event: 'admin.delivery_failed', reason: reason ?? 'Delivery failed' });
        shipment.events = events;
        await m.getRepository(Shipment).save(shipment);
      }
    });

    const body = `Order #${order.id.slice(0, 8)} was marked as delivery failed.${reason ? ` Reason: ${reason}` : ''}`.slice(0, 120);
    await safeNotify(this.notifications, order.buyerId, {
      type: 'order.delivery_failed',
      title: 'Delivery failed',
      body,
      data: { orderId: order.id, url: `/orders/${order.id}` },
    });
    await safeNotify(this.notifications, order.sellerId, {
      type: 'order.delivery_failed',
      title: 'Delivery failed',
      body,
      data: { orderId: order.id, url: `/seller/orders/${order.id}` },
    });
    return { orderId: order.id, status: OrderStatus.Cancelled };
  }

  /** Courier claims: record claim details, refund buyer immediately, notify admins via claim.opened. */
  async openCourierClaim(user: AuthUser, shipmentId: string, dto: CourierClaimDto) {
    const shipment = await this.shipments.findOne({ where: { id: shipmentId }, relations: { order: true } });
    if (!shipment) throw new NotFoundException('Shipment not found');
    const order = shipment.order;
    const payment = await this.payments.findOne({ where: { orderId: order.id } });

    await this.ds.transaction(async (m) => {
      await m.getRepository(Shipment).update(shipment.id, {
        claimReference: dto.claimReference,
        claimStatus: dto.claimStatus ?? 'opened',
      });
      if (payment && payment.status === PaymentStatus.Paid) {
        await m.getRepository(Payment).update(payment.id, { refundStatus: 'pending' });
      }
      await m.getRepository(LedgerEntry).save(m.getRepository(LedgerEntry).create({
        sellerId: null,
        orderId: order.id,
        type: LedgerEntryType.Adjustment,
        amountKobo: String(-Number(order.totalKobo)),
        status: LedgerEntryStatus.Available,
        availableAt: new Date(),
        note: `Courier claim ${dto.claimReference} for order ${order.id}`.slice(0, 255),
        idempotencyKey: `courier_claim:${shipment.id}`,
      }));
    });

    await safeNotifyRole(this.notifications, 'admin', {
      type: 'claim.opened',
      title: 'Courier claim opened',
      body: `Claim ${dto.claimReference} opened for order #${order.id.slice(0, 8)}; buyer refund initiated.`.slice(0, 120),
      data: { orderId: order.id, shipmentId: shipment.id, claimReference: dto.claimReference, url: `/admin/orders/${order.id}` },
    });
    await safeNotify(this.notifications, order.buyerId, {
      type: 'refund.issued',
      title: 'Refund initiated',
      body: `A courier claim was opened for order #${order.id.slice(0, 8)} and your refund is processing.`.slice(0, 120),
      data: { orderId: order.id, url: `/orders/${order.id}` },
    });

    if (payment && payment.status === PaymentStatus.Paid && payment.chargeId) {
      await this.refunds.initiate(payment.id, Number(order.totalKobo), `Courier claim ${dto.claimReference}`, `refund-claim-${shipment.id}`);
    }
    return { shipmentId: shipment.id, orderId: order.id, claimReference: dto.claimReference, claimStatus: dto.claimStatus ?? 'opened' };
  }

  async retryRefund(orderId: string) {
    const payment = await this.payments.findOne({ where: { orderId } });
    if (!payment) throw new NotFoundException('Payment not found for order');
    if (!payment.chargeId) throw new BadRequestException('No Bachs charge on this order');
    if (payment.refundStatus === 'paid' || payment.refundStatus === 'success') {
      return { skipped: true, reason: 'already_refunded' };
    }
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    return this.refunds.initiate(payment.id, Number(order.totalKobo), 'Retry failed refund', `refund-retry-${order.id}-${payment.refundAttempts + 1}`);
  }

  async listForBuyer(userId: string, page = 1, limit = 20) {
    const [data, total] = await this.orders.findAndCount({
      where: { buyerId: userId },
      relations: { items: true },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async listForSeller(sellerId: string, page = 1, limit = 20) {
    const [data, total] = await this.orders.findAndCount({
      where: { sellerId },
      relations: { items: true },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async listForAdmin(page = 1, limit = 20, status?: OrderStatus) {
    const where = status ? { status } : {};
    const [data, total] = await this.orders.findAndCount({
      where,
      relations: { items: true },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getByIdForUser(id: string, user: AuthUser) {
    const order = await this.orders.findOne({ where: { id }, relations: { items: true } });
    if (!order) throw new NotFoundException('Order not found');
    if (user.role !== 'admin' && order.buyerId !== user.id && order.sellerId !== user.id) {
      throw new ForbiddenException();
    }
    return order;
  }

  async expireUnpaidOrders() {
    const cutoff = new Date(Date.now() - config.orderExpiryMinutes * 60 * 1000);
    const stale = await this.orders.find({
      where: { status: OrderStatus.PendingPayment, createdAt: LessThan(cutoff) },
      relations: { items: true },
    });
    for (const order of stale) {
      await this.releasePendingOrderStock(order.id, 'Unpaid order expired');
    }
    return stale.length;
  }
}
