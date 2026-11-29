const patientsService = require('../../services/patients');
const appointmentService = require('../../services/appointments');
const visitsService = require('../../services/visits');
const plansService = require('../../services/plans');
const billsService = require('../../services/bills');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, timeRange, money, calcAge, APPOINTMENT_TYPE, BILL_TYPE,
} = require('../../utils/format');

const GENDER_LABELS = { male: '男', female: '女', unknown: '未知' };
const TABS = [
  { key: 'appointments', label: '预约' },
  { key: 'visits', label: '病历' },
  { key: 'plans', label: '方案' },
  { key: 'bills', label: '收费' },
];

Page({
  data: {
    role: '',
    isDoctor: false,
    canEdit: false,
    patientId: 0,
    loading: true,
    patient: null,
    stats: [],
    account: null,
    lastVisitText: '',
    tabs: TABS,
    activeTab: 'appointments',
    tabLoading: false,
    appointments: [],
    visits: [],
    plans: [],
    bills: [],
    openingAccount: false,
  },

  onLoad(options) {
    if (!requireLogin()) return;
    const user = getUser();
    if (!['front', 'admin', 'doctor'].includes(user.role)) {
      wx.showToast({ title: '当前账号没有此页面权限', icon: 'none' });
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.ready = true;
    const isDoctor = user.role === 'doctor';
    this.setData({
      role: user.role,
      isDoctor,
      canEdit: user.role === 'front' || user.role === 'admin',
      patientId: Number(options.id || 0),
      // 牙医无收费查看权限（服务端 403），前端直接隐藏该标签
      tabs: isDoctor ? TABS.filter((tab) => tab.key !== 'bills') : TABS,
    });
  },

  onShow() {
    if (!this.ready || !requireLogin()) return;
    if (!this.data.patientId) {
      this.setData({ loading: false });
      return;
    }
    this.loadOverview();
    this.loadTab(this.data.activeTab);
  },

  async loadOverview() {
    try {
      const result = await patientsService.overview(this.data.patientId);
      const patient = result.patient || {};
      const counts = result.counts || {};
      const allergy = String(patient.allergy || '').trim();
      const allergyText = allergy && allergy !== '无' && allergy !== '无过敏史' ? allergy : '';
      const age = calcAge(patient.birthDate);
      const lastVisit = result.lastVisit;
      const stats = [
        { label: '预约记录', value: Number(counts.appointments || 0), unit: '次', tab: 'appointments' },
        { label: '病历', value: Number(counts.visits || 0), unit: '份', tab: 'visits' },
        { label: '治疗方案', value: Number(counts.plans || 0), unit: '个', tab: 'plans' },
        { label: '待收款', value: Number(counts.unpaidBills || 0), unit: '笔', tab: 'bills', tone: 'orange' },
      ];
      this.setData({
        loading: false,
        patient: {
          id: patient.id,
          name: patient.name || '未命名',
          initial: (patient.name || '患').slice(0, 1),
          genderLabel: GENDER_LABELS[patient.gender] || '未知',
          ageText: age === '' ? '' : `${age} 岁`,
          phone: patient.phone || '',
          storeName: patient.storeName || '未分配门店',
          allergyText,
          historySummary: patient.historySummary || '',
        },
        account: result.account
          ? { account: result.account.account, statusLabel: result.account.status === 'active' ? '已开通' : '已停用' }
          : null,
        stats: this.data.isDoctor ? stats.slice(0, 3) : stats,
        lastVisitText: lastVisit
          ? `${dateLabel(lastVisit.date)} · ${lastVisit.doctorName || ''}${lastVisit.diagnosis ? ' · ' + lastVisit.diagnosis : ''}`
          : '',
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  async loadTab(key) {
    if (!this.data.patientId) return;
    this.tabSeq = (this.tabSeq || 0) + 1;
    const seq = this.tabSeq;
    this.setData({ tabLoading: true });
    try {
      if (key === 'appointments') {
        const result = await appointmentService.list({ patientId: this.data.patientId, page: 1, pageSize: 20 });
        const appointments = (result.list || []).map((item) => ({
          id: item.id,
          dateText: dateLabel(item.date),
          timeText: timeRange(item.startTime, item.endTime),
          doctorText: `${item.doctorName || ''}${item.doctorTitle ? ' ' + item.doctorTitle : ''}`,
          typeLabel: APPOINTMENT_TYPE[item.type] || '',
          status: item.status,
          url: `/pages/appointment/detail?id=${item.id}`,
        }));
        if (seq !== this.tabSeq) return;
        this.setData({ appointments });
      } else if (key === 'visits') {
        const result = await visitsService.list({ patientId: this.data.patientId, page: 1, pageSize: 20 });
        const visits = (result.list || []).map((item) => ({
          id: item.id,
          dateText: dateLabel(item.date),
          doctorText: item.doctorName || '',
          summary: item.diagnosis || item.chiefComplaint || '未填写诊断',
          status: item.status,
          url: `/pages/record/detail?id=${item.id}`,
        }));
        if (seq !== this.tabSeq) return;
        this.setData({ visits });
      } else if (key === 'plans') {
        const result = await plansService.list({ patientId: this.data.patientId, page: 1, pageSize: 20 });
        const plans = (result.list || []).map((item) => ({
          id: item.id,
          title: item.title || '未命名方案',
          no: item.no || '',
          amountText: `${money(item.totalCents)} 元 · 已付 ${money(item.paidCents)} 元`,
          status: item.status,
          url: `/pages/plan/detail?id=${item.id}`,
        }));
        if (seq !== this.tabSeq) return;
        this.setData({ plans });
      } else if (key === 'bills') {
        const result = await billsService.list({ patientId: this.data.patientId, page: 1, pageSize: 20 });
        const bills = (result.list || []).map((item) => ({
          id: item.id,
          no: item.no || '',
          typeLabel: BILL_TYPE[item.type] || '',
          dateText: item.createdAt ? dateLabel(String(item.createdAt).slice(0, 10)) : '',
          amountText: money(item.payableCents),
          status: item.status,
          url: `/pages/bill/detail?id=${item.id}`,
        }));
        if (seq !== this.tabSeq) return;
        this.setData({ bills });
      }
    } catch (error) {
      // 错误提示由请求层统一处理
    } finally {
      if (seq === this.tabSeq) this.setData({ tabLoading: false });
    }
  },

  onTabTap(event) {
    this.switchTab(event.currentTarget.dataset.tab);
  },

  onStatTap(event) {
    this.switchTab(event.currentTarget.dataset.tab);
  },

  switchTab(key) {
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key });
    this.loadTab(key);
  },

  openItem(event) {
    const { url } = event.currentTarget.dataset;
    if (url) wx.navigateTo({ url });
  },

  copyPhone() {
    const phone = this.data.patient && this.data.patient.phone;
    if (!phone) return;
    wx.setClipboardData({
      data: phone,
      success: () => wx.showToast({ title: '手机号已复制', icon: 'none' }),
    });
  },

  editPatient() {
    wx.navigateTo({ url: `/pages/patient/form?id=${this.data.patientId}` });
  },

  openAccount() {
    if (this.data.openingAccount || this.data.account) return;
    wx.showModal({
      title: '开通患者账号',
      content: '将使用患者手机号作为登录账号，初始密码为手机号后 6 位，确认开通？',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ openingAccount: true });
        try {
          const result = await patientsService.openAccount(this.data.patientId);
          const account = result.account || {};
          this.setData({ openingAccount: false });
          wx.showModal({
            title: '账号已开通',
            content: `患者账号：${account.account}\n初始密码：${account.initialPassword || '手机号后 6 位（如已设置请使用原密码）'}\n\n请把账号密码告知患者。`,
            showCancel: false,
          });
          this.loadOverview();
        } catch (error) {
          this.setData({ openingAccount: false });
        }
      },
    });
  },

  createAppointment() {
    wx.navigateTo({ url: `/pages/booking/create?mode=front&patientId=${this.data.patientId}` });
  },

  createBill() {
    wx.navigateTo({ url: `/pages/front/bill-create?patientId=${this.data.patientId}` });
  },

  createPlan() {
    wx.navigateTo({ url: `/pages/doc/plan-form?patientId=${this.data.patientId}` });
  },
});
