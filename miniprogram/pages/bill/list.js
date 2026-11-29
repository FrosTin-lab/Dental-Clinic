const billService = require('../../services/bills');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, money, statusMeta, BILL_TYPE,
} = require('../../utils/format');

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'unpaid', label: '待支付' },
  { key: 'paid', label: '已支付' },
  { key: 'cancelled', label: '已作废' },
  { key: 'reversed', label: '已冲正' },
];

const EMPTY = {
  all: { text: '还没有收费单', hint: '就诊完成后，前台会为您生成收费单' },
  unpaid: { text: '没有待支付的收费单', hint: '如有费用疑问请联系前台' },
  paid: { text: '没有已支付的收费单', hint: '支付完成后会在这里显示流水' },
  cancelled: { text: '没有已作废的收费单', hint: '' },
  reversed: { text: '没有已冲正的收费单', hint: '' },
};

Page({
  data: {
    role: '',
    isPatient: true,
    isStaff: false,
    isFront: false,
    tabs: TABS,
    activeTab: 'all',
    list: [],
    loading: true,
    loadingMore: false,
    page: 1,
    total: 0,
    hasMore: false,
    summaryText: '',
    noteText: '',
    emptyText: EMPTY.all.text,
    emptyHint: EMPTY.all.hint,
  },

  onLoad(options) {
    this.patientId = Number(options.patientId || 0) || 0;
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    const isPatient = user.role === 'patient';
    const scopeText = { patient: '我', front: '本门店', admin: '全连锁' }[user.role] || '';
    this.setData({
      role: user.role,
      isPatient,
      isStaff: !isPatient,
      isFront: user.role === 'front',
      noteText: isPatient
        ? '仅显示我的收费单；如需补打票据或核对明细，请联系前台。'
        : `数据范围：${scopeText}的收费单。`,
    });
    this.load(true);
  },

  switchTab(event) {
    const key = event.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    const empty = EMPTY[key] || EMPTY.all;
    this.setData({
      activeTab: key,
      emptyText: empty.text,
      emptyHint: empty.hint,
    }, () => this.load(true));
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
  },

  async load(reset) {
    if (reset) this.setData({ loading: true, page: 1 });
    else this.setData({ loadingMore: true });
    const page = reset ? 1 : this.data.page + 1;
    const params = { page, pageSize: 20 };
    if (this.data.activeTab !== 'all') params.status = this.data.activeTab;
    if (this.data.isStaff && this.patientId) params.patientId = this.patientId;
    try {
      const result = await billService.list(params);
      const items = (result.list || []).map((bill) => this.mapItem(bill));
      const list = reset ? items : this.data.list.concat(items);
      const total = Number(result.total || 0);
      const summary = result.summary || {};
      const unpaid = summary.unpaid || { count: 0, amountCents: 0 };
      const paid = summary.paid || { count: 0, amountCents: 0 };
      this.setData({
        list,
        total,
        page,
        loading: false,
        loadingMore: false,
        hasMore: list.length < total,
        summaryText: `共 ${total} 张收费单 · 待支付 ${unpaid.count || 0} 笔（${money(unpaid.amountCents || 0)} 元） · 已支付 ${paid.count || 0} 笔`,
      });
    } catch (error) {
      this.setData({ loading: false, loadingMore: false });
    }
  },

  mapItem(bill) {
    const statusInfo = statusMeta('bill', bill.status);
    return {
      id: bill.id,
      no: bill.no,
      status: bill.status,
      statusLabel: statusInfo.label,
      typeLabel: BILL_TYPE[bill.type] || '治疗费',
      patientText: bill.patientName || '',
      storeText: bill.storeName || '',
      dateText: dateLabel(String(bill.createdAt || '').slice(0, 10), false) || '—',
      payableText: money(bill.payableCents),
      totalText: money(bill.totalCents),
      discountText: bill.discountCents ? money(bill.discountCents) : '',
      paidText: bill.paidAt ? `支付时间 ${String(bill.paidAt).slice(0, 10)}` : '',
      planTitle: bill.planTitle || '',
      itemText: `${Number(bill.itemCount || 0)} 个收费项目`,
    };
  },

  openDetail(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/bill/detail?id=${id}` });
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/front/bill-create' });
  },
});
