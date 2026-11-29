const patientsService = require('../../services/patients');
const visitsService = require('../../services/visits');
const publicService = require('../../services/public');
const billsService = require('../../services/bills');
const { requireLogin, getUser } = require('../../utils/auth');
const { money, dateLabel, maskPhone } = require('../../utils/format');

const PAY_METHODS = [
  { key: 'cash', label: '现金' },
  { key: 'wechat', label: '微信（线下）' },
  { key: 'alipay', label: '支付宝（线下）' },
  { key: 'card', label: '刷卡' },
];
const GENDER_LABELS = { male: '男', female: '女', unknown: '未知' };

Page({
  data: {
    role: '',
    isAdmin: false,
    keyword: '',
    searching: false,
    searchDone: false,
    searchResults: [],
    patientId: 0,
    patient: null,
    source: 'visit',
    visits: [],
    visitsLoading: false,
    selectedVisitId: 0,
    selectedVisit: null,
    visitItems: [],
    visitTotalText: '0.00',
    serviceKeyword: '',
    servicesLoading: false,
    filteredServices: [],
    manualItems: [],
    totalCents: 0,
    totalText: '0.00',
    discountYuan: '',
    discountCents: 0,
    payableCents: 0,
    payableText: '0.00',
    discountClamped: false,
    submitting: false,
  },

  onLoad(options) {
    if (!requireLogin()) return;
    const user = getUser();
    if (!['front', 'admin'].includes(user.role)) {
      wx.showToast({ title: '只有前台/管理者可以开单', icon: 'none' });
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.ready = true;
    this.manualSeq = 0;
    this.visitTotalCents = 0;
    this.setData({ role: user.role, isAdmin: user.role === 'admin' });
    const patientId = Number(options.patientId || 0);
    if (patientId) this.setPatientById(patientId);
    else this.ensureServices();
  },

  async searchPatients() {
    const keyword = String(this.data.keyword || '').trim();
    if (!keyword) {
      wx.showToast({ title: '请输入姓名或手机号', icon: 'none' });
      return;
    }
    if (this.data.searching) return;
    this.setData({ searching: true });
    try {
      const result = await patientsService.list({ keyword, page: 1, pageSize: 10 });
      const searchResults = (result.list || []).map((item) => ({
        id: item.id,
        name: item.name || '未命名',
        initial: (item.name || '患').slice(0, 1),
        phoneText: maskPhone(item.phone || ''),
        storeName: item.storeName || '',
      }));
      this.setData({ searchResults, searchDone: true, searching: false });
    } catch (error) {
      this.setData({ searchDone: true, searching: false });
    }
  },

  onKeywordInput(event) {
    this.setData({ keyword: event.detail.value });
  },

  selectPatient(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (id) this.setPatientById(id);
  },

  async setPatientById(id) {
    if (this.patientLock) return;
    this.patientLock = true;
    try {
      const result = await patientsService.detail(id);
      const patient = result.patient || {};
      this.setData({
        patientId: Number(patient.id),
        patient: {
          id: patient.id,
          name: patient.name || '未命名',
          initial: (patient.name || '患').slice(0, 1),
          genderLabel: GENDER_LABELS[patient.gender] || '未知',
          phoneText: maskPhone(patient.phone || ''),
          storeName: patient.storeName || '',
        },
        keyword: '',
        searchResults: [],
        searchDone: false,
        source: 'visit',
        selectedVisitId: 0,
        selectedVisit: null,
        visitItems: [],
        manualItems: [],
        discountYuan: '',
        discountCents: 0,
        discountClamped: false,
      });
      this.visitTotalCents = 0;
      this.ensureServices();
      this.loadVisits();
      this.recalc();
    } catch (error) {
      // 错误提示由请求层统一处理
    } finally {
      this.patientLock = false;
    }
  },

  clearPatient() {
    this.visitTotalCents = 0;
    this.setData({
      patientId: 0,
      patient: null,
      visits: [],
      selectedVisitId: 0,
      selectedVisit: null,
      visitItems: [],
      manualItems: [],
      discountYuan: '',
      discountCents: 0,
      discountClamped: false,
      keyword: '',
      searchResults: [],
      searchDone: false,
    });
    this.recalc();
  },

  async loadVisits() {
    if (!this.data.patientId) return;
    this.visitsSeq = (this.visitsSeq || 0) + 1;
    const seq = this.visitsSeq;
    this.setData({ visitsLoading: true, selectedVisitId: 0, selectedVisit: null, visitItems: [] });
    this.visitTotalCents = 0;
    this.recalc();
    try {
      const result = await visitsService.list({
        patientId: this.data.patientId,
        status: 'completed',
        page: 1,
        pageSize: 50,
      });
      const visits = (result.list || [])
        .filter((item) => !item.billId)
        .map((item) => ({
          id: item.id,
          dateText: dateLabel(item.date),
          doctorName: item.doctorName || '',
          diagnosis: item.diagnosis || item.chiefComplaint || '未填写诊断',
        }));
      if (seq !== this.visitsSeq) return;
      this.setData({ visits, visitsLoading: false });
    } catch (error) {
      if (seq === this.visitsSeq) this.setData({ visitsLoading: false });
    }
  },

  async selectVisit(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (!id) return;
    if (this.data.selectedVisitId === id) {
      this.setData({ selectedVisitId: 0, selectedVisit: null, visitItems: [] });
      this.visitTotalCents = 0;
      this.recalc();
      return;
    }
    if (this.visitLoading) return;
    this.visitLoading = true;
    this.setData({ selectedVisitId: id });
    try {
      const result = await visitsService.detail(id);
      const visit = result.visit || {};
      const visitItems = (result.items || []).map((item) => ({
        id: item.id,
        name: item.name || '诊疗项目',
        toothCode: item.toothCode || '',
        quantity: Number(item.quantity || 1),
        amountCents: Number(item.amountCents || 0),
        amountText: money(item.amountCents),
      }));
      this.visitTotalCents = visitItems.reduce((sum, item) => sum + item.amountCents, 0);
      this.setData({
        selectedVisit: {
          id,
          dateText: dateLabel(visit.date),
          doctorName: visit.doctorName || '',
          diagnosis: visit.diagnosis || '',
        },
        visitItems,
      });
      this.recalc();
    } catch (error) {
      this.setData({ selectedVisitId: 0 });
      this.visitTotalCents = 0;
      this.recalc();
    } finally {
      this.visitLoading = false;
    }
  },

  switchSource(event) {
    const source = event.currentTarget.dataset.source;
    if (!source || source === this.data.source) return;
    this.setData({ source });
    if (source === 'manual') this.ensureServices();
    this.recalc();
  },

  async ensureServices() {
    if (this.servicesLoaded || this.servicesLoading) return;
    this.setData({ servicesLoading: true });
    try {
      const result = await publicService.services();
      this.services = (result.list || []).map((service) => ({
        id: service.id,
        name: service.name,
        category: service.category || '',
        unit: service.unit || '',
        priceCents: Number(service.priceCents || 0),
        priceText: money(service.priceCents),
        isHighRisk: Boolean(service.isHighRisk),
      }));
      this.servicesLoaded = true;
      this.applyServiceFilter();
      this.setData({ servicesLoading: false });
    } catch (error) {
      this.setData({ servicesLoading: false });
    }
  },

  applyServiceFilter() {
    const keyword = String(this.data.serviceKeyword || '').trim();
    const all = this.services || [];
    const filtered = (keyword
      ? all.filter((service) => service.name.includes(keyword) || service.category.includes(keyword))
      : all
    ).slice(0, 40);
    this.setData({ filteredServices: filtered });
  },

  onServiceKeywordInput(event) {
    this.setData({ serviceKeyword: event.detail.value });
    this.applyServiceFilter();
  },

  addService(event) {
    const id = Number(event.currentTarget.dataset.id);
    const service = (this.services || []).find((item) => Number(item.id) === id);
    if (!service) return;
    this.manualSeq += 1;
    const item = {
      key: `manual-${this.manualSeq}`,
      serviceId: service.id,
      name: service.name,
      priceCents: service.priceCents,
      priceText: service.priceText,
      quantity: 1,
      toothCode: '',
      amountCents: service.priceCents,
      amountText: money(service.priceCents),
    };
    const manualItems = this.data.manualItems.concat(item);
    this.setData({ manualItems });
    this.recalc();
  },

  changeQuantity(event) {
    const key = event.currentTarget.dataset.key;
    const delta = Number(event.currentTarget.dataset.delta || 0);
    const index = this.data.manualItems.findIndex((item) => item.key === key);
    if (index < 0) return;
    const current = this.data.manualItems[index];
    const quantity = Math.min(99, Math.max(1, Number(current.quantity || 1) + delta));
    const amountCents = current.priceCents * quantity;
    this.setData({
      [`manualItems[${index}].quantity`]: quantity,
      [`manualItems[${index}].amountCents`]: amountCents,
      [`manualItems[${index}].amountText`]: money(amountCents),
    });
    this.recalc();
  },

  onToothInput(event) {
    const key = event.currentTarget.dataset.key;
    const value = String(event.detail.value || '').replace(/[^0-9]/g, '').slice(0, 2);
    const index = this.data.manualItems.findIndex((item) => item.key === key);
    if (index < 0) return;
    this.setData({ [`manualItems[${index}].toothCode`]: value });
  },

  removeItem(event) {
    const key = event.currentTarget.dataset.key;
    const manualItems = this.data.manualItems.filter((item) => item.key !== key);
    this.setData({ manualItems });
    this.recalc();
  },

  onDiscountInput(event) {
    this.setData({ discountYuan: event.detail.value });
    this.recalc();
  },

  recalc() {
    const totalCents = this.data.source === 'visit'
      ? Number(this.visitTotalCents || 0)
      : this.data.manualItems.reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
    const raw = String(this.data.discountYuan || '').trim();
    let discountCents = raw ? Math.round(Number(raw) * 100) : 0;
    if (!Number.isFinite(discountCents) || discountCents < 0) discountCents = 0;
    const clamped = discountCents > totalCents;
    if (clamped) discountCents = totalCents;
    const payableCents = Math.max(0, totalCents - discountCents);
    this.setData({
      totalCents,
      totalText: money(totalCents),
      visitTotalText: money(this.visitTotalCents || 0),
      discountCents,
      discountClamped: clamped,
      payableCents,
      payableText: money(payableCents),
    });
  },

  validate() {
    if (!this.data.patientId) {
      wx.showToast({ title: '请先选择患者', icon: 'none' });
      return false;
    }
    if (this.data.source === 'visit') {
      if (!this.data.selectedVisitId) {
        wx.showToast({ title: '请选择一条就诊记录', icon: 'none' });
        return false;
      }
      if (!this.visitItems.length) {
        wx.showToast({ title: '该就诊记录没有收费项目', icon: 'none' });
        return false;
      }
    } else if (!this.data.manualItems.length) {
      wx.showToast({ title: '请至少添加一个收费项目', icon: 'none' });
      return false;
    }
    if (this.data.totalCents <= 0) {
      wx.showToast({ title: '收费金额必须大于 0 元', icon: 'none' });
      return false;
    }
    return true;
  },

  buildPayload() {
    const payload = {
      patientId: this.data.patientId,
      discountCents: this.data.discountCents,
    };
    if (this.data.source === 'visit') {
      payload.visitId = this.data.selectedVisitId;
    } else {
      payload.items = this.data.manualItems.map((item) => ({
        serviceId: item.serviceId,
        toothCode: item.toothCode,
        quantity: item.quantity,
      }));
    }
    return payload;
  },

  async submitBill() {
    if (this.data.submitting || !this.validate()) return;
    this.setData({ submitting: true });
    try {
      const result = await billsService.create(this.buildPayload());
      this.setData({ submitting: false });
      this.afterCreated(result.bill);
    } catch (error) {
      this.setData({ submitting: false });
      // 就诊记录可能已被别人开单，重新拉取待开单列表
      if (error && (error.status === 409 || error.status === 400)) this.loadVisits();
    }
  },

  async submitAndPay() {
    if (this.data.submitting || !this.validate()) return;
    this.setData({ submitting: true });
    let bill = null;
    try {
      const result = await billsService.create(this.buildPayload());
      bill = result.bill;
    } catch (error) {
      this.setData({ submitting: false });
      return;
    }
    this.setData({ submitting: false });
    wx.showActionSheet({
      itemList: PAY_METHODS.map((item) => item.label),
      success: (res) => {
        const method = PAY_METHODS[res.tapIndex];
        if (method) this.payAfterCreate(bill, method);
        else this.goBill(bill.id);
      },
      fail: () => this.goBill(bill.id),
    });
  },

  async payAfterCreate(bill, method) {
    wx.showLoading({ title: '正在收款', mask: true });
    try {
      await billsService.pay(bill.id, method.key);
      wx.hideLoading();
      wx.showToast({ title: `${method.label}收款成功`, icon: 'success' });
      setTimeout(() => this.goBill(bill.id), 700);
    } catch (error) {
      wx.hideLoading();
      wx.showModal({
        title: '开单成功，收款失败',
        content: '收费单已生成，请到单据详情重新收款。',
        showCancel: false,
        success: () => this.goBill(bill.id),
      });
    }
  },

  afterCreated(bill) {
    if (!bill) return;
    wx.showModal({
      title: '开单成功',
      content: `收费单 ${bill.no} 已生成，应收 ¥${money(bill.payableCents)}，请前往详情完成收款。`,
      showCancel: false,
      confirmText: '去收款',
      success: () => this.goBill(bill.id),
    });
  },

  goBill(billId) {
    if (!billId) return;
    wx.redirectTo({ url: `/pages/bill/detail?id=${billId}` });
  },
});
