export function sumCents(items = []) {
  return items.reduce((sum, item) => sum + Number(item.amount_cents ?? item.amountCents ?? 0), 0);
}

export function computePayable(totalCents, discountCents = 0, depositCents = 0) {
  const total = Math.max(0, Number(totalCents) || 0);
  const discount = Math.max(0, Number(discountCents) || 0);
  const deposit = Math.max(0, Number(depositCents) || 0);
  return Math.max(0, total - discount - deposit);
}

export function lineAmount(unitPriceCents, quantity) {
  return Math.max(0, Number(unitPriceCents) || 0) * Math.max(0, Number(quantity) || 0);
}

export function reversalAmount(paidCents) {
  return -Math.abs(Number(paidCents) || 0);
}

export function formatYuan(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}

export const PAYMENT_METHODS = ['cash', 'wechat', 'alipay', 'card'];
export const PAYMENT_METHOD_LABELS = {
  cash: '现金', wechat: '微信（线下）', alipay: '支付宝（线下）', card: '刷卡',
};
