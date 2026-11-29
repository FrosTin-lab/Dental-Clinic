const billService = require('../../services/bills');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, money, statusMeta, relativeTime, BILL_TYPE, PAYMENT_METHODS,
} = require('../../utils/format');

const METHOD_LIST = ['现金', '微信（线下）', '支付宝（线下）', '刷卡'];
const METHOD_KEYS = ['cash', 'wechat', 'alipay', 'card'];

Page({
  data: {
    loading: true,
    id: 0,
    role: '',
    isPatient: false,
    isStaff: false,
    isFront: false,
    isAdmin: false,
    submitting: false,
    bill: null,
    items: [],
    payments: [],
    visit: null,
    canPay: false,
    canCancelBill: false,
    canReverse: false,
    showAnyAction: false,
  },

  onLoad(options) {
    this.id = Number(options.id || 0);
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    this.setData({
      id: this.id,
      role: user.role,
      isPatient: user.role === 'patient',
      isStaff: user.role !== 'patient',
      isFront: user.role === 'front' || user.role === 'admin',
      isAdmin: user.role === 'admin',
    });
    if (!this.id) {
      this.setData({ loading: false });
      wx.showToast({ title: '缺少收费单信息', icon: 'none' });
      return;
    }
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await billService.detail(this.id);
      const raw = result.bill || {};
      const bill = {
        ...raw,
        statusLabel: statusMeta('bill', raw.status).label,
        typeLabel: BILL_TYPE[raw.type] || '治疗费',
        totalText: money(raw.totalCents),
        discountText: money(raw.discountCents),
        payableText: money(raw.payableCents),
        depositText: money(raw.depositCents),
        createdText: raw.createdAt ? relativeTime(raw.createdAt) : '',
        paidText: raw.paidAt ? relativeTime(raw.paidAt) : '',
        patientLine: `${raw.patientName || ''}${raw.patientPhone ? ` · ${raw.patientPhone}` : ''}`,
        storeText: raw.storeName || '',
        planTitle: raw.planTitle || '',
        originalText: raw.originalBillId ? `由原收费单 #${raw.originalBillId} 冲正生成` : '',
      };
      const items = (result.items || []).map((item) => ({
        id: item.id,
        name: item.name,
        toothText: item.toothCode ? `牙位 ${item.toothCode}` : '',
        quantity: item.quantity,
        unitPriceText: money(item.unitPriceCents),
        amountText: money(item.amountCents),
      }));
      const payments = (result.payments || []).map((payment) => ({
        id: payment.id,
        methodLabel: PAYMENT_METHODS[payment.method] || payment.method,
        amountText: money(payment.amountCents),
        timeText: payment.receivedAt ? relativeTime(payment.receivedAt) : '',
        receiverName: payment.receiverName || '前台',
        note: payment.note || '',
      }));
      const visit = result.visit ? {
        id: result.visit.id,
        dateText: dateLabel(result.visit.date),
      } : null;
      const isStaff = this.data.isStaff;
      this.setData({
        loading: false,
        bill,
        items,
        payments,
        visit,
        canPay: isStaff && raw.status === 'unpaid',
        canCancelBill: isStaff && raw.status === 'unpaid',
        canReverse: this.data.isAdmin && raw.status === 'paid' && raw.type === 'treatment',
      }, () => this.refreshActions());
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  refreshActions() {
    const { canPay, canCancelBill, canReverse } = this.data;
    this.setData({ showAnyAction: canPay || canCancelBill || canReverse });
  },

  pay() {
    if (!this.data.canPay || this.data.submitting) return;
    wx.showActionSheet({
      itemList: METHOD_LIST,
      success: (res) => {
        const method = METHOD_KEYS[res.tapIndex];
        if (!method) return;
        wx.showModal({
          title: '确认收款',
          content: `确认收取 ${this.data.bill.payableText} 元（${METHOD_LIST[res.tapIndex]}）并完成结算吗？`,
          success: (modal) => {
            if (!modal.confirm) return;
            this.runAction(() => billService.pay(this.id, method), '收款成功');
          },
        });
      },
      fail() {},
    });
  },

  cancelBill() {
    if (!this.data.canCancelBill || this.data.submitting) return;
    wx.showModal({
      title: '作废收费单',
      content: '作废后该收费单不可恢复，确定作废吗？',
      confirmColor: '#dc2626',
      success: (res) => {
        if (!res.confirm) return;
        this.runAction(() => billService.cancel(this.id), '收费单已作废');
      },
    });
  },

  reverse() {
    if (!this.data.canReverse || this.data.submitting) return;
    wx.showModal({
      title: '冲正收费单',
      content: '冲正会生成一张负数冲正单，原收费单状态变为“已冲正”，该操作不可撤销。是否继续？',
      confirmText: '继续',
      success: (res) => {
        if (!res.confirm) return;
        wx.showModal({
          title: '再次确认',
          content: `确定要对收费单 ${this.data.bill.no} 执行冲正吗？`,
          confirmText: '确认冲正',
          confirmColor: '#dc2626',
          success: (second) => {
            if (!second.confirm) return;
            this.reverseNow();
          },
        });
      },
    });
  },

  async reverseNow() {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      const result = await billService.reverse(this.id);
      const reversalNo = result && result.reversal && result.reversal.bill ? result.reversal.bill.no : '';
      wx.showModal({
        title: '冲正成功',
        content: reversalNo ? `已生成冲正单 ${reversalNo}。` : '该收费单已完成冲正。',
        showCancel: false,
        success: () => this.load(),
      });
    } catch (error) {
      // 请求层已提示
    } finally {
      this.setData({ submitting: false });
    }
  },

  async runAction(task, successText) {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      await task();
      wx.showToast({ title: successText, icon: 'success' });
      await this.load();
    } catch (error) {
      // 请求层已提示
    } finally {
      this.setData({ submitting: false });
    }
  },

  openVisit() {
    if (!this.data.visit) return;
    wx.navigateTo({ url: `/pages/record/detail?id=${this.data.visit.id}` });
  },

  openPlan() {
    const bill = this.data.bill;
    if (!bill || !bill.planId) return;
    wx.navigateTo({ url: `/pages/plan/detail?id=${bill.planId}` });
  },
});
