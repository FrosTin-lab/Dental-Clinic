const scheduleService = require('../../services/schedule');
const staffService = require('../../services/staff');
const publicService = require('../../services/public');
const { requireRole } = require('../../utils/auth');
const {
  todayString, addDays, parseDate, dateLabel, timeRange, PERIOD_LABELS, shortDate, weekdayLabel,
} = require('../../utils/format');

const PERIOD_OPTIONS = [
  { value: 'AM', label: '上午' },
  { value: 'PM', label: '下午' },
];

function dateToString(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function mondayOf(dateStr) {
  const date = parseDate(dateStr) || new Date();
  const weekday = date.getDay() || 7;
  date.setDate(date.getDate() - (weekday - 1));
  return dateToString(date);
}

function dayCount(from, to) {
  const start = parseDate(from);
  const end = parseDate(to);
  if (!start || !end) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
}

function defaultEditor() {
  return {
    show: false,
    doctorIndex: 0,
    doctorLabel: '',
    storeName: '',
    date: '',
    periodIndex: 0,
    periodLabel: PERIOD_OPTIONS[0].label,
    startTime: '08:30',
    endTime: '12:00',
    note: '',
  };
}

Page({
  data: {
    dateFrom: '',
    dateTo: '',
    dateRangeText: '',
    rangeDays: 0,
    stores: [{ id: 0, name: '全部门店' }],
    storeId: 0,
    storeName: '全部门店',
    weekOffset: 0,
    loading: true,
    submitting: false,
    totalShifts: 0,
    suspendedCount: 0,
    groups: [],
    weekRows: [],
    doctors: [],
    periodOptions: PERIOD_OPTIONS,
    editor: defaultEditor(),
  },

  onLoad() {
    if (!requireRole('admin')) return;
    const monday = mondayOf(todayString());
    this.setData({ dateFrom: monday, dateTo: addDays(monday, 6) });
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
      this.setData({ doctors, stores: [{ id: 0, name: '全部门店' }].concat(stores) });
    } catch (error) {
      // 错误提示由请求层处理
    }
  },

  async load() {
    const { dateFrom, dateTo, storeId } = this.data;
    if (!dateFrom || !dateTo) return;
    const days = dayCount(dateFrom, dateTo);
    if (days <= 0) {
      wx.showToast({ title: '结束日期不能早于开始日期', icon: 'none' });
      return;
    }
    if (days > 31) {
      wx.showToast({ title: '查询范围最多 31 天', icon: 'none' });
      return;
    }
    this.setData({
      loading: true,
      rangeDays: days,
      dateRangeText: `${dateLabel(dateFrom, false)} - ${dateLabel(dateTo, false)}`,
    });
    try {
      const result = await scheduleService.roster({
        dateFrom,
        dateTo,
        storeId: storeId || '',
      });
      const map = new Map();
      let suspendedCount = 0;
      for (const shift of result.list || []) {
        if (!map.has(shift.date)) {
          map.set(shift.date, { date: shift.date, dateText: dateLabel(shift.date), shifts: [] });
        }
        if (shift.status === 'suspended') suspendedCount += 1;
        map.get(shift.date).shifts.push({
          id: shift.id,
          doctorId: shift.doctorId,
          doctorName: shift.doctorName,
          doctorTitle: shift.doctorTitle || '',
          storeName: shift.storeName || '',
          status: shift.status,
          period: shift.period,
          periodLabel: PERIOD_LABELS[shift.period] || shift.period,
          timeText: timeRange(shift.startTime, shift.endTime),
          appointmentCount: Number(shift.appointmentCount || 0),
          appointmentText: Number(shift.appointmentCount || 0) > 0
            ? `${shift.appointmentCount} 条预约`
            : '暂无预约',
          sourceLabel: shift.source === 'template' ? '模板生成' : shift.source === 'override' ? '手动调整' : '',
          note: shift.note || '',
          canSuspend: shift.status === 'on',
        });
      }
      const groups = Array.from(map.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
      const today = todayString();
      const weekRows = [];
      for (let index = 0; index < days; index += 1) {
        const date = addDays(dateFrom, index);
        const dayShifts = (map.get(date) && map.get(date).shifts) || [];
        weekRows.push({
          date,
          dateShort: shortDate(date),
          weekday: weekdayLabel(date),
          isToday: date === today,
          count: dayShifts.length,
          am: dayShifts.filter((shift) => shift.period === 'AM'),
          pm: dayShifts.filter((shift) => shift.period === 'PM'),
        });
      }
      this.setData({
        loading: false,
        groups,
        weekRows,
        totalShifts: (result.list || []).length,
        suspendedCount,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  onFromChange(event) {
    this.setData({ dateFrom: event.detail.value, weekOffset: null }, () => this.load());
  },

  onToChange(event) {
    this.setData({ dateTo: event.detail.value, weekOffset: null }, () => this.load());
  },

  goWeek(event) {
    const offset = Number(event.currentTarget.dataset.offset || 0);
    const monday = addDays(mondayOf(todayString()), offset * 7);
    this.setData({ dateFrom: monday, dateTo: addDays(monday, 6), weekOffset: offset }, () => this.load());
  },

  pickStore(event) {
    const storeId = Number(event.currentTarget.dataset.id);
    if (storeId === this.data.storeId) return;
    const store = this.data.stores.find((item) => Number(item.id) === storeId) || { name: '全部门店' };
    this.setData({ storeId, storeName: store.name }, () => this.load());
  },

  suspendShift(event) {
    const { id, date, periodlabel, count } = event.currentTarget.dataset;
    const affected = Number(count || 0);
    wx.showModal({
      title: '停诊确认',
      content: `将停诊 ${date} ${periodlabel} 的门诊，该时段 ${affected} 条预约会被取消并通知患者与前台。确定停诊吗？`,
      confirmText: '确认停诊',
      confirmColor: '#B42318',
      success: async (res) => {
        if (!res.confirm || this.data.submitting) return;
        this.setData({ submitting: true });
        try {
          const result = await scheduleService.suspendShift(id);
          wx.showToast({ title: `已停诊，取消 ${result.affected || 0} 条预约`, icon: 'none', duration: 2600 });
          await this.load();
        } catch (error) {
          // 错误提示由请求层处理
        } finally {
          this.setData({ submitting: false });
        }
      },
    });
  },

  openEditor() {
    const editor = defaultEditor();
    editor.show = true;
    const today = todayString();
    editor.date = this.data.dateFrom <= today && today <= this.data.dateTo ? today : this.data.dateFrom;
    editor.note = '';
    const doctor = this.data.doctors[0];
    if (doctor) {
      editor.doctorLabel = doctor.label;
      editor.storeName = doctor.storeName;
    }
    this.setData({ editor });
  },

  closeEditor() {
    if (this.data.submitting) return;
    this.setData({ 'editor.show': false });
  },

  onEditorDoctorChange(event) {
    const doctorIndex = Number(event.detail.value);
    const doctor = this.data.doctors[doctorIndex];
    this.setData({
      'editor.doctorIndex': doctorIndex,
      'editor.doctorLabel': doctor ? doctor.label : '',
      'editor.storeName': doctor ? doctor.storeName : '',
    });
  },

  onEditorDateChange(event) {
    this.setData({ 'editor.date': event.detail.value });
  },

  onEditorPeriodChange(event) {
    const periodIndex = Number(event.detail.value);
    const period = PERIOD_OPTIONS[periodIndex];
    this.setData({
      'editor.periodIndex': periodIndex,
      'editor.periodLabel': period.label,
      'editor.startTime': period.value === 'AM' ? '08:30' : '14:00',
      'editor.endTime': period.value === 'AM' ? '12:00' : '18:00',
    });
  },

  onEditorStartChange(event) {
    this.setData({ 'editor.startTime': event.detail.value });
  },

  onEditorEndChange(event) {
    this.setData({ 'editor.endTime': event.detail.value });
  },

  onEditorNoteInput(event) {
    this.setData({ 'editor.note': event.detail.value });
  },

  async saveShift() {
    if (this.data.submitting) return;
    const editor = this.data.editor;
    const doctor = this.data.doctors[editor.doctorIndex];
    if (!doctor) {
      wx.showToast({ title: '请选择牙医', icon: 'none' });
      return;
    }
    if (!editor.date) {
      wx.showToast({ title: '请选择日期', icon: 'none' });
      return;
    }
    if (!editor.startTime || !editor.endTime || editor.endTime <= editor.startTime) {
      wx.showToast({ title: '结束时间需晚于开始时间', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      await scheduleService.createShift({
        doctorId: doctor.id,
        date: editor.date,
        period: PERIOD_OPTIONS[editor.periodIndex].value,
        startTime: editor.startTime,
        endTime: editor.endTime,
        note: editor.note,
      });
      this.setData({ 'editor.show': false });
      wx.showToast({ title: '单日班次已添加', icon: 'success' });
      await this.load();
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  navTemplate() {
    wx.navigateTo({ url: '/pages/admin/template' });
  },

  noop() {},
});
