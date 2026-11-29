const appointmentService = require('../../services/appointments');
const publicService = require('../../services/public');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, weekdayLabel, timeRange, statusMeta, APPOINTMENT_TYPE, PERIOD_LABELS,
  maskPhone, calcAge, relativeTime, todayString,
} = require('../../utils/format');

const SOURCE_LABELS = { patient: '患者自助', front: '前台代约', admin: '管理者代约', doctor: '医生发起' };
const GENDER_LABELS = { male: '男', female: '女', unknown: '未知' };

function toMin(hm) {
  const parts = String(hm || '00:00').split(':');
  return Number(parts[0] || 0) * 60 + Number(parts[1] || 0);
}

function nowHm() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

Page({
  data: {
    loading: true,
    id: 0,
    role: '',
    isPatient: false,
    isFront: false,
    isAdmin: false,
    isDoctor: false,
    appointment: null,
    statusHint: '',
    cancelLimitHours: 1,
    showAnyAction: false,
    showCancelBtn: false,
    cancelDisabled: false,
    cancelHint: '',
    showConfirmBtn: false,
    showCheckinBtn: false,
    showRescheduleBtn: false,
    showNoShowBtn: false,
    noShowDisabled: false,
    noShowHint: '',
    showVisitBtn: false,
    visitBtnLabel: '开始就诊',
    showReschedule: false,
    resLoading: false,
    resDays: [],
    resSelectedDate: '',
    resDateText: '',
    resSlots: [],
    resStartTime: '',
    resSubmitting: false,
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
      isFront: user.role === 'front' || user.role === 'admin',
      isAdmin: user.role === 'admin',
      isDoctor: user.role === 'doctor',
    });
    if (!this.id) {
      this.setData({ loading: false });
      wx.showToast({ title: '缺少预约信息', icon: 'none' });
      return;
    }
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await appointmentService.detail(this.id);
      const appointment = this.mapAppointment(result.appointment || {});
      const settings = result.settings || {};
      this.setData({
        appointment,
        canCancel: Boolean(result.canCancel),
        cancelLimitHours: Number(settings.cancelLimitHours || 1),
        statusHint: this.buildStatusHint(appointment.status),
        loading: false,
      });
      this.applyActions(appointment);
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  mapAppointment(appt) {
    const age = calcAge(appt.patientBirth);
    return {
      ...appt,
      statusLabel: statusMeta('appointment', appt.status).label,
      dateText: dateLabel(appt.date),
      weekdayText: weekdayLabel(appt.date),
      timeText: timeRange(appt.startTime, appt.endTime),
      typeLabel: APPOINTMENT_TYPE[appt.type] || '预约',
      periodLabel: PERIOD_LABELS[appt.period] || '',
      sourceLabel: SOURCE_LABELS[appt.source] || '小程序',
      chairText: appt.chairName || '待分配',
      createdText: relativeTime(appt.createdAt),
      phoneText: this.data.isPatient ? maskPhone(appt.patientPhone) : (appt.patientPhone || ''),
      ageText: age === '' ? '' : `${age}岁`,
      genderText: GENDER_LABELS[appt.patientGender] || '未知',
      allergyText: appt.patientAllergy && appt.patientAllergy !== '无' ? appt.patientAllergy : '无特殊过敏',
      checkedInText: appt.checkedInAt ? relativeTime(appt.checkedInAt) : '',
      inProgressText: appt.inProgressAt ? relativeTime(appt.inProgressAt) : '',
      completedText: appt.completedAt ? relativeTime(appt.completedAt) : '',
      reasonText: appt.reason || '未填写',
      cancelReasonText: appt.cancelReason || '',
      hasTimeline: Boolean(appt.checkedInAt || appt.inProgressAt || appt.completedAt),
    };
  },

  buildStatusHint(status) {
    const hints = {
      pending: '预约已提交，等待牙医确认；确认后会发送站内通知。',
      confirmed: '预约已确认，请提前 10 分钟到店签到。',
      checked_in: '已签到，请在候诊区等候叫号。',
      in_progress: '正在诊疗中，请配合医生完成本次治疗。',
      completed: '本次就诊已完成，可在「病历与报告」中查看记录。',
      cancelled: '该预约已取消，如需就诊请重新预约。',
      no_show: '该预约已记录未到，如有疑问请联系前台。',
    };
    return hints[status] || '';
  },

  canPatientCancelNow(date, startTime, limitHours) {
    const today = todayString();
    if (date > today) return true;
    if (date < today) return false;
    return toMin(startTime) - toMin(nowHm()) >= Number(limitHours) * 60;
  },

  noShowWindowOpen(date, endTime) {
    const today = todayString();
    if (date < today) return true;
    if (date > today) return false;
    return toMin(nowHm()) >= toMin(endTime);
  },

  applyActions(appointment) {
    const status = appointment.status;
    const { isPatient, isFront, isDoctor } = this.data;
    const patientCancelStatus = ['pending', 'confirmed'].includes(status);
    let showCancelBtn = false;
    let cancelDisabled = false;
    let cancelHint = '';
    if (isPatient) {
      showCancelBtn = patientCancelStatus;
      const cancelOk = patientCancelStatus
        && this.canPatientCancelNow(appointment.date, appointment.startTime, this.data.cancelLimitHours);
      cancelDisabled = !cancelOk;
      if (patientCancelStatus) {
        cancelHint = cancelOk
          ? `距预约开始不足 ${this.data.cancelLimitHours} 小时将无法线上取消。`
          : `距预约开始不足 ${this.data.cancelLimitHours} 小时，请联系门店前台处理取消或改约。`;
      }
    } else if (isFront) {
      showCancelBtn = patientCancelStatus || status === 'checked_in';
    }
    const showConfirmBtn = (isFront || isDoctor) && status === 'pending';
    const showCheckinBtn = isFront && (status === 'pending' || status === 'confirmed');
    const showRescheduleBtn = isFront && patientCancelStatus;
    const showNoShowBtn = isFront && status === 'confirmed';
    const noShowOk = showNoShowBtn && this.noShowWindowOpen(appointment.date, appointment.endTime);
    const showVisitBtn = isDoctor && (['confirmed', 'checked_in'].includes(status)
      || (status === 'in_progress' && Boolean(appointment.visitId)));
    this.setData({
      showCancelBtn,
      cancelDisabled,
      cancelHint,
      showConfirmBtn,
      showCheckinBtn,
      showRescheduleBtn,
      showNoShowBtn,
      noShowDisabled: showNoShowBtn && !noShowOk,
      noShowHint: showNoShowBtn && !noShowOk ? '预约时段结束后才能标记未到' : '',
      showVisitBtn,
      visitBtnLabel: appointment.visitId ? (status === 'in_progress' ? '继续就诊' : '进入就诊') : '开始就诊',
      showAnyAction: showCancelBtn || showConfirmBtn || showCheckinBtn || showRescheduleBtn
        || showNoShowBtn || showVisitBtn,
    });
  },

  confirm() {
    if (this._acting) return;
    wx.showModal({
      title: '确认预约',
      content: '确认后患者将收到预约已确认的通知，确定确认该预约吗？',
      success: (res) => {
        if (!res.confirm) return;
        this.runAction(() => appointmentService.confirm(this.id), '预约已确认');
      },
    });
  },

  async checkin() {
    if (this._acting) return;
    this._acting = true;
    try {
      const result = await appointmentService.checkin(this.id);
      const queueNo = result && result.appointment ? result.appointment.queueNo : null;
      wx.showToast({ title: queueNo ? `签到成功，候诊号 ${queueNo}` : '签到成功', icon: 'success' });
      await this.load();
    } catch (error) {
      // 请求层已提示
    } finally {
      this._acting = false;
    }
  },

  cancel() {
    if (this._acting) return;
    if (this.data.cancelDisabled) {
      wx.showToast({ title: this.data.cancelHint || '当前不能取消', icon: 'none' });
      return;
    }
    const isPatient = this.data.isPatient;
    wx.showModal({
      title: '取消预约',
      content: isPatient ? '确定取消本次预约吗？取消后如需就诊请重新预约。' : '确定取消该预约吗？取消后患者会收到站内通知。',
      editable: !isPatient,
      placeholderText: '取消原因（选填）',
      success: (res) => {
        if (!res.confirm) return;
        const reason = isPatient ? '患者取消' : (String(res.content || '').trim() || '前台取消');
        this.runAction(() => appointmentService.cancel(this.id, reason), '预约已取消');
      },
    });
  },

  noShow() {
    if (this._acting) return;
    if (this.data.noShowDisabled) {
      wx.showToast({ title: this.data.noShowHint, icon: 'none' });
      return;
    }
    wx.showModal({
      title: '标记未到',
      content: '确认将该预约标记为“未到”吗？标记后不可撤销，并会通知患者。',
      success: (res) => {
        if (!res.confirm) return;
        this.runAction(() => appointmentService.noShow(this.id), '已标记未到');
      },
    });
  },

  openReschedule() {
    this.setData({
      showReschedule: true,
      resSelectedDate: '',
      resDateText: '',
      resSlots: [],
      resStartTime: '',
    });
    this.loadRescheduleAvailability();
  },

  closeReschedule() {
    this.setData({ showReschedule: false });
  },

  async loadRescheduleAvailability() {
    const appointment = this.data.appointment;
    if (!appointment) return;
    this.setData({ resLoading: true });
    try {
      const result = await publicService.availability(appointment.doctorId, { days: 7 });
      const rawDays = result.days || [];
      this.resRawDays = rawDays;
      const days = rawDays.map((day) => {
        const count = Number(day.availableCount || 0);
        return {
          date: day.date,
          label: dateLabel(day.date, false),
          weekday: weekdayLabel(day.date),
          count,
          disabled: count <= 0,
        };
      });
      const first = days.find((day) => day.count > 0) || days[0] || null;
      const selectedDate = first ? first.date : '';
      const dayData = rawDays.find((day) => day.date === selectedDate) || { slots: [] };
      this.setData({
        resLoading: false,
        resDays: days,
        resSelectedDate: selectedDate,
        resDateText: selectedDate ? dateLabel(selectedDate) : '',
        resSlots: dayData.slots || [],
      });
    } catch (error) {
      this.setData({ resLoading: false });
    }
  },

  onResDateChange(event) {
    const date = event.detail.date;
    const day = (this.resRawDays || []).find((item) => item.date === date) || { slots: [] };
    this.setData({
      resSelectedDate: date,
      resDateText: dateLabel(date),
      resSlots: day.slots || [],
      resStartTime: '',
    });
  },

  onResSlotSelect(event) {
    this.setData({ resStartTime: event.detail.startTime });
  },

  async confirmReschedule() {
    if (this.data.resSubmitting) return;
    if (!this.data.resSelectedDate || !this.data.resStartTime) {
      wx.showToast({ title: '请选择新的日期和时段', icon: 'none' });
      return;
    }
    this.setData({ resSubmitting: true });
    try {
      await appointmentService.reschedule(this.id, this.data.resSelectedDate, this.data.resStartTime);
      wx.showToast({ title: '改约成功', icon: 'success' });
      this.setData({ showReschedule: false, resSubmitting: false });
      await this.load();
    } catch (error) {
      this.setData({ resSubmitting: false });
    }
  },

  async runAction(task, successText) {
    if (this._acting) return;
    this._acting = true;
    try {
      await task();
      wx.showToast({ title: successText, icon: 'success' });
      await this.load();
    } catch (error) {
      // 请求层已提示
    } finally {
      this._acting = false;
    }
  },

  async startVisit() {
    const appointment = this.data.appointment;
    if (!appointment) return;
    if (appointment.visitId) {
      wx.navigateTo({ url: `/pages/doc/visit?id=${appointment.visitId}` });
      return;
    }
    if (this._acting) return;
    this._acting = true;
    try {
      const result = await appointmentService.start(this.id);
      const visitId = result && result.visitId ? result.visitId : '';
      if (visitId) {
        wx.navigateTo({ url: `/pages/doc/visit?id=${visitId}` });
      } else {
        wx.showToast({ title: '已开始就诊', icon: 'success' });
        await this.load();
      }
    } catch (error) {
      // 请求层已提示
    } finally {
      this._acting = false;
    }
  },

  openPlan() {
    if (this.data.appointment && this.data.appointment.planId) {
      wx.navigateTo({ url: `/pages/plan/detail?id=${this.data.appointment.planId}` });
    }
  },

  openRecord() {
    if (this.data.appointment && this.data.appointment.visitId) {
      wx.navigateTo({ url: `/pages/record/detail?id=${this.data.appointment.visitId}` });
    }
  },

  noop() {},
});
