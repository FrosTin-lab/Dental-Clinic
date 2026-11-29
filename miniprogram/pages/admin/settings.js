const adminService = require('../../services/admin');
const { requireRole, clearSession } = require('../../utils/auth');
const { money } = require('../../utils/format');

const TABS = [
  { key: 'stores', label: '门店' },
  { key: 'services', label: '诊疗项目' },
  { key: 'chairs', label: '牙椅' },
  { key: 'rules', label: '预约规则' },
];

const SLOT_OPTIONS = [
  { value: 10, label: '10 分钟' },
  { value: 15, label: '15 分钟' },
  { value: 20, label: '20 分钟' },
  { value: 30, label: '30 分钟（默认）' },
  { value: 45, label: '45 分钟' },
  { value: 60, label: '60 分钟' },
  { value: 90, label: '90 分钟' },
  { value: 120, label: '120 分钟' },
];

const CANCEL_OPTIONS = [
  { value: 0, label: '不限（随时可取消）' },
  { value: 1, label: '提前 1 小时' },
  { value: 2, label: '提前 2 小时' },
  { value: 4, label: '提前 4 小时' },
  { value: 6, label: '提前 6 小时' },
  { value: 12, label: '提前 12 小时' },
  { value: 24, label: '提前 24 小时' },
];

const DAYS_OPTIONS = [
  { value: 1, label: '1 天' },
  { value: 3, label: '3 天' },
  { value: 7, label: '7 天' },
  { value: 14, label: '14 天（默认）' },
  { value: 30, label: '30 天' },
];

const SERVICE_CATEGORIES = ['检查', '洁牙', '补牙', '牙体牙髓', '修复', '正畸', '种植', '外科', '儿牙', '综合'];

function indexOfValue(options, value, fallback = 0) {
  const index = options.findIndex((item) => Number(item.value) === Number(value));
  return index >= 0 ? index : fallback;
}

function emptyStoreModal() {
  return {
    show: false,
    mode: 'create',
    id: null,
    name: '',
    address: '',
    phone: '',
    hours: '08:30-18:00',
    intro: '',
    active: true,
  };
}

function emptyServiceModal() {
  return {
    show: false,
    mode: 'create',
    id: null,
    code: '',
    name: '',
    category: '综合',
    price: '',
    unit: '次',
    duration: '30',
    isHighRisk: false,
    active: true,
    categoryIndex: 0,
  };
}

function emptyChairModal() {
  return {
    show: false,
    storeIndex: 0,
    storeLabel: '',
    name: '',
    storeOptions: [],
  };
}

Page({
  data: {
    tab: 'stores',
    tabs: TABS,
    loading: true,
    submitting: false,
    settings: {},
    stores: [],
    services: [],
    chairGroups: [],
    slotOptions: SLOT_OPTIONS,
    cancelOptions: CANCEL_OPTIONS,
    daysOptions: DAYS_OPTIONS,
    slotIndex: 3,
    cancelIndex: 1,
    daysIndex: 3,
    slotLabel: SLOT_OPTIONS[3].label,
    cancelLabel: CANCEL_OPTIONS[1].label,
    daysLabel: DAYS_OPTIONS[3].label,
    categoryOptions: SERVICE_CATEGORIES,
    storeModal: emptyStoreModal(),
    serviceModal: emptyServiceModal(),
    chairModal: emptyChairModal(),
  },

  onLoad() {
    if (!requireRole('admin')) return;
  },

  onShow() {
    if (!requireRole('admin')) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await adminService.getSettings();
      this.applyData(result);
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  applyData(result) {
    const settings = result.settings || {};
    const stores = (result.stores || []).map((store) => ({
      id: store.id,
      name: store.name,
      address: store.address || '',
      phone: store.phone || '',
      hours: store.hours || '',
      intro: store.intro || '',
      status: store.status,
      chairs: store.chairs || [],
      isActive: store.status !== 'disabled',
      statusText: store.status === 'disabled' ? '已停用' : '营业中',
      chairCount: (store.chairs || []).length,
    }));
    const services = (result.services || []).map((service) => ({
      id: service.id,
      code: service.code,
      name: service.name,
      category: service.category,
      priceCents: service.priceCents,
      priceText: money(service.priceCents),
      unit: service.unit,
      durationMin: service.durationMin,
      isHighRisk: Boolean(service.isHighRisk),
      status: service.status,
      isActive: service.status !== 'disabled',
      statusText: service.status === 'disabled' ? '已停用' : '启用中',
    }));
    const chairGroups = stores.map((store) => ({
      storeId: store.id,
      storeName: store.name,
      chairs: store.chairs || [],
    }));
    const slotIndex = indexOfValue(SLOT_OPTIONS, settings.slotMinutes, 3);
    const cancelIndex = indexOfValue(CANCEL_OPTIONS, settings.cancelLimitHours, 1);
    const daysIndex = indexOfValue(DAYS_OPTIONS, settings.bookingDaysAhead, 3);
    this.setData({
      loading: false,
      settings,
      stores,
      services,
      chairGroups,
      slotIndex,
      cancelIndex,
      daysIndex,
      slotLabel: SLOT_OPTIONS[slotIndex].label,
      cancelLabel: CANCEL_OPTIONS[cancelIndex].label,
      daysLabel: DAYS_OPTIONS[daysIndex].label,
      'chairModal.storeOptions': stores.map((store) => ({ id: store.id, name: store.name })),
    });
  },

  switchTab(event) {
    const tab = event.currentTarget.dataset.key;
    if (tab) this.setData({ tab });
  },

  /* ---------- 门店 ---------- */
  openStoreCreate() {
    this.setData({ storeModal: Object.assign(emptyStoreModal(), { show: true }) });
  },

  openStoreEdit(event) {
    const id = Number(event.currentTarget.dataset.id);
    const store = this.data.stores.find((item) => Number(item.id) === id);
    if (!store) return;
    this.setData({
      storeModal: {
        show: true,
        mode: 'edit',
        id: store.id,
        name: store.name,
        address: store.address,
        phone: store.phone,
        hours: store.hours,
        intro: store.intro,
        active: store.isActive,
      },
    });
  },

  closeStoreModal() {
    if (this.data.submitting) return;
    this.setData({ 'storeModal.show': false });
  },

  onStoreInput(event) {
    const field = event.currentTarget.dataset.field;
    if (field) this.setData({ [`storeModal.${field}`]: event.detail.value });
  },

  onStoreActiveChange(event) {
    this.setData({ 'storeModal.active': event.detail.value });
  },

  async saveStore() {
    if (this.data.submitting) return;
    const modal = this.data.storeModal;
    if (!String(modal.name || '').trim()) {
      wx.showToast({ title: '请输入门店名称', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const payload = {
        name: modal.name.trim(),
        address: modal.address,
        phone: modal.phone,
        hours: modal.hours,
        intro: modal.intro,
      };
      let result;
      if (modal.mode === 'edit') {
        payload.status = modal.active ? 'active' : 'disabled';
        result = await adminService.updateStore(modal.id, payload);
        wx.showToast({ title: '门店已更新', icon: 'success' });
      } else {
        result = await adminService.createStore(payload);
        wx.showToast({ title: '门店已新增', icon: 'success' });
      }
      this.applyData(result);
      this.setData({ 'storeModal.show': false });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  toggleStore(event) {
    const id = Number(event.currentTarget.dataset.id);
    const store = this.data.stores.find((item) => Number(item.id) === id);
    if (!store || this.data.submitting) return;
    wx.showModal({
      title: store.isActive ? '停用门店' : '启用门店',
      content: store.isActive
        ? `停用 ${store.name} 后患者端将不再展示该门店，已排班次与历史数据保留。确定停用吗？`
        : `启用 ${store.name} 后患者端可重新预约该门店，确定启用吗？`,
      confirmColor: store.isActive ? '#B42318' : '#0F6B5C',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ submitting: true });
        try {
          const result = await adminService.updateStore(store.id, {
            name: store.name,
            address: store.address,
            phone: store.phone,
            hours: store.hours,
            intro: store.intro,
            status: store.isActive ? 'disabled' : 'active',
          });
          this.applyData(result);
          wx.showToast({ title: store.isActive ? '门店已停用' : '门店已启用', icon: 'none' });
        } catch (error) {
          // 错误提示由请求层处理
        } finally {
          this.setData({ submitting: false });
        }
      },
    });
  },

  /* ---------- 诊疗项目 ---------- */
  openServiceCreate() {
    this.setData({ serviceModal: Object.assign(emptyServiceModal(), { show: true }) });
  },

  openServiceEdit(event) {
    const id = Number(event.currentTarget.dataset.id);
    const service = this.data.services.find((item) => Number(item.id) === id);
    if (!service) return;
    this.setData({
      serviceModal: {
        show: true,
        mode: 'edit',
        id: service.id,
        code: service.code,
        name: service.name,
        category: service.category,
        price: (Number(service.priceCents || 0) / 100).toFixed(2),
        unit: service.unit,
        duration: String(service.durationMin),
        isHighRisk: service.isHighRisk,
        active: service.isActive,
        categoryIndex: Math.max(0, SERVICE_CATEGORIES.indexOf(service.category)),
      },
    });
  },

  closeServiceModal() {
    if (this.data.submitting) return;
    this.setData({ 'serviceModal.show': false });
  },

  onServiceInput(event) {
    const field = event.currentTarget.dataset.field;
    if (field) this.setData({ [`serviceModal.${field}`]: event.detail.value });
  },

  onServiceCategoryChange(event) {
    const categoryIndex = Number(event.detail.value);
    this.setData({
      'serviceModal.categoryIndex': categoryIndex,
      'serviceModal.category': SERVICE_CATEGORIES[categoryIndex],
    });
  },

  onServiceHighRiskChange(event) {
    this.setData({ 'serviceModal.isHighRisk': event.detail.value });
  },

  onServiceActiveChange(event) {
    this.setData({ 'serviceModal.active': event.detail.value });
  },

  async saveService() {
    if (this.data.submitting) return;
    const modal = this.data.serviceModal;
    const name = String(modal.name || '').trim();
    if (!name) {
      wx.showToast({ title: '请输入项目名称', icon: 'none' });
      return;
    }
    const price = Number(modal.price);
    if (Number.isNaN(price) || price < 0) {
      wx.showToast({ title: '请填写正确的价格', icon: 'none' });
      return;
    }
    const durationMin = Math.max(10, Number(modal.duration) || 30);
    this.setData({ submitting: true });
    try {
      let result;
      if (modal.mode === 'create') {
        const code = String(modal.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9_-]{2,20}$/.test(code)) {
          wx.showToast({ title: '编码需为 2-20 位大写字母/数字', icon: 'none' });
          this.setData({ submitting: false });
          return;
        }
        result = await adminService.createService({
          code,
          name,
          category: modal.category,
          priceCents: Math.round(price * 100),
          unit: modal.unit || '次',
          durationMin,
          isHighRisk: Boolean(modal.isHighRisk),
        });
        wx.showToast({ title: '项目已新增', icon: 'success' });
      } else {
        result = await adminService.updateService(modal.id, {
          name,
          category: modal.category,
          priceCents: Math.round(price * 100),
          unit: modal.unit || '次',
          durationMin,
          isHighRisk: Boolean(modal.isHighRisk),
          status: modal.active ? 'active' : 'disabled',
        });
        wx.showToast({ title: '项目已更新', icon: 'success' });
      }
      this.applyData(result);
      this.setData({ 'serviceModal.show': false });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  toggleService(event) {
    const id = Number(event.currentTarget.dataset.id);
    const service = this.data.services.find((item) => Number(item.id) === id);
    if (!service || this.data.submitting) return;
    wx.showModal({
      title: service.isActive ? '停用诊疗项目' : '启用诊疗项目',
      content: service.isActive
        ? `停用 ${service.name} 后前台/牙医开单时将不可再选择该项目，历史单据保留。确定停用吗？`
        : `启用 ${service.name} 后即可在开单时选择该项目，确定启用吗？`,
      confirmColor: service.isActive ? '#B42318' : '#0F6B5C',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ submitting: true });
        try {
          const result = await adminService.updateService(service.id, {
            name: service.name,
            category: service.category,
            priceCents: service.priceCents,
            unit: service.unit,
            durationMin: service.durationMin,
            isHighRisk: service.isHighRisk,
            status: service.isActive ? 'disabled' : 'active',
          });
          this.applyData(result);
          wx.showToast({ title: service.isActive ? '项目已停用' : '项目已启用', icon: 'none' });
        } catch (error) {
          // 错误提示由请求层处理
        } finally {
          this.setData({ submitting: false });
        }
      },
    });
  },

  /* ---------- 牙椅 ---------- */
  openChairCreate(event) {
    const modal = emptyChairModal();
    modal.show = true;
    modal.storeOptions = this.data.stores.map((store) => ({ id: store.id, name: store.name }));
    const storeId = Number(event.currentTarget.dataset.storeid || 0);
    const index = modal.storeOptions.findIndex((store) => Number(store.id) === storeId);
    modal.storeIndex = index >= 0 ? index : 0;
    modal.storeLabel = modal.storeOptions[modal.storeIndex] ? modal.storeOptions[modal.storeIndex].name : '';
    this.setData({ chairModal: modal });
  },

  closeChairModal() {
    if (this.data.submitting) return;
    this.setData({ 'chairModal.show': false });
  },

  onChairStoreChange(event) {
    const storeIndex = Number(event.detail.value);
    const store = this.data.chairModal.storeOptions[storeIndex];
    this.setData({
      'chairModal.storeIndex': storeIndex,
      'chairModal.storeLabel': store ? store.name : '',
    });
  },

  onChairNameInput(event) {
    this.setData({ 'chairModal.name': event.detail.value });
  },

  async saveChair() {
    if (this.data.submitting) return;
    const modal = this.data.chairModal;
    const store = modal.storeOptions[modal.storeIndex];
    const name = String(modal.name || '').trim();
    if (!store) {
      wx.showToast({ title: '请选择门店', icon: 'none' });
      return;
    }
    if (!name) {
      wx.showToast({ title: '请输入牙椅名称', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const result = await adminService.createChair({ storeId: store.id, name });
      this.applyData(result);
      this.setData({ 'chairModal.show': false });
      wx.showToast({ title: '牙椅已添加', icon: 'success' });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  async toggleChair(event) {
    const id = Number(event.currentTarget.dataset.id);
    let chair = null;
    for (const group of this.data.chairGroups) {
      chair = group.chairs.find((item) => Number(item.id) === id);
      if (chair) break;
    }
    if (!chair || this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      const result = await adminService.updateChair(chair.id, {
        name: chair.name,
        status: chair.status === 'active' ? 'disabled' : 'active',
      });
      this.applyData(result);
      wx.showToast({ title: chair.status === 'active' ? '牙椅已停用' : '牙椅已启用', icon: 'none' });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  /* ---------- 预约规则 ---------- */
  onRuleInput(event) {
    const field = event.currentTarget.dataset.field;
    if (field) this.setData({ [`settings.${field}`]: event.detail.value });
  },

  onRuleTimeChange(event) {
    const field = event.currentTarget.dataset.field;
    if (field) this.setData({ [`settings.${field}`]: event.detail.value });
  },

  onSlotChange(event) {
    const slotIndex = Number(event.detail.value);
    this.setData({ slotIndex, slotLabel: SLOT_OPTIONS[slotIndex].label });
  },

  onCancelLimitChange(event) {
    const cancelIndex = Number(event.detail.value);
    this.setData({ cancelIndex, cancelLabel: CANCEL_OPTIONS[cancelIndex].label });
  },

  onBookingDaysChange(event) {
    const daysIndex = Number(event.detail.value);
    this.setData({ daysIndex, daysLabel: DAYS_OPTIONS[daysIndex].label });
  },

  async saveRules() {
    if (this.data.submitting) return;
    const settings = this.data.settings;
    if (!String(settings.chainName || '').trim()) {
      wx.showToast({ title: '请输入连锁名称', icon: 'none' });
      return;
    }
    if (settings.morningEnd <= settings.morningStart) {
      wx.showToast({ title: '上午结束时间需晚于开始时间', icon: 'none' });
      return;
    }
    if (settings.afternoonEnd <= settings.afternoonStart) {
      wx.showToast({ title: '下午结束时间需晚于开始时间', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const result = await adminService.saveSettings({
        chainName: settings.chainName,
        announcement: settings.announcement || '',
        clinicPhone: settings.clinicPhone || '',
        slotMinutes: SLOT_OPTIONS[this.data.slotIndex].value,
        cancelLimitHours: CANCEL_OPTIONS[this.data.cancelIndex].value,
        bookingDaysAhead: DAYS_OPTIONS[this.data.daysIndex].value,
        morningStart: settings.morningStart,
        morningEnd: settings.morningEnd,
        afternoonStart: settings.afternoonStart,
        afternoonEnd: settings.afternoonEnd,
      });
      this.applyData(result);
      wx.showToast({ title: '预约规则已保存', icon: 'success' });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  /* ---------- 重置演示数据 ---------- */
  resetDemo() {
    if (this.data.submitting) return;
    wx.showModal({
      title: '重置演示数据',
      content: '将清空并重建演示数据：所有账号、预约、病历、收费与排班都会恢复为初始状态，账号 ID 会变化，重置后必须重新登录。此操作不可撤销！',
      confirmText: '继续',
      confirmColor: '#B42318',
      success: (first) => {
        if (!first.confirm) return;
        wx.showModal({
          title: '输入 RESET 确认',
          editable: true,
          placeholderText: '请输入 RESET',
          confirmText: '确认重置',
          confirmColor: '#B42318',
          success: async (second) => {
            if (!second.confirm) return;
            if (String(second.content || '').trim().toUpperCase() !== 'RESET') {
              wx.showToast({ title: '输入不正确，已取消', icon: 'none' });
              return;
            }
            this.setData({ submitting: true });
            wx.showLoading({ title: '正在重置', mask: true });
            try {
              await adminService.resetDemo('RESET');
              wx.hideLoading();
              clearSession();
              wx.reLaunch({ url: '/pages/login/login' });
            } catch (error) {
              wx.hideLoading();
              this.setData({ submitting: false });
            }
          },
        });
      },
    });
  },

  noop() {},
});
