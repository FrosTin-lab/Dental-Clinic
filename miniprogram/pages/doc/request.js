const scheduleService = require('../../services/schedule');
const { requireRole } = require('../../utils/auth');
const {
  todayString, nextDays, dateLabel, relativeTime, PERIOD_LABELS, statusMeta,
} = require('../../utils/format');

const REQUEST_TYPES = { leave: '请假', swap: '调班', extra: '新增班次' };
const TYPE_OPTIONS = [
  { value: 'leave', label: '请假' },
  { value: 'swap', label: '调班' },
  { value: 'extra', label: '新增班次' },
];
const PERIOD_OPTIONS = [
  { value: 'AM', label: '上午', start: '08:30', end: '12:00' },
  { value: 'PM', label: '下午', start: '14:00', end: '18:00' },
];

function toMinutes(text) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(text || ''));
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

function decorateRequest(item) {
  const meta = statusMeta('request', item.status);
  const affected = Number(item.affectedCount) || 0;
  const fromShiftText = item.fromShiftDate
    ? `原班次：${dateLabel(item.fromShiftDate, false)} ${PERIOD_LABELS[item.fromShiftPeriod] || ''}`
    : '';
  const reviewText = item.status === 'pending'
    ? '等待管理者审批'
    : `${item.reviewerName || '管理者'}${item.status === 'approved' ? '已通过' : '已驳回'}${item.reviewedAt ? ` · ${relativeTime(item.reviewedAt)}` : ''}`;
  return {
    ...item,
    typeLabel: REQUEST_TYPES[item.type] || item.type,
    targetText: `${dateLabel(item.targetDate, false)} ${PERIOD_LABELS[item.targetPeriod] || ''}`,
    timeText: `${item.targetStartTime}-${item.targetEndTime}`,
    statusLabel: meta.label,
    statusTone: meta.tone,
    createdText: relativeTime(item.createdAt),
    reviewText,
    reviewNote: item.reviewNote || '',
    fromShiftText,
    affectedText: affected > 0 && item.type !== 'extra'
      ? (item.status === 'approved' ? `已取消 ${affected} 条预约并通知患者改约` : `该时段涉及 ${affected} 条预约`)
      : '',
  };
}

Page({
  data: {
    loading: true,
    submitting: false,
    refreshing: false,
    requestsLoading: true,
    types: TYPE_OPTIONS,
    type: 'leave',
    onDutyShifts: [],
    shiftLabels: [],
    shiftPickerIndex: 0,
    selectedShift: null,
    selectedShiftText: '请选择在岗班次',
    days: [],
    dayLabels: [],
    dateIndex: 0,
    targetDate: '',
    targetDateLabel: '',
    periods: PERIOD_OPTIONS,
    targetPeriodIndex: 0,
    targetPeriod: 'AM',
    targetPeriodLabel: '上午',
    startTime: '08:30',
    endTime: '12:00',
    reason: '',
    requests: [],
    pendingCount: 0,
    swapConflict: false,
    selectedShiftAppointments: 0,
  },

  onLoad() {
    if (!requireRole('doctor')) return;
    this.prepareOptions();
    this.load();
  },

  onShow() {
    requireRole('doctor');
  },

  prepareOptions() {
    const days = nextDays(14, todayString()).map((date) => ({
      value: date,
      label: dateLabel(date),
    }));
    this.setData({
      days,
      dayLabels: days.map((item) => item.label),
      targetDate: days[0].value,
      targetDateLabel: days[0].label,
    });
  },

  async load() {
    const today = todayString();
    this.setData({ loading: true, requestsLoading: true });
    try {
      const [roster, requestResult] = await Promise.all([
        scheduleService.roster({ dateFrom: today, dateTo: nextDays(14, today)[13] }),
        scheduleService.requests(),
      ]);
      const onDutyShifts = (roster.list || [])
        .filter((shift) => shift.status === 'on')
        .sort((a, b) => `${a.date}${a.period}`.localeCompare(`${b.date}${b.period}`))
        .map((shift) => ({
          id: shift.id,
          date: shift.date,
          period: shift.period,
          startTime: shift.startTime,
          endTime: shift.endTime,
          appointmentCount: Number(shift.appointmentCount) || 0,
          label: `${dateLabel(shift.date, false)} ${PERIOD_LABELS[shift.period] || ''} ${shift.startTime}-${shift.endTime}`,
        }));
      const requests = (requestResult.list || []).map(decorateRequest);
      const selectedShift = this.data.selectedShift
        ? onDutyShifts.find((item) => item.id === this.data.selectedShift.id) || null
        : null;
      const shiftPickerIndex = selectedShift
        ? onDutyShifts.findIndex((item) => item.id === selectedShift.id)
        : 0;
      this.setData({
        loading: false,
        requestsLoading: false,
        onDutyShifts,
        shiftLabels: onDutyShifts.map((item) => item.label),
        selectedShift,
        selectedShiftText: selectedShift ? selectedShift.label : '请选择在岗班次',
        selectedShiftAppointments: selectedShift ? selectedShift.appointmentCount : 0,
        shiftPickerIndex: shiftPickerIndex >= 0 ? shiftPickerIndex : 0,
        requests,
        pendingCount: requests.filter((item) => item.status === 'pending').length,
        swapConflict: this.computeSwapConflict(selectedShift, this.data.targetDate, this.data.targetPeriod),
      });
    } catch (error) {
      this.setData({ loading: false, requestsLoading: false });
    }
  },

  computeSwapConflict(shift, targetDate, targetPeriod) {
    if (!shift) return false;
    return shift.date === targetDate && shift.period === targetPeriod;
  },

  onRefresh() {
    if (this.data.refreshing) return;
    this.setData({ refreshing: true });
    this.load().finally(() => this.setData({ refreshing: false }));
  },

  switchType(event) {
    const { type } = event.currentTarget.dataset;
    if (!type || type === this.data.type) return;
    this.setData({ type });
  },

  onShiftPick(event) {
    const index = Number(event.detail.value);
    const shift = this.data.onDutyShifts[index];
    if (!shift) return;
    if (this.data.type === 'leave') {
      this.setData({
        shiftPickerIndex: index,
        selectedShift: shift,
        selectedShiftText: shift.label,
        selectedShiftAppointments: shift.appointmentCount,
        targetDate: shift.date,
        targetPeriod: shift.period,
        startTime: shift.startTime,
        endTime: shift.endTime,
        swapConflict: false,
      });
      return;
    }
    const conflict = this.computeSwapConflict(shift, this.data.targetDate, this.data.targetPeriod);
    this.setData({
      shiftPickerIndex: index,
      selectedShift: shift,
      selectedShiftText: shift.label,
      selectedShiftAppointments: shift.appointmentCount,
      swapConflict: conflict,
    });
  },

  onDatePick(event) {
    const index = Number(event.detail.value);
    const day = this.data.days[index];
    if (!day) return;
    this.setData({
      dateIndex: index,
      targetDate: day.value,
      targetDateLabel: day.label,
      swapConflict: this.computeSwapConflict(this.data.selectedShift, day.value, this.data.targetPeriod),
    });
  },

  onPeriodPick(event) {
    const index = Number(event.currentTarget.dataset.index);
    const period = PERIOD_OPTIONS[index];
    if (!period) return;
    this.setData({
      targetPeriodIndex: index,
      targetPeriod: period.value,
      targetPeriodLabel: period.label,
      startTime: period.start,
      endTime: period.end,
      swapConflict: this.computeSwapConflict(this.data.selectedShift, this.data.targetDate, period.value),
    });
  },

  onStartTime(event) {
    this.setData({ startTime: event.detail.value });
  },

  onEndTime(event) {
    this.setData({ endTime: event.detail.value });
  },

  onReasonInput(event) {
    this.setData({ reason: event.detail.value });
  },

  async submit() {
    if (this.data.submitting) return;
    const type = this.data.type;
    const reason = String(this.data.reason || '').trim();
    const payload = { type, reason };
    if (type === 'leave' || type === 'swap') {
      const shift = this.data.selectedShift;
      if (!shift) {
        wx.showToast({ title: '请选择本人在岗班次', icon: 'none' });
        return;
      }
      payload.fromShiftId = shift.id;
      if (type === 'leave') {
        payload.targetDate = shift.date;
        payload.targetPeriod = shift.period;
        payload.targetStartTime = shift.startTime;
        payload.targetEndTime = shift.endTime;
      }
    }
    if (type === 'swap' || type === 'extra') {
      if (!this.data.targetDate) {
        wx.showToast({ title: '请选择目标日期', icon: 'none' });
        return;
      }
      if (toMinutes(this.data.endTime) <= toMinutes(this.data.startTime)) {
        wx.showToast({ title: '结束时间必须晚于开始时间', icon: 'none' });
        return;
      }
      payload.targetDate = this.data.targetDate;
      payload.targetPeriod = this.data.targetPeriod;
      payload.targetStartTime = this.data.startTime;
      payload.targetEndTime = this.data.endTime;
    }
    if (type === 'swap' && this.data.swapConflict) {
      wx.showToast({ title: '调班目标时段不能与原班次相同', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      await scheduleService.createRequest(payload);
      wx.showToast({ title: '申请已提交，等待管理者审批', icon: 'none' });
      this.setData({
        submitting: false,
        reason: '',
        selectedShift: null,
        selectedShiftText: '请选择在岗班次',
        selectedShiftAppointments: 0,
        shiftPickerIndex: 0,
        swapConflict: false,
      });
      await this.load();
    } catch (error) {
      this.setData({ submitting: false });
    }
  },
});
