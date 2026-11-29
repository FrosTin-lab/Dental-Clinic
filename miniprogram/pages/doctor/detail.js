const publicService = require('../../services/public');
const { requireLogin, getUser } = require('../../utils/auth');
const { dateLabel, weekdayLabel } = require('../../utils/format');

Page({
  data: {
    loading: true,
    doctor: {},
    days: [],
    selectedDate: '',
    selectedDateText: '',
    slots: [],
    selectedStartTime: '',
    availableTotal: 0,
    storeId: 0,
    role: '',
    canBook: false,
    bookDisabled: true,
    bookHint: '',
  },

  onLoad(options) {
    this.doctorId = Number(options.id || 0);
    this.presetDate = options.date || '';
    this.presetStart = options.startTime || '';
  },

  onShow() {
    if (!requireLogin()) return;
    const role = getUser().role;
    this.setData({
      role,
      canBook: role === 'patient' || role === 'front' || role === 'admin',
    });
    if (!this.doctorId) {
      this.setData({ loading: false });
      wx.showToast({ title: '缺少牙医信息', icon: 'none' });
      return;
    }
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const detail = await publicService.doctor(this.doctorId);
      const doctor = detail.doctor || {};
      const availability = await publicService.availability(this.doctorId, { days: 7 });
      const rawDays = availability.days || [];
      this.rawDays = rawDays;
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
      const availableTotal = days.reduce((sum, day) => sum + day.count, 0);
      let selectedDate = '';
      if (this.presetDate && days.some((day) => day.date === this.presetDate)) selectedDate = this.presetDate;
      if (!selectedDate) {
        const first = days.find((day) => day.count > 0);
        selectedDate = first ? first.date : (days[0] ? days[0].date : '');
      }
      const currentDay = rawDays.find((day) => day.date === selectedDate) || { slots: [] };
      const slots = currentDay.slots || [];
      let selectedStartTime = '';
      if (this.presetStart) {
        const matched = slots.find((slot) => slot.startTime === this.presetStart && slot.status === 'available');
        if (matched) selectedStartTime = this.presetStart;
      }
      this.presetDate = '';
      this.presetStart = '';
      this.setData({
        loading: false,
        doctor: {
          id: doctor.id,
          name: doctor.name || '牙医',
          titleText: doctor.title || '口腔医生',
          introText: doctor.intro || '从事口腔临床工作多年，擅长口腔综合诊疗，欢迎预约咨询。',
          storeName: doctor.storeName || '',
          storeAddress: doctor.storeAddress || '',
          initial: String(doctor.name || '医').slice(0, 1),
        },
        days,
        selectedDate,
        selectedDateText: dateLabel(selectedDate),
        slots,
        selectedStartTime,
        availableTotal,
        storeId: Number(doctor.storeId || 0),
      });
      if (doctor.name) wx.setNavigationBarTitle({ title: `${doctor.name} · 牙医详情` });
      this.refreshBookState();
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  refreshBookState() {
    const { canBook, selectedDate, availableTotal } = this.data;
    let bookDisabled = true;
    let bookHint = '';
    if (!canBook) {
      bookDisabled = true;
      bookHint = '当前账号不能发起预约';
    } else if (!selectedDate) {
      bookDisabled = true;
      bookHint = '暂无可预约日期';
    } else if (!availableTotal) {
      bookDisabled = true;
      bookHint = '近 7 天暂无可约时段，请联系前台';
    } else {
      bookDisabled = false;
      bookHint = this.data.selectedStartTime ? '已选好时段，点击预约继续' : '未选时段也可进入预约页继续选择';
    }
    this.setData({ bookDisabled, bookHint });
  },

  onDateChange(event) {
    const date = event.detail.date;
    const day = (this.rawDays || []).find((item) => item.date === date) || { slots: [] };
    this.setData({
      selectedDate: date,
      selectedDateText: dateLabel(date),
      slots: day.slots || [],
      selectedStartTime: '',
    }, () => this.refreshBookState());
  },

  onSelectSlot(event) {
    this.setData({ selectedStartTime: event.detail.startTime }, () => this.refreshBookState());
  },

  openStore() {
    if (!this.data.storeId) return;
    wx.navigateTo({ url: `/pages/store/detail?id=${this.data.storeId}` });
  },

  book() {
    if (this.data.bookDisabled) {
      wx.showToast({ title: this.data.bookHint || '暂无可约时段', icon: 'none' });
      return;
    }
    const parts = [
      `doctorId=${this.doctorId}`,
      `storeId=${this.data.storeId}`,
      `date=${this.data.selectedDate}`,
    ];
    if (this.data.selectedStartTime) parts.push(`startTime=${this.data.selectedStartTime}`);
    const prefix = this.data.role === 'patient' ? '' : 'mode=front&';
    wx.navigateTo({ url: `/pages/booking/create?${prefix}${parts.join('&')}` });
  },
});
