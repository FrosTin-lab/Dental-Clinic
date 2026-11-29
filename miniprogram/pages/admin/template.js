const scheduleService = require('../../services/schedule');
const staffService = require('../../services/staff');
const publicService = require('../../services/public');
const { requireRole } = require('../../utils/auth');
const {
  todayString, addDays, timeRange, shortDate,
} = require('../../utils/format');

const WEEKDAY_OPTIONS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' },
];

const PERIOD_OPTIONS = [
  { value: 'AM', label: '上午' },
  { value: 'PM', label: '下午' },
];

const SLOT_OPTIONS = [
  { value: 15, label: '15 分钟' },
  { value: 20, label: '20 分钟' },
  { value: 30, label: '30 分钟（默认）' },
  { value: 45, label: '45 分钟' },
  { value: 60, label: '60 分钟' },
];

function defaultEditor() {
  const today = todayString();
  return {
    show: false,
    mode: 'create',
    id: null,
    doctorIndex: 0,
    doctorLabel: '',
    storeName: '',
    weekdayIndex: 0,
    weekdayLabel: WEEKDAY_OPTIONS[0].label,
    periodIndex: 0,
    periodLabel: PERIOD_OPTIONS[0].label,
    startTime: '08:30',
    endTime: '12:00',
    slotIndex: 2,
    slotLabel: SLOT_OPTIONS[2].label,
    effectiveFrom: today,
    effectiveTo: addDays(today, 90),
  };
}

function buildStoreGroups(list) {
  const storeMap = new Map();
  for (const template of list || []) {
    if (template.status !== 'active') continue;
    if (!storeMap.has(template.storeId)) {
      storeMap.set(template.storeId, {
        storeId: template.storeId,
        storeName: template.storeName,
        doctors: new Map(),
      });
    }
    const store = storeMap.get(template.storeId);
    if (!store.doctors.has(template.doctorId)) {
      store.doctors.set(template.doctorId, {
        doctorId: template.doctorId,
        doctorName: template.doctorName,
        doctorTitle: template.doctorTitle || '',
        slots: {},
        count: 0,
      });
    }
    const doctor = store.doctors.get(template.doctorId);
    doctor.slots[`${template.weekday}-${template.period}`] = {
      id: template.id,
      weekday: template.weekday,
      period: template.period,
      timeText: timeRange(template.startTime, template.endTime),
      slotText: `每 ${template.slotMinutes} 分钟`,
      effectiveText: `${shortDate(template.effectiveFrom)} ~ ${shortDate(template.effectiveTo)}`,
    };
    doctor.count += 1;
  }
  return Array.from(storeMap.values()).map((store) => {
    const doctors = Array.from(store.doctors.values()).map((doctor) => ({
      doctorId: doctor.doctorId,
      doctorName: doctor.doctorName,
      doctorTitle: doctor.doctorTitle,
      count: doctor.count,
      rows: WEEKDAY_OPTIONS.map((weekday) => ({
        weekday: weekday.value,
        weekdayLabel: weekday.label,
        am: doctor.slots[`${weekday.value}-AM`] || null,
        pm: doctor.slots[`${weekday.value}-PM`] || null,
      })),
    }));
    return {
      storeId: store.storeId,
      storeName: store.storeName,
      doctorCount: doctors.length,
      doctors,
    };
  });
}

Page({
  data: {
    loading: true,
    submitting: false,
    doctors: [],
    stores: [],
    templates: [],
    groups: [],
    totalTemplates: 0,
    weekdayOptions: WEEKDAY_OPTIONS,
    periodOptions: PERIOD_OPTIONS,
    slotOptions: SLOT_OPTIONS,
    editor: defaultEditor(),
    generateModal: {
      show: false,
      from: '',
      to: '',
      storeOptions: [{ id: 0, name: '全部门店' }],
      storeIndex: 0,
      storeLabel: '全部门店',
    },
  },

  onLoad() {
    if (!requireRole('admin')) return;
    this.loadOptions();
  },

  onShow() {
    if (!requireRole('admin')) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async loadOptions() {
    try {
      const [doctorResult, storeResult] = await Promise.all([
        staffService.list({ role: 'doctor' }),
        publicService.stores(),
      ]);
      const doctors = (doctorResult.list || [])
        .filter((doctor) => doctor.status === 'active')
        .map((doctor) => ({
          id: doctor.id,
          name: doctor.name,
          title: doctor.title || '',
          storeId: doctor.storeId,
          storeName: doctor.storeName || '',
          label: `${doctor.name}${doctor.title ? ` · ${doctor.title}` : ''}${doctor.storeName ? `（${doctor.storeName}）` : ''}`,
        }));
      const stores = (storeResult.list || []).map((store) => ({ id: store.id, name: store.name }));
      this.setData({
        doctors,
        stores,
        'generateModal.storeOptions': [{ id: 0, name: '全部门店' }].concat(stores),
      });
    } catch (error) {
      // 选项加载失败时保留空列表，错误提示由请求层处理
    }
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await scheduleService.templates();
      const templates = result.list || [];
      this.setData({
        loading: false,
        templates,
        groups: buildStoreGroups(templates),
        totalTemplates: templates.filter((item) => item.status === 'active').length,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  openCell(event) {
    const { id, weekday, period, doctorid } = event.currentTarget.dataset;
    if (id) {
      const template = this.data.templates.find((item) => Number(item.id) === Number(id));
      if (template) this.openEdit(template);
      return;
    }
    this.openCreate({
      weekday: Number(weekday),
      period,
      doctorId: Number(doctorid),
    });
  },

  openCreate(prefill = {}) {
    const editor = defaultEditor();
    editor.show = true;
    editor.mode = 'create';
    if (prefill.doctorId) {
      const index = this.data.doctors.findIndex((doctor) => Number(doctor.id) === Number(prefill.doctorId));
      if (index >= 0) editor.doctorIndex = index;
    }
    const doctor = this.data.doctors[editor.doctorIndex];
    if (doctor) {
      editor.doctorLabel = doctor.label;
      editor.storeName = doctor.storeName;
    }
    if (prefill.weekday) {
      const index = WEEKDAY_OPTIONS.findIndex((item) => item.value === Number(prefill.weekday));
      if (index >= 0) editor.weekdayIndex = index;
    }
    if (prefill.period) {
      const index = PERIOD_OPTIONS.findIndex((item) => item.value === prefill.period);
      if (index >= 0) editor.periodIndex = index;
    }
    editor.weekdayLabel = WEEKDAY_OPTIONS[editor.weekdayIndex].label;
    editor.periodLabel = PERIOD_OPTIONS[editor.periodIndex].label;
    if (editor.periodIndex === 1) {
      editor.startTime = '14:00';
      editor.endTime = '18:00';
    }
    this.setData({ editor });
  },

  openEdit(template) {
    const doctorIndex = this.data.doctors.findIndex((doctor) => Number(doctor.id) === Number(template.doctorId));
    const weekdayIndex = WEEKDAY_OPTIONS.findIndex((item) => item.value === Number(template.weekday));
    const periodIndex = PERIOD_OPTIONS.findIndex((item) => item.value === template.period);
    const slotIndex = SLOT_OPTIONS.findIndex((item) => item.value === Number(template.slotMinutes));
    const doctor = this.data.doctors[doctorIndex];
    const today = todayString();
    this.setData({
      editor: {
        show: true,
        mode: 'edit',
        id: template.id,
        doctorIndex: doctorIndex >= 0 ? doctorIndex : 0,
        doctorLabel: doctor ? doctor.label : (template.doctorName || ''),
        storeName: template.storeName || (doctor ? doctor.storeName : ''),
        weekdayIndex: weekdayIndex >= 0 ? weekdayIndex : 0,
        weekdayLabel: WEEKDAY_OPTIONS[weekdayIndex >= 0 ? weekdayIndex : 0].label,
        periodIndex: periodIndex >= 0 ? periodIndex : 0,
        periodLabel: PERIOD_OPTIONS[periodIndex >= 0 ? periodIndex : 0].label,
        startTime: template.startTime,
        endTime: template.endTime,
        slotIndex: slotIndex >= 0 ? slotIndex : 2,
        slotLabel: SLOT_OPTIONS[slotIndex >= 0 ? slotIndex : 2].label,
        effectiveFrom: template.effectiveFrom || today,
        effectiveTo: template.effectiveTo || addDays(template.effectiveFrom || today, 90),
      },
    });
  },

  closeEditor() {
    if (this.data.submitting) return;
    this.setData({ 'editor.show': false });
  },

  onDoctorChange(event) {
    const doctorIndex = Number(event.detail.value);
    const doctor = this.data.doctors[doctorIndex];
    this.setData({
      'editor.doctorIndex': doctorIndex,
      'editor.doctorLabel': doctor ? doctor.label : '',
      'editor.storeName': doctor ? doctor.storeName : '',
    });
  },

  onWeekdayChange(event) {
    const weekdayIndex = Number(event.detail.value);
    this.setData({
      'editor.weekdayIndex': weekdayIndex,
      'editor.weekdayLabel': WEEKDAY_OPTIONS[weekdayIndex].label,
    });
  },

  onPeriodChange(event) {
    const periodIndex = Number(event.detail.value);
    const period = PERIOD_OPTIONS[periodIndex];
    const patch = {
      'editor.periodIndex': periodIndex,
      'editor.periodLabel': period.label,
    };
    if (this.data.editor.mode === 'create') {
      patch['editor.startTime'] = period.value === 'AM' ? '08:30' : '14:00';
      patch['editor.endTime'] = period.value === 'AM' ? '12:00' : '18:00';
    }
    this.setData(patch);
  },

  onSlotChange(event) {
    const slotIndex = Number(event.detail.value);
    this.setData({
      'editor.slotIndex': slotIndex,
      'editor.slotLabel': SLOT_OPTIONS[slotIndex].label,
    });
  },

  onStartTimeChange(event) {
    this.setData({ 'editor.startTime': event.detail.value });
  },

  onEndTimeChange(event) {
    this.setData({ 'editor.endTime': event.detail.value });
  },

  onEffectiveFromChange(event) {
    this.setData({ 'editor.effectiveFrom': event.detail.value });
  },

  onEffectiveToChange(event) {
    this.setData({ 'editor.effectiveTo': event.detail.value });
  },

  async saveTemplate() {
    if (this.data.submitting) return;
    const editor = this.data.editor;
    const doctor = this.data.doctors[editor.doctorIndex];
    if (!doctor) {
      wx.showToast({ title: '请选择牙医', icon: 'none' });
      return;
    }
    if (!editor.startTime || !editor.endTime || editor.endTime <= editor.startTime) {
      wx.showToast({ title: '结束时间需晚于开始时间', icon: 'none' });
      return;
    }
    if (editor.effectiveTo < editor.effectiveFrom) {
      wx.showToast({ title: '生效结束日期不能早于开始日期', icon: 'none' });
      return;
    }
    const payload = {
      doctorId: doctor.id,
      storeId: doctor.storeId,
      weekday: WEEKDAY_OPTIONS[editor.weekdayIndex].value,
      period: PERIOD_OPTIONS[editor.periodIndex].value,
      startTime: editor.startTime,
      endTime: editor.endTime,
      slotMinutes: SLOT_OPTIONS[editor.slotIndex].value,
      effectiveFrom: editor.effectiveFrom,
      effectiveTo: editor.effectiveTo,
    };
    this.setData({ submitting: true });
    try {
      if (editor.mode === 'edit') {
        await scheduleService.updateTemplate(editor.id, payload);
        wx.showToast({ title: '模板已更新', icon: 'success' });
      } else {
        await scheduleService.createTemplate(payload);
        wx.showToast({ title: '模板已创建', icon: 'success' });
      }
      this.setData({ 'editor.show': false });
      await this.load();
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  disableTemplate() {
    const editor = this.data.editor;
    if (!editor.id || this.data.submitting) return;
    wx.showModal({
      title: '停用排班模板',
      content: '停用后不再按此模板生成新的值班班次，已生成的值班表不受影响。确定停用吗？',
      confirmText: '停用',
      confirmColor: '#B42318',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ submitting: true });
        try {
          await scheduleService.deleteTemplate(editor.id);
          this.setData({ 'editor.show': false });
          wx.showToast({ title: '模板已停用', icon: 'none' });
          await this.load();
        } catch (error) {
          // 错误提示由请求层处理
        } finally {
          this.setData({ submitting: false });
        }
      },
    });
  },

  openGenerate() {
    const today = todayString();
    const stores = this.data.stores.map((store) => ({ id: store.id, name: store.name }));
    this.setData({
      'generateModal.show': true,
      'generateModal.from': this.data.generateModal.from || today,
      'generateModal.to': this.data.generateModal.to || addDays(today, 13),
      'generateModal.storeOptions': [{ id: 0, name: '全部门店' }].concat(stores),
    });
  },

  closeGenerate() {
    if (this.data.submitting) return;
    this.setData({ 'generateModal.show': false });
  },

  onGenerateFromChange(event) {
    this.setData({ 'generateModal.from': event.detail.value });
  },

  onGenerateToChange(event) {
    this.setData({ 'generateModal.to': event.detail.value });
  },

  onGenerateStoreChange(event) {
    const storeIndex = Number(event.detail.value);
    const store = this.data.generateModal.storeOptions[storeIndex];
    this.setData({
      'generateModal.storeIndex': storeIndex,
      'generateModal.storeLabel': store ? store.name : '全部门店',
    });
  },

  async submitGenerate() {
    if (this.data.submitting) return;
    const modal = this.data.generateModal;
    if (!modal.from || !modal.to) {
      wx.showToast({ title: '请选择起止日期', icon: 'none' });
      return;
    }
    if (modal.to < modal.from) {
      wx.showToast({ title: '结束日期不能早于开始日期', icon: 'none' });
      return;
    }
    const store = modal.storeOptions[modal.storeIndex] || { id: 0 };
    this.setData({ submitting: true });
    try {
      const result = await scheduleService.generate({
        from: modal.from,
        to: modal.to,
        storeId: store.id || '',
      });
      this.setData({ 'generateModal.show': false });
      wx.showToast({
        title: `新建 ${result.created || 0} 条，跳过 ${result.skipped || 0} 条`,
        icon: 'none',
        duration: 2600,
      });
      await this.load();
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  noop() {},

  navRoster() {
    wx.navigateTo({ url: '/pages/admin/roster' });
  },
});
