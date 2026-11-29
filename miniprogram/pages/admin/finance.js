const billService = require('../../services/bills');
const publicService = require('../../services/public');
const { requireRole } = require('../../utils/auth');
const {
  money, dateLabel, shortDate, relativeTime, BILL_TYPE, PAYMENT_METHODS,
  todayString, addDays,
} = require('../../utils/format');

const STATUS_TABS = [
  { key: '', label: '全部' },
  { key: 'unpaid', label: '待支付' },
  { key: 'paid', label: '已支付' },
  { key: 'cancelled', label: '已作废' },
  { key: 'reversed', label: '已冲正' },
];

const PAGE_SIZE = 20;

function mapBill(bill) {
  const amount = Number(bill.payableCents || 0);
  return {
    id: bill.id,
    no: bill.no,
    type: bill.type,
    typeLabel: BILL_TYPE[bill.type] || '收费单',
    patientName: bill.patientName || '未知患者',
    storeName: bill.storeName || '',
    status: bill.status,
    amountText: `${bill.type === 'reversal' || amount < 0 ? '-' : ''}¥${money(Math.abs(amount))}`,
    isReversal: bill.type === 'reversal' || amount < 0,
    itemCount: Number(bill.itemCount || 0),
    createdText: relativeTime(bill.createdAt),
    paidText: bill.paidAt ? relativeTime(bill.paidAt) : '',
    clickable: true,
  };
}

function monthStart() {
  const today = todayString();
  return `${today.slice(0, 8)}01`;
}

Page({
  data: {
    dateFrom: '',
    dateTo: '',
    dateRangeText: '',
    stores: [{ id: 0, name: '全部门店' }],
    storeId: 0,
    storeName: '全部门店',
    statusTabs: STATUS_TABS,
    statusFilter: '',
    loading: true,
    loadingMore: false,
    totalsView: {},
    byMethods: [],
    dailyRows: [],
    list: [],
    total: 0,
    page: 1,
    hasMore: false,
    round: { label: '近30天', value: 30 },
  },

  onLoad() {
    if (!requireRole('admin')) return;
    const today = todayString();
    this.setData({ dateFrom: addDays(today, -29), dateTo: today });
    this.loadStores();
  },

  onShow() {
    if (!requireRole('admin')) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    this.loadMore();
  },

  async loadStores() {
    try {
      const result = await publicService.stores();
      const stores = (result.list || []).map((store) => ({ id: store.id, name: store.name }));
      this.setData({ stores: [{ id: 0, name: '全部门店' }].concat(stores) });
    } catch (error) {
      // 错误提示由请求层处理
    }
  },

  queryParams() {
    return {
      dateFrom: this.data.dateFrom,
      dateTo: this.data.dateTo,
      storeId: this.data.storeId || '',
    };
  },

  async load() {
    this.setData({ loading: true });
    const params = this.queryParams();
    try {
      const [summary, listResult] = await Promise.all([
        billService.summary(params),
        billService.list(Object.assign({}, params, {
          status: this.data.statusFilter || '',
          page: 1,
          pageSize: PAGE_SIZE,
        })),
      ]);
      const totals = (summary && summary.totals) || {};
      const totalsView = {
        revenueText: money(totals.revenueCents || 0),
        reversalText: money(Math.abs(Number(totals.reversalCents || 0))),
        pendingText: money(totals.pendingCents || 0),
        count: Number(totals.count || 0),
        pendingCount: Number(totals.pendingCount || 0),
      };

      const rawDaily = (summary && summary.daily) || [];
      const maxDaily = Math.max.apply(null, rawDaily.map((item) => Math.abs(Number(item.revenueCents || 0))).concat([1]));
      const dailyRows = rawDaily.map((item) => ({
        date: item.date,
        dateText: `${shortDate(item.date)} ${dateLabel(item.date, true).split(' ')[1] || ''}`,
        revenueText: money(item.revenueCents || 0),
        count: Number(item.count || 0),
        width: Math.max(4, Math.round((Math.abs(Number(item.revenueCents || 0)) / maxDaily) * 100)),
      })).reverse();

      const rawMethods = (summary && summary.byMethod) || [];
      const maxMethod = Math.max.apply(null, rawMethods.map((item) => Math.abs(Number(item.amountCents || 0))).concat([1]));
      const byMethods = rawMethods.map((item) => ({
        method: item.method,
        label: PAYMENT_METHODS[item.method] || item.method,
        amountText: money(Math.abs(Number(item.amountCents || 0))),
        count: Number(item.count || 0),
        width: Math.max(4, Math.round((Math.abs(Number(item.amountCents || 0)) / maxMethod) * 100)),
      }));

      const list = (listResult.list || []).map(mapBill);
      const total = Number(listResult.total || 0);
      this.setData({
        loading: false,
        dateRangeText: `${dateLabel(this.data.dateFrom, false)} - ${dateLabel(this.data.dateTo, false)}`,
        totalsView,
        dailyRows,
        byMethods,
        list,
        total,
        page: 1,
        hasMore: list.length < total,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  async loadMore() {
    if (!this.data.hasMore || this.data.loadingMore) return;
    this.setData({ loadingMore: true });
    try {
      const nextPage = this.data.page + 1;
      const result = await billService.list(Object.assign({}, this.queryParams(), {
        status: this.data.statusFilter || '',
        page: nextPage,
        pageSize: PAGE_SIZE,
      }));
      const list = this.data.list.concat((result.list || []).map(mapBill));
      this.setData({
        list,
        page: nextPage,
        total: Number(result.total || this.data.total),
        hasMore: list.length < Number(result.total || 0),
      });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ loadingMore: false });
    }
  },

  onFromChange(event) {
    this.setData({ dateFrom: event.detail.value }, () => this.load());
  },

  onToChange(event) {
    this.setData({ dateTo: event.detail.value }, () => this.load());
  },

  quickRange(event) {
    const value = Number(event.currentTarget.dataset.value);
    const today = todayString();
    const label = event.currentTarget.dataset.label || '';
    if (value === 0) {
      this.setData({ dateFrom: monthStart(), dateTo: today, round: { label, value } }, () => this.load());
    } else {
      this.setData({ dateFrom: addDays(today, -(value - 1)), dateTo: today, round: { label, value } }, () => this.load());
    }
  },

  pickStore(event) {
    const storeId = Number(event.currentTarget.dataset.id);
    if (storeId === this.data.storeId) return;
    const store = this.data.stores.find((item) => Number(item.id) === storeId) || { name: '全部门店' };
    this.setData({ storeId, storeName: store.name }, () => this.load());
  },

  switchStatus(event) {
    const statusFilter = event.currentTarget.dataset.key;
    if (statusFilter === this.data.statusFilter) return;
    this.setData({ statusFilter }, () => this.load());
  },

  openBill(event) {
    const { id } = event.currentTarget.dataset;
    if (!id) return;
    wx.navigateTo({ url: `/pages/bill/detail?id=${id}` });
  },
});
