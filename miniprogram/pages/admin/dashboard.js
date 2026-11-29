const dashboardService = require('../../services/dashboard');
const publicService = require('../../services/public');
const { requireRole } = require('../../utils/auth');
const { money, dateLabel, shortDate } = require('../../utils/format');

const RANGE_OPTIONS = [
  { label: '近7天', value: 7 },
  { label: '近30天', value: 30 },
  { label: '近90天', value: 90 },
];

const TREND_MODES = [
  { key: 'appointments', label: '预约量' },
  { key: 'revenueCents', label: '营收' },
];

function buildBars(trend, mode, days) {
  const list = trend || [];
  const values = list.map((item) => (mode === 'appointments'
    ? Number(item.appointments || 0)
    : Number(item.revenueCents || 0)));
  const max = Math.max.apply(null, values.concat([1]));
  const showValue = days <= 30;
  return list.map((item, index) => {
    const value = values[index];
    const height = value > 0 ? Math.max(6, Math.round((value / max) * 100)) : 2;
    let valueText = '';
    if (showValue) {
      valueText = mode === 'appointments' ? String(value) : (value / 100).toFixed(0);
    }
    const label = days <= 30 ? shortDate(item.date) : (index % 7 === 0 ? shortDate(item.date) : '');
    return { date: item.date, label, valueText, height, value };
  });
}

Page({
  data: {
    days: 7,
    rangeOptions: RANGE_OPTIONS,
    trendModes: TREND_MODES,
    trendMode: 'appointments',
    modeLabel: '预约量',
    stores: [{ id: 0, name: '全部门店' }],
    storeId: 0,
    storeName: '全部门店',
    loading: true,
    dateRangeText: '',
    today: '',
    todayAppointments: 0,
    cards: {},
    statCards: [],
    alerts: [],
    trendRaw: [],
    trendBars: [],
    storeRows: [],
    doctorRows: [],
    serviceRows: [],
  },

  onLoad() {
    if (!requireRole('admin')) return;
    this.loadStores();
  },

  onShow() {
    if (!requireRole('admin')) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async loadStores() {
    try {
      const result = await publicService.stores();
      const list = (result.list || []).map((store) => ({ id: store.id, name: store.name }));
      this.setData({ stores: [{ id: 0, name: '全部门店' }].concat(list) });
    } catch (error) {
      // 门店加载失败时保留“全部门店”
    }
  },

  pickRange(event) {
    const days = Number(event.currentTarget.dataset.value);
    if (!days || days === this.data.days) return;
    this.setData({ days }, () => this.load());
  },

  pickStore(event) {
    const storeId = Number(event.currentTarget.dataset.id);
    if (storeId === this.data.storeId) return;
    const store = this.data.stores.find((item) => Number(item.id) === storeId) || { name: '全部门店' };
    this.setData({ storeId, storeName: store.name }, () => this.load());
  },

  switchTrend(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!mode || mode === this.data.trendMode) return;
    this.setData({
      trendMode: mode,
      modeLabel: mode === 'appointments' ? '预约量' : '营收',
      trendBars: buildBars(this.data.trendRaw, mode, this.data.days),
    });
  },

  async load() {
    this.setData({ loading: true });
    try {
      const data = await dashboardService.overview({
        days: this.data.days,
        storeId: this.data.storeId || '',
      });
      const cards = data.cards || {};
      const trend = data.trend || [];
      const stores = data.stores || [];
      const doctors = data.doctors || [];
      const services = data.services || [];

      const statCards = [
        { label: '预约量', value: cards.appointments || 0, unit: '人次' },
        { label: '接诊量', value: cards.completedVisits || 0, unit: '人次', tone: 'teal' },
        { label: '营收', value: money(cards.revenueCents || 0), unit: '元', tone: 'green', hint: `已收费 ${cards.paidBills || 0} 笔` },
        { label: '爽约率', value: `${Number(cards.noShowRate || 0).toFixed(1)}`, unit: '%', tone: 'orange', hint: `爽约 ${cards.noShow || 0} 人次` },
      ];

      const alerts = [];
      if (Number(cards.pendingRequests || 0) > 0) {
        alerts.push({
          key: 'requests',
          icon: 'clipboard-check',
          tone: 'orange',
          text: `有 ${cards.pendingRequests} 条排班申请待审批，审批通过后值班表会自动变更。`,
          url: '/pages/admin/requests',
        });
      }
      if (Number(cards.unpaidCount || 0) > 0) {
        alerts.push({
          key: 'unpaid',
          icon: 'wallet',
          tone: 'red',
          text: `当前有 ${cards.unpaidCount} 笔待收费，合计 ¥${money(cards.unpaidCents || 0)}，请提醒前台跟进。`,
          url: '/pages/admin/finance',
        });
      }

      const maxRevenue = Math.max.apply(null, stores.map((item) => Number(item.revenueCents || 0)).concat([1]));
      const storeRows = stores.map((store) => ({
        storeId: store.storeId,
        storeName: store.storeName,
        appointments: store.appointments || 0,
        visits: store.visits || 0,
        revenueText: money(store.revenueCents || 0),
        width: Math.max(4, Math.round((Number(store.revenueCents || 0) / maxRevenue) * 100)),
      }));

      const maxDoctorRevenue = Math.max.apply(null, doctors.map((doctor) => Number(doctor.revenueCents || 0)).concat([1]));
      const doctorRows = doctors
        .slice()
        .sort((a, b) => Number(b.revenueCents || 0) - Number(a.revenueCents || 0) || Number(b.visits || 0) - Number(a.visits || 0))
        .map((doctor, index) => ({
          doctorId: doctor.doctorId,
          rank: index + 1,
          doctorName: doctor.doctorName,
          doctorTitle: doctor.doctorTitle || '',
          storeName: doctor.storeName || '',
          appointments: doctor.appointments || 0,
          visits: doctor.visits || 0,
          revenueText: money(doctor.revenueCents || 0),
          width: Math.max(4, Math.round((Number(doctor.revenueCents || 0) / maxDoctorRevenue) * 100)),
        }));

      const maxAmount = Math.max.apply(null, services.map((item) => Number(item.amountCents || 0)).concat([1]));
      const serviceRows = services.map((service, index) => ({
        name: service.name,
        rank: index + 1,
        quantity: service.quantity || 0,
        amountText: money(service.amountCents || 0),
        width: Math.max(4, Math.round((Number(service.amountCents || 0) / maxAmount) * 100)),
      }));

      this.setData({
        loading: false,
        cards,
        today: data.today || '',
        todayAppointments: cards.todayAppointments || 0,
        dateRangeText: `${dateLabel(data.dateFrom, false)} - ${dateLabel(data.dateTo, false)}`,
        statCards,
        alerts,
        trendRaw: trend,
        trendBars: buildBars(trend, this.data.trendMode, this.data.days),
        storeRows,
        doctorRows,
        serviceRows,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  nav(event) {
    const { url } = event.currentTarget.dataset;
    if (url) wx.navigateTo({ url });
  },
});
